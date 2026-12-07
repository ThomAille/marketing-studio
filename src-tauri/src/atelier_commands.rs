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

/// Ouvre un post du calendrier dans l'atelier (`duplicate` : une copie, pour une vidéo déjà partie).
#[tauri::command]
pub fn atelier_open_post(state: State<'_, AppState>, game_id: String, post_id: String, duplicate: bool) -> CmdResult<String> {
    atelier::open_post(&state.ws, &game_id, &post_id, duplicate).map_err(err)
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

/// Ajoute (ou met à jour) la vidéo dans posts.json ; renvoie l'id du post.
#[tauri::command]
pub fn atelier_to_calendar(state: State<'_, AppState>, game_id: String, id: String, next: bool) -> CmdResult<String> {
    atelier::to_calendar(&state.ws, &game_id, &id, next).map_err(err)
}

#[tauri::command]
pub fn atelier_remove(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    atelier::remove(&state.ws, &game_id, &id).map_err(err)
}
