//! Quand un contenu part, et le stock : les mêmes commandes pour tous les formats (engine::moment, engine::stock).

use serde_json::json;
use tauri::{AppHandle, Emitter, State};

use crate::commands::{err, logger, AppState, CmdResult};
use crate::engine::moment::{self, Set};
use crate::engine::stock::{self, Sent};
use crate::engine::launch;

/// Choisit le moment d'un contenu (`when` : maintenant, libre, suite, stock, ou une date à l'heure du studio ;
/// absent : celui qu'il a) et, si `validate`, le valide. Ce qui doit partir part en arrière-plan ; l'app
/// reçoit "content-launched" à la fin.
#[tauri::command]
pub async fn content_when(app: AppHandle, state: State<'_, AppState>, game_id: String, id: String, when: Option<String>, validate: bool) -> CmdResult<Set> {
    let set = moment::set(&state.ws, &game_id, &id, when.as_deref(), validate).await.map_err(err)?;
    if set.validated {
        let (ws, set) = (state.ws.clone(), set.clone());
        let mut log = logger(&app, &ws);
        tauri::async_runtime::spawn(async move {
            let error = launch::run(&ws, &game_id, &set, &mut log).await.err().map(|e| format!("{e:#}"));
            if let Some(e) = &error {
                log.error(format!("{game_id}/{id} : {e}"));
            }
            let _ = app.emit("content-launched", json!({ "gameId": game_id, "id": id, "error": error }));
        });
    }
    Ok(set)
}

/// « Repasser à valider » : le contenu ne part plus.
#[tauri::command]
pub async fn content_unvalidate(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    moment::unvalidate(&state.ws, &game_id, &id).await.map_err(err)
}

/// Ces contenus dans Photos maintenant, avec leur légende ; un échec n'arrête pas les suivants.
#[tauri::command]
pub async fn content_to_phone(app: AppHandle, state: State<'_, AppState>, game_id: String, ids: Vec<String>) -> CmdResult<Vec<Sent>> {
    let mut log = logger(&app, &state.ws);
    Ok(stock::to_phone(&state.ws, &game_id, &ids, &mut log).await)
}

/// La légende d'un contenu, à coller dans l'app du réseau.
#[tauri::command]
pub fn content_caption(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<String> {
    stock::caption(&state.ws, &game_id, &id).map_err(err)
}

/// L'utilisateur l'a programmé lui-même dans l'app du réseau, à cette heure (celle du studio).
#[tauri::command]
pub async fn content_outside(state: State<'_, AppState>, game_id: String, id: String, at: String) -> CmdResult<()> {
    stock::outside(&state.ws, &game_id, &id, &at).await.map_err(err)
}

/// « C'est publié » depuis le stock.
#[tauri::command]
pub async fn content_published(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    stock::published(&state.ws, &game_id, &id).await.map_err(err)
}
