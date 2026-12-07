//! TikTok Content Posting API, mode « Upload » : la vidéo arrive en brouillon dans la boîte de
//! réception TikTok du compte, et on la publie depuis l'app TikTok. Connexion par Login Kit
//! pour app de bureau (PKCE, code_challenge = SHA-256 en hexadécimal) : le navigateur revient
//! directement sur le serveur local de l'app. Les chiffres des vidéos publiées passent par
//! l'API Display (scope video.list).

use anyhow::{anyhow, bail, Context, Result};
use chrono::Utc;
use reqwest::Url;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::Path;

use super::config;
use super::connections::{self, Connection};
use super::oauth::{self, Loopback};
use super::stats::Counts;
use super::workspace::Workspace;

const AUTH: &str = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN: &str = "https://open.tiktokapis.com/v2/oauth/token/";
const API: &str = "https://open.tiktokapis.com/v2";
/// video.list : lire les chiffres des vidéos du compte ; discovery.cml.read : titres tendance du
/// catalogue musical commercial, pour suggérer un son (à cocher aussi dans l'app TikTok).
const SCOPES: &str = "user.info.basic,video.upload,video.list,discovery.cml.read";
const LIST_SCOPE: &str = "video.list";
/// Titres tendance du catalogue musical commercial (API TikTok for Business).
const CML_TRENDING: &str = "https://business-api.tiktok.com/open_api/v1.3/discovery/cml/trending_list/";
/// Adresse de retour à déclarer dans l'app TikTok (Login Kit › Desktop) : http://127.0.0.1:*/callback/
const REDIRECT_PATH: &str = "/callback/";
/// En dessous, la vidéo part en un seul morceau (TikTok : morceaux de 5 à 64 Mo).
const SINGLE_CHUNK_MAX: u64 = 60_000_000;
const CHUNK: u64 = 10_000_000;

/// Adresse d'une vidéo. `profile` : le profil comme dans game.json (@nom, nom ou adresse du profil).
pub fn video_url(profile: Option<&str>, post_id: &str) -> Option<String> {
    let p = profile?.trim();
    let h = p.rsplit_once("tiktok.com/").map_or(p, |(_, rest)| rest);
    let h = h.trim_start_matches('@').split(['/', '?', '#']).next().unwrap_or_default();
    (!h.is_empty()).then(|| format!("https://www.tiktok.com/@{h}/video/{post_id}"))
}

/// Identifiant de la vidéo dans son adresse (…/video/123).
pub fn post_id(url: &str) -> Option<&str> {
    let id = url.split_once("/video/")?.1.split(['/', '?', '#']).next()?;
    (!id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())).then_some(id)
}

struct Tokens {
    access: String,
    refresh: String,
    open_id: String,
    scope: String,
}

async fn token_request(http: &reqwest::Client, form: &[(&str, &str)]) -> Result<Tokens> {
    let resp = http.post(TOKEN).form(form).send().await.context("Connexion à TikTok")?;
    let v = oauth::json_or_error(resp, "TikTok").await?;
    if let Some(e) = v["error"].as_str().filter(|e| !e.is_empty()) {
        bail!("TikTok : {}", v["error_description"].as_str().filter(|d| !d.is_empty()).unwrap_or(e));
    }
    let field = |k: &str| v[k].as_str().unwrap_or_default().to_string();
    let tokens = Tokens { access: field("access_token"), refresh: field("refresh_token"), open_id: field("open_id"), scope: field("scope") };
    if tokens.access.is_empty() || tokens.refresh.is_empty() {
        bail!("Réponse de TikTok sans jetons : {}", oauth::error_message(&v));
    }
    Ok(tokens)
}

/// Ouvre la page d'autorisation TikTok dans le navigateur et enregistre le compte.
pub async fn connect(ws: &Workspace, account: &str, open: impl Fn(&str) -> Result<()>) -> Result<Connection> {
    let (key, secret) = connections::app_credentials(ws, "tiktok")
        .ok_or_else(|| anyhow!("Renseigne d'abord la clé de ton app TikTok dans les Réglages (Publication directe)"))?;
    let lb = Loopback::bind().await?;
    let redirect = format!("http://127.0.0.1:{}{REDIRECT_PATH}", lb.port);
    let state = oauth::random_hex(16)?;
    let verifier = oauth::random_hex(32)?;
    let challenge = oauth::sha256_hex(&verifier);
    let url = Url::parse_with_params(
        AUTH,
        &[
            ("client_key", key.as_str()),
            ("response_type", "code"),
            ("scope", SCOPES),
            ("redirect_uri", &redirect),
            ("state", &state),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
        ],
    )?;
    open(url.as_str())?;
    let code = oauth::code_from(&lb.wait().await?, &state)?;
    let http = oauth::http()?;
    let tokens = token_request(
        &http,
        &[
            ("client_key", key.as_str()),
            ("client_secret", &secret),
            ("code", &code),
            ("grant_type", "authorization_code"),
            ("redirect_uri", &redirect),
            ("code_verifier", &verifier),
        ],
    )
    .await?;
    if !tokens.scope.split(',').any(|s| s.trim() == "video.upload") {
        bail!("TikTok n'a pas accordé l'envoi de vidéos (video.upload) : ajoute le produit « Content Posting API » à ton app TikTok, puis recommence");
    }
    let client = Client { http, access: tokens.access.clone(), scope: tokens.scope.clone(), open_id: tokens.open_id.clone() };
    let name = client.display_name().await.unwrap_or_else(|_| "Compte TikTok".into());
    let conn = Connection { name, id: Some(tokens.open_id), handle: None, at: Utc::now(), expires: None, scopes: vec![] };
    connections::save(ws, "tiktok", account, &tokens.refresh, conn.clone())?;
    Ok(conn)
}

