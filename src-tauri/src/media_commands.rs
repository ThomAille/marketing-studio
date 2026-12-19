//! Commandes de la médiathèque : ajouter des fichiers, voir ceux qui attendent une analyse,
//! lancer l'analyse de Claude (fin signalée par l'évènement "media-finished").

use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::{err, logger, AppState, CmdResult};
use crate::engine::config::{self, LibraryFolder, Studio};
use crate::engine::media::{self, library, Imported};
use crate::engine::workspace::Workspace;
use crate::engine::{assets, locale, pipeline};

/// Lance l'analyse en tâche de fond ; "media-finished" donne le projet, les fichiers demandés et le résultat.
pub fn spawn_scan(app: AppHandle, ws: Workspace, studio: Studio, game_id: String, files: Option<Vec<String>>) {
    let mut log = logger(&app, &ws);
    tauri::async_runtime::spawn(async move {
        let result = media::scan(&ws, &studio, &game_id, files.as_deref(), &mut log).await;
        let payload = match result {
            Ok((added, remaining)) => {
                serde_json::json!({ "gameId": game_id, "files": files, "added": added, "remaining": remaining })
            }
            Err(e) => serde_json::json!({ "gameId": game_id, "files": files, "error": format!("{e:#}") }),
        };
        let _ = app.emit("media-finished", payload);
    });
}

