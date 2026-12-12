//! Commandes de l'interface pour les conversations de l'assistant : plusieurs par projet.

use tauri::{AppHandle, Manager, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::chat::{self, media, threads};
use crate::engine::costs;

/// Les conversations commencées d'un projet (ou de « studio »), la plus récente d'abord.
#[tauri::command]
pub fn chat_conversations(state: State<'_, AppState>, project: String) -> CmdResult<Vec<threads::Conversation>> {
    chat::check_context(&state.ws, &project).map_err(err)?;
    Ok(threads::list(&state.ws, &project))
}

/// Une nouvelle conversation pour le projet : les précédentes restent.
#[tauri::command]
pub fn chat_new(state: State<'_, AppState>, project: String) -> CmdResult<String> {
    chat::check_context(&state.ws, &project).map_err(err)?;
    threads::new_context(&project).map_err(err)
}

#[tauri::command]
pub fn chat_delete(state: State<'_, AppState>, context: String) -> CmdResult<()> {
    if state.chat.is_busy() {
        return Err("Attends la fin de la réponse".into());
    }
    chat::check_context(&state.ws, &context).map_err(err)?;
    threads::delete(&state.ws, &context).map_err(err)
}

/// Les images, vidéos et sons que désignent les chemins cités dans une conversation, pour les montrer.
#[tauri::command]
pub async fn chat_media(app: AppHandle, state: State<'_, AppState>, context: String, cites: Vec<String>) -> CmdResult<Vec<media::Cited>> {
    let ws = state.ws.clone();
    chat::check_context(&ws, &context).map_err(err)?;
    let found = tauri::async_runtime::spawn_blocking(move || media::find(&ws, &context, &cites)).await.map_err(|e| e.to_string())?;
    // Hors de data/ et config/ (un dossier temporaire, le dossier d'un jeu), la page ne lit que ces fichiers-là.
    let scope = app.asset_protocol_scope();
    for file in found.iter().flat_map(|c| &c.files) {
        let _ = scope.allow_file(&file.path);
        if let Some(poster) = &file.poster {
            let _ = scope.allow_file(poster);
        }
    }
    Ok(found)
}

/// Le compteur du coût de Claude, au prix de l'API (Réglages › Claude).
#[tauri::command]
pub async fn claude_costs(state: State<'_, AppState>) -> CmdResult<costs::Summary> {
    let ws = state.ws.clone();
    tauri::async_runtime::spawn_blocking(move || costs::summary(&ws)).await.map_err(|e| e.to_string())
}
