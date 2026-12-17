//! Commandes de l'Atelier : créer un contenu, en changer le format, l'image d'un post texte, puis les
//! carrousels (et posts image) : créer, lire, retoucher, revenir à une version, exporter. La conversation de chaque carrousel passe par les
//! commandes du chat (contexte « <projet>/post/<id> »).

use tauri::{AppHandle, Manager, State};

use crate::commands::{err, AppState, CmdResult};
use crate::engine::carousel::{self, layouts, model::SlideDesign, Design, Detail};
use crate::engine::creation::{self, Created};
use crate::engine::{phone, twins};

/// « Créer un contenu » : la vidéo, le carrousel, l'image ou le post texte, qui reprend la conversation de création.
#[tauri::command]
pub fn content_create(
    state: State<'_, AppState>,
    game_id: String,
    kind: String,
    channel: Option<String>,
    title: Option<String>,
    idea: Option<String>,
) -> CmdResult<Created> {
    // La conversation de création ne change pas de place pendant que Claude y répond.
    if state.chat.status().context.as_deref() == Some(creation::context(&game_id).as_str()) {
        return Err("Attends la fin de la réponse d'Iris".into());
    }
    creation::create(&state.ws, &game_id, &kind, channel.as_deref(), title.as_deref(), idea.as_deref()).map_err(err)
}

/// Le carrousel tel que l'Atelier le montre ; ses polices et images deviennent lisibles par la page.
fn shown(app: &AppHandle, detail: Detail) -> Detail {
    let scope = app.asset_protocol_scope();
    for file in &detail.files {
        let _ = scope.allow_file(file);
    }
    detail
}

/// Nouveau carrousel vide (ou post image, `kind` = "image", ou story, `kind` = "story"), que Claude montera ; renvoie son id.
#[tauri::command]
pub fn carousel_create(state: State<'_, AppState>, game_id: String, channel: Option<String>, kind: Option<String>) -> CmdResult<String> {
    carousel::create(&state.ws, &game_id, channel.as_deref(), kind.as_deref().unwrap_or("carousel")).map_err(err)
}

/// `asset_base` : le préfixe des fichiers locaux dans la page (`convertFileSrc('')`).
#[tauri::command]
pub fn carousel_detail(app: AppHandle, state: State<'_, AppState>, game_id: String, id: String, asset_base: String) -> CmdResult<Detail> {
    carousel::detail(&state.ws, &game_id, &id, &asset_base).map(|d| shown(&app, d)).map_err(err)
}

/// Retouche faite dans l'Atelier (maquette, et la légende si elle est donnée) ; renvoie le carrousel à jour.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn carousel_save(
    app: AppHandle,
    state: State<'_, AppState>,
    game_id: String,
    id: String,
    design: Design,
    caption: Option<String>,
    label: Option<String>,
    asset_base: String,
) -> CmdResult<Detail> {
    carousel::save(&state.ws, &game_id, &id, &design, caption.as_deref(), label).map_err(err)?;
    carousel::detail(&state.ws, &game_id, &id, &asset_base).map(|d| shown(&app, d)).map_err(err)
}

#[tauri::command]
pub fn carousel_restore(app: AppHandle, state: State<'_, AppState>, game_id: String, id: String, n: u32, asset_base: String) -> CmdResult<Detail> {
    carousel::restore(&state.ws, &game_id, &id, n).map_err(err)?;
    carousel::detail(&state.ws, &game_id, &id, &asset_base).map(|d| shown(&app, d)).map_err(err)
}

/// Titre, réseau ou heure (locale du studio, vide = prochain créneau libre).
#[tauri::command]
pub fn carousel_settings(
    state: State<'_, AppState>,
    game_id: String,
    id: String,
    title: Option<String>,
    channel: Option<String>,
    slot: Option<String>,
) -> CmdResult<()> {
    carousel::settings(&state.ws, &game_id, &id, title.as_deref(), channel.as_deref(), slot.as_deref()).map_err(err)
}

/// Change le format d'un post (post texte, image, carrousel, story) : son texte, sa photo et sa conversation le suivent.
#[tauri::command]
pub fn post_format(state: State<'_, AppState>, game_id: String, id: String, format: String) -> CmdResult<()> {
    creation::convert::change_format(&state.ws, &game_id, &id, &format).map_err(err)
}

/// « Faire une story » à partir d'un contenu (`video:<unité>/<post>` ou un post) ; renvoie la story et sa conversation.
#[tauri::command]
pub fn story_from(state: State<'_, AppState>, game_id: String, source: String) -> CmdResult<creation::Created> {
    let id = creation::story::story_from(&state.ws, &game_id, &source).map_err(err)?;
    Ok(creation::Created { kind: "story".into(), context: carousel::context(&game_id, &id), id, moved: false })
}

