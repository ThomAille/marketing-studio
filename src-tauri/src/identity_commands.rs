//! Commandes de la page Identité visuelle : lire, enregistrer, ajouter une police.

use std::path::Path;
use tauri::{AppHandle, Manager, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::identity::{self, Charter, Identity, Look, Palette, Samples, Saved};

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

/// Signature, places du logo, style des visuels, ton et hashtags ; renvoie ce qui a été retenu.
#[tauri::command]
pub fn identity_save_charter(state: State<'_, AppState>, game_id: String, charter: Charter) -> CmdResult<Charter> {
    identity::charter::save(&state.ws, &game_id, &charter).map_err(err)
}

/// L'aperçu des formats du projet avec les réglages en cours ; ses polices et images deviennent lisibles par la page.
#[tauri::command]
pub fn identity_samples(app: AppHandle, state: State<'_, AppState>, game_id: String, look: Look, charter: Charter, asset_base: String) -> CmdResult<Samples> {
    let samples = identity::samples(&state.ws, &game_id, &look, &charter, &asset_base).map_err(err)?;
    let scope = app.asset_protocol_scope();
    for file in &samples.files {
        let _ = scope.allow_file(file);
    }
    Ok(samples)
}

/// « Tirer les couleurs d'une image » : la palette d'un visuel de la médiathèque.
#[tauri::command]
pub fn identity_palette(state: State<'_, AppState>, game_id: String, image: String) -> CmdResult<Palette> {
    identity::palette(&state.ws, &game_id, &image).map_err(err)
}
