//! Instagram API avec connexion Instagram (compte professionnel, sans page Facebook) : les Reels
//! sont publiés par l'app à l'heure prévue (l'API ne programme pas). Instagram télécharge la vidéo
//! à une adresse publique, ouverte le temps de l'envoi par tunnel.rs.
//!
//! Meta n'accepte que des adresses de retour en https : la connexion revient sur une page que
//! l'utilisateur héberge sur son propre site (modèle : site/connexion/index.html), qui renvoie le
//! navigateur vers le serveur local de l'app (le port voyage dans le `state`). Son adresse est
//! dans .env (INSTAGRAM_REDIRECT_URI), à côté des identifiants de l'app Meta.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{Duration, Utc};
use reqwest::Url;
use serde_json::Value;
use std::path::Path;

use super::config;
use super::connections::{self, Connection};
use super::oauth::{self, Loopback};
use super::tunnel;
use super::workspace::Workspace;

const AUTH: &str = "https://www.instagram.com/oauth/authorize";
const TOKEN: &str = "https://api.instagram.com/oauth/access_token";
const GRAPH: &str = "https://graph.instagram.com";
const VERSION: &str = "v25.0";
const SCOPES: &str = "instagram_business_basic,instagram_business_content_publish";
/// Variable .env de l'adresse de retour, la même que celle déclarée dans l'app Meta
/// (Instagram › Business login settings › OAuth redirect URIs).
pub const REDIRECT_VAR: &str = "INSTAGRAM_REDIRECT_URI";

/// Adresse de retour https utilisable telle quelle, ou l'erreur à montrer.
pub fn check_redirect(value: &str) -> Result<String> {
    let value = value.trim();
    let url = Url::parse(value).map_err(|_| anyhow!("Adresse de retour invalide : {value}"))?;
    if url.scheme() != "https" || url.host_str().is_none_or(|h| h.is_empty()) {
        bail!("L'adresse de retour doit être une page https de ton site (Meta refuse le reste)");
    }
    Ok(value.to_string())
}

/// Adresse de retour enregistrée, si elle est valide.
pub fn redirect(ws: &Workspace) -> Option<String> {
    config::secret(ws, REDIRECT_VAR).and_then(|v| check_redirect(&v).ok())
}

/// Le jeton dure 60 jours ; on le renouvelle chaque semaine où l'app tourne.
const REFRESH_AFTER_DAYS: i64 = 7;

fn field<'a>(v: &'a Value, k: &str) -> Option<&'a str> {
    v.pointer(&format!("/data/0/{k}")).or_else(|| v.get(k)).and_then(|x| x.as_str()).filter(|s| !s.is_empty())
}

/// Les permissions accordées, en texte (« a,b ») ou en liste selon les versions de l'API.
fn granted(v: &Value) -> Vec<String> {
    let p = v.pointer("/data/0/permissions").or_else(|| v.get("permissions"));
    match p {
        Some(Value::String(s)) => s.split(',').map(|x| x.trim().to_string()).collect(),
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str().map(String::from)).collect(),
        _ => Vec::new(),
    }
}

/// Code d'autorisation : Meta y colle parfois « #_ » à la fin.
fn clean_code(code: &str) -> &str {
    code.trim_end_matches("#_")
}