/// L'image d'un post texte (un visuel de la médiathèque, ou `@medias/…`) ; `None` la retire.
#[tauri::command]
pub fn post_image(state: State<'_, AppState>, game_id: String, id: String, image: Option<String>) -> CmdResult<()> {
    creation::convert::set_image(&state.ws, &game_id, &id, image.as_deref()).map_err(err)
}

/// Le post part aussi sur `network` : un nouveau brouillon lié (même visuel, même heure) ; renvoie son id.
#[tauri::command]
pub fn post_add_network(state: State<'_, AppState>, game_id: String, id: String, network: String) -> CmdResult<String> {
    twins::add(&state.ws, &game_id, &id, &network).map_err(err)
}

/// Les images du post dans Photos maintenant (sinon, elles y vont le jour venu) ; renvoie où elles sont.
#[tauri::command]
pub async fn post_to_phone(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<String> {
    phone::send_now(&state.ws, &game_id, &id).await.map_err(err)
}

/// Une image PNG par diapositive (une vidéo pour une diapositive animée) dans ~/Downloads ; renvoie le dossier.
#[tauri::command]
pub async fn carousel_images(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<String> {
    carousel::images(&state.ws, &game_id, &id).await.map(|p| p.to_string_lossy().into_owned()).map_err(err)
}

/// Le carrousel en une seule vidéo MP4 dans ~/Downloads ; renvoie le fichier.
#[tauri::command]
pub async fn carousel_video(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<String> {
    carousel::video(&state.ws, &game_id, &id).await.map(|p| p.to_string_lossy().into_owned()).map_err(err)
}

/// Chaque mise en page (du projet, puis de départ) appliquée à la diapositive `index` de la maquette en cours.
#[tauri::command]
pub fn carousel_layout_previews(
    app: AppHandle,
    state: State<'_, AppState>,
    game_id: String,
    id: String,
    design: Design,
    index: usize,
    asset_base: String,
) -> CmdResult<Vec<layouts::Preview>> {
    let (list, files) = carousel::previews(&state.ws, &game_id, &id, &design, index, &asset_base).map_err(err)?;
    let scope = app.asset_protocol_scope();
    for file in &files {
        let _ = scope.allow_file(file);
    }
    Ok(list)
}

/// Les diapositives en mise en page fixe deviennent libres (toutes, ou celle de rang `index`) ; renvoie la maquette.
#[tauri::command]
pub fn carousel_make_free(state: State<'_, AppState>, game_id: String, id: String, design: Design, index: Option<usize>) -> CmdResult<Design> {
    carousel::make_free(&state.ws, &game_id, &id, &design, index).map_err(err)
}

fn project(state: &AppState, game_id: &str) -> CmdResult<()> {
    if !carousel::valid_id(game_id) {
        return Err("Projet inconnu".into());
    }
    crate::engine::config::load_game(&state.ws, game_id).map(|_| ()).map_err(err)
}

/// Un brouillon d'une diapositive pour composer une mise en page à la main, depuis la mise en page `from` ; renvoie son id.
#[tauri::command]
pub fn layouts_compose(state: State<'_, AppState>, game_id: String, from: String) -> CmdResult<String> {
    project(&state, &game_id)?;
    carousel::layout_draft(&state.ws, &game_id, &from).map_err(err)
}

/// Enregistre une diapositive libre comme mise en page du projet ; renvoie son id.
#[tauri::command]
pub fn layouts_save_slide(state: State<'_, AppState>, game_id: String, name: String, slide: SlideDesign) -> CmdResult<String> {
    project(&state, &game_id)?;
    layouts::save_slide(&state.ws, &game_id, &name, &slide).map_err(err)
}

#[tauri::command]
pub fn layouts_rename(state: State<'_, AppState>, game_id: String, id: String, name: String) -> CmdResult<()> {
    project(&state, &game_id)?;
    layouts::rename(&state.ws, &game_id, &id, &name).map_err(err)
}

#[tauri::command]
pub fn layouts_remove(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    project(&state, &game_id)?;
    layouts::remove(&state.ws, &game_id, &id).map_err(err)
}

/// Ce que Claude peut faire : « libre » (composer dans la charte) ou « strict » (s'en tenir aux mises en page du projet).
#[tauri::command]
pub fn layouts_freedom(state: State<'_, AppState>, game_id: String, freedom: String) -> CmdResult<()> {
    project(&state, &game_id)?;
    layouts::set_freedom(&state.ws, &game_id, &freedom).map_err(err)
}
