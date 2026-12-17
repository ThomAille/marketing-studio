//! Commandes de l'interface pour publier un post soi-même : télécharger sa vidéo, dire qu'elle est
//! publiée sur un réseau, noter le morceau à ajouter sur le réseau.

use chrono::{DateTime, Utc};
use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::journal::Logger;
use crate::engine::music::{self, Pick};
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

/// « C'est publié » pour une vidéo publiée à la main sur un réseau ; l'adresse du post est facultative.
#[tauri::command]
pub fn mark_published(state: State<'_, AppState>, game_id: String, post_id: String, network: String, url: Option<String>) -> CmdResult<()> {
    unlinked::mark_published(&state.ws, &game_id, &post_id, &network, url.as_deref()).map_err(err)?;
    let shown = url.as_deref().map(str::trim).filter(|u| !u.is_empty()).map(|u| format!(" — {u}")).unwrap_or_default();
    Logger::new(&state.ws).info(format!("{network} : {game_id}/{post_id} publié à la main{shown}"));
    Ok(())
}

/// « Publié moi-même » sur X (fiche du post) : X ne partira plus par Chrome ; l'adresse du post est facultative.
#[tauri::command]
pub fn mark_x_published(state: State<'_, AppState>, key: String, url: Option<String>) -> CmdResult<()> {
    crate::engine::due::mark_x_by_hand(&state.ws, &key, url.as_deref()).map_err(err)?;
    let shown = url.as_deref().map(str::trim).filter(|u| !u.is_empty()).map(|u| format!(" — {u}")).unwrap_or_default();
    Logger::new(&state.ws).info(format!("X : {key} publié à la main{shown}"));
    Ok(())
}

/// Le morceau à ajouter dans Instagram ou TikTok en publiant ce contenu (brouillon ou vidéo), écrit à la main ;
/// sans titre ni artiste, il est retiré. `screen` : l'écran d'une story (1 pour le premier). Renvoie le morceau gardé.
#[tauri::command]
pub fn music_pick_save(
    state: State<'_, AppState>,
    game_id: String,
    content_id: String,
    title: Option<String>,
    artist: Option<String>,
    screen: Option<u32>,
) -> CmdResult<Option<Pick>> {
    let key = music::pick_key(&state.ws, &game_id, &content_id, screen).map_err(err)?;
    let clean = |v: Option<String>| v.map(|v| v.trim().chars().take(120).collect::<String>()).filter(|v| !v.is_empty());
    let pick = match (clean(title), clean(artist)) {
        (Some(title), Some(artist)) => Some(Pick { title, artist, url: None, why: None, country: String::new(), by: Some("toi".into()) }),
        (None, None) => None,
        _ => return Err("Il faut le titre et l'artiste".into()),
    };
    music::set_pick(&state.ws, &key, pick.clone()).map_err(err)?;
    Ok(pick)
}

/// « Relever les chiffres X » (Échos) : Iris lit dans le navigateur les chiffres des posts X du projet
/// publiés depuis plus de 24 h (un passage payant, seulement sur demande).
#[tauri::command]
pub async fn read_x_stats(state: State<'_, AppState>, game_id: String) -> CmdResult<crate::engine::xstats::Outcome> {
    let mut log = Logger::new(&state.ws);
    crate::engine::pipeline::run_x_stats(&state.ws, &game_id, &mut log).await.map_err(err)
}
