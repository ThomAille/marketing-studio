//! Instagram API avec la connexion unifiée de Meta (« Unified Login ») : le compte Instagram
//! professionnel se connecte avec Instagram ou Facebook, sans page Facebook. Depuis fin 2026, Meta
//! ne propose plus que ce mode aux nouvelles apps. Les Reels sont publiés par l'app à l'heure
//! prévue (l'API ne programme pas). Instagram télécharge la vidéo à une adresse publique, ouverte
//! le temps de l'envoi par tunnel.rs. Les stories d'images aussi (instagram/story.rs).
//!
//! La connexion suit une configuration « Facebook Login for Business » de l'app Meta (config_id) :
//! elle fixe les autorisations, le type de jeton (utilisateur système de l'intégration) et sa durée
//! (« Jamais » conseillé). Meta n'accepte que des adresses de retour en https : la connexion revient
//! sur une page que l'utilisateur héberge sur son propre site (modèle : site/connexion/index.html),
//! qui renvoie le navigateur vers le serveur local de l'app (le port voyage dans le `state`).
//! Dans .env : INSTAGRAM_APP_ID et INSTAGRAM_APP_SECRET (ceux de l'app Meta), INSTAGRAM_CONFIG_ID,
//! INSTAGRAM_REDIRECT_URI.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Duration, Utc};
use reqwest::Url;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::Path;

use super::comments::RemoteComment;
use super::config;
use super::connections::{self, Connection};
use super::oauth::{self, Loopback};
use super::stats::Counts;
use super::tunnel;
use super::workspace::Workspace;

mod story;

const AUTH: &str = "https://www.facebook.com/dialog/oauth";
const GRAPH: &str = "https://graph.facebook.com";
const VERSION: &str = "v27.0";
/// Autorisations à cocher dans la configuration de connexion de l'app Meta.
pub const SCOPES: &[&str] = &["instagram_basic", "instagram_content_publish", "instagram_manage_comments", "instagram_manage_insights"];
const PUBLISH_SCOPE: &str = "instagram_content_publish";
/// Autorisation des commentaires (les connexions plus anciennes ne l'ont pas).
pub const COMMENTS_SCOPE: &str = "instagram_manage_comments";
/// Statistiques des Reels (vues, partages) ; sans elle, seulement j'aime et commentaires.
pub const INSIGHTS_SCOPE: &str = "instagram_manage_insights";
/// Variable .env de l'adresse de retour, la même que dans l'app Meta
/// (Facebook Login for Business › URI de redirection OAuth valides).
pub const REDIRECT_VAR: &str = "INSTAGRAM_REDIRECT_URI";
/// Variable .env de l'identifiant de la configuration de connexion (Configuration ID).
pub const CONFIG_VAR: &str = "INSTAGRAM_CONFIG_ID";

/// Adresse de retour https utilisable telle quelle, ou l'erreur à montrer.
pub fn check_redirect(value: &str) -> Result<String> {
    let value = value.trim();
    let url = Url::parse(value).map_err(|_| anyhow!("Adresse de retour invalide : {value}"))?;
    if url.scheme() != "https" || url.host_str().is_none_or(|h| h.is_empty()) {
        bail!("L'adresse de retour doit être une page https de ton site (Meta refuse le reste)");
    }
    Ok(value.to_string())
}

/// Identifiant de configuration utilisable tel quel (des chiffres), ou l'erreur à montrer.
pub fn check_config(value: &str) -> Result<String> {
    let value = value.trim();
    if value.is_empty() || value.len() > 32 || !value.chars().all(|c| c.is_ascii_digit()) {
        bail!("Le Configuration ID de Meta est un nombre (Facebook Login for Business › Configurations)");
    }
    Ok(value.to_string())
}

