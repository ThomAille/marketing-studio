//! Les modèles de contenu (engine::blueprint) : la galerie de la page Identité, un contenu qui prend un modèle,
//! et l'édition d'un modèle (un brouillon caché, retouché dans l'éditeur de carrousel).

use tauri::{AppHandle, Manager, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::blueprint::{self, view, Saved};
use crate::engine::carousel::{self, Design, Detail};
use crate::engine::{config, drafts};

fn project(state: &AppState, game_id: &str) -> CmdResult<()> {
    if !carousel::valid_id(game_id) {
        return Err("Projet inconnu".into());
    }
    config::load_game(&state.ws, game_id).map(|_| ()).map_err(err)
}

fn allow(app: &AppHandle, files: &[std::path::PathBuf]) {
    let scope = app.asset_protocol_scope();
    for file in files {
        let _ = scope.allow_file(file);
    }
}

/// La galerie des modèles du projet, chaque type de diapositive dessiné avec ses textes d'exemple.
#[tauri::command]
pub fn blueprints(app: AppHandle, state: State<'_, AppState>, game_id: String, asset_base: String) -> CmdResult<view::Gallery> {
    project(&state, &game_id)?;
    let g = view::gallery(&state.ws, &game_id, &asset_base).map_err(err)?;
    allow(&app, &g.files);
    Ok(g)
}

/// Un nouveau contenu dans ce modèle ; renvoie l'id du brouillon.
#[tauri::command]
pub fn blueprint_use(state: State<'_, AppState>, game_id: String, model: String, channel: Option<String>) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::create_content(&state.ws, &game_id, &model, channel.as_deref()).map_err(err)
}

/// Le contenu `id` prend le modèle `model` ; renvoie le contenu à jour.
#[tauri::command]
pub fn blueprint_apply(app: AppHandle, state: State<'_, AppState>, game_id: String, id: String, model: String, asset_base: String) -> CmdResult<Detail> {
    project(&state, &game_id)?;
    blueprint::apply_to(&state.ws, &game_id, &id, &model).map_err(err)?;
    let d = carousel::detail(&state.ws, &game_id, &id, &asset_base).map_err(err)?;
    allow(&app, &d.files);
    Ok(d)
}

/// Le contenu dans chaque modèle de son format, pour choisir.
#[tauri::command]
pub fn blueprint_trials(app: AppHandle, state: State<'_, AppState>, game_id: String, id: String, design: Design, asset_base: String) -> CmdResult<Vec<view::Trial>> {
    project(&state, &game_id)?;
    let draft = drafts::one(&state.ws, &game_id, &id).map_err(err)?;
    let (list, files) = view::trials(&state.ws, &game_id, &design, &draft.format, &draft.channel, &asset_base).map_err(err)?;
    allow(&app, &files);
    Ok(list)
}

/// Un modèle fait du contenu `id` (ou, avec `into`, ce modèle mis à jour) ; le contenu le suit ensuite. Renvoie son id.
#[tauri::command]
pub fn blueprint_from_content(state: State<'_, AppState>, game_id: String, id: String, name: String, when: Option<String>, into: Option<String>) -> CmdResult<String> {
    project(&state, &game_id)?;
    let draft = drafts::one(&state.ws, &game_id, &id).map_err(err)?;
    let (design, _) = carousel::load(&state.ws, &game_id, &id).map_err(err)?;
    blueprint::from_design(&state.ws, &game_id, &name, &draft.format, &design, when.as_deref().unwrap_or(""), into.as_deref(), Some(&id)).map_err(err)
}

/// Un nouveau modèle (copie de `from`, ou de celui de départ de son format), ouvert dans l'éditeur ; renvoie l'id
/// de son brouillon d'édition.
#[tauri::command]
pub fn blueprint_new(state: State<'_, AppState>, game_id: String, format: String, name: String, from: Option<String>) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::create_model(&state.ws, &game_id, &format, &name, from.as_deref()).map_err(err)
}

/// Ouvre un modèle dans l'éditeur ; renvoie l'id de son brouillon d'édition.
#[tauri::command]
pub fn blueprint_edit(state: State<'_, AppState>, game_id: String, model: String) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::edit_draft(&state.ws, &game_id, &model).map_err(err)
}

/// Enregistre le brouillon d'édition dans son modèle ; `drafts` : les brouillons qui le suivent en profitent aussi.
#[tauri::command]
pub fn blueprint_save(state: State<'_, AppState>, game_id: String, draft_id: String, drafts: bool) -> CmdResult<Saved> {
    project(&state, &game_id)?;
    blueprint::save_draft(&state.ws, &game_id, &draft_id, drafts).map_err(err)
}

/// Ferme l'édition d'un modèle (son brouillon disparaît).
#[tauri::command]
pub fn blueprint_close(state: State<'_, AppState>, game_id: String, draft_id: String) -> CmdResult<()> {
    project(&state, &game_id)?;
    blueprint::close_draft(&state.ws, &game_id, &draft_id).map_err(err)
}

/// Le nom, l'usage (« quand s'en servir ») et le pilier d'un modèle.
#[tauri::command]
pub fn blueprint_settings(state: State<'_, AppState>, game_id: String, model: String, settings: blueprint::Settings) -> CmdResult<()> {
    project(&state, &game_id)?;
    blueprint::settings(&state.ws, &game_id, &model, &settings).map_err(err)
}

/// Retire un modèle du projet (un modèle de départ qu'il remplaçait revient).
#[tauri::command]
pub fn blueprint_remove(state: State<'_, AppState>, game_id: String, model: String) -> CmdResult<()> {
    project(&state, &game_id)?;
    blueprint::remove(&state.ws, &game_id, &model).map_err(err)
}

/// Une copie du modèle ; renvoie son id.
#[tauri::command]
pub fn blueprint_duplicate(state: State<'_, AppState>, game_id: String, model: String, name: Option<String>) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::duplicate(&state.ws, &game_id, &model, name.as_deref().unwrap_or("")).map_err(err)
}

/// La diapositive `index` du contenu entre dans son modèle : la mise en page de son type `part`, ou un nouveau type `name`.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn blueprint_take_slide(state: State<'_, AppState>, game_id: String, id: String, index: usize, part: Option<String>, name: Option<String>, drafts: bool) -> CmdResult<Saved> {
    project(&state, &game_id)?;
    blueprint::take_slide(&state.ws, &game_id, &id, index, part.as_deref(), name.as_deref().unwrap_or(""), drafts).map_err(err)
}