/// Ouvre la page d'autorisation Instagram dans le navigateur et enregistre le compte.
pub async fn connect(ws: &Workspace, account: &str, open: impl Fn(&str) -> Result<()>) -> Result<Connection> {
    let (app_id, secret) = connections::app_credentials(ws, "instagram")
        .ok_or_else(|| anyhow!("Renseigne d'abord l'ID et la clé secrète de ton app Instagram dans les Réglages"))?;
    let redirect = redirect(ws)
        .ok_or_else(|| anyhow!("Renseigne d'abord l'adresse de retour (page https de ton site) de ton app Instagram dans les Réglages"))?;
    let lb = Loopback::bind().await?;
    let state = oauth::site_state(lb.port)?;
    let url = Url::parse_with_params(
        AUTH,
        &[
            ("client_id", app_id.as_str()),
            ("redirect_uri", redirect.as_str()),
            ("response_type", "code"),
            ("scope", SCOPES),
            ("state", &state),
            ("force_reauth", "true"),
        ],
    )?;
    open(url.as_str())?;
    let code = oauth::code_from(&lb.wait().await?, &state)?;
    let http = oauth::http()?;
    let resp = http
        .post(TOKEN)
        .form(&[
            ("client_id", app_id.as_str()),
            ("client_secret", &secret),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect.as_str()),
            ("code", clean_code(&code)),
        ])
        .send()
        .await
        .context("Connexion à Instagram")?;
    let v = oauth::json_or_error(resp, "Instagram").await?;
    let short = field(&v, "access_token").ok_or_else(|| anyhow!("Réponse d'Instagram sans jeton : {}", oauth::error_message(&v)))?;
    let perms = granted(&v);
    if !perms.is_empty() && !perms.iter().any(|p| p == "instagram_business_content_publish") {
        bail!("Instagram n'a pas accordé la publication : accepte toutes les autorisations demandées, puis recommence");
    }
    let resp = http
        .get(format!("{GRAPH}/access_token"))
        .query(&[("grant_type", "ig_exchange_token"), ("client_secret", &secret), ("access_token", short)])
        .send()
        .await
        .context("Jeton durable Instagram")?;
    let v = oauth::json_or_error(resp, "Instagram").await?;
    let long = field(&v, "access_token").ok_or_else(|| anyhow!("Instagram n'a pas donné de jeton durable : {}", oauth::error_message(&v)))?.to_string();
    let client = Client { http, token: long.clone(), user: "me".into() };
    let me = client.get("me", &[("fields", "user_id,username,account_type")]).await?;
    let username = me["username"].as_str().unwrap_or("compte Instagram").to_string();
    let user_id = me["user_id"].as_str().map(String::from).or_else(|| me["user_id"].as_u64().map(|n| n.to_string()));
    let now = Utc::now();
    let conn = Connection { name: format!("@{username}"), id: user_id, handle: Some(username), at: now, refreshed: Some(now) };
    connections::save(ws, "instagram", account, &long, conn.clone())?;
    Ok(conn)
}

pub struct Client {
    http: reqwest::Client,
    token: String,
    /// Identifiant du compte professionnel (user_id), ou « me ».
    user: String,
}

/// Un Reel publié : identifiant du média et adresse publique.
pub struct Published {
    pub id: String,
    pub url: Option<String>,
}

impl Client {
    /// Client du compte ; renouvelle le jeton s'il a plus d'une semaine.
    pub async fn for_account(ws: &Workspace, account: &str) -> Result<Self> {
        let conn = connections::get(ws, "instagram", account).ok_or_else(|| anyhow!("Compte Instagram « {account} » non connecté"))?;
        let var = connections::token_var("instagram", account);
        let mut token = config::secret(ws, &var).ok_or_else(|| anyhow!("Compte Instagram « {account} » non connecté"))?;
        let http = oauth::http()?;
        let last = conn.refreshed.unwrap_or(conn.at);
        if last < Utc::now() - Duration::days(REFRESH_AFTER_DAYS) {
            let resp = http
                .get(format!("{GRAPH}/refresh_access_token"))
                .query(&[("grant_type", "ig_refresh_token"), ("access_token", token.as_str())])
                .send()
                .await
                .context("Renouvellement du jeton Instagram")?;
            match oauth::json_or_error(resp, "Instagram").await {
                Ok(v) => {
                    if let Some(t) = field(&v, "access_token") {
                        token = t.to_string();
                        connections::save(ws, "instagram", account, &token, Connection { refreshed: Some(Utc::now()), ..conn.clone() })?;
                    }
                }
                Err(e) if last < Utc::now() - Duration::days(59) => {
                    bail!("Connexion Instagram du compte « {account} » expirée : reconnecte-la (projet › Réseaux) — {e:#}")
                }
                // Le jeton actuel vaut encore : on réessaiera au prochain passage.
                Err(_) => {}
            }
        }
        Ok(Self { http, token, user: conn.id.unwrap_or_else(|| "me".into()) })
    }

