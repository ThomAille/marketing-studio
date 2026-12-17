use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::sync::Mutex;

use super::moment::{self, When};
use super::workspace::Workspace;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    /// Envoyé (YouTube, TikTok, Instagram, LinkedIn, X) avec une date de publication.
    Scheduled,
    Published,
    Failed,
    /// Retiré de la file par l'utilisateur.
    Skipped,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformResult {
    pub success: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// Où en est un réseau publié par l'app (YouTube, TikTok, Instagram, LinkedIn, X).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DirectState {
    /// TikTok : le brouillon partira le jour prévu. Instagram, X : publiés à l'heure prévue.
    Waiting,
    /// Instagram, X : publication en cours. Un passage interrompu ici ne relance pas l'envoi.
    Sending,
    /// YouTube : vidéo envoyée, privée jusqu'à l'heure prévue.
    Scheduled,
    /// Brouillon prêt, à publier depuis l'app du réseau : TikTok (boîte de réception), YouTube
    /// (vidéo privée sans date), Instagram (vidéo dans Photos).
    Draft,
    Published,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Direct {
    pub state: DirectState,
    /// Compte connecté qui publie (celui du jeu ou du studio).
    pub account: String,
    /// Identifiant de la vidéo YouTube, publish_id TikTok, média Instagram.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// Mode brouillon : l'utilisateur termine et publie lui-même depuis l'app du réseau.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub manual: bool,
    /// Compte pas connecté (Instagram), ou projet publié à la main : l'utilisateur publie lui-même sur le
    /// réseau, l'app n'appelle jamais son API pour ce post (unlinked.rs). `Scheduled` : il l'a programmé
    /// lui-même dans l'app du réseau.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unlinked: bool,
}

impl Direct {
    pub fn new(state: DirectState, account: &str, id: Option<String>) -> Self {
        Self { state, account: account.to_string(), id, url: None, message: None, manual: false, unlinked: false }
    }

    pub fn manual(mut self, manual: bool) -> Self {
        self.manual = manual;
        self
    }

    pub fn unlinked(mut self, unlinked: bool) -> Self {
        self.unlinked = unlinked;
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderInfo {
    /// Chemins relatifs au dossier data/
    pub video: String,
    pub poster: String,
    pub hash: String,
    pub at: DateTime<Utc>,
    /// La couverture du Reel, si la vidéo en a une (video_style.rs).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostState {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<Status>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slot: Option<DateTime<Utc>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub platforms: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub results: BTreeMap<String, PlatformResult>,
    /// Réseaux publiés par leur API (ou à la main) et leur avancement.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub direct: BTreeMap<String, Direct>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub render: Option<RenderInfo>,
    /// Projet où l'utilisateur valide chaque post : l'empreinte de la vidéo qu'il a validée (approval.rs).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub approved: Option<String>,
    /// Le moment choisi pour cette vidéo (moment.rs) : une date précise, ou en stock. Absent : le prochain créneau
    /// libre, à son tour. Il est noté sur la langue principale et vaut pour toutes.
    #[serde(default, deserialize_with = "moment::lenient", skip_serializing_if = "Option::is_none")]
    pub when: Option<When>,
    /// Où la vidéo est allée sur le téléphone, envoyée depuis le stock (stock.rs).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phone: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSummary {
    pub started_at: DateTime<Utc>,
    pub finished_at: DateTime<Utc>,
    pub lines: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    #[serde(default)]
    pub posts: BTreeMap<String, PostState>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_run: Option<RunSummary>,
    /// Jour de la dernière notification des brouillons à publier.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draft_session: Option<chrono::NaiveDate>,
}

pub fn key(game_id: &str, post_id: &str) -> String {
    format!("{game_id}/{post_id}")
}

static LOCK: Mutex<()> = Mutex::new(());

pub fn load(ws: &Workspace) -> Result<State> {
    let path = ws.state_file();
    if !path.exists() {
        return Ok(State::default());
    }
    let text = fs::read_to_string(&path)?;
    serde_json::from_str(&text).with_context(|| format!("État illisible : {}", path.display()))
}

fn save(ws: &Workspace, state: &State) -> Result<()> {
    let path = ws.state_file();
    fs::create_dir_all(ws.data())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(state)? + "\n")?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// Relit l'état, applique la modification et l'écrit, sans entrelacement dans ce processus.
pub fn update<R>(ws: &Workspace, f: impl FnOnce(&mut State) -> R) -> Result<R> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut state = load(ws)?;
    let out = f(&mut state);
    save(ws, &state)?;
    Ok(out)
}

pub fn update_post(ws: &Workspace, key: &str, f: impl FnOnce(&mut PostState)) -> Result<()> {
    update(ws, |s| {
        let entry = s.posts.entry(key.to_string()).or_default();
        f(entry);
        entry.updated_at = Some(Utc::now());
    })
}
