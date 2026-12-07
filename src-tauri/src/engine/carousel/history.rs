//! Les versions successives d'un carrousel (data/carousels/<projet>/<id>.json) : chaque retouche
//! de l'Atelier, chaque réponse de Claude, chaque image dessinée par Codex.

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::super::workspace::Workspace;
use super::model::Design;

const MAX_VERSIONS: usize = 80;
/// Les retouches à la souris qui se suivent de près ne font qu'une version.
const MERGE_SECONDS: i64 = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub n: u32,
    pub at: DateTime<Utc>,
    /// « toi », « claude » ou « codex ».
    pub by: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub design: Design,
    #[serde(default)]
    pub caption: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub n: u32,
    pub at: DateTime<Utc>,
    pub by: String,
    pub label: Option<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Meta {
    #[serde(default)]
    versions: Vec<Version>,
}

fn file(ws: &Workspace, project: &str, id: &str) -> PathBuf {
    ws.data().join("carousels").join(project).join(format!("{id}.json"))
}

fn load(ws: &Workspace, project: &str, id: &str) -> Meta {
    fs::read_to_string(file(ws, project, id)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save(ws: &Workspace, project: &str, id: &str, meta: &Meta) -> Result<()> {
    let path = file(ws, project, id);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string(meta)?)?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// Garde cette version si elle diffère de la dernière ; `false` sinon.
pub fn push(ws: &Workspace, project: &str, id: &str, by: &str, label: Option<String>, design: &Design, caption: &str) -> Result<bool> {
    let mut meta = load(ws, project, id);
    let now = Utc::now();
    if let Some(last) = meta.versions.last_mut() {
        if last.design == *design && last.caption == caption {
            return Ok(false);
        }
        if by == "toi" && last.by == "toi" && label.is_none() && last.label.is_none() && now - last.at < Duration::seconds(MERGE_SECONDS) {
            last.design = design.clone();
            last.caption = caption.to_string();
            last.at = now;
            save(ws, project, id, &meta)?;
            return Ok(true);
        }
    }
    let n = meta.versions.last().map_or(1, |v| v.n + 1);
    meta.versions.push(Version { n, at: now, by: by.into(), label, design: design.clone(), caption: caption.to_string() });
    if meta.versions.len() > MAX_VERSIONS {
        let extra = meta.versions.len() - MAX_VERSIONS;
        meta.versions.drain(..extra);
    }
    save(ws, project, id, &meta)?;
    Ok(true)
}

pub fn list(ws: &Workspace, project: &str, id: &str) -> Vec<Info> {
    load(ws, project, id).versions.into_iter().map(|v| Info { n: v.n, at: v.at, by: v.by, label: v.label }).collect()
}

pub fn get(ws: &Workspace, project: &str, id: &str, n: u32) -> Option<Version> {
    load(ws, project, id).versions.into_iter().find(|v| v.n == n)
}

pub fn last(ws: &Workspace, project: &str, id: &str) -> Option<Version> {
    load(ws, project, id).versions.pop()
}

/// Le carrousel quitte l'Atelier : ses versions partent avec lui à la corbeille.
pub fn remove(ws: &Workspace, project: &str, id: &str) {
    let path = file(ws, project, id);
    if path.is_file() {
        let trash = ws.data().join("trash");
        let _ = fs::create_dir_all(&trash);
        let _ = fs::rename(&path, trash.join(format!("{project}-{id}.versions.json")));
    }
}