/// Taille des morceaux et nombre de morceaux ; le dernier prend le reste.
pub fn chunk_plan(size: u64) -> (u64, u64) {
    if size <= SINGLE_CHUNK_MAX {
        (size, 1)
    } else {
        (CHUNK, size / CHUNK)
    }
}

fn check(v: &Value) -> Result<()> {
    match v.pointer("/error/code").and_then(|c| c.as_str()) {
        None | Some("ok") => Ok(()),
        Some(code) => bail!("TikTok ({code}) : {}", v.pointer("/error/message").and_then(|m| m.as_str()).unwrap_or("")),
    }
}

#[derive(Debug, Clone)]
pub struct DraftStatus {
    /// PROCESSING_UPLOAD, SEND_TO_USER_INBOX, PUBLISH_COMPLETE, FAILED
    pub status: String,
    pub fail_reason: Option<String>,
    pub post_ids: Vec<String>,
}

pub struct Client {
    http: reqwest::Client,
    access: String,
    /// Autorisations accordées, séparées par des virgules.
    scope: String,
    open_id: String,
}

impl Client {
    /// Client du compte. TikTok remplace le jeton durable à chaque renouvellement : le nouveau est enregistré aussitôt.
    pub async fn for_account(ws: &Workspace, account: &str) -> Result<Self> {
        let (key, secret) = connections::app_credentials(ws, "tiktok").ok_or_else(|| anyhow!("Clé de l'app TikTok absente des Réglages"))?;
        let var = connections::token_var("tiktok", account);
        let refresh = config::secret(ws, &var).ok_or_else(|| anyhow!("Compte TikTok « {account} » non connecté"))?;
        let http = oauth::http()?;
        let tokens =
            token_request(&http, &[("client_key", key.as_str()), ("client_secret", &secret), ("grant_type", "refresh_token"), ("refresh_token", &refresh)])
                .await
                .map_err(|e| anyhow!("Connexion TikTok du compte « {account} » à refaire (projet › Réseaux) — {e:#}"))?;
        config::save_secret(ws, &var, &tokens.refresh)?;
        Ok(Self { http, access: tokens.access, scope: tokens.scope, open_id: tokens.open_id })
    }

    /// Autorisations accordées par le compte.
    pub fn scopes(&self) -> &str {
        &self.scope
    }

    /// Titres tendance du catalogue musical commercial (`discovery.cml.read`) : réponse brute, pour
    /// un pays (code ISO) et une période (1DAY, 7DAY, 30DAY, 90DAY).
    pub async fn trending_music(&self, country: &str, range: &str) -> Result<Value> {
        let resp = self
            .http
            .get(CML_TRENDING)
            .query(&[("business_id", self.open_id.as_str()), ("country_code", country), ("date_range", range)])
            .header("Access-Token", &self.access)
            .send()
            .await
            .context("Catalogue musical TikTok")?;
        let status = resp.status();
        let text = resp.text().await?;
        let v: Value = serde_json::from_str(&text).map_err(|_| anyhow!("TikTok (HTTP {status}) : {}", text.chars().take(300).collect::<String>()))?;
        if let Some(code) = v["code"].as_i64().filter(|c| *c != 0) {
            bail!("TikTok (code {code}, HTTP {status}) : {}", v["message"].as_str().unwrap_or(""));
        }
        check(&v)?;
        Ok(v)
    }

    /// Le compte a autorisé la lecture de ses vidéos (connexions antérieures : non).
    pub fn can_list(&self) -> bool {
        self.scope.split(',').any(|s| s.trim() == LIST_SCOPE)
    }

    /// Vues, j'aime, commentaires et partages de vidéos du compte (20 au plus) : identifiant → chiffres.
    pub async fn statistics(&self, ids: &[String]) -> Result<BTreeMap<String, Counts>> {
        let v = self.post("/video/query/?fields=id,view_count,like_count,comment_count,share_count", json!({ "filters": { "video_ids": ids } })).await?;
        Ok(parse_statistics(&v))
    }

    async fn post(&self, path: &str, body: Value) -> Result<Value> {
        let resp = self
            .http
            .post(format!("{API}{path}"))
            .bearer_auth(&self.access)
            .header("Content-Type", "application/json; charset=UTF-8")
            .json(&body)
            .send()
            .await
            .context("Connexion à TikTok")?;
        let v = oauth::json_or_error(resp, "TikTok").await?;
        check(&v)?;
        Ok(v)
    }

