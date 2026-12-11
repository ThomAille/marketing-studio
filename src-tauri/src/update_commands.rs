//! Commandes de la nouvelle version de l'app (pastille de la barre du haut, Réglages › Installation) :
//! la détecter, la préparer en fond, et redémarrer l'app dessus.

use tauri::{AppHandle, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::journal::Logger;
use crate::engine::pipeline;
use crate::engine::update::{self, apply, UpdateStatus};

/// Où en est l'app par rapport à la dernière version publiée ; `force` relit GitHub tout de suite
/// (et réessaie une préparation manquée). L'app installée télécharge et prépare seule la nouvelle version.
#[tauri::command]
pub async fn update_status(state: State<'_, AppState>, force: Option<bool>) -> CmdResult<UpdateStatus> {
    let ws = state.ws.clone();
    let force = force.unwrap_or(false);
    let status = update::check(&ws, force).await;
    let Some((release, app)) = update::to_prepare(&status, force) else {
        return Ok(status);
    };
    let bg = ws.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = apply::prepare(&bg, &release, &app).await {
            Logger::new(&bg).error(format!("Mise à jour {} : {e:#}", release.version));
        }
    });
    Ok(UpdateStatus { auto: update::Auto { state: "downloading", pct: Some(0), reason: None }, ..status })
}

/// « Plus tard » : plus de pastille pour cette version.
#[tauri::command]
pub fn update_dismiss(state: State<'_, AppState>, version: String) -> CmdResult<UpdateStatus> {
    update::dismiss(&state.ws, &version).map_err(err)
}

/// Installe la version prête et rouvre l'app dessus.
#[tauri::command]
pub fn update_restart(app: AppHandle, state: State<'_, AppState>) -> CmdResult<String> {
    if state.chat.is_busy() {
        return Err("Claude répond encore : redémarre quand il a fini".into());
    }
    if pipeline::run_in_progress(&state.ws) {
        return Err("Un passage est en cours : redémarre quand il est fini".into());
    }
    let version = apply::install(&state.ws).map_err(err)?.ok_or("Aucune mise à jour prête")?;
    let bundle = apply::bundle().ok_or("Paquet de l'app introuvable")?;
    apply::relaunch(&bundle).map_err(err)?;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        app.exit(0);
    });
    Ok(version)
}