    async fn get(&self, path: &str, query: &[(&str, &str)]) -> Result<Value> {
        let resp = self
            .http
            .get(format!("{GRAPH}/{VERSION}/{path}"))
            .bearer_auth(&self.token)
            .query(query)
            .send()
            .await
            .context("Connexion à Instagram")?;
        oauth::json_or_error(resp, "Instagram").await
    }

    async fn post(&self, path: &str, form: &[(&str, &str)]) -> Result<Value> {
        let resp = self
            .http
            .post(format!("{GRAPH}/{VERSION}/{path}"))
            .bearer_auth(&self.token)
            .form(form)
            .send()
            .await
            .context("Connexion à Instagram")?;
        oauth::json_or_error(resp, "Instagram").await
    }

    /// Publie la vidéo en Reel (aussi dans le fil). Le tunnel reste ouvert jusqu'à ce
    /// qu'Instagram ait fini de la récupérer et de la traiter.
    pub async fn publish_reel(&self, video: &Path, caption: &str) -> Result<Published> {
        let shared = tunnel::share(video).await?;
        let created = self
            .post(
                &format!("{}/media", self.user),
                &[("media_type", "REELS"), ("video_url", &shared.url), ("caption", caption), ("share_to_feed", "true")],
            )
            .await?;
        let container = created["id"].as_str().ok_or_else(|| anyhow!("Réponse d'Instagram sans conteneur : {}", oauth::error_message(&created)))?;
        // Instagram conseille de regarder une fois par minute ; un Short se traite en une à trois minutes.
        let mut status = String::new();
        for _ in 0..40 {
            tokio::time::sleep(std::time::Duration::from_secs(15)).await;
            let v = self.get(container, &[("fields", "status_code,status")]).await?;
            status = v["status_code"].as_str().unwrap_or("").to_string();
            match status.as_str() {
                "FINISHED" => break,
                "ERROR" | "EXPIRED" => bail!("Instagram a refusé la vidéo ({})", v["status"].as_str().unwrap_or(&status)),
                _ => {}
            }
        }
        if status != "FINISHED" {
            bail!("Instagram traite encore la vidéo après dix minutes : rien n'a été publié");
        }
        drop(shared);
        let published = self.post(&format!("{}/media_publish", self.user), &[("creation_id", container)]).await?;
        let id = published["id"].as_str().ok_or_else(|| anyhow!("Réponse d'Instagram sans média : {}", oauth::error_message(&published)))?.to_string();
        let url = self.get(&id, &[("fields", "permalink")]).await.ok().and_then(|v| v["permalink"].as_str().map(String::from));
        Ok(Published { id, url })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_tokens_in_both_response_shapes() {
        let wrapped = json!({ "data": [{ "access_token": "a", "user_id": "1", "permissions": "instagram_business_basic,instagram_business_content_publish" }] });
        assert_eq!(field(&wrapped, "access_token"), Some("a"));
        assert!(granted(&wrapped).contains(&"instagram_business_content_publish".to_string()));
        let flat = json!({ "access_token": "b", "permissions": ["instagram_business_basic"] });
        assert_eq!(field(&flat, "access_token"), Some("b"));
        assert_eq!(granted(&flat), vec!["instagram_business_basic".to_string()]);
    }

    #[test]
    fn drops_the_fragment_meta_adds_to_codes() {
        assert_eq!(clean_code("AQBx#_"), "AQBx");
        assert_eq!(clean_code("AQBx"), "AQBx");
    }

    #[test]
    fn redirect_must_be_an_https_page() {
        assert_eq!(check_redirect(" https://exemple.fr/connexion/ ").unwrap(), "https://exemple.fr/connexion/");
        assert!(check_redirect("http://exemple.fr/connexion/").is_err());
        assert!(check_redirect("http://127.0.0.1:8080/callback/").is_err());
        assert!(check_redirect("exemple.fr/connexion").is_err());
    }
}