/// Copie des fichiers (glissés ou choisis) dans la médiathèque du projet, rangés dans `folder` s'il est
/// donné, puis lance leur analyse.
#[tauri::command]
pub async fn media_import(app: AppHandle, state: State<'_, AppState>, game_id: String, paths: Vec<String>, folder: Option<String>) -> CmdResult<Imported> {
    let ws = state.ws.clone();
    config::load_game(&ws, &game_id).map_err(err)?;
    let studio = config::load_studio(&ws).map_err(err)?;
    let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
    let (ws_copy, id) = (ws.clone(), game_id.clone());
    let imported = tauri::async_runtime::spawn_blocking(move || media::import(&ws_copy, &id, &paths)).await.map_err(|e| e.to_string())?.map_err(err)?;
    if let (Some(f), false) = (&folder, imported.files.is_empty()) {
        library::move_to(&ws, &game_id, &imported.files, Some(f)).map_err(err)?;
    }
    if !imported.files.is_empty() {
        spawn_scan(app, ws, studio, game_id, Some(imported.files.clone()));
    }
    Ok(imported)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waiting {
    pub file: String,
    /// Chemin absolu, lisible par la page (protocole asset).
    pub path: String,
    pub width: u32,
    pub height: u32,
    /// Clip vidéo : son affiche (data/assets/_clips) et sa durée.
    pub poster: Option<String>,
    pub duration: Option<f64>,
    /// Le dossier où il est déjà rangé.
    pub folder: Option<String>,
}

/// Les visuels et clips pas encore analysés du projet (dossiers du projet, images générées, fichiers ajoutés).
/// La première fois, un clip est mesuré et son affiche extraite : hors du fil de la fenêtre.
#[tauri::command]
pub async fn media_candidates(app: AppHandle, state: State<'_, AppState>, game_id: String) -> CmdResult<Vec<Waiting>> {
    let ws = state.ws.clone();
    let game = config::load_game(&ws, &game_id).map_err(err)?;
    let cards = game.cards.clone();
    let found = tauri::async_runtime::spawn_blocking(move || media::candidates(&ws, &game)).await.map_err(|e| e.to_string())?;
    let scope = app.asset_protocol_scope();
    Ok(found
        .into_iter()
        .map(|c| {
            // Les dossiers du projet sont hors de data/ et config/ : la page n'y lit que ces fichiers-là.
            let _ = scope.allow_file(&c.abs);
            let (poster, duration) = match &c.clip {
                Some((p, poster)) => (Some(poster.to_string_lossy().into_owned()), Some(p.duration)),
                None => (None, None),
            };
            let folder = cards.get(&c.file).and_then(|k| k.folder.clone());
            Waiting { file: c.file, path: c.abs.to_string_lossy().into_owned(), width: c.width, height: c.height, poster, duration, folder }
        })
        .collect())
}

/// « Réessayer » : retente la copie pour l'aperçu et le montage des visuels qui ont échoué (le projet et
/// ses langues) ; renvoie combien échouent encore.
#[tauri::command]
pub async fn media_retry_sync(state: State<'_, AppState>, game_id: String) -> CmdResult<usize> {
    let ws = state.ws.clone();
    let ctx = pipeline::load_ctx(&ws).map_err(err)?;
    let units: Vec<config::Game> = ctx.games.into_iter().map(|(g, _)| g).filter(|g| locale::belongs(&g.unit(), &game_id)).collect();
    if units.is_empty() {
        return Err(format!("Projet inconnu : {game_id}"));
    }
    let left = tauri::async_runtime::spawn_blocking(move || units.iter().map(|g| assets::retry(&ws, g).map(|f| f.len())).sum::<anyhow::Result<usize>>())
        .await
        .map_err(|e| e.to_string())?;
    left.map_err(err)
}

/// Une copie d'un fichier de la médiathèque dans ~/Downloads (son id, ou son fichier s'il attend l'analyse) ; renvoie son chemin.
#[tauri::command]
pub fn media_download(state: State<'_, AppState>, game_id: String, file: String) -> CmdResult<String> {
    media::download::download(&state.ws, &game_id, &file).map(|p| p.to_string_lossy().into_owned()).map_err(err)
}

/// La pellicule d'un clip (entière, ou entre deux instants), pour y poser le curseur de début et de fin.
#[tauri::command]
pub async fn media_clip_strip(state: State<'_, AppState>, game_id: String, image_id: String, from: Option<f64>, to: Option<f64>) -> CmdResult<media::strip::Strip> {
    let ws = state.ws.clone();
    tauri::async_runtime::spawn_blocking(move || media::strip::of(&ws, &game_id, &image_id, from, to)).await.map_err(|e| e.to_string())?.map_err(err)
}

/// Règle (ou crée, sans `name`) un passage d'un clip ; renvoie son nom.
#[tauri::command]
pub fn media_set_moment(state: State<'_, AppState>, game_id: String, image_id: String, name: Option<String>, start: f64, end: f64) -> CmdResult<String> {
    media::set_moment(&state.ws, &game_id, &image_id, name.as_deref(), start, end).map_err(err)
}

#[tauri::command]
pub fn media_remove_moment(state: State<'_, AppState>, game_id: String, image_id: String, name: String) -> CmdResult<()> {
    media::remove_moment(&state.ws, &game_id, &image_id, &name).map_err(err)
}

/// Crée un dossier de la médiathèque (sans `id`), ou change son nom et sa note.
#[tauri::command]
pub fn media_folder_save(state: State<'_, AppState>, game_id: String, id: Option<String>, name: String, note: String) -> CmdResult<LibraryFolder> {
    library::save_folder(&state.ws, &game_id, id.as_deref(), &name, &note).map_err(err)
}

/// Supprime un dossier ; ses visuels restent dans la médiathèque, sans dossier.
#[tauri::command]
pub fn media_folder_delete(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    library::delete_folder(&state.ws, &game_id, &id).map_err(err)
}

/// La couverture d'un dossier (None : l'app en choisit une).
#[tauri::command]
pub fn media_folder_cover(state: State<'_, AppState>, game_id: String, id: String, cover: Option<String>) -> CmdResult<()> {
    library::set_cover(&state.ws, &game_id, &id, cover.as_deref()).map_err(err)
}

/// Range des visuels (ids, ou fichiers en attente d'analyse) dans un dossier (None : hors dossier).
#[tauri::command]
pub fn media_move(state: State<'_, AppState>, game_id: String, keys: Vec<String>, folder: Option<String>) -> CmdResult<()> {
    library::move_to(&state.ws, &game_id, &keys, folder.as_deref()).map_err(err)
}

/// La fiche d'un visuel : ses étiquettes et sa description (None : celle de Claude).
#[tauri::command]
pub fn media_card(state: State<'_, AppState>, game_id: String, key: String, description: Option<String>, tags: Vec<String>) -> CmdResult<()> {
    library::set_card(&state.ws, &game_id, &key, description.as_deref(), &tags).map_err(err)
}

/// Supprime des visuels (ids, ou fichiers en attente) : ceux ajoutés ou générés dans l'app vont à sa
/// corbeille, ceux des dossiers du projet restent sur le disque ; renvoie combien sont partis.
#[tauri::command]
pub fn media_remove(state: State<'_, AppState>, game_id: String, keys: Vec<String>) -> CmdResult<usize> {
    media::remove(&state.ws, &game_id, &keys).map_err(err)
}
