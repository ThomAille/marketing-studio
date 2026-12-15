//! La vidéo d'exemple d'un modèle de vidéo : un brouillon caché, dans le montage et le style du modèle, que
//! l'Atelier ouvre comme une autre vidéo pour retoucher le modèle (engine/blueprint/video.rs). Il n'apparaît pas
//! dans les contenus, ne part jamais au calendrier, et s'efface quand on ferme le modèle.

use anyhow::{bail, Result};
use chrono::Utc;
use serde_json::Value;
use std::fs;

use super::super::workspace::Workspace;
use super::{all_ids, check, check_project, context, load_meta, meta_dir, meta_file, push_version, save_meta, unique_id, valid_id, work_file, write_work, Meta};

/// Le modèle dont cette vidéo est l'exemple.
pub fn model_of(ws: &Workspace, project: &str, id: &str) -> Option<String> {
    load_meta(ws, project, id).ok()?.model
}

/// La vidéo d'exemple déjà ouverte pour ce modèle (ses retouches pas encore enregistrées), s'il y en a une.
pub fn draft_of_model(ws: &Workspace, project: &str, model: &str) -> Option<String> {
    fs::read_dir(meta_dir(ws, project)).into_iter().flatten().flatten().find_map(|entry| {
        let path = entry.path();
        let id = path.file_stem()?.to_str()?.to_string();
        (valid_id(&id) && model_of(ws, project, &id).as_deref() == Some(model)).then_some(id)
    })
}

/// Une vidéo d'exemple pour le modèle `model` ; renvoie son id.
pub fn create_for_model(ws: &Workspace, project: &str, model: &str, post: Value) -> Result<String> {
    check_project(ws, project)?;
    let base: String = format!("modele-{model}").chars().take(70).collect();
    let id = unique_id(&all_ids(ws, project), base.trim_end_matches('-'));
    let now = Utc::now();
    let mut meta = Meta { created_at: Some(now), updated_at: Some(now), model: Some(model.into()), ..Meta::default() };
    write_work(ws, project, &id, &post)?;
    push_version(&mut meta, "toi", Some("Exemple du modèle".into()), post);
    save_meta(ws, project, &id, &meta)?;
    Ok(id)
}

/// Efface la vidéo d'exemple d'un modèle, et sa conversation (sans corbeille : ce n'était qu'un exemple).
pub fn discard_model_draft(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    check(ws, project, id)?;
    if model_of(ws, project, id).is_none() {
        bail!("Ce n'est pas la vidéo d'exemple d'un modèle : {id}");
    }
    let chat = super::super::chat::store_file(ws, &context(project, id));
    for path in [work_file(ws, project, id), meta_file(ws, project, id), chat] {
        if path.exists() {
            fs::remove_file(&path)?;
        }
    }
    Ok(())
}
