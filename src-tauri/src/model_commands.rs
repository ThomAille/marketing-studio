//! Commandes de l'installation (outils du Mac, moteur vidéo, modèles d'IA : écran de bienvenue et
//! Réglages › Installation) et de la musique d'un projet (Identité › Musique), composée par ACE-Step.

use serde::Serialize;
use tauri::State;

use crate::commands::{err, AppState, CmdResult};
use crate::engine::models::{self, setup, ModelId, Overview};
use crate::engine::soundtrack::{self, Style, Track};
use crate::engine::{bins, install, skills};

/// Les modèles, leur fiche, leur installation en cours, la place libre et la mémoire du Mac.
#[tauri::command]
pub fn models_status() -> Overview {
    models::overview()
}

/// Lance l'installation d'un modèle, en fond ; `models_status` suit sa progression.
#[tauri::command]
pub fn models_install(state: State<'_, AppState>, id: ModelId) -> CmdResult<Overview> {
    setup::start(id, state.ws.root.clone()).map_err(err)?;
    Ok(models::overview())
}

#[tauri::command]
pub fn models_uninstall(id: ModelId) -> CmdResult<Overview> {
    setup::uninstall(id).map_err(err)?;
    Ok(models::overview())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMusic {
    /// ACE-Step est installé.
    pub ready: bool,
    pub style: Style,
    pub tracks: Vec<Track>,
    /// Morceaux déposés dans data/music/, pris quand le projet n'a pas les siens.
    pub shared: usize,
}

fn project_music(state: &AppState, game_id: &str) -> ProjectMusic {
    ProjectMusic {
        ready: models::installed(ModelId::Music),
        style: soundtrack::style(&state.ws, game_id),
        tracks: soundtrack::tracks(&state.ws, game_id),
        shared: crate::engine::assets::music_files(&state.ws).len(),
    }
}

#[tauri::command]
pub fn music_project(state: State<'_, AppState>, game_id: String) -> ProjectMusic {
    project_music(&state, &game_id)
}

#[tauri::command]
pub fn music_style_save(state: State<'_, AppState>, game_id: String, style: Style) -> CmdResult<ProjectMusic> {
    soundtrack::save_style(&state.ws, &game_id, &style).map_err(err)?;
    Ok(project_music(&state, &game_id))
}

/// Compose un morceau dans le style du projet (quelques minutes).
#[tauri::command]
pub async fn music_compose(state: State<'_, AppState>, game_id: String) -> CmdResult<ProjectMusic> {
    soundtrack::compose(&state.ws, &game_id).await.map_err(err)?;
    Ok(project_music(&state, &game_id))
}

#[tauri::command]
pub fn music_remove(state: State<'_, AppState>, game_id: String, file: String) -> CmdResult<ProjectMusic> {
    soundtrack::remove(&state.ws, &game_id, &file).map_err(err)?;
    Ok(project_music(&state, &game_id))
}

/// Ce dont l'app a besoin sur ce Mac, pour l'écran de bienvenue et Réglages › Installation.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupStatus {
    /// App installée depuis le .dmg (sinon : le dépôt, en développement).
    pub standalone: bool,
    pub claude: Option<String>,
    pub node: Option<String>,
    pub codex: Option<String>,
    pub engine: install::EngineStatus,
    pub methods: skills::MethodsStatus,
}

fn setup_of(state: &AppState) -> SetupStatus {
    let path = |p: Option<std::path::PathBuf>| p.map(|p| p.to_string_lossy().into_owned());
    SetupStatus {
        standalone: install::STANDALONE,
        claude: path(bins::claude()),
        node: path(bins::node()),
        codex: path(bins::codex()),
        engine: install::engine_status(&state.ws),
        methods: skills::status(&state.ws),
    }
}

#[tauri::command]
pub fn setup_status(state: State<'_, AppState>) -> SetupStatus {
    setup_of(&state)
}

/// (Re)lance l'installation du moteur vidéo, en fond.
#[tauri::command]
pub fn setup_install_engine(app: tauri::AppHandle, state: State<'_, AppState>) -> SetupStatus {
    let ws = state.ws.clone();
    tauri::async_runtime::spawn(async move {
        let mut log = crate::commands::logger(&app, &ws);
        if let Err(e) = install::ensure_video_engine(&ws, &mut log).await {
            log.error(format!("Moteur vidéo : {e:#}"));
        }
    });
    let mut status = setup_of(&state);
    if status.engine.state != "ready" && status.node.is_some() {
        status.engine.state = "installing";
        status.engine.error = None;
    }
    status
}
