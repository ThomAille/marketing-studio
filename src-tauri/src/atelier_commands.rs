//! Commandes de l'Atelier : les vidéos en création d'un projet, leur aperçu, leurs versions et
//! les commentaires posés dessus. La conversation de chaque vidéo passe par les commandes du chat
//! (contexte « <projet>/<id> »).

use serde_json::Value;
use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::atelier::{self, Detail, Listing, NewNote, Note};

/// Les modèles de vidéo, pour les choisir dans l'atelier et les montrer dans la stratégie.
#[tauri::command]
pub fn video_templates() -> Vec<crate::engine::templates::Template> {
    crate::engine::templates::ALL.to_vec()
}

#[tauri::command]
pub fn atelier_list(state: State<'_, AppState>, game_id: String) -> CmdResult<Listing> {
    atelier::list(&state.ws, &game_id).map_err(err)
}

/// Nouvelle vidéo vide ; renvoie son id.
#[tauri::command]
pub fn atelier_create(state: State<'_, AppState>, game_id: String) -> CmdResult<String> {
    atelier::create(&state.ws, &game_id).map_err(err)
}

/// Ouvre dans l'atelier le contenu d'un post du calendrier, publié ou non, à sa dernière version.
#[tauri::command]
pub fn atelier_open_post(state: State<'_, AppState>, game_id: String, post_id: String) -> CmdResult<String> {
    atelier::open_post(&state.ws, &game_id, &post_id).map_err(err)
}

#[tauri::command]
pub fn atelier_detail(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<Detail> {
    atelier::detail(&state.ws, &game_id, &id).map_err(err)
}

/// Modification faite dans l'interface ; renvoie la vidéo à jour.
#[tauri::command]
pub fn atelier_save(state: State<'_, AppState>, game_id: String, id: String, post: Value, label: Option<String>) -> CmdResult<Detail> {
    atelier::save_post(&state.ws, &game_id, &id, post, label).map_err(err)?;
    atelier::detail(&state.ws, &game_id, &id).map_err(err)
}

#[tauri::command]
pub fn atelier_restore(state: State<'_, AppState>, game_id: String, id: String, n: u32) -> CmdResult<Detail> {
    atelier::restore(&state.ws, &game_id, &id, n).map_err(err)?;
    atelier::detail(&state.ws, &game_id, &id).map_err(err)
}

#[tauri::command]
pub fn atelier_note_add(state: State<'_, AppState>, game_id: String, id: String, note: NewNote) -> CmdResult<Vec<Note>> {
    atelier::add_note(&state.ws, &game_id, &id, note).map_err(err)
}

#[tauri::command]
pub fn atelier_note_remove(state: State<'_, AppState>, game_id: String, id: String, note_id: String) -> CmdResult<Vec<Note>> {
    atelier::remove_note(&state.ws, &game_id, &id, &note_id).map_err(err)
}

#[tauri::command]
pub fn atelier_notes_sent(state: State<'_, AppState>, game_id: String, id: String, ids: Vec<String>) -> CmdResult<Vec<Note>> {
    atelier::mark_sent(&state.ws, &game_id, &id, &ids).map_err(err)
}

/// Valide la version en cours : elle remplace celle d'avant, ou la suit si elle est déjà sortie ; renvoie l'id du post.
#[tauri::command]
pub async fn atelier_to_calendar(state: State<'_, AppState>, game_id: String, id: String, next: bool) -> CmdResult<String> {
    atelier::to_calendar(&state.ws, &game_id, &id, next).await.map_err(err)
}

/// Retire le contenu (corbeille) ; renvoie ce qui a été fait.
#[tauri::command]
pub async fn atelier_remove(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<String> {
    atelier::withdraw(&state.ws, &game_id, &id).await.map_err(err)
}

// ---------------------------------------------------------------- styles vidéo (engine::video_style)

fn styled_project(state: &State<'_, AppState>, game_id: &str) -> CmdResult<()> {
    crate::engine::config::load_game(&state.ws, game_id).map(|_| ()).map_err(err)
}

/// Les styles vidéo du projet et ceux de départ, le style par défaut, la couverture par défaut.
#[tauri::command]
pub fn video_styles(state: State<'_, AppState>, game_id: String) -> CmdResult<crate::engine::video_style::Catalog> {
    styled_project(&state, &game_id)?;
    Ok(crate::engine::video_style::catalog(&state.ws, &game_id))
}

/// Enregistre la mise en page de la vidéo `id` de l'Atelier comme style du projet (`into` : remplace ce style) ; renvoie son id.
#[tauri::command]
pub fn video_style_save(state: State<'_, AppState>, game_id: String, id: String, name: String, into: Option<String>) -> CmdResult<String> {
    let post = atelier::work_post(&state.ws, &game_id, &id).map_err(err)?;
    crate::engine::video_style::save_from(&state.ws, &game_id, &post, &name, into.as_deref()).map_err(err)
}

#[tauri::command]
pub fn video_style_rename(state: State<'_, AppState>, game_id: String, id: String, name: String) -> CmdResult<()> {
    styled_project(&state, &game_id)?;
    crate::engine::video_style::rename(&state.ws, &game_id, &id, &name).map_err(err)
}

#[tauri::command]
pub fn video_style_remove(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    styled_project(&state, &game_id)?;
    crate::engine::video_style::remove(&state.ws, &game_id, &id).map_err(err)
}

/// Un réglage des styles du projet : `default` (style des vidéos, vide : leur modèle), `freedom`, `cover`.
#[tauri::command]
pub fn video_style_set(state: State<'_, AppState>, game_id: String, key: String, value: String) -> CmdResult<()> {
    styled_project(&state, &game_id)?;
    crate::engine::video_style::set(&state.ws, &game_id, &key, &value).map_err(err)
}

/// La couverture dessinée du projet (vide : celle de départ).
#[tauri::command]
pub fn video_cover_design(state: State<'_, AppState>, game_id: String, elements: Vec<crate::engine::carousel::element::Element>) -> CmdResult<()> {
    styled_project(&state, &game_id)?;
    crate::engine::video_style::set_cover_design(&state.ws, &game_id, elements).map_err(err)
}
