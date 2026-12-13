//! Réglages › Claude : le mode, le modèle et la réflexion des conversations qui n'ont rien choisi
//! pour elles-mêmes. Ils vivent dans config/studio.json (claudeMode, claudeModel, claudeEffort).

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::fs;

use super::super::config::{self, Studio};
use super::super::workspace::Workspace;
use super::{valid_choice, ChatStore, Mode};

/// Le modèle quand ni la conversation ni Réglages › Claude n'en choisissent. Sans lui, Claude Code prend celui du
/// compte (souvent Opus) : Sonnet fait presque aussi bien sur le travail de l'app pour deux fois moins cher
/// (test du 13 décembre 2026 sur un carrousel, un post, un positionnement et un audit).
pub const DEFAULT_MODEL: &str = "sonnet";

/// Le modèle de Réglages › Claude, ou celui par défaut.
pub fn studio_model(s: &Studio) -> &str {
    s.claude_model.as_deref().unwrap_or(DEFAULT_MODEL)
}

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
    Ok(Defaults { mode: s.claude_mode.unwrap_or_default(), model: Some(studio_model(&s).to_string()), effort: s.claude_effort })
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
        store.model = store.model.or_else(|| Some(studio_model(&s).to_string()));
        store.effort = store.effort.or(s.claude_effort);
    }
    store
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::manual::tests::studio;

    #[test]
    fn sonnet_unless_the_settings_choose_another() {
        let mut s = studio(&[]);
        assert_eq!(studio_model(&s), "sonnet");
        s.claude_model = Some("opus".into());
        assert_eq!(studio_model(&s), "opus");
    }
}
