//! Commandes de la voix off : les voix de VoiceStudio, celle de chaque langue d'un projet, l'essai
//! d'une voix, la création d'une voix d'après une description (mots d'OmniVoice, ou description libre
//! puis copie de l'essai gardé), les phrases d'une vidéo de l'Atelier.

use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::atelier::{self, Detail};
use crate::engine::config;
use crate::engine::voice::designer::{self, Take};
use crate::engine::voice::settings::{self, LangVoice};
use crate::engine::voice::studio::{self, Catalog, Status};
use crate::engine::voice::{self, VoiceDef};

#[tauri::command]
pub async fn voice_status() -> Status {
    studio::status().await
}

/// Les voix utilisables dans une langue ; `start` ouvre VoiceStudio s'il est fermé.
#[tauri::command]
pub async fn voice_catalog(state: State<'_, AppState>, lang: String, start: bool) -> CmdResult<Catalog> {
    if start {
        studio::ensure().await.map_err(err)?;
    }
    studio::catalog(&lang, &designer::made(&state.ws)).await.map_err(err)
}

#[tauri::command]
pub fn voice_settings(state: State<'_, AppState>, game_id: String) -> CmdResult<Vec<LangVoice>> {
    settings::list(&state.ws, &game_id).map_err(err)
}

/// Choisit la voix d'une langue du projet (None : plus de voix off).
#[tauri::command]
pub fn voice_set(state: State<'_, AppState>, game_id: String, lang: String, voice: Option<VoiceDef>) -> CmdResult<Vec<LangVoice>> {
    settings::save(&state.ws, &game_id, &lang, voice.as_ref()).map_err(err)?;
    settings::list(&state.ws, &game_id).map_err(err)
}

/// Fait dire une phrase d'essai ; renvoie le chemin du fichier à écouter.
#[tauri::command]
pub async fn voice_sample(state: State<'_, AppState>, game_id: String, lang: String, voice: VoiceDef) -> CmdResult<String> {
    let game = config::load_locale(&state.ws, &game_id, &lang).map_err(err)?;
    voice::sample(&state.ws, &game, &voice).await.map_err(err)
}

/// Crée une voix dans VoiceStudio d'après des mots de description (genre, âge, hauteur, style).
#[tauri::command]
pub async fn voice_design(lang: String, name: String, words: Vec<String>) -> CmdResult<VoiceDef> {
    studio::design(&name, &lang, &words).await.map_err(err)
}

/// Un essai de voix décrite librement (VoxCPM2) : le fichier à écouter.
#[tauri::command]
pub async fn voice_try(state: State<'_, AppState>, engine: String, lang: String, description: String) -> CmdResult<Take> {
    designer::try_voice(&state.ws, &engine, &lang, &description).await.map_err(err)
}

/// Garde la voix d'un essai : copiée dans VoiceStudio, elle restera la même d'une vidéo à l'autre.
#[tauri::command]
pub async fn voice_keep(state: State<'_, AppState>, engine: String, lang: String, name: String, description: String, take: Take) -> CmdResult<VoiceDef> {
    designer::keep(&state.ws, &engine, &lang, &name, &description, &take).await.map_err(err)
}

/// Génère les phrases qui manquent à une vidéo de l'Atelier ; renvoie la vidéo à jour.
#[tauri::command]
pub async fn atelier_voice(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<Detail> {
    let game = config::load_game(&state.ws, &game_id).map_err(err)?;
    if !game.voice.as_ref().is_some_and(VoiceDef::usable) {
        return Err(err(anyhow::anyhow!("Choisis d'abord la voix du projet (page Voix off)")));
    }
    let post = atelier::work_post(&state.ws, &game_id, &id).map_err(err)?;
    voice::prepare(&state.ws, &game, &post).await.map_err(err)?;
    atelier::detail(&state.ws, &game_id, &id).map_err(err)
}
