//! Commandes de la voix off : les voix créées dans l'app (description libre, essais, voix gardée),
//! celle de chaque langue d'un projet, l'essai d'une voix, les phrases d'une vidéo de l'Atelier.
//! Les voix sont dites par VoxCPM2, installé depuis Réglages › Modèles IA.

use serde::Serialize;
use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::atelier::{self, Detail};
use crate::engine::config;
use crate::engine::models::{self, ModelId};
use crate::engine::voice::designer::{self, Saved, Take};
use crate::engine::voice::settings::{self, LangVoice};
use crate::engine::voice::{self, VoiceDef};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    /// VoxCPM2 est installé.
    pub ready: bool,
    pub model: &'static str,
    pub licence: &'static str,
    pub voices: Vec<Saved>,
}

/// Les voix de l'app, et si le modèle est là pour les faire parler.
#[tauri::command]
pub fn voice_library(state: State<'_, AppState>) -> Library {
    let spec = ModelId::Voice.spec();
    Library { ready: models::installed(ModelId::Voice), model: spec.name, licence: spec.licence, voices: designer::list(&state.ws) }
}

#[tauri::command]
pub fn voice_settings(state: State<'_, AppState>, game_id: String) -> CmdResult<Vec<LangVoice>> {
    settings::list(&state.ws, &game_id).map_err(err)
}

/// Choisit la voix d'une langue du projet (None : plus de voix off).
#[tauri::command]
pub fn voice_set(state: State<'_, AppState>, game_id: String, lang: String, voice: Option<VoiceDef>) -> CmdResult<Vec<LangVoice>> {
    if let Some(v) = &voice {
        designer::reference(&state.ws, &v.id).map_err(err)?;
    }
    settings::save(&state.ws, &game_id, &lang, voice.as_ref()).map_err(err)?;
    settings::list(&state.ws, &game_id).map_err(err)
}

/// Fait dire une phrase de présentation du projet ; renvoie le chemin du fichier à écouter.
#[tauri::command]
pub async fn voice_sample(state: State<'_, AppState>, game_id: String, lang: String, voice: VoiceDef) -> CmdResult<String> {
    let game = config::load_locale(&state.ws, &game_id, &lang).map_err(err)?;
    voice::sample(&state.ws, &game, &voice).await.map_err(err)
}

/// Un essai de voix décrite librement : le fichier à écouter.
#[tauri::command]
pub async fn voice_try(state: State<'_, AppState>, lang: String, description: String) -> CmdResult<Take> {
    designer::try_voice(&state.ws, &lang, &description).await.map_err(err)
}

/// Garde la voix d'un essai : elle restera la même d'une vidéo à l'autre.
#[tauri::command]
pub fn voice_keep(state: State<'_, AppState>, lang: String, name: String, description: String, take: Take) -> CmdResult<VoiceDef> {
    designer::keep(&state.ws, &lang, &name, &description, &take).map_err(err)
}

/// Supprime une voix qu'aucun projet n'a choisie.
#[tauri::command]
pub fn voice_remove(state: State<'_, AppState>, id: String) -> CmdResult<Library> {
    designer::remove(&state.ws, &id).map_err(err)?;
    Ok(voice_library(state))
}

/// Génère les phrases qui manquent à une vidéo de l'Atelier ; renvoie la vidéo à jour.
#[tauri::command]
pub async fn atelier_voice(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<Detail> {
    let game = config::load_game(&state.ws, &game_id).map_err(err)?;
    if !game.voice.as_ref().is_some_and(VoiceDef::usable) {
        return Err(err(anyhow::anyhow!("Choisis d'abord la voix du projet (Identité › Voix off)")));
    }
    let post = atelier::work_post(&state.ws, &game_id, &id).map_err(err)?;
    voice::prepare(&state.ws, &game, &post).await.map_err(err)?;
    atelier::detail(&state.ws, &game_id, &id).map_err(err)
}
