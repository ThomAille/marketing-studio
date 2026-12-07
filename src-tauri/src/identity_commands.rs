//! Commandes de la page Identité visuelle : lire, enregistrer, ajouter une police.

use std::path::Path;
use tauri::{AppHandle, Manager, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::identity::{self, Identity, Look, Saved};

#[tauri::command]
pub fn identity_load(app: AppHandle, state: State<'_, AppState>, game_id: String) -> CmdResult<Identity> {
    let identity = identity::load(&state.ws, &game_id).map_err(err)?;
    // Les polices du dossier du projet sont hors de data/ et config/games/ : la page ne lit que celles-là.
    let scope = app.asset_protocol_scope();
    for font in &identity.fonts {
        let _ = scope.allow_file(&font.path);
    }
    Ok(identity)
}

#[tauri::command]
pub fn identity_save(state: State<'_, AppState>, game_id: String, look: Look) -> CmdResult<Saved> {
    identity::save(&state.ws, &game_id, &look).map_err(err)
}

/// Copie une police choisie dans le Finder ; renvoie son nom pour game.json (`@fonts/…`).
#[tauri::command]
pub fn identity_add_font(state: State<'_, AppState>, game_id: String, path: String) -> CmdResult<String> {
    identity::add_font(&state.ws, &game_id, Path::new(&path)).map_err(err)
}
