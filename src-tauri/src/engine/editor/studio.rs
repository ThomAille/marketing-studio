//! Les réglages du studio (studio.json) depuis l'app, champ par champ comme les projets.

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{read_value, write_value};
use crate::engine::config;
use crate::engine::workspace::Workspace;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioForm {
    pub studio: String,
    pub timezone: String,
    pub daily_run_time: String,
    pub schedule_ahead_days: i64,
    pub platforms: Vec<String>,
    pub generation_skills: Vec<String>,
    pub studio_profile: Option<String>,
    pub studio_pillars: Vec<String>,
    /// Mode de publication de YouTube et Instagram : "auto" ou "draft".
    #[serde(default)]
    pub publish_modes: std::collections::BTreeMap<String, String>,
    #[serde(default)]
    pub draft_session_time: String,
}

pub fn load_studio_form(ws: &Workspace) -> Result<StudioForm> {
    let s = config::load_studio(ws)?;
    let publish_modes = crate::engine::manual::DRAFTABLE.iter().map(|n| (n.to_string(), crate::engine::manual::mode(&s, n).to_string())).collect();
    Ok(StudioForm {
        studio: s.studio,
        timezone: s.timezone,
        daily_run_time: s.daily_run_time,
        schedule_ahead_days: s.schedule_ahead_days,
        platforms: s.platforms,
        generation_skills: s.generation_skills,
        studio_profile: s.studio_profile,
        studio_pillars: s.studio_pillars,
        publish_modes,
        draft_session_time: s.draft_session_time,
    })
}

pub fn save_studio_form(ws: &Workspace, form: &StudioForm) -> Result<()> {
    crate::engine::time::parse_tz(&form.timezone)?;
    config::time_ok(&form.daily_run_time)?;
    if !(1..=14).contains(&form.schedule_ahead_days) {
        bail!("Programmation à l'avance : de 1 à 14 jours");
    }
    let session = if form.draft_session_time.trim().is_empty() { "18:00" } else { form.draft_session_time.trim() };
    config::time_ok(session)?;
    for (network, mode) in &form.publish_modes {
        if !crate::engine::manual::DRAFTABLE.contains(&network.as_str()) || !(mode == "auto" || mode == "draft") {
            bail!("Mode de publication invalide : {network} = {mode}");
        }
    }
    let path = ws.config().join("studio.json");
    let mut s = read_value(&path)?;
    s["studio"] = json!(form.studio.trim());
    s["timezone"] = json!(form.timezone.trim());
    s["dailyRunTime"] = json!(form.daily_run_time.trim());
    s["scheduleAheadDays"] = json!(form.schedule_ahead_days);
    s["platforms"] = json!(form.platforms);
    s["generationSkills"] = json!(form.generation_skills);
    s["studioProfile"] = json!(form.studio_profile.as_deref().map(str::trim).filter(|p| !p.is_empty()));
    s["studioPillars"] = json!(form.studio_pillars);
    s["publishModes"] = json!(form.publish_modes);
    s["draftSessionTime"] = json!(session);
    write_value(&path, &s)
}