/// Clé secrète de l'app Meta (32 caractères hexadécimaux), ou l'erreur à montrer : on y colle
/// facilement le jeton d'accès que le tableau de bord de Meta génère pour un compte.
pub fn check_secret(value: &str) -> Result<String> {
    let value = value.trim();
    if value.len() == 32 && value.chars().all(|c| c.is_ascii_hexdigit()) {
        return Ok(value.to_string());
    }
    if value.starts_with("EAA") || value.starts_with("IG") || value.len() > 64 {
        bail!("Ceci est un jeton d'accès, pas la clé secrète de l'app : prends-la dans Meta for Developers › ton app › Paramètres de l'app › Général › Clé secrète (32 caractères)");
    }
    bail!("La clé secrète de l'app Meta fait 32 caractères (Paramètres de l'app › Général › Clé secrète)");
}

/// Adresse de retour enregistrée, si elle est valide.
pub fn redirect(ws: &Workspace) -> Option<String> {
    config::secret(ws, REDIRECT_VAR).and_then(|v| check_redirect(&v).ok())
}

/// Configuration de connexion enregistrée, si elle est valide.
pub fn config_id(ws: &Workspace) -> Option<String> {
    config::secret(ws, CONFIG_VAR).and_then(|v| check_config(&v).ok())
}

/// L'app Meta est prête pour la connexion : ID, clé secrète, configuration et adresse de retour.
pub fn app_ready(ws: &Workspace) -> bool {
    connections::app_credentials(ws, "instagram").is_some() && config_id(ws).is_some() && redirect(ws).is_some()
}

/// Code d'autorisation : Meta y colle parfois « #_=_ » à la fin.
fn clean_code(code: &str) -> &str {
    code.trim_end_matches("#_=_").trim_end_matches("#_")
}

/// Ce que Meta dit du jeton (debug_token) : autorisations accordées, fin de validité (0 = jamais).
fn token_info(v: &Value) -> (Vec<String>, Option<DateTime<Utc>>) {
    let d = &v["data"];
    let scopes = d["scopes"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect();
    let expires = d["expires_at"].as_i64().filter(|&t| t > 0).and_then(|t| DateTime::from_timestamp(t, 0));
    (scopes, expires)
}

/// Le compte Instagram partagé avec l'app (identifiant, @nom). S'il y en a plusieurs, celui dont
/// le nom correspond au compte de l'app.
fn pick_account(v: &Value, account: &str) -> Result<(String, String)> {
    let mut list: Vec<(String, String)> = v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|a| {
            let id = a["id"].as_str().map(String::from).or_else(|| a["id"].as_u64().map(|n| n.to_string()))?;
            Some((id, a["username"].as_str().unwrap_or("").to_string()))
        })
        .collect();
    let norm = |s: &str| s.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_lowercase();
    match list.len() {
        0 => bail!("Meta n'a partagé aucun compte Instagram avec l'app : recommence et choisis le compte Instagram professionnel du jeu"),
        1 => Ok(list.remove(0)),
        _ => list.iter().find(|(_, u)| norm(u) == norm(account)).cloned().ok_or_else(|| {
            let names: Vec<String> = list.iter().map(|(_, u)| format!("@{u}")).collect();
            anyhow!("Meta a partagé plusieurs comptes Instagram ({}) : recommence et ne choisis que celui du compte « {account} »", names.join(", "))
        }),
    }
}