    async fn display_name(&self) -> Result<String> {
        let resp = self.http.get(format!("{API}/user/info/")).query(&[("fields", "open_id,display_name")]).bearer_auth(&self.access).send().await?;
        let v = oauth::json_or_error(resp, "TikTok").await?;
        check(&v)?;
        v.pointer("/data/user/display_name").and_then(|n| n.as_str()).map(String::from).ok_or_else(|| anyhow!("nom absent"))
    }

    /// Envoie la vidéo en brouillon dans la boîte de réception TikTok ; renvoie le publish_id.
    pub async fn send_draft(&self, video: &Path) -> Result<String> {
        let bytes = tokio::fs::read(video).await.with_context(|| format!("Lecture de {}", video.display()))?;
        let size = bytes.len() as u64;
        let (chunk, count) = chunk_plan(size);
        let v = self
            .post(
                "/post/publish/inbox/video/init/",
                json!({ "source_info": { "source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": count } }),
            )
            .await?;
        let publish_id = v.pointer("/data/publish_id").and_then(|p| p.as_str()).ok_or_else(|| anyhow!("Réponse de TikTok sans publish_id"))?;
        let upload_url = v.pointer("/data/upload_url").and_then(|p| p.as_str()).ok_or_else(|| anyhow!("Réponse de TikTok sans adresse d'envoi"))?;
        for i in 0..count {
            let start = i * chunk;
            let end = if i + 1 == count { size } else { start + chunk };
            let resp = self
                .http
                .put(upload_url)
                .header("Content-Type", "video/mp4")
                .header("Content-Range", format!("bytes {}-{}/{}", start, end - 1, size))
                .body(bytes[start as usize..end as usize].to_vec())
                .send()
                .await
                .context("Envoi de la vidéo à TikTok")?;
            match resp.status().as_u16() {
                200 | 201 | 206 => {}
                403 => bail!("Adresse d'envoi TikTok expirée"),
                code => bail!("TikTok a refusé la vidéo (HTTP {code})"),
            }
        }
        Ok(publish_id.to_string())
    }

    pub async fn status(&self, publish_id: &str) -> Result<DraftStatus> {
        let v = self.post("/post/publish/status/fetch/", json!({ "publish_id": publish_id })).await?;
        let d = &v["data"];
        Ok(DraftStatus {
            status: d["status"].as_str().unwrap_or("").to_string(),
            fail_reason: d["fail_reason"].as_str().filter(|r| !r.is_empty()).map(String::from),
            post_ids: d["publicaly_available_post_id"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|id| id.as_str().map(String::from).unwrap_or_else(|| id.to_string()))
                .collect(),
        })
    }
}

fn parse_statistics(v: &Value) -> BTreeMap<String, Counts> {
    let n = |x: &Value| x.as_u64().or_else(|| x.as_str().and_then(|s| s.parse().ok()));
    v.pointer("/data/videos")
        .and_then(|a| a.as_array())
        .into_iter()
        .flatten()
        .filter_map(|video| {
            let id = video["id"].as_str().map(String::from).or_else(|| video["id"].as_u64().map(|i| i.to_string()))?;
            let counts = Counts {
                views: n(&video["view_count"]),
                likes: n(&video["like_count"]),
                comments: n(&video["comment_count"]),
                shares: n(&video["share_count"]),
            };
            Some((id, counts))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_video_counts_and_ids() {
        assert_eq!(post_id("https://www.tiktok.com/@quiatueleroi/video/7713670940541865255"), Some("7713670940541865255"));
        assert_eq!(post_id("https://www.tiktok.com/@quiatueleroi"), None);
        let v = json!({ "data": { "videos": [{ "id": "77", "view_count": 1200, "like_count": 30, "comment_count": 4, "share_count": 2 }] }, "error": { "code": "ok" } });
        let got = parse_statistics(&v);
        assert_eq!(got["77"], Counts { views: Some(1200), likes: Some(30), comments: Some(4), shares: Some(2) });
    }

    #[test]
    fn small_videos_go_in_one_chunk_big_ones_in_tens_of_megabytes() {
        assert_eq!(chunk_plan(4_194_304), (4_194_304, 1));
        assert_eq!(chunk_plan(130_000_123), (10_000_000, 13));
    }

    #[test]
    fn post_url_needs_a_handle() {
        assert_eq!(video_url(Some("@quiatuele.roi"), "123").as_deref(), Some("https://www.tiktok.com/@quiatuele.roi/video/123"));
        assert_eq!(video_url(None, "123"), None);
        let want = Some("https://www.tiktok.com/@quiatueleroi/video/123");
        assert_eq!(video_url(Some("https://www.tiktok.com/@quiatueleroi"), "123").as_deref(), want);
        assert_eq!(video_url(Some("https://www.tiktok.com/@quiatueleroi/?lang=fr"), "123").as_deref(), want);
    }
}
