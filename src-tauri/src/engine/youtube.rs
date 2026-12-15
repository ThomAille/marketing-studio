//! YouTube Data API v3, sans intermédiaire : connexion d'une chaîne (OAuth Google, client
//! « application de bureau »), envoi d'un Short programmé (publishAt), suivi et suppression.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use reqwest::Url;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::Path;

use super::comments::RemoteComment;
use super::config;
use super::connections::{self, Connection};
use super::oauth::{self, Loopback};
use super::stats::Counts;
use super::workspace::Workspace;

const AUTH: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const API: &str = "https://www.googleapis.com/youtube/v3";
const UPLOAD: &str = "https://www.googleapis.com/upload/youtube/v3/videos";
/// Envoyer, programmer, relire et supprimer les vidéos de la chaîne ; lire les commentaires et y répondre.
const SCOPE: &str = "https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/youtube.force-ssl";
/// Autorisation des commentaires (les connexions plus anciennes ne l'ont pas).
pub const COMMENTS_SCOPE: &str = "https://www.googleapis.com/auth/youtube.force-ssl";
/// Catégorie « Jeux vidéo ».
const GAMING: &str = "20";

pub fn video_url(id: &str) -> String {
    format!("https://www.youtube.com/shorts/{id}")
}

/// Ouvre la page de connexion Google dans le navigateur et enregistre la chaîne choisie.
pub async fn connect(ws: &Workspace, account: &str, open: impl Fn(&str) -> Result<()>) -> Result<Connection> {
    let (client_id, client_secret) =
        connections::app_credentials(ws, "youtube").ok_or_else(|| anyhow!("Renseigne d'abord l'ID client Google dans Réglages › Apps des réseaux"))?;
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
    let refresh = v["refresh_token"].as_str().ok_or_else(|| anyhow!("Google n'a pas donné d'accès durable : recommence la connexion"))?;
    let access = v["access_token"].as_str().ok_or_else(|| anyhow!("Réponse de Google sans jeton d'accès"))?;
    let client = Client { http, access: access.to_string() };
    let mut conn = client.channel().await?;
    conn.scopes = v["scope"].as_str().unwrap_or("").split_whitespace().map(String::from).collect();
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
    /// Mode brouillon : privée sans date, l'utilisateur la publie depuis YouTube Studio.
    pub draft: bool,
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
    if u.draft {
        status["privacyStatus"] = json!("private");
    } else if u.publish_at > now + Duration::minutes(15) {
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
        let (client_id, client_secret) = connections::app_credentials(ws, "youtube").ok_or_else(|| anyhow!("ID client Google absent des Réglages"))?;
        let refresh =
            config::secret(ws, &connections::token_var("youtube", account)).ok_or_else(|| anyhow!("Chaîne YouTube du compte « {account} » non connectée"))?;
        let http = oauth::http()?;
        let resp = http
            .post(TOKEN)
            .form(&[("client_id", client_id.as_str()), ("client_secret", &client_secret), ("refresh_token", &refresh), ("grant_type", "refresh_token")])
            .send()
            .await
            .context("Connexion à Google")?;
        let status = resp.status();
        let v: Value = resp.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            if v["error"].as_str() == Some("invalid_grant") {
                bail!("La connexion YouTube du compte « {account} » a expiré : reconnecte la chaîne (Réglages du projet)");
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
            expires: None,
            scopes: vec![],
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
        let location =
            resp.headers().get("location").and_then(|l| l.to_str().ok()).map(String::from).ok_or_else(|| anyhow!("YouTube n'a pas donné d'adresse d'envoi"))?;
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
        let resp =
            self.http.get(format!("{API}/videos")).query(&[("part", "status"), ("id", id)]).bearer_auth(&self.access).send().await.context("Statut YouTube")?;
        let v = oauth::json_or_error(resp, "YouTube").await?;
        let Some(item) = v["items"].as_array().and_then(|a| a.first()) else {
            return Ok(None);
        };
        let s = &item["status"];
        Ok(Some(VideoState {
            upload: s["uploadStatus"].as_str().unwrap_or("").to_string(),
            privacy: s["privacyStatus"].as_str().unwrap_or("").to_string(),
            reason: s["rejectionReason"].as_str().or_else(|| s["failureReason"].as_str()).map(String::from),
        }))
    }

    /// Vues, j'aime et commentaires de vidéos (50 au plus) : identifiant → chiffres. YouTube ne
    /// donne pas les partages par cette API.
    pub async fn statistics(&self, ids: &[String]) -> Result<BTreeMap<String, Counts>> {
        let list = ids.join(",");
        let resp = self
            .http
            .get(format!("{API}/videos"))
            .query(&[("part", "statistics"), ("id", list.as_str())])
            .bearer_auth(&self.access)
            .send()
            .await
            .context("Statistiques YouTube")?;
        let v = oauth::json_or_error(resp, "YouTube").await?;
        Ok(parse_statistics(&v))
    }

    /// Fils de commentaires d'une vidéo (100 plus récents). `channel` : la chaîne qui publie, pour
    /// écarter ses propres commentaires et savoir si elle a déjà répondu dans un fil.
    pub async fn comments(&self, video_id: &str, channel: Option<&str>) -> Result<Vec<RemoteComment>> {
        let resp = self
            .http
            .get(format!("{API}/commentThreads"))
            .query(&[("part", "snippet,replies"), ("videoId", video_id), ("maxResults", "100"), ("order", "time"), ("textFormat", "plainText")])
            .bearer_auth(&self.access)
            .send()
            .await
            .context("Commentaires YouTube")?;
        if resp.status().as_u16() == 403 {
            let v: Value = resp.json().await.unwrap_or(Value::Null);
            let reason = v.pointer("/error/errors/0/reason").and_then(|r| r.as_str()).unwrap_or("");
            if reason == "commentsDisabled" {
                return Ok(Vec::new());
            }
            bail!("YouTube refuse la lecture des commentaires ({}) : reconnecte la chaîne (Réglages du projet)", oauth::error_message(&v));
        }
        let v = oauth::json_or_error(resp, "YouTube").await?;
        Ok(parse_threads(&v, channel))
    }

    /// Répond à un commentaire ; renvoie l'identifiant de la réponse.
    pub async fn reply(&self, parent_id: &str, text: &str) -> Result<String> {
        let resp = self
            .http
            .post(format!("{API}/comments"))
            .query(&[("part", "snippet")])
            .bearer_auth(&self.access)
            .json(&json!({ "snippet": { "parentId": parent_id, "textOriginal": text } }))
            .send()
            .await
            .context("Réponse YouTube")?;
        let v = oauth::json_or_error(resp, "YouTube").await?;
        v["id"].as_str().map(String::from).ok_or_else(|| anyhow!("Réponse de YouTube sans identifiant"))
    }

    pub async fn delete(&self, id: &str) -> Result<()> {
        let resp = self.http.delete(format!("{API}/videos")).query(&[("id", id)]).bearer_auth(&self.access).send().await.context("Suppression sur YouTube")?;
        if resp.status().as_u16() == 404 {
            return Ok(());
        }
        if !resp.status().is_success() {
            return Err(oauth::json_or_error(resp, "YouTube").await.err().unwrap_or_else(|| anyhow!("YouTube a refusé la suppression")));
        }
        Ok(())
    }
}

/// Fils de commentaires → commentaires racine (hors ceux de la chaîne).
fn parse_threads(v: &Value, channel: Option<&str>) -> Vec<RemoteComment> {
    let author_of = |c: &Value| c.pointer("/snippet/authorChannelId/value").and_then(|x| x.as_str()).map(String::from);
    v["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let top = item.pointer("/snippet/topLevelComment")?;
            let own = |c: &Value| channel.is_some() && author_of(c).as_deref() == channel;
            if own(top) {
                return None;
            }
            let s = &top["snippet"];
            Some(RemoteComment {
                id: top["id"].as_str()?.to_string(),
                author: s["authorDisplayName"].as_str().unwrap_or("").to_string(),
                text: s["textOriginal"].as_str().or_else(|| s["textDisplay"].as_str()).unwrap_or("").to_string(),
                at: s["publishedAt"].as_str().and_then(|t| DateTime::parse_from_rfc3339(t).ok()).map(|t| t.with_timezone(&Utc)),
                answered: item.pointer("/replies/comments").and_then(|r| r.as_array()).is_some_and(|r| r.iter().any(own)),
            })
        })
        .collect()
}

