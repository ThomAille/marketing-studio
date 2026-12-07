//! Réglages › Claude : le mode, le modèle et la réflexion des conversations qui n'ont rien choisi
//! pour elles-mêmes. Ils vivent dans config/studio.json (claudeMode, claudeModel, claudeEffort).

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::fs;

use super::super::config;
use super::super::workspace::Workspace;
use super::{valid_choice, ChatStore, Mode};

/// Les choix par défaut de Claude (Réglages › Claude), pour les conversations qui n'ont rien choisi.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Defaults {
    pub mode: Mode,
    pub model: Option<String>,
    pub effort: Option<String>,
}

pub fn defaults(ws: &Workspace) -> Result<Defaults> {
    let s = config::load_studio(ws)?;
    Ok(Defaults { mode: s.claude_mode.unwrap_or_default(), model: s.claude_model, effort: s.claude_effort })
}

pub fn save_defaults(ws: &Workspace, d: &Defaults) -> Result<()> {
    if !valid_choice(&d.model, false) || !valid_choice(&d.effort, true) {
        bail!("Modèle ou réflexion invalide");
    }
    let path = ws.config().join("studio.json");
    let mut s: serde_json::Value = serde_json::from_str(&fs::read_to_string(&path)?)?;
    s["claudeMode"] = serde_json::to_value(d.mode)?;
    s["claudeModel"] = serde_json::json!(d.model);
    s["claudeEffort"] = serde_json::json!(d.effort);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&s)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

/// La conversation telle que l'app l'affiche : ce qu'elle n'a pas choisi vient des réglages.
pub fn with_defaults(ws: &Workspace, mut store: ChatStore) -> ChatStore {
    if let Ok(s) = config::load_studio(ws) {
        store.mode = store.mode.or(s.claude_mode);
        store.model = store.model.or(s.claude_model);
        store.effort = store.effort.or(s.claude_effort);
    }
    store
}
