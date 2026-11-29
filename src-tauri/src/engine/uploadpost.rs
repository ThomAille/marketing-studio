//! Client Upload-Post (https://docs.upload-post.com) : comptes connectés, programmation
//! d'une vidéo sur plusieurs réseaux, suivi et annulation.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, SecondsFormat, Utc};
use reqwest::multipart::{Form, Part};
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;

use super::captions::Captions;
use super::state::PlatformResult;

const BASE: &str = "https://api.upload-post.com/api";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub platform: String,
    pub connected: bool,
    pub reauth_required: bool,
    pub handle: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub username: String,
    pub display_name: Option<String>,
    pub accounts: Vec<Account>,
}

pub struct VideoRequest {
    pub profile: String,
    pub platforms: Vec<String>,
    pub video: PathBuf,
    pub captions: Captions,
    pub scheduled: DateTime<Utc>,
    pub external_id: String,
    pub idempotency_key: String,
    pub facebook_page_id: Option<String>,
}

#[derive(Debug, Clone)]
pub struct JobStatus {
    /// pending, queued, processing, in_progress, completed, failed, not_found…
    pub status: String,
    pub results: Vec<(String, PlatformResult)>,
}

pub struct Client {
    http: reqwest::Client,
    key: String,
}

fn message_of(v: &Value) -> String {
    for k in ["message", "error", "detail"] {
        if let Some(s) = v.get(k).and_then(|m| m.as_str()) {
            return s.to_string();
        }
    }
    let raw = v.to_string();
    raw.chars().take(300).collect()
}

fn platform_result(v: &Value) -> PlatformResult {
    let url = ["url", "post_url", "platform_post_url", "permalink", "link"]
        .iter()
        .find_map(|k| v.get(*k).and_then(|u| u.as_str()))
        .map(String::from);
    PlatformResult {
        success: v.get("success").and_then(|s| s.as_bool()).unwrap_or(false)
            || v.get("status").and_then(|s| s.as_str()) == Some("completed"),
        url,
        message: v
            .get("message")
            .or_else(|| v.get("error"))
            .and_then(|m| m.as_str())
            .map(String::from),
    }
}