fn parse_statistics(v: &Value) -> BTreeMap<String, Counts> {
    v["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let s = &item["statistics"];
            let n = |k: &str| s[k].as_str().and_then(|x| x.parse().ok());
            Some((item["id"].as_str()?.to_string(), Counts { views: n("viewCount"), likes: n("likeCount"), comments: n("commentCount"), shares: None }))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn reads_video_statistics() {
        let v = json!({ "items": [{ "id": "abc", "statistics": { "viewCount": "1500", "likeCount": "42", "commentCount": "3" } }] });
        assert_eq!(parse_statistics(&v)["abc"], Counts { views: Some(1500), likes: Some(42), comments: Some(3), shares: None });
    }

    #[test]
    fn threads_skip_own_comments_and_spot_own_replies() {
        let v = json!({ "items": [
            { "snippet": { "topLevelComment": { "id": "c1", "snippet": { "authorDisplayName": "@ana", "authorChannelId": { "value": "UCana" }, "textOriginal": "Le mage !", "publishedAt": "2026-11-29T10:00:00Z" } } },
              "replies": { "comments": [{ "snippet": { "authorChannelId": { "value": "UCme" } } }] } },
            { "snippet": { "topLevelComment": { "id": "c2", "snippet": { "authorDisplayName": "@me", "authorChannelId": { "value": "UCme" }, "textOriginal": "Merci !" } } } },
            { "snippet": { "topLevelComment": { "id": "c3", "snippet": { "authorDisplayName": "@bob", "textOriginal": "Trop dur" } } } }
        ]});
        let c = parse_threads(&v, Some("UCme"));
        assert_eq!(c.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), vec!["c1", "c3"]);
        assert!(c[0].answered && !c[1].answered);
        assert_eq!(c[0].text, "Le mage !");
        assert!(c[0].at.is_some());
    }

    #[test]
    fn future_slot_is_scheduled_private_then_past_slot_is_public() {
        let now = Utc.with_ymd_and_hms(2026, 11, 28, 9, 0, 0).unwrap();
        let path = Path::new("v.mp4");
        let mut u = Upload { video: path, title: "T", description: "D", publish_at: now + Duration::hours(9), language: "fr", draft: false };
        let m = metadata(&u, now);
        assert_eq!(m["status"]["privacyStatus"], "private");
        assert_eq!(m["status"]["publishAt"], "2026-11-28T18:00:00Z");
        assert_eq!(m["snippet"]["categoryId"], "20");
        u.publish_at = now - Duration::minutes(5);
        let m = metadata(&u, now);
        assert_eq!(m["status"]["privacyStatus"], "public");
        assert!(m["status"].get("publishAt").is_none());
        u.draft = true;
        u.publish_at = now + Duration::hours(9);
        let m = metadata(&u, now);
        assert_eq!(m["status"]["privacyStatus"], "private");
        assert!(m["status"].get("publishAt").is_none(), "un brouillon n'a pas de date");
    }
}
