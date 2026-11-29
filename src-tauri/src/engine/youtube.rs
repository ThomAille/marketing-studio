//! YouTube Data API v3, sans intermédiaire : connexion d'une chaîne (OAuth Google, client
//! « application de bureau »), envoi d'un Short programmé (publishAt), suivi et suppression.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use reqwest::Url;
use serde_json::{json, Value};
use std::path::Path;

use super::config;
use super::connections::{self, Connection};
use super::oauth::{self, Loopback};
use super::workspace::Workspace;

const AUTH: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const API: &str = "https://www.googleapis.com/youtube/v3";
const UPLOAD: &str = "https://www.googleapis.com/upload/youtube/v3/videos";
/// Envoyer, programmer, relire et supprimer les vidéos de la chaîne.
const SCOPE: &str = "https://www.googleapis.com/auth/youtube";
/// Catégorie « Jeux vidéo ».
const GAMING: &str = "20";

pub fn video_url(id: &str) -> String {
    format!("https://www.youtube.com/shorts/{id}")
}

/// Ouvre la page de connexion Google dans le navigateur et enregistre la chaîne choisie.
pub async fn connect(ws: &Workspace, account: &str, open: impl Fn(&str) -> Result<()>) -> Result<Connection> {
    let (client_id, client_secret) = connections::app_credentials(ws, "youtube")
        .ok_or_else(|| anyhow!("Renseigne d'abord l'ID client Google dans les Réglages (Publication directe)"))?;
    let lb = Loopback::bind().await?;
    let redirect = format!("http://127.0.0.1:{}", lb.port);
    let state = oauth::random_hex(16)?;
    let url = Url::parse_with_params(
        AUTH,
        &[
            ("client_id", client_id.as_str()),
            ("redirect_uri", &redirect),
            ("response_type", "code"),
            ("scope", SCOPE),
            ("access_type", "offline"),
            ("prompt", "consent"),
            ("state", &state),
        ],
    )?;
    open(url.as_str())?;
    let code = oauth::code_from(&lb.wait().await?, &state)?;
    let http = oauth::http()?;
    let resp = http
        .post(TOKEN)
        .form(&[
            ("code", code.as_str()),
            ("client_id", &client_id),
            ("client_secret", &client_secret),
            ("redirect_uri", &redirect),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .context("Connexion à Google")?;
    let v = oauth::json_or_error(resp, "Google").await?;
    let refresh = v["refresh_token"]
        .as_str()
        .ok_or_else(|| anyhow!("Google n'a pas donné d'accès durable : recommence la connexion"))?;
    let access = v["access_token"].as_str().ok_or_else(|| anyhow!("Réponse de Google sans jeton d'accès"))?;
    let client = Client { http, access: access.to_string() };
    let conn = client.channel().await?;
    connections::save(ws, "youtube", account, refresh, conn.clone())?;
    Ok(conn)
}

pub struct Client {
    http: reqwest::Client,
    access: String,
}

/// Une vidéo à envoyer et l'heure où elle devient publique.
pub struct Upload<'a> {
    pub video: &'a Path,
    pub title: &'a str,
    pub description: &'a str,
    pub publish_at: DateTime<Utc>,
    pub language: &'a str,
}

#[derive(Debug, Clone)]
pub struct VideoState {
    /// uploaded, processed, failed, rejected, deleted
    pub upload: String,
    /// private, public, unlisted
    pub privacy: String,
    pub reason: Option<String>,
}

/// Métadonnées de l'envoi : privée jusqu'à `publishAt`, ou publique tout de suite si l'heure est passée.
pub fn metadata(u: &Upload, now: DateTime<Utc>) -> Value {
    let mut status = json!({ "selfDeclaredMadeForKids": false, "embeddable": true });
    if u.publish_at > now + Duration::minutes(15) {
        status["privacyStatus"] = json!("private");
        status["publishAt"] = json!(u.publish_at.to_rfc3339_opts(SecondsFormat::Secs, true));
    } else {
        status["privacyStatus"] = json!("public");
    }
    json!({
        "snippet": {
            "title": u.title,
            "description": u.description,
            "categoryId": GAMING,
            "defaultLanguage": u.language,
            "defaultAudioLanguage": u.language,
        },
        "status": status,
    })
}

impl Client {
    /// Client du compte, avec un accès frais (le jeton durable de Google ne change pas).
    pub async fn for_account(ws: &Workspace, account: &str) -> Result<Self> {
        let (client_id, client_secret) = connections::app_credentials(ws, "youtube")
            .ok_or_else(|| anyhow!("ID client Google absent des Réglages"))?;
        let refresh = config::secret(ws, &connections::token_var("youtube", account))
            .ok_or_else(|| anyhow!("Chaîne YouTube du compte « {account} » non connectée"))?;
        let http = oauth::http()?;
        let resp = http
            .post(TOKEN)
            .form(&[
                ("client_id", client_id.as_str()),
                ("client_secret", &client_secret),
                ("refresh_token", &refresh),
                ("grant_type", "refresh_token"),
            ])
            .send()
            .await
            .context("Connexion à Google")?;
        let status = resp.status();
        let v: Value = resp.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            if v["error"].as_str() == Some("invalid_grant") {
                bail!("La connexion YouTube du compte « {account} » a expiré : reconnecte la chaîne (projet › Réseaux)");
            }
            bail!("Google HTTP {} : {}", status.as_u16(), oauth::error_message(&v));
        }
        let access = v["access_token"].as_str().ok_or_else(|| anyhow!("Réponse de Google sans jeton d'accès"))?;
        Ok(Self { http, access: access.to_string() })
    }

    async fn channel(&self) -> Result<Connection> {
        let resp = self
            .http
            .get(format!("{API}/channels"))
            .query(&[("part", "snippet"), ("mine", "true")])
            .bearer_auth(&self.access)
            .send()
            .await
            .context("Lecture de la chaîne YouTube")?;
        let v = oauth::json_or_error(resp, "YouTube").await?;
        let Some(ch) = v["items"].as_array().and_then(|a| a.first()) else {
            bail!("Ce compte Google n'a pas de chaîne YouTube : crée-la sur youtube.com, puis recommence");
        };
        Ok(Connection {
            name: ch["snippet"]["title"].as_str().unwrap_or("Chaîne YouTube").to_string(),
            id: ch["id"].as_str().map(String::from),
            handle: ch["snippet"]["customUrl"].as_str().map(String::from),
            at: Utc::now(),
            refreshed: None,
        })
    }

    /// Envoie la vidéo (envoi « resumable » en une fois) et renvoie son identifiant YouTube.
    pub async fn upload(&self, u: &Upload<'_>) -> Result<String> {
        let bytes = tokio::fs::read(u.video).await.with_context(|| format!("Lecture de {}", u.video.display()))?;
        let resp = self
            .http
            .post(UPLOAD)
            .query(&[("uploadType", "resumable"), ("part", "snippet,status")])
            .bearer_auth(&self.access)
            .header("X-Upload-Content-Length", bytes.len().to_string())
            .header("X-Upload-Content-Type", "video/mp4")
            .json(&metadata(u, Utc::now()))
            .send()
            .await
            .context("Envoi à YouTube")?;
        if !resp.status().is_success() {
            return Err(oauth::json_or_error(resp, "YouTube").await.err().unwrap_or_else(|| anyhow!("YouTube a refusé l'envoi")));
        }
        let location = resp
            .headers()
            .get("location")
            .and_then(|l| l.to_str().ok())
            .map(String::from)
            .ok_or_else(|| anyhow!("YouTube n'a pas donné d'adresse d'envoi"))?;
        let resp = self
            .http
            .put(&location)
            .bearer_auth(&self.access)
            .header("Content-Type", "video/mp4")
            .body(bytes)
            .send()
            .await
            .context("Envoi de la vidéo à YouTube")?;
        let v = oauth::json_or_error(resp, "YouTube").await?;
        v["id"].as_str().map(String::from).ok_or_else(|| anyhow!("Réponse de YouTube sans identifiant de vidéo"))
    }

    /// État de la vidéo ; `None` si elle n'existe plus.
    pub async fn state(&self, id: &str) -> Result<Option<VideoState>> {
        let resp = self
            .http
            .get(format!("{API}/videos"))
            .query(&[("part", "status"), ("id", id)])
            .bearer_auth(&self.access)
            .send()
            .await
            .context("Statut YouTube")?;
        let v = oauth::json_or_error(resp, "YouTube").await?;
        let Some(item) = v["items"].as_array().and_then(|a| a.first()) else { return Ok(None) };
        let s = &item["status"];
        Ok(Some(VideoState {
            upload: s["uploadStatus"].as_str().unwrap_or("").to_string(),
            privacy: s["privacyStatus"].as_str().unwrap_or("").to_string(),
            reason: s["rejectionReason"].as_str().or_else(|| s["failureReason"].as_str()).map(String::from),
        }))
    }

    pub async fn delete(&self, id: &str) -> Result<()> {
        let resp = self
            .http
            .delete(format!("{API}/videos"))
            .query(&[("id", id)])
            .bearer_auth(&self.access)
            .send()
            .await
            .context("Suppression sur YouTube")?;
        if resp.status().as_u16() == 404 {
            return Ok(());
        }
        if !resp.status().is_success() {
            return Err(oauth::json_or_error(resp, "YouTube").await.err().unwrap_or_else(|| anyhow!("YouTube a refusé la suppression")));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn future_slot_is_scheduled_private_then_past_slot_is_public() {
        let now = Utc.with_ymd_and_hms(2026, 11, 28, 9, 0, 0).unwrap();
        let path = Path::new("v.mp4");
        let mut u = Upload { video: path, title: "T", description: "D", publish_at: now + Duration::hours(9), language: "fr" };
        let m = metadata(&u, now);
        assert_eq!(m["status"]["privacyStatus"], "private");
        assert_eq!(m["status"]["publishAt"], "2026-11-28T18:00:00Z");
        assert_eq!(m["snippet"]["categoryId"], "20");
        u.publish_at = now - Duration::minutes(5);
        let m = metadata(&u, now);
        assert_eq!(m["status"]["privacyStatus"], "public");
        assert!(m["status"].get("publishAt").is_none());
    }
}