impl Client {
    pub fn new(key: String) -> Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(900))
            .user_agent("tool-marketing/0.1")
            .build()?;
        Ok(Self { http, key })
    }

    fn auth(&self) -> String {
        format!("Apikey {}", self.key)
    }

    async fn parse(resp: reqwest::Response) -> Result<Value> {
        let status = resp.status();
        let text = resp.text().await?;
        let value = serde_json::from_str::<Value>(&text).unwrap_or(Value::String(text));
        if status.as_u16() == 401 {
            bail!("Upload-Post refuse la clé API (401) : vérifie-la dans les réglages");
        }
        if !status.is_success() {
            bail!("Upload-Post HTTP {} : {}", status.as_u16(), message_of(&value));
        }
        Ok(value)
    }

    /// Comptes du profil Upload-Post (un profil = un jeu ou le studio).
    pub async fn accounts(&self, profile: &str) -> Result<Vec<Account>> {
        let resp = self
            .http
            .get(format!("{BASE}/uploadposts/users"))
            .header("Authorization", self.auth())
            .send()
            .await
            .context("Connexion à Upload-Post")?;
        let v = Self::parse(resp).await?;
        let profiles = v["profiles"].as_array().cloned().unwrap_or_default();
        let found = profiles.iter().find(|p| p["username"].as_str() == Some(profile));
        let Some(p) = found else {
            let names: Vec<&str> = profiles.iter().filter_map(|p| p["username"].as_str()).collect();
            bail!(
                "Profil Upload-Post « {profile} » introuvable (profils existants : {})",
                if names.is_empty() { "aucun".to_string() } else { names.join(", ") }
            );
        };
        let mut out = Vec::new();
        if let Some(map) = p["social_accounts"].as_object() {
            for (platform, val) in map {
                let reauth = val.get("reauth_required").and_then(|r| r.as_bool()).unwrap_or(false);
                let handle = ["handle", "username", "display_name"]
                    .iter()
                    .find_map(|k| val.get(*k).and_then(|h| h.as_str()))
                    .map(String::from);
                out.push(Account {
                    platform: platform.clone(),
                    connected: val.is_object() && !reauth,
                    reauth_required: reauth,
                    handle,
                });
            }
        }
        Ok(out)
    }

    /// Envoie la vidéo et la programme. Renvoie l'identifiant de la tâche (job_id).
    pub async fn schedule_video(&self, req: &VideoRequest) -> Result<String> {
        let bytes = tokio::fs::read(&req.video)
            .await
            .with_context(|| format!("Lecture de {}", req.video.display()))?;
        let part = Part::bytes(bytes).file_name("video.mp4").mime_str("video/mp4")?;
        let c = &req.captions;
        let mut form = Form::new().text("user", req.profile.clone()).part("video", part);
        for p in &req.platforms {
            form = form.text("platform[]", p.clone());
        }
        let has = |p: &str| req.platforms.iter().any(|x| x == p);
        form = form
            .text("title", c.youtube_title.clone())
            .text("scheduled_date", req.scheduled.to_rfc3339_opts(SecondsFormat::Secs, true))
            .text("external_id", req.external_id.clone());
        if has("tiktok") {
            form = form.text("tiktok_title", c.tiktok.clone());
        }
        if has("instagram") {
            form = form.text("instagram_title", c.instagram.clone()).text("media_type", "REELS");
        }
        if has("youtube") {
            form = form
                .text("youtube_title", c.youtube_title.clone())
                .text("youtube_description", c.youtube_description.clone())
                .text("privacyStatus", "public")
                .text("selfDeclaredMadeForKids", "false");
        }
        if has("x") {
            form = form.text("x_title", c.x.clone());
        }
        if has("facebook") {
            form = form
                .text("facebook_title", c.facebook_title.clone())
                .text("facebook_description", c.facebook.clone())
                .text("facebook_media_type", "REELS");
            if let Some(page) = &req.facebook_page_id {
                form = form.text("facebook_page_id", page.clone());
            }
        }
        let resp = self
            .http
            .post(format!("{BASE}/upload"))
            .header("Authorization", self.auth())
            .header("Idempotency-Key", req.idempotency_key.clone())
            .multipart(form)
            .send()
            .await
            .context("Envoi de la vidéo à Upload-Post")?;
        let v = Self::parse(resp).await?;
        if v.get("success").and_then(|s| s.as_bool()) == Some(false) {
            bail!("Upload-Post a refusé la programmation : {}", message_of(&v));
        }
        v.get("job_id")
            .and_then(|j| j.as_str())
            .map(String::from)
            .ok_or_else(|| anyhow!("Réponse d'Upload-Post sans job_id : {}", message_of(&v)))
    }

    /// Tous les profils du compte Upload-Post, avec leurs réseaux.
    pub async fn profiles(&self) -> Result<Vec<Profile>> {
        let resp = self
            .http
            .get(format!("{BASE}/uploadposts/users"))
            .header("Authorization", self.auth())
            .send()
            .await
            .context("Connexion à Upload-Post")?;
        let v = Self::parse(resp).await?;
        let mut out = Vec::new();
        for p in v["profiles"].as_array().into_iter().flatten() {
            let Some(username) = p["username"].as_str() else { continue };
            out.push(Profile {
                username: username.to_string(),
                display_name: p["display_name"].as_str().map(String::from),
                accounts: Self::accounts_of(p),
            });
        }
        Ok(out)
    }

    fn accounts_of(p: &Value) -> Vec<Account> {
        let mut out = Vec::new();
        if let Some(map) = p["social_accounts"].as_object() {
            for (platform, val) in map {
                let reauth = val.get("reauth_required").and_then(|r| r.as_bool()).unwrap_or(false);
                let handle = ["handle", "username", "display_name"]
                    .iter()
                    .find_map(|k| val.get(*k).and_then(|h| h.as_str()))
                    .map(String::from);
                out.push(Account { platform: platform.clone(), connected: val.is_object() && !reauth, reauth_required: reauth, handle });
            }
        }
        out
    }

    /// Crée un profil (lettres, chiffres, _ @ - ; l'identifiant ne change plus ensuite).
    pub async fn create_profile(&self, username: &str, display_name: &str) -> Result<()> {
        let resp = self
            .http
            .post(format!("{BASE}/uploadposts/users"))
            .header("Authorization", self.auth())
            .json(&serde_json::json!({ "username": username, "display_name": display_name }))
            .send()
            .await?;
        if resp.status().as_u16() == 409 {
            bail!("Le profil « {username} » existe déjà chez Upload-Post");
        }
        Self::parse(resp).await.map(|_| ())
    }

    /// Lien (valable 48 h) vers la page Upload-Post où l'on connecte ses réseaux à ce profil.
    pub async fn connect_url(&self, username: &str, platforms: &[String]) -> Result<String> {
        let mut body = serde_json::json!({
            "username": username,
            "language": "fr",
            "preserve_settings": true,
            "connect_title": "Marketing Studio",
            "connect_description": "Connecte les réseaux où l'app publiera tes vidéos.",
        });
        if !platforms.is_empty() {
            body["platforms"] = serde_json::json!(platforms);
        }
        let resp = self
            .http
            .post(format!("{BASE}/uploadposts/users/generate-jwt"))
            .header("Authorization", self.auth())
            .json(&body)
            .send()
            .await?;
        let v = Self::parse(resp).await?;
        v["access_url"]
            .as_str()
            .map(String::from)
            .ok_or_else(|| anyhow!("Réponse d'Upload-Post sans lien de connexion : {}", message_of(&v)))
    }

    /// Statistiques des réseaux d'un profil (GET /api/analytics/{profil}?platforms=…), telles que renvoyées.
    pub async fn analytics(&self, profile: &str, platforms: &[String]) -> Result<Value> {
        let resp = self
            .http
            .get(format!("{BASE}/analytics/{profile}"))
            .query(&[("platforms", platforms.join(","))])
            .header("Authorization", self.auth())
            .send()
            .await
            .context("Statistiques Upload-Post")?;
        Self::parse(resp).await
    }

    pub async fn status(&self, job_id: &str) -> Result<JobStatus> {
        let resp = self
            .http
            .get(format!("{BASE}/uploadposts/status"))
            .query(&[("job_id", job_id)])
            .header("Authorization", self.auth())
            .send()
            .await?;
        if resp.status().as_u16() == 404 {
            return Ok(JobStatus { status: "not_found".into(), results: Vec::new() });
        }
        let v = Self::parse(resp).await?;
        let status = v["status"].as_str().unwrap_or("unknown").to_string();
        let mut results = Vec::new();
        match &v["results"] {
            Value::Array(items) => {
                for item in items {
                    if let Some(platform) = item["platform"].as_str() {
                        results.push((platform.to_string(), platform_result(item)));
                    }
                }
            }
            Value::Object(map) => {
                for (platform, item) in map {
                    results.push((platform.clone(), platform_result(item)));
                }
            }
            _ => {}
        }
        Ok(JobStatus { status, results })
    }

    pub async fn cancel(&self, job_id: &str) -> Result<()> {
        let resp = self
            .http
            .delete(format!("{BASE}/uploadposts/schedule/{job_id}"))
            .header("Authorization", self.auth())
            .send()
            .await?;
        if resp.status().as_u16() == 404 {
            return Ok(());
        }
        Self::parse(resp).await.map(|_| ())
    }
}
