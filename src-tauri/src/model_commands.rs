//! Commandes des modèles d'IA du Mac (Réglages › Modèles IA) et de la musique d'un projet
//! (Identité › Musique), composée par ACE-Step.

use serde::Serialize;
use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::models::{self, setup, ModelId, Overview};
use crate::engine::soundtrack::{self, Style, Track};

/// Les modèles, leur fiche, leur installation en cours, la place libre et la mémoire du Mac.
#[tauri::command]
pub fn models_status() -> Overview {
    models::overview()
}

/// Lance l'installation d'un modèle, en fond ; `models_status` suit sa progression.
#[tauri::command]
pub fn models_install(state: State<'_, AppState>, id: ModelId) -> CmdResult<Overview> {
    setup::start(id, state.ws.root.clone()).map_err(err)?;
    Ok(models::overview())
}

#[tauri::command]
pub fn models_uninstall(id: ModelId) -> CmdResult<Overview> {
    setup::uninstall(id).map_err(err)?;
    Ok(models::overview())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMusic {
    /// ACE-Step est installé.
    pub ready: bool,
    pub style: Style,
    pub tracks: Vec<Track>,
    /// Morceaux déposés dans data/music/, pris quand le projet n'a pas les siens.
    pub shared: usize,
}

fn project_music(state: &AppState, game_id: &str) -> ProjectMusic {
    ProjectMusic {
        ready: models::installed(ModelId::Music),
        style: soundtrack::style(&state.ws, game_id),
        tracks: soundtrack::tracks(&state.ws, game_id),
        shared: crate::engine::assets::music_files(&state.ws).len(),
    }
}

#[tauri::command]
pub fn music_project(state: State<'_, AppState>, game_id: String) -> ProjectMusic {
    project_music(&state, &game_id)
}

#[tauri::command]
pub fn music_style_save(state: State<'_, AppState>, game_id: String, style: Style) -> CmdResult<ProjectMusic> {
    soundtrack::save_style(&state.ws, &game_id, &style).map_err(err)?;
    Ok(project_music(&state, &game_id))
}

/// Compose un morceau dans le style du projet (quelques minutes).
#[tauri::command]
pub async fn music_compose(state: State<'_, AppState>, game_id: String) -> CmdResult<ProjectMusic> {
    soundtrack::compose(&state.ws, &game_id).await.map_err(err)?;
    Ok(project_music(&state, &game_id))
}

#[tauri::command]
pub fn music_remove(state: State<'_, AppState>, game_id: String, file: String) -> CmdResult<ProjectMusic> {
    soundtrack::remove(&state.ws, &game_id, &file).map_err(err)?;
    Ok(project_music(&state, &game_id))
}
