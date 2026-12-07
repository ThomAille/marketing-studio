//! Commandes de l'interface pour les conversations de l'assistant : plusieurs par projet.

use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::chat::{self, threads};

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
