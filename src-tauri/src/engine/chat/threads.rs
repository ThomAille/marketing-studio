//! Plusieurs conversations par projet (et pour « Tout le studio »). La première garde son nom
//! historique, l'id du projet (data/chat/<projet>.json) ; les suivantes s'appellent
//! « <projet>#<id> » et vivent dans data/chat/conversations/<projet>/<id>.json.

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;

use super::super::carousel::valid_id;
use super::super::workspace::Workspace;
use super::{load_store, store_file, Author, ChatStore, Item};

const SEP: char = '#';
/// Longueur d'un titre de conversation dans le menu.
const TITLE_CHARS: usize = 60;

/// « projet#id » → (projet, id).
pub fn split(context: &str) -> Option<(&str, &str)> {
    let (project, id) = context.split_once(SEP)?;
    (valid_id(project) && valid_id(id)).then_some((project, id))
}

fn dir(ws: &Workspace, project: &str) -> PathBuf {
    ws.data().join("chat").join("conversations").join(project)
}

pub fn file(ws: &Workspace, project: &str, id: &str) -> PathBuf {
    dir(ws, project).join(format!("{id}.json"))
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub context: String,
    pub title: String,
    pub updated: Option<DateTime<Utc>>,
}

/// Titre et date d'une conversation commencée ; rien pour une conversation vide.
fn summary(context: String, store: &ChatStore) -> Option<Conversation> {
    if store.items.is_empty() {
        return None;
    }
    let mut title = None;
    let mut updated = None;
    for item in &store.items {
        if let Item::Text { author, text, at, skill, .. } = item {
            updated = Some(*at);
            if title.is_none() && *author == Author::Human {
                let line = text.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or_default();
                title = Some(match (line, skill) {
                    ("", Some(skill)) => format!("Méthode {skill}"),
                    ("", None) => "Fichiers joints".to_string(),
                    _ if line.chars().count() > TITLE_CHARS => format!("{}…", line.chars().take(TITLE_CHARS - 1).collect::<String>().trim_end()),
                    _ => line.to_string(),
                });
            }
        }
    }
    Some(Conversation { context, title: title.unwrap_or_else(|| "Conversation".into()), updated })
}

/// Les conversations commencées d'un projet, la plus récente d'abord.
pub fn list(ws: &Workspace, project: &str) -> Vec<Conversation> {
    let mut contexts = vec![project.to_string()];
    let mut ids: Vec<String> = fs::read_dir(dir(ws, project))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".json")).filter(|id| valid_id(id)).map(String::from))
        .collect();
    ids.sort();
    contexts.extend(ids.into_iter().map(|id| format!("{project}{SEP}{id}")));
    let mut out: Vec<Conversation> = contexts.into_iter().filter_map(|c| summary(c.clone(), &load_store(ws, &c))).collect();
    out.sort_by(|a, b| b.updated.cmp(&a.updated));
    out
}

/// Le nom d'une nouvelle conversation du projet ; son fichier naît avec le premier message.
pub fn new_context(project: &str) -> Result<String> {
    if !valid_id(project) {
        bail!("Projet invalide : {project}");
    }
    Ok(format!("{project}{SEP}{}", Utc::now().format("%Y%m%d-%H%M%S%3f")))
}

/// Supprime une conversation de l'assistant (pas celle d'un contenu, qui suit son contenu).
pub fn delete(ws: &Workspace, context: &str) -> Result<()> {
    if context.contains('/') {
        bail!("Cette conversation appartient à un contenu");
    }
    let path = store_file(ws, context);
    if path.exists() {
        fs::remove_file(path)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::chat::{check_context, project_of, save_store};

    fn workspace(name: &str) -> Workspace {
        let root = std::env::temp_dir().join(format!("tm-threads-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("config/games/qatlr")).unwrap();
        let example = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../config/studio.example.json");
        let mut studio: serde_json::Value = serde_json::from_str(&fs::read_to_string(example).unwrap()).unwrap();
        studio["games"] = serde_json::json!(["qatlr"]);
        fs::write(root.join("config/studio.json"), studio.to_string()).unwrap();
        Workspace::at(&root).unwrap()
    }

    fn said(text: &str, at: &str) -> Item {
        Item::Text { author: Author::Human, text: text.into(), at: at.parse().unwrap(), skill: None, files: vec![] }
    }

    #[test]
    fn a_thread_belongs_to_its_project() {
        let ws = workspace("names");
        let ctx = new_context("qatlr").unwrap();
        assert_eq!(project_of(&ctx), "qatlr");
        assert_eq!(split(&ctx).map(|(p, _)| p), Some("qatlr"));
        assert!(store_file(&ws, &ctx).starts_with(ws.data().join("chat/conversations/qatlr")));
        check_context(&ws, &ctx).unwrap();
        check_context(&ws, &new_context("studio").unwrap()).unwrap();
        assert!(check_context(&ws, "inconnu#20261207").is_err());
        assert_eq!(split("qatlr#../x"), None);
        assert_eq!(split("qatlr/video"), None);
        assert_eq!(project_of("qatlr/video"), "qatlr");
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn every_started_conversation_is_listed_most_recent_first() {
        let ws = workspace("list");
        // La conversation d'avant (data/chat/qatlr.json), une plus récente, une vide.
        let old = ChatStore { items: vec![said("Soupe de lentilles vertes et curry", "2026-12-07T19:36:00Z")], ..Default::default() };
        save_store(&ws, "qatlr", &old).unwrap();
        let long = "Construis la section « Positionnement » de Qui a tué le Roi ? avec la méthode OpenClaudia icp-builder.";
        let recent = ChatStore { items: vec![said(&format!("\n{long}\nDétails"), "2026-12-07T20:10:00Z")], ..Default::default() };
        save_store(&ws, "qatlr#20261207-201000000", &recent).unwrap();
        save_store(&ws, "qatlr#20261207-202000000", &ChatStore::default()).unwrap();
        save_store(&ws, "studio#20261207-203000000", &recent).unwrap();

        let list = list(&ws, "qatlr");
        assert_eq!(list.iter().map(|c| c.context.as_str()).collect::<Vec<_>>(), ["qatlr#20261207-201000000", "qatlr"]);
        assert!(list[0].title.starts_with("Construis la section"));
        assert!(list[0].title.ends_with('…') && list[0].title.chars().count() <= TITLE_CHARS);
        assert_eq!(list[1].title, "Soupe de lentilles vertes et curry");

        delete(&ws, "qatlr").unwrap();
        assert_eq!(super::list(&ws, "qatlr").len(), 1);
        assert!(delete(&ws, "qatlr/une-video").is_err());
        let _ = fs::remove_dir_all(&ws.root);
    }
}
