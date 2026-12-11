//! Commandes de la nouvelle version de l'app (pastille de la barre du haut, Réglages › Installation).

use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::update::{self, UpdateStatus};

/// Où en est l'app par rapport à la dernière version publiée ; `force` relit GitHub tout de suite.
#[tauri::command]
pub async fn update_status(state: State<'_, AppState>, force: Option<bool>) -> CmdResult<UpdateStatus> {
    let ws = state.ws.clone();
    Ok(update::check(&ws, force.unwrap_or(false)).await)
}

/// « Plus tard » : plus de pastille pour cette version.
#[tauri::command]
pub fn update_dismiss(state: State<'_, AppState>, version: String) -> CmdResult<UpdateStatus> {
    update::dismiss(&state.ws, &version).map_err(err)
}
