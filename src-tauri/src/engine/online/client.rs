//! Les appels à la version en ligne (apps/api/src/desk.ts d'Iris by Nakiros) : le lien, puis l'import avec la clé.

use anyhow::{Context, Result};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;

/// Un refus du site, avec son message tel qu'il l'écrit. 401 : la clé ne vaut plus ; 402 : une limite de l'offre ;
/// 409 : le projet est déjà en ligne ; 413 : un fichier trop lourd.
#[derive(Debug)]
pub struct Refused {
    pub status: u16,
    pub message: String,
}

impl std::fmt::Display for Refused {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for Refused {}

/// Le refus derrière une erreur, s'il y en a un.
pub fn refused(e: &anyhow::Error) -> Option<&Refused> {
    e.downcast_ref::<Refused>()
}

fn http(timeout: u64) -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout))
        .connect_timeout(Duration::from_secs(15))
        .user_agent(concat!("marketing-studio/", env!("CARGO_PKG_VERSION")))
        .build()?)
}

#[derive(Deserialize)]
struct ErrorBody {
    error: Option<String>,
}

async fn read<T: DeserializeOwned>(res: reqwest::Response) -> Result<T> {
    let status = res.status();
    if !status.is_success() {
        let body: Option<ErrorBody> = res.json().await.ok();
        let message = body.and_then(|b| b.error).unwrap_or_else(|| format!("Iris by Nakiros a répondu {status}"));
        return Err(Refused { status: status.as_u16(), message }.into());
    }
    res.json().await.context("Réponse illisible d’Iris by Nakiros")
}

fn unreachable(e: reqwest::Error) -> anyhow::Error {
    anyhow::anyhow!("Iris by Nakiros ne répond pas ({}) : vérifie la connexion à Internet.", if e.is_timeout() { "délai dépassé" } else { "pas de réponse" })
}

async fn post<T: DeserializeOwned>(url: String, key: Option<&str>, body: &impl Serialize, timeout: u64) -> Result<T> {
    let mut req = http(timeout)?.post(url).json(body);
    if let Some(k) = key {
        req = req.bearer_auth(k);
    }
    read(req.send().await.map_err(unreachable)?).await
}

// --- le lien ---------------------------------------------------------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Started {
    pub code: String,
    pub device: String,
    pub url: String,
    pub every: u64,
    pub expires_in: u64,
}

pub async fn start(base: &str, app: &str) -> Result<Started> {
    post(format!("{base}/api/desk/start"), None, &serde_json::json!({ "app": app }), 20).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Polled {
    pub status: String,
    pub key: Option<String>,
    pub expires_at: Option<i64>,
    pub name: Option<String>,
    pub email: Option<String>,
}

pub async fn poll(base: &str, device: &str) -> Result<Polled> {
    post(format!("{base}/api/desk/poll"), None, &serde_json::json!({ "device": device }), 20).await
}

pub async fn revoke(base: &str, key: &str) -> Result<()> {
    post::<serde_json::Value>(format!("{base}/api/desk/revoke"), Some(key), &serde_json::json!({}), 20).await.map(|_| ())
}

// --- avec la clé -----------------------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub id: String,
    pub name: String,
    pub projects: u32,
    /// None : sans limite.
    pub photos: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Used {
    pub projects: u32,
    pub photos: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineProject {
    pub id: String,
    pub name: String,
}

/// Le compte en ligne : son offre, ce qu'il garde déjà, ses projets.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Me {
    pub email: String,
    pub plan: Plan,
    pub used: Used,
    pub projects: Vec<OnlineProject>,
}

pub async fn me(base: &str, key: &str) -> Result<Me> {
    let res = http(20)?.get(format!("{base}/api/desk/me")).bearer_auth(key).send().await.map_err(unreachable)?;
    read(res).await
}

/// La place pour ce projet et ses `media` visuels ; un refus (402, 409) dit pourquoi.
pub async fn check(base: &str, key: &str, slug: &str, media: usize, replace: bool) -> Result<()> {
    post::<serde_json::Value>(format!("{base}/api/desk/check"), Some(key), &serde_json::json!({ "slug": slug, "media": media, "replace": replace }), 20).await.map(|_| ())
}

/// Ce qui accompagne un fichier envoyé : sa vignette, ses dimensions, sa couleur moyenne.
#[derive(Default, Clone, Copy)]
pub struct Extra<'a> {
    pub thumb: Option<&'a Path>,
    pub size: Option<(u32, u32)>,
    pub average: Option<&'a str>,
}

#[derive(Deserialize)]
struct Uploaded {
    path: String,
}

/// Envoie un fichier ; rend son chemin en ligne (`upload:<id>`), que l'import du projet reprend.
pub async fn upload(base: &str, key: &str, file: &Path, mime: &str, extra: Extra<'_>) -> Result<String> {
    use reqwest::multipart::{Form, Part};
    let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "fichier".into());
    let bytes = tokio::fs::read(file).await.with_context(|| format!("Lecture de {}", file.display()))?;
    let mut form = Form::new().part("file", Part::bytes(bytes).file_name(name).mime_str(mime)?);
    if let Some(t) = extra.thumb {
        form = form.part("thumb", Part::bytes(tokio::fs::read(t).await?).file_name("vignette.jpg").mime_str("image/jpeg")?);
    }
    if let Some((w, h)) = extra.size {
        form = form.text("width", w.to_string()).text("height", h.to_string());
    }
    if let Some(a) = extra.average {
        form = form.text("average", a.to_string());
    }
    // Un clip pèse jusqu'à 95 Mo : de quoi l'envoyer sur une connexion lente.
    let res = http(900)?.post(format!("{base}/api/desk/upload")).bearer_auth(key).multipart(form).send().await.map_err(unreachable)?;
    Ok(read::<Uploaded>(res).await?.path)
}

pub async fn import_project(base: &str, key: &str, bundle: &serde_json::Value) -> Result<serde_json::Value> {
    post(format!("{base}/api/desk/import_project"), Some(key), bundle, 300).await
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Skipped {
    pub id: String,
    pub reason: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct ContentsResult {
    pub added: Vec<String>,
    /// Les vidéos reprises (une version de plus en ligne).
    pub updated: Vec<String>,
    pub skipped: Vec<Skipped>,
    /// Ce qu'une vidéo arrivée n'a pas retrouvé en ligne.
    pub notes: Vec<Note>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Note {
    pub id: String,
    pub lost: Vec<String>,
}

pub async fn import_contents(base: &str, key: &str, game_id: &str, contents: &[bundle::DeskDraft]) -> Result<ContentsResult> {
    post(format!("{base}/api/desk/import_contents"), Some(key), &serde_json::json!({ "gameId": game_id, "contents": contents }), 300).await
}

/// `again` : celles qui sont déjà en ligne y redeviennent celles de ce Mac (« Reprendre des vidéos »).
pub async fn import_films(base: &str, key: &str, game_id: &str, films: &[films::DeskFilm], again: bool) -> Result<ContentsResult> {
    post(format!("{base}/api/desk/import_films"), Some(key), &serde_json::json!({ "gameId": game_id, "films": films, "again": again }), 300).await
}

use super::{bundle, films};