/// Enregistre le brouillon d'édition dans une copie du modèle (l'original ne change pas) ; renvoie ce qui a été fait.
#[tauri::command]
pub fn blueprint_save_as(state: State<'_, AppState>, game_id: String, draft_id: String, name: String) -> CmdResult<Saved> {
    project(&state, &game_id)?;
    blueprint::save_draft_as(&state.ws, &game_id, &draft_id, &name).map_err(err)
}

/// Une mise en page ou un style vidéo hors modèle (« layout:<id> », « style:<id> ») devient un modèle ; renvoie son id.
#[tauri::command]
pub fn blueprint_adopt(state: State<'_, AppState>, game_id: String, model: String) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::adopt(&state.ws, &game_id, &model).map_err(err)
}

/// Ouvre un modèle de vidéo dans l'Atelier ; renvoie l'id de sa vidéo d'exemple.
#[tauri::command]
pub fn blueprint_edit_video(state: State<'_, AppState>, game_id: String, model: String) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::edit_video(&state.ws, &game_id, &model).map_err(err)
}

/// Enregistre le modèle de vidéo retouché dans sa vidéo d'exemple (qui s'efface) ; renvoie l'id du modèle.
#[tauri::command]
pub fn blueprint_save_video(state: State<'_, AppState>, game_id: String, draft_id: String, settings: blueprint::Settings) -> CmdResult<String> {
    project(&state, &game_id)?;
    blueprint::save_video(&state.ws, &game_id, &draft_id, &settings).map_err(err)
}

/// Ferme un modèle de vidéo sans l'enregistrer (sa vidéo d'exemple s'efface).
#[tauri::command]
pub fn blueprint_close_video(state: State<'_, AppState>, game_id: String, draft_id: String) -> CmdResult<()> {
    project(&state, &game_id)?;
    blueprint::close_video(&state.ws, &game_id, &draft_id).map_err(err)
}

/// La mise en page et le montage d'une vidéo de l'Atelier dans un modèle : un nouveau (`name`), ou `into` mis à jour.
#[tauri::command]
pub fn blueprint_from_video(state: State<'_, AppState>, game_id: String, id: String, name: String, into: Option<String>) -> CmdResult<blueprint::Blueprint> {
    project(&state, &game_id)?;
    blueprint::from_video(&state.ws, &game_id, &id, &name, into.as_deref()).map_err(err)
}
