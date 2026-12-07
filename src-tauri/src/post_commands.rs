//! Commandes de l'interface pour publier un post soi-même : télécharger sa vidéo, dire qu'un
//! Reel Instagram (compte pas connecté) est publié.

use chrono::{DateTime, Utc};
use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::journal::Logger;
use crate::engine::{config, time, unlinked};

/// Copie la vidéo rendue du post dans ~/Downloads ; renvoie le chemin du fichier.
/// `slot` : l'heure affichée par l'interface, pour un post pas encore programmé.
#[tauri::command]
pub fn download_video(state: State<'_, AppState>, game_id: String, post_id: String, slot: Option<String>) -> CmdResult<String> {
    let studio = config::load_studio(&state.ws).map_err(err)?;
    let tz = time::parse_tz(&studio.timezone).map_err(err)?;
    let shown = slot.as_deref().and_then(|s| DateTime::parse_from_rfc3339(s).ok()).map(|t| t.with_timezone(&Utc));
    let path = unlinked::download(&state.ws, tz, &game_id, &post_id, shown).map_err(err)?;
    Ok(path.to_string_lossy().into_owned())
}

/// « C'est publié » pour un Reel Instagram publié à la main ; l'adresse du Reel est facultative.
#[tauri::command]
pub fn mark_instagram_published(state: State<'_, AppState>, game_id: String, post_id: String, url: Option<String>) -> CmdResult<()> {
    unlinked::mark_published(&state.ws, &game_id, &post_id, url.as_deref()).map_err(err)?;
    let shown = url.as_deref().map(str::trim).filter(|u| !u.is_empty()).map(|u| format!(" — {u}")).unwrap_or_default();
    Logger::new(&state.ws).info(format!("Instagram : {game_id}/{post_id} publié à la main{shown}"));
    Ok(())
}