/// Ouvre la connexion Meta dans le navigateur et enregistre le compte Instagram choisi.
pub async fn connect(ws: &Workspace, account: &str, open: impl Fn(&str) -> Result<()>) -> Result<Connection> {
    let (app_id, secret) = connections::app_credentials(ws, "instagram")
        .ok_or_else(|| anyhow!("Renseigne d'abord l'ID et la clé secrète de ton app Meta dans les Réglages (carte Instagram)"))?;
    check_secret(&secret)?;
    let config_id = config_id(ws).ok_or_else(|| anyhow!("Renseigne d'abord le Configuration ID de ton app Meta dans les Réglages (carte Instagram)"))?;
    let redirect = redirect(ws).ok_or_else(|| anyhow!("Renseigne d'abord l'adresse de retour (page https de ton site) de ton app Meta dans les Réglages"))?;
    let lb = Loopback::bind().await?;
    let state = oauth::site_state(lb.port)?;
    let url = Url::parse_with_params(
        AUTH,
        &[
            ("client_id", app_id.as_str()),
            ("config_id", config_id.as_str()),
            ("redirect_uri", redirect.as_str()),
            ("response_type", "code"),
            ("override_default_response_type", "true"),
            ("state", &state),
            // Propose Instagram et Facebook pour se connecter.
            ("prompt", "login"),
        ],
    )?;
    open(url.as_str())?;
    let code = oauth::code_from(&lb.wait().await?, &state)?;
    let http = oauth::http()?;
    let resp = http
        .get(format!("{GRAPH}/{VERSION}/oauth/access_token"))
        .query(&[("client_id", app_id.as_str()), ("client_secret", &secret), ("redirect_uri", redirect.as_str()), ("code", clean_code(&code))])
        .send()
        .await
        .context("Connexion à Meta")?;
    let v = oauth::json_or_error(resp, "Meta").await?;
    let token =
        v["access_token"].as_str().filter(|t| !t.is_empty()).ok_or_else(|| anyhow!("Réponse de Meta sans jeton : {}", oauth::error_message(&v)))?.to_string();
    let now = Utc::now();
    let resp = http
        .get(format!("{GRAPH}/{VERSION}/debug_token"))
        .query(&[("input_token", token.as_str()), ("access_token", &format!("{app_id}|{secret}"))])
        .send()
        .await
        .context("Vérification du jeton Meta")?;
    let (mut scopes, mut expires) = match oauth::json_or_error(resp, "Meta").await {
        Ok(info) => token_info(&info),
        Err(_) => (Vec::new(), None),
    };
    if !scopes.is_empty() && !scopes.iter().any(|s| s == PUBLISH_SCOPE) {
        bail!("Meta n'a pas accordé la publication ({PUBLISH_SCOPE}) : ajoute-la à la configuration de connexion de ton app Meta, puis recommence");
    }
    if scopes.is_empty() {
        scopes = SCOPES.iter().map(|s| s.to_string()).collect();
        expires = v["expires_in"].as_i64().filter(|&s| s > 0).map(|s| now + Duration::seconds(s));
    }
    let client = Client::new(http, token.clone(), &secret, String::new());
    let shared = client.get("me/assigned_instagram_accounts", &[("fields", "id,username")]).await?;
    let (id, username) = pick_account(&shared, account)?;
    let username = if username.is_empty() { "compte Instagram".to_string() } else { username };
    let conn = Connection { name: format!("@{username}"), id: Some(id), handle: Some(username), at: now, expires, scopes };
    connections::save(ws, "instagram", account, &token, conn.clone())?;
    Ok(conn)
}

/// Code court d'un lien Instagram (…/p/CODE/, …/reel/CODE/), le même quel que soit le format du lien.
pub fn shortcode(url: &str) -> Option<&str> {
    let path = url.split("instagram.com/").nth(1)?.split(['?', '#']).next()?;
    let segs: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    segs.windows(2).find(|w| matches!(w[0], "p" | "reel" | "reels" | "tv")).map(|w| w[1])
}

/// Chiffres d'un Reel lus dans ses statistiques (`/{media}/insights`).
fn insight_counts(v: &Value) -> Counts {
    let metric = |name: &str| {
        v["data"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|m| m["name"] == name)
            .and_then(|m| m.pointer("/values/0/value").or_else(|| m.pointer("/total_value/value")))
            .and_then(Value::as_u64)
    };
    Counts { views: metric("views"), likes: metric("likes"), comments: metric("comments"), shares: metric("shares") }
}

/// Ajoute la marche à suivre quand Meta refuse le jeton (expiré, révoqué).
fn token_hint(e: anyhow::Error) -> anyhow::Error {
    let m = format!("{e:#}");
    if m.to_lowercase().contains("access token") {
        anyhow!("{m} — reconnecte le compte Instagram (Réglages › Publication directe)")
    } else {
        e
    }
}

