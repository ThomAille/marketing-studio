//! Commandes de l'interface pour les commentaires et les langues d'un projet.

use tauri::{AppHandle, Emitter, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::comments::{self, stats};
use crate::engine::languages::{self, LanguageForm};

#[tauri::command]
pub fn comment_settings(state: State<'_, AppState>) -> CmdResult<stats::CommentSettings> {
    stats::settings(&state.ws).map_err(err)
}

#[tauri::command]
pub fn set_auto_replies(state: State<'_, AppState>, game_id: String, on: bool) -> CmdResult<()> {
    stats::set_auto_replies(&state.ws, &game_id, on).map_err(err)?;
    let mut log = crate::engine::journal::Logger::new(&state.ws);
    log.info(format!("Réponses automatiques aux commentaires {} pour {game_id}", if on { "activées" } else { "coupées" }));
    Ok(())
}

#[tauri::command]
pub fn set_comment_triage(state: State<'_, AppState>, game_id: String, on: bool) -> CmdResult<()> {
    stats::set_comment_triage(&state.ws, &game_id, on).map_err(err)?;
    let mut log = crate::engine::journal::Logger::new(&state.ws);
    log.info(format!("Tri des commentaires par Iris {} pour {game_id}", if on { "activé" } else { "coupé" }));
    Ok(())
}

/// Envoie la réponse d'un brouillon « À valider » (texte modifié ou non).
#[tauri::command]
pub async fn draft_comment_send(state: State<'_, AppState>, game_id: String, id: String, text: String) -> CmdResult<()> {
    comments::send_draft(&state.ws, &game_id, &id, &text).await.map_err(err)
}

// ——— Langues d'un projet ———

#[tauri::command]
pub fn language_form(state: State<'_, AppState>, game_id: String, lang: String) -> CmdResult<LanguageForm> {
    languages::load(&state.ws, &game_id, &lang).map_err(err)
}

#[tauri::command]
pub fn language_save(state: State<'_, AppState>, game_id: String, form: LanguageForm) -> CmdResult<()> {
    languages::save(&state.ws, &game_id, &form).map_err(err)
}

/// Langues qu'on peut ajouter (celles dont le jeu a des captures).
#[tauri::command]
pub fn language_options(state: State<'_, AppState>, game_id: String) -> CmdResult<Vec<crate::engine::lang_setup::LanguageOption>> {
    crate::engine::lang_setup::options(&state.ws, &game_id).map_err(err)
}

/// Ajoute la langue (en pause), puis Claude écrit ses textes ; fin par "language-prepared".
#[tauri::command]
pub fn language_add(app: AppHandle, state: State<'_, AppState>, game_id: String, lang: String) -> CmdResult<()> {
    languages::add(&state.ws, &game_id, &lang).map_err(err)?;
    spawn_prepare(app, state.ws.clone(), game_id, lang);
    Ok(())
}

/// Claude (ré)écrit les textes d'une langue ; fin par "language-prepared".
#[tauri::command]
pub fn language_prepare(app: AppHandle, state: State<'_, AppState>, game_id: String, lang: String) -> CmdResult<()> {
    spawn_prepare(app, state.ws.clone(), game_id, lang);
    Ok(())
}

fn spawn_prepare(app: AppHandle, ws: crate::engine::workspace::Workspace, game_id: String, lang: String) {
    tauri::async_runtime::spawn(async move {
        let mut log = crate::engine::journal::Logger::new(&ws);
        let result = match crate::engine::config::load_studio(&ws) {
            Ok(studio) => crate::engine::lang_setup::prepare(&ws, &studio, &game_id, &lang, &mut log).await,
            Err(e) => Err(e),
        };
        let payload = match result {
            Ok(()) => serde_json::json!({ "gameId": game_id, "lang": lang }),
            Err(e) => {
                serde_json::json!({ "gameId": game_id, "lang": lang, "error": format!("{e:#}") })
            }
        };
        let _ = app.emit("language-prepared", payload);
    });
}

#[tauri::command]
pub fn language_remove(state: State<'_, AppState>, game_id: String, lang: String) -> CmdResult<()> {
    languages::remove(&state.ws, &game_id, &lang).map_err(err)
}

#[tauri::command]
pub fn language_active(state: State<'_, AppState>, game_id: String, lang: String, on: bool) -> CmdResult<()> {
    languages::set_active(&state.ws, &game_id, &lang, on).map_err(err)
}

#[tauri::command]
pub fn project_publish_mode(state: State<'_, AppState>, game_id: String, network: String, mode: String) -> CmdResult<()> {
    languages::set_publish_mode(&state.ws, &game_id, &network, &mode).map_err(err)
}
