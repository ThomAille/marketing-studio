//! Commandes de Réglages › Passer en ligne : relier le compte Iris by Nakiros, voir ce qui partirait, copier les projets.

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::config;
use crate::engine::online::{self, bundle, client, job};

#[tauri::command]
pub fn online_status(state: State<'_, AppState>) -> online::Status {
    online::status(&state.ws)
}

/// Demande un code au site et ouvre sa page /relier dans le navigateur.
#[tauri::command]
pub async fn online_link(app: AppHandle, state: State<'_, AppState>) -> CmdResult<online::Status> {
    let ws = state.ws.clone();
    let linking = online::start_link(&ws).await.map_err(err)?;
    app.opener().open_url(&linking.url, None::<&str>).map_err(|e| e.to_string())?;
    Ok(online::status(&ws))
}

#[tauri::command]
pub fn online_link_cancel(state: State<'_, AppState>) -> online::Status {
    online::cancel_link();
    online::status(&state.ws)
}

#[tauri::command]
pub async fn online_unlink(state: State<'_, AppState>) -> CmdResult<online::Status> {
    let ws = state.ws.clone();
    online::unlink(&ws).await.map_err(err)?;
    Ok(online::status(&ws))
}

/// Un projet de ce Mac, vu depuis la page : ce qui partirait, ce qui resterait, et s'il est déjà en ligne.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    id: String,
    name: String,
    color: String,
    visuals: usize,
    clips: usize,
    fonts: usize,
    contents: usize,
    videos: usize,
    /// Celles qui ont une date à venir.
    scheduled: usize,
    stays: Vec<String>,
    online: bool,
    error: Option<String>,
    /// Ses vidéos, pour choisir celles à reprendre : (id, titre).
    films: Vec<(String, String)>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    account: client::Me,
    projects: Vec<Candidate>,
}

/// Le compte en ligne et les projets de ce Mac, prêts à choisir.
#[tauri::command]
pub async fn online_overview(state: State<'_, AppState>) -> CmdResult<Overview> {
    let ws = state.ws.clone();
    let (account, key) = online::linked(&ws).ok_or("Relie d’abord ton compte Iris by Nakiros.")?;
    let me = match client::me(&account.url, &key).await {
        Ok(me) => me,
        Err(e) => {
            // La clé ne vaut plus (expirée, ou « Délier » ailleurs) : la page repasse au bouton « Relier ».
            if client::refused(&e).is_some_and(|r| r.status == 401) {
                let _ = online::forget(&ws);
            }
            return Err(err(e));
        }
    };
    let local = ws.clone();
    let projects = tauri::async_runtime::spawn_blocking(move || {
        let ids = config::load_studio(&local).map(|s| s.games).unwrap_or_default();
        ids.into_iter()
            .map(|id| match bundle::read(&local, &id) {
                Ok(p) => Candidate {
                    visuals: p.media.iter().filter(|m| !m.clip).count(),
                    clips: p.media.iter().filter(|m| m.clip).count(),
                    fonts: p.fonts.len(),
                    contents: p.contents.len(),
                    videos: p.films.len(),
                    scheduled: p.films.iter().filter(|f| f.state == "ready" && f.slot_at.is_some()).count(),
                    stays: p.stays,
                    films: p.films.iter().map(|f| (f.id.clone(), f.title.clone())).collect(),
                    online: false,
                    error: None,
                    id: p.id,
                    name: p.name,
                    color: p.color,
                },
                Err(e) => Candidate { name: id.clone(), id, color: "#888888".into(), visuals: 0, clips: 0, fonts: 0, contents: 0, videos: 0, scheduled: 0, stays: Vec::new(), online: false, error: Some(format!("{e:#}")), films: Vec::new() },
            })
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|e| e.to_string())?
    .into_iter()
    .map(|c| Candidate { online: me.projects.iter().any(|p| p.id == c.id), ..c })
    .collect();
    Ok(Overview { account: me, projects })
}

#[tauri::command]
pub fn online_copy(state: State<'_, AppState>, projects: Vec<job::Wanted>) -> CmdResult<online::Status> {
    job::start(&state.ws, projects).map_err(err)?;
    Ok(online::status(&state.ws))
}

/// Referme le bilan de la dernière copie.
#[tauri::command]
pub fn online_copy_close(state: State<'_, AppState>) -> online::Status {
    job::clear();
    online::status(&state.ws)
}