pub struct Client {
    http: reqwest::Client,
    token: String,
    /// HMAC du jeton par la clé secrète de l'app, exigé si l'app Meta le demande.
    proof: String,
    /// Identifiant du compte Instagram professionnel.
    user: String,
}

/// Un Reel publié : identifiant du média et adresse publique.
pub struct Published {
    pub id: String,
    pub url: Option<String>,
}

impl Client {
    fn new(http: reqwest::Client, token: String, secret: &str, user: String) -> Self {
        let proof = oauth::hmac_sha256_hex(secret.as_bytes(), token.as_bytes());
        Self { http, token, proof, user }
    }

    /// Client du compte connecté.
    pub async fn for_account(ws: &Workspace, account: &str) -> Result<Self> {
        let conn = connections::get(ws, "instagram", account).ok_or_else(|| anyhow!("Compte Instagram « {account} » non connecté"))?;
        if conn.scopes.iter().any(|s| s.starts_with("instagram_business_")) {
            bail!("La connexion Instagram du compte « {account} » date d'avant la connexion unifiée de Meta : reconnecte-la (Réglages › Publication directe)");
        }
        if conn.expires.is_some_and(|e| e <= Utc::now()) {
            bail!("Connexion Instagram du compte « {account} » expirée : reconnecte-la (Réglages › Publication directe)");
        }
        let (_, secret) = connections::app_credentials(ws, "instagram").ok_or_else(|| anyhow!("App Meta absente des Réglages"))?;
        let token = config::secret(ws, &connections::token_var("instagram", account)).ok_or_else(|| anyhow!("Compte Instagram « {account} » non connecté"))?;
        let user = conn.id.ok_or_else(|| anyhow!("Compte Instagram « {account} » sans identifiant : reconnecte-le"))?;
        Ok(Self::new(oauth::http()?, token, &secret, user))
    }

    fn auth(&self) -> [(&str, &str); 2] {
        [("access_token", self.token.as_str()), ("appsecret_proof", self.proof.as_str())]
    }

    async fn get(&self, path: &str, query: &[(&str, &str)]) -> Result<Value> {
        let resp = self.http.get(format!("{GRAPH}/{VERSION}/{path}")).query(&self.auth()).query(query).send().await.context("Connexion à Instagram")?;
        oauth::json_or_error(resp, "Instagram").await.map_err(token_hint)
    }

    async fn post(&self, path: &str, form: &[(&str, &str)]) -> Result<Value> {
        let mut body = form.to_vec();
        body.extend(self.auth());
        let resp = self.http.post(format!("{GRAPH}/{VERSION}/{path}")).form(&body).send().await.context("Connexion à Instagram")?;
        oauth::json_or_error(resp, "Instagram").await.map_err(token_hint)
    }

    /// Commentaires racine d'un média (hors ceux du compte). `own` : le @compte, pour savoir s'il a
    /// déjà répondu dans un fil.
    pub async fn comments(&self, media_id: &str, own: Option<&str>) -> Result<Vec<RemoteComment>> {
        let v = self
            .get(&format!("{media_id}/comments"), &[("fields", "id,text,username,timestamp,replies{username}"), ("limit", "50")])
            .await
            .map_err(|e| anyhow!("{e:#} — si l'erreur parle d'autorisation, reconnecte le compte Instagram (Réglages)"))?;
        Ok(parse_comments(&v, own))
    }

    /// Derniers médias du compte (identifiant, légende, adresse, date), pour retrouver un Reel
    /// publié à la main depuis l'app.
    pub async fn recent_media(&self) -> Result<Vec<(String, String, Option<String>, Option<chrono::DateTime<Utc>>)>> {
        let v = self.get(&format!("{}/media", self.user), &[("fields", "id,caption,permalink,timestamp"), ("limit", "50")]).await?;
        Ok(v["data"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|m| {
                Some((
                    m["id"].as_str()?.to_string(),
                    m["caption"].as_str().unwrap_or("").to_string(),
                    m["permalink"].as_str().map(String::from),
                    m["timestamp"].as_str().and_then(|t| chrono::DateTime::parse_from_str(t, "%Y-%m-%dT%H:%M:%S%z").ok()).map(|t| t.with_timezone(&Utc)),
                ))
            })
            .collect())
    }

    /// Identifiants des derniers médias du compte, par code court de leur lien : pour retrouver un
    /// Reel publié à la main dont on n'a que le lien.
    pub async fn ids_by_shortcode(&self) -> Result<BTreeMap<String, String>> {
        Ok(self.recent_media().await?.into_iter().filter_map(|(id, _, url, _)| Some((shortcode(url.as_deref()?)?.to_string(), id))).collect())
    }

    /// Chiffres de chaque média : par ses statistiques (vues, j'aime, commentaires, partages) si
    /// `insights`, sinon j'aime et commentaires seulement. Un média illisible (supprimé) est omis.
    pub async fn statistics(&self, ids: &[String], insights: bool) -> Result<BTreeMap<String, Counts>> {
        let mut out = BTreeMap::new();
        let mut failure = None;
        for id in ids {
            if insights {
                if let Ok(v) = self.get(&format!("{id}/insights"), &[("metric", "views,likes,comments,shares")]).await {
                    out.insert(id.clone(), insight_counts(&v));
                    continue;
                }
            }
            match self.get(id, &[("fields", "like_count,comments_count")]).await {
                Ok(v) => {
                    out.insert(id.clone(), Counts { likes: v["like_count"].as_u64(), comments: v["comments_count"].as_u64(), ..Counts::default() });
                }
                Err(e) => failure = Some(e),
            }
        }
        match failure {
            Some(e) if out.is_empty() => Err(e),
            _ => Ok(out),
        }
    }

    /// Répond à un commentaire ; renvoie l'identifiant de la réponse.
    pub async fn reply(&self, comment_id: &str, text: &str) -> Result<String> {
        let v = self.post(&format!("{comment_id}/replies"), &[("message", text)]).await?;
        v["id"].as_str().map(String::from).ok_or_else(|| anyhow!("Réponse d'Instagram sans identifiant : {}", oauth::error_message(&v)))
    }

    /// Publie la vidéo en Reel (aussi dans le fil). Le tunnel reste ouvert jusqu'à ce
    /// qu'Instagram ait fini de la récupérer et de la traiter.
    pub async fn publish_reel(&self, video: &Path, caption: &str) -> Result<Published> {
        let shared = tunnel::share(video).await?;
        let created = self
            .post(&format!("{}/media", self.user), &[("media_type", "REELS"), ("video_url", &shared.url), ("caption", caption), ("share_to_feed", "true")])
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

fn parse_comments(v: &Value, own: Option<&str>) -> Vec<RemoteComment> {
    let mine = |c: &Value| own.is_some_and(|o| c["username"].as_str().is_some_and(|u| u.eq_ignore_ascii_case(o.trim_start_matches('@'))));
    v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|c| !mine(c))
        .filter_map(|c| {
            Some(RemoteComment {
                id: c["id"].as_str()?.to_string(),
                author: c["username"].as_str().map(|u| format!("@{u}")).unwrap_or_default(),
                text: c["text"].as_str().unwrap_or("").to_string(),
                at: c["timestamp"].as_str().and_then(|t| chrono::DateTime::parse_from_str(t, "%Y-%m-%dT%H:%M:%S%z").ok()).map(|t| t.with_timezone(&Utc)),
                answered: c.pointer("/replies/data").and_then(|r| r.as_array()).is_some_and(|r| r.iter().any(mine)),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn comments_skip_the_account_and_spot_its_replies() {
        let v = json!({ "data": [
            { "id": "1", "text": "C'est la sorcière", "username": "ana", "timestamp": "2026-11-29T10:00:00+0000", "replies": { "data": [{ "username": "QuiATueLeRoi" }] } },
            { "id": "2", "text": "Merci à tous", "username": "quiatueleroi" },
            { "id": "3", "text": "Trop bien", "username": "bob" }
        ]});
        let c = parse_comments(&v, Some("@quiatueleroi"));
        assert_eq!(c.len(), 2);
        assert!(c[0].answered && !c[1].answered);
        assert_eq!(c[0].author, "@ana");
        assert!(c[0].at.is_some());
    }

    #[test]
    fn reads_scopes_and_expiry_of_the_token() {
        let never = json!({ "data": { "is_valid": true, "expires_at": 0, "scopes": ["instagram_basic", "instagram_content_publish"] } });
        let (scopes, expires) = token_info(&never);
        assert!(scopes.contains(&"instagram_content_publish".to_string()));
        assert_eq!(expires, None);
        let (_, expires) = token_info(&json!({ "data": { "expires_at": 1_800_000_000 } }));
        assert_eq!(expires.unwrap().timestamp(), 1_800_000_000);
    }

    #[test]
    fn picks_the_shared_instagram_account() {
        let one = json!({ "data": [{ "id": "1784", "username": "quiatueleroi" }] });
        assert_eq!(pick_account(&one, "jeu").unwrap(), ("1784".into(), "quiatueleroi".into()));
        let two = json!({ "data": [{ "id": "1", "username": "ailleaume.labs" }, { "id": "2", "username": "quiatueleroi" }] });
        assert_eq!(pick_account(&two, "quiatueleroi").unwrap().0, "2");
        assert_eq!(pick_account(&two, "ailleaume-labs").unwrap().0, "1");
        assert!(pick_account(&two, "odyssea").unwrap_err().to_string().contains("@quiatueleroi"));
        assert!(pick_account(&json!({ "data": [] }), "jeu").is_err());
    }

    #[test]
    fn drops_the_fragment_meta_adds_to_codes() {
        assert_eq!(clean_code("AQBx#_=_"), "AQBx");
        assert_eq!(clean_code("AQBx#_"), "AQBx");
        assert_eq!(clean_code("AQBx"), "AQBx");
    }

    #[test]
    fn secret_is_the_app_secret_not_a_token() {
        assert!(check_secret(" 0123456789abcdef0123456789ABCDEF ").is_ok());
        assert!(check_secret(&format!("EAA{}", "x".repeat(250))).unwrap_err().to_string().contains("jeton d'accès"));
        assert!(check_secret("abc").is_err());
    }

    #[test]
    fn finds_the_shortcode_of_any_reel_link() {
        assert_eq!(shortcode("https://www.instagram.com/p/DgVkTbqNPjD/"), Some("DgVkTbqNPjD"));
        assert_eq!(shortcode("https://www.instagram.com/reel/DgVkTbqNPjD/?igsh=abc"), Some("DgVkTbqNPjD"));
        assert_eq!(shortcode("https://instagram.com/quiatueleroi/reel/DgVkTbqNPjD"), Some("DgVkTbqNPjD"));
        assert_eq!(shortcode("https://www.instagram.com/quiatueleroi/"), None);
    }

    #[test]
    fn reads_reel_insights() {
        let v = json!({ "data": [
            { "name": "views", "period": "lifetime", "values": [{ "value": 1520 }] },
            { "name": "likes", "values": [{ "value": 48 }] },
            { "name": "comments", "values": [{ "value": 6 }] },
            { "name": "shares", "total_value": { "value": 3 } }
        ]});
        assert_eq!(insight_counts(&v), Counts { views: Some(1520), likes: Some(48), comments: Some(6), shares: Some(3) });
    }

    #[test]
    fn config_id_is_a_number() {
        assert_eq!(check_config(" 2399557930861610 ").unwrap(), "2399557930861610");
        assert!(check_config("").is_err());
        assert!(check_config("abc123").is_err());
    }

    #[test]
    fn redirect_must_be_an_https_page() {
        assert_eq!(check_redirect(" https://exemple.fr/connexion/ ").unwrap(), "https://exemple.fr/connexion/");
        assert!(check_redirect("http://exemple.fr/connexion/").is_err());
        assert!(check_redirect("http://127.0.0.1:8080/callback/").is_err());
        assert!(check_redirect("exemple.fr/connexion").is_err());
    }
}
