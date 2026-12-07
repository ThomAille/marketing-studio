//! LinkedIn : posts texte (avec ou sans image), posts image et carrousels (documents PDF) du membre
//! connecté, publiés par l'app à l'heure prévue. L'API ne programme pas : à la création, `lifecycleState` n'accepte que PUBLISHED.
//!
//! Connexion OAuth (produits « Share on LinkedIn » et « Sign In with LinkedIn using OpenID Connect »
//! de l'app de l'utilisateur) : LinkedIn veut une adresse de retour https déclarée dans l'app, la page
//! de connexion du site de l'utilisateur (site/connexion/index.html) renvoie vers le serveur local.
//! Le jeton dure 60 jours ; une app ordinaire n'a pas de jeton de rafraîchissement : il faut
//! reconnecter avant la fin (LinkedIn saute l'écran d'accord tant que le jeton est encore valable).

use anyhow::{anyhow, bail, Context, Result};
use chrono::{Duration, Utc};
use reqwest::{Method, RequestBuilder, Url};
use serde_json::{json, Value};
use std::path::Path;

use super::config;
use super::connections::{self, Connection};
use super::instagram;
use super::oauth::{self, Loopback};
use super::workspace::Workspace;

const AUTH: &str = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN: &str = "https://www.linkedin.com/oauth/v2/accessToken";
const USERINFO: &str = "https://api.linkedin.com/v2/userinfo";
const API: &str = "https://api.linkedin.com/rest";
/// Version de l'API (AAAAMM). Chaque version vit environ un an : à avancer avant fin 2027.
const VERSION: &str = "202611";
const SCOPES: &str = "openid profile w_member_social";
/// Autorisation de publier au nom du membre.
pub const POST_SCOPE: &str = "w_member_social";
/// Adresse de retour https déclarée dans l'app LinkedIn ; à défaut, celle d'Instagram (même page).
pub const REDIRECT_VAR: &str = "LINKEDIN_REDIRECT_URI";
/// En dessous, l'app demande de reconnecter.
pub const RENEW_DAYS: i64 = 7;
/// Les images que LinkedIn accepte.
pub const IMAGE_TYPES: &[&str] = &["jpg", "jpeg", "png", "gif"];
/// Caractères réservés du « little text format » des posts.
const RESERVED: &str = "|{}@[]()<>#\\*_~";

pub fn redirect(ws: &Workspace) -> Option<String> {
    config::secret(ws, REDIRECT_VAR).or_else(|| config::secret(ws, instagram::REDIRECT_VAR)).and_then(|v| instagram::check_redirect(&v).ok())
}

/// L'app LinkedIn est prête : identifiants et adresse de retour.
pub fn app_ready(ws: &Workspace) -> bool {
    connections::app_credentials(ws, "linkedin").is_some() && redirect(ws).is_some()
}

/// Autorisations de la réponse de LinkedIn (séparées par des virgules ou des espaces).
fn scopes_of(v: &Value) -> Vec<String> {
    let s = v["scope"].as_str().filter(|s| !s.trim().is_empty()).unwrap_or(SCOPES);
    s.split([',', ' ']).map(str::trim).filter(|x| !x.is_empty()).map(String::from).collect()
}

/// Ouvre la page d'autorisation LinkedIn dans le navigateur et enregistre le membre.
pub async fn connect(ws: &Workspace, account: &str, open: impl Fn(&str) -> Result<()>) -> Result<Connection> {
    let (id, secret) = connections::app_credentials(ws, "linkedin")
        .ok_or_else(|| anyhow!("Renseigne d'abord l'ID client de ton app LinkedIn dans les Réglages (Réseaux et comptes)"))?;
    let redirect = redirect(ws).ok_or_else(|| anyhow!("Renseigne d'abord l'adresse de retour (page https de ton site) de ton app LinkedIn dans les Réglages"))?;
    let lb = Loopback::bind().await?;
    let state = oauth::site_state(lb.port)?;
    let url = Url::parse_with_params(
        AUTH,
        &[("response_type", "code"), ("client_id", id.as_str()), ("redirect_uri", redirect.as_str()), ("state", state.as_str()), ("scope", SCOPES)],
    )?;
    open(url.as_str())?;
    let code = oauth::code_from(&lb.wait().await?, &state)?;
    let http = oauth::http()?;
    let resp = http
        .post(TOKEN)
        .form(&[("grant_type", "authorization_code"), ("code", code.as_str()), ("client_id", id.as_str()), ("client_secret", secret.as_str()), ("redirect_uri", redirect.as_str())])
        .send()
        .await
        .context("Connexion à LinkedIn")?;
    let v = oauth::json_or_error(resp, "LinkedIn").await?;
    let access = v["access_token"].as_str().unwrap_or_default().to_string();
    if access.is_empty() {
        bail!("Réponse de LinkedIn sans jeton : {}", oauth::error_message(&v));
    }
    let scopes = scopes_of(&v);
    if !scopes.iter().any(|s| s == POST_SCOPE) {
        bail!("LinkedIn n'a pas accordé la publication (w_member_social) : ajoute le produit « Share on LinkedIn » à ton app, puis recommence");
    }
    let expires_in = v["expires_in"].as_i64().filter(|s| *s > 0).unwrap_or(60 * 86_400);
    let me = http.get(USERINFO).bearer_auth(&access).send().await.context("Profil LinkedIn")?;
    let me = oauth::json_or_error(me, "LinkedIn").await?;
    let sub = me["sub"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| anyhow!("LinkedIn n'a pas donné l'identifiant du membre : ajoute le produit « Sign In with LinkedIn using OpenID Connect » à ton app"))?;
    let name = me["name"].as_str().filter(|s| !s.is_empty()).unwrap_or("Compte LinkedIn").to_string();
    let now = Utc::now();
    let conn = Connection { name, id: Some(sub.to_string()), handle: None, at: now, expires: Some(now + Duration::seconds(expires_in)), scopes };
    connections::save(ws, "linkedin", account, &access, conn.clone())?;
    Ok(conn)
}

/// Texte d'un post : chaque caractère réservé est précédé d'une barre oblique inverse, sauf le #
/// d'un mot-dièse (en début de mot, suivi d'une lettre ou d'un chiffre), que LinkedIn rend cliquable.
pub fn escape(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len() + 8);
    for (i, &c) in chars.iter().enumerate() {
        let hashtag = c == '#' && chars.get(i + 1).is_some_and(|n| n.is_alphanumeric()) && (i == 0 || chars[i - 1].is_whitespace());
        if RESERVED.contains(c) && !hashtag {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Ce qui accompagne le texte d'un post : un document (le PDF d'un carrousel) ou une image.
pub enum Media<'a> {
    Document { id: &'a str, title: &'a str },
    Image { id: &'a str, alt: &'a str },
}

/// Corps de la création d'un post public du membre, avec son document ou son image si donnés.
pub fn post_body(author: &str, text: &str, media: Option<Media>) -> Value {
    let mut body = json!({
        "author": author,
        "commentary": escape(text.trim()),
        "visibility": "PUBLIC",
        "distribution": { "feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": [] },
        "lifecycleState": "PUBLISHED",
        "isReshareDisabledByAuthor": false,
    });
    match media {
        Some(Media::Document { id, title }) => body["content"] = json!({ "media": { "title": title, "id": id } }),
        Some(Media::Image { id, alt }) => {
            body["content"] = json!({ "media": { "id": id } });
            if !alt.trim().is_empty() {
                body["content"]["media"]["altText"] = json!(alt.chars().take(4000).collect::<String>());
            }
        }
        None => {}
    }
    body
}

/// Adresse publique d'un post (urn:li:share:… ou urn:li:ugcPost:…).
pub fn post_url(urn: &str) -> String {
    format!("https://www.linkedin.com/feed/update/{urn}/")
}

/// Pourquoi un envoi n'a pas abouti.
#[derive(Debug)]
pub enum Failure {
    /// Rien n'est parti, un nouvel essai peut marcher (réseau, limite de débit, document en traitement).
    Retry(String),
    /// LinkedIn refuse : rien n'est parti, il faut une action de l'utilisateur.
    Refused(String),
    /// Pas de réponse claire à la création : le post est peut-être en ligne.
    Unknown(String),
}

impl std::fmt::Display for Failure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Failure::Retry(m) | Failure::Refused(m) | Failure::Unknown(m) => f.write_str(m),
        }
    }
}

fn urn_path(urn: &str) -> String {
    urn.replace(':', "%3A")
}

async fn read(resp: reqwest::Response) -> (u16, Value) {
    let status = resp.status().as_u16();
    let text = resp.text().await.unwrap_or_default();
    (status, serde_json::from_str(&text).unwrap_or(Value::String(text.chars().take(300).collect())))
}

/// Erreur d'une étape qui précède la création du post : rien n'est parti.
fn before_post(status: u16, v: &Value) -> Failure {
    let msg = format!("LinkedIn HTTP {status} : {}", oauth::error_message(v));
    if status == 429 || status >= 500 {
        Failure::Retry(msg)
    } else {
        Failure::Refused(msg)
    }
}

pub struct Client {
    http: reqwest::Client,
    token: String,
    author: String,
}

impl Client {
    pub fn for_account(ws: &Workspace, account: &str) -> Result<Self> {
        let conn = connections::get(ws, "linkedin", account).ok_or_else(|| anyhow!("LinkedIn n'est pas connecté pour le compte « {account} »"))?;
        if conn.expires.is_some_and(|e| e <= Utc::now()) {
            bail!("La connexion LinkedIn a expiré (60 jours) : reconnecte-la dans Réglages › Réseaux et comptes");
        }
        let token = config::secret(ws, &connections::token_var("linkedin", account)).ok_or_else(|| anyhow!("Jeton LinkedIn absent : reconnecte le compte"))?;
        let id = conn.id.ok_or_else(|| anyhow!("Identifiant du membre LinkedIn absent : reconnecte le compte"))?;
        Ok(Self { http: oauth::http()?, token, author: format!("urn:li:person:{id}") })
    }

    fn req(&self, method: Method, url: &str) -> RequestBuilder {
        self.http.request(method, url).bearer_auth(&self.token).header("LinkedIn-Version", VERSION).header("X-Restli-Protocol-Version", "2.0.0")
    }

    /// Envoie le PDF d'un carrousel ; renvoie l'URN du document, une fois traité par LinkedIn.
    pub async fn upload_document(&self, pdf: &Path) -> Result<String, Failure> {
        let retry = |e: reqwest::Error| Failure::Retry(format!("LinkedIn injoignable : {e}"));
        let init = json!({ "initializeUploadRequest": { "owner": self.author } });
        let resp = self.req(Method::POST, &format!("{API}/documents?action=initializeUpload")).json(&init).send().await.map_err(retry)?;
        let (status, v) = read(resp).await;
        if !(200..300).contains(&status) {
            return Err(before_post(status, &v));
        }
        let (Some(upload), Some(urn)) = (v.pointer("/value/uploadUrl").and_then(Value::as_str), v.pointer("/value/document").and_then(Value::as_str)) else {
            return Err(Failure::Refused(format!("Réponse de LinkedIn inattendue : {}", oauth::error_message(&v))));
        };
        let bytes = std::fs::read(pdf).map_err(|e| Failure::Refused(format!("PDF illisible : {e}")))?;
        let resp = self.http.put(upload).bearer_auth(&self.token).body(bytes).send().await.map_err(retry)?;
        let (status, v) = read(resp).await;
        if !(200..300).contains(&status) {
            return Err(before_post(status, &v));
        }
        // LinkedIn traite le document avant qu'on puisse le joindre à un post.
        for _ in 0..40 {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
            let resp = self.req(Method::GET, &format!("{API}/documents/{}", urn_path(urn))).send().await.map_err(retry)?;
            let (status, v) = read(resp).await;
            if !(200..300).contains(&status) {
                return Err(before_post(status, &v));
            }
            match v["status"].as_str().unwrap_or_default() {
                "AVAILABLE" => return Ok(urn.to_string()),
                "PROCESSING_FAILED" => return Err(Failure::Refused("LinkedIn n'a pas pu lire le PDF du carrousel".into())),
                _ => {}
            }
        }
        Err(Failure::Retry("le PDF est encore en traitement chez LinkedIn".into()))
    }

    /// Envoie une image (JPG, PNG ou GIF) ; renvoie son URN.
    pub async fn upload_image(&self, file: &Path) -> Result<String, Failure> {
        let ext = file.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if !IMAGE_TYPES.contains(&ext.as_str()) {
            return Err(Failure::Refused(format!("LinkedIn n'accepte que les images JPG, PNG ou GIF (celle-ci est en .{ext}) : choisis-en une autre")));
        }
        let bytes = std::fs::read(file).map_err(|e| Failure::Refused(format!("Image illisible ({}) : {e}", file.display())))?;
        let retry = |e: reqwest::Error| Failure::Retry(format!("LinkedIn injoignable : {e}"));
        let init = json!({ "initializeUploadRequest": { "owner": self.author } });
        let resp = self.req(Method::POST, &format!("{API}/images?action=initializeUpload")).json(&init).send().await.map_err(retry)?;
        let (status, v) = read(resp).await;
        if !(200..300).contains(&status) {
            return Err(before_post(status, &v));
        }
        let (Some(upload), Some(urn)) = (v.pointer("/value/uploadUrl").and_then(Value::as_str), v.pointer("/value/image").and_then(Value::as_str)) else {
            return Err(Failure::Refused(format!("Réponse de LinkedIn inattendue : {}", oauth::error_message(&v))));
        };
        let resp = self.http.put(upload).bearer_auth(&self.token).body(bytes).send().await.map_err(retry)?;
        let (status, v) = read(resp).await;
        if !(200..300).contains(&status) {
            return Err(before_post(status, &v));
        }
        // Le droit « w_member_social » ne lit pas l'état d'une image : on laisse à LinkedIn le temps de la recevoir.
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        Ok(urn.to_string())
    }

    /// Publie le post ; renvoie son adresse.
    pub async fn publish(&self, text: &str, media: Option<Media<'_>>) -> Result<String, Failure> {
        if text.trim().is_empty() && media.is_none() {
            return Err(Failure::Refused("post vide".into()));
        }
        let body = post_body(&self.author, text, media);
        let resp = match self.req(Method::POST, &format!("{API}/posts")).json(&body).send().await {
            Ok(r) => r,
            // La demande a pu partir avant la coupure.
            Err(e) if e.is_connect() => return Err(Failure::Retry(format!("LinkedIn injoignable : {e}"))),
            Err(e) => return Err(Failure::Unknown(format!("pas de réponse de LinkedIn ({e})"))),
        };
        let id = resp.headers().get("x-restli-id").and_then(|h| h.to_str().ok()).map(String::from);
        let (status, v) = read(resp).await;
        match (status, id) {
            (200..=299, Some(urn)) => Ok(post_url(&urn)),
            (200..=299, None) => Ok("https://www.linkedin.com/in/me/recent-activity/all/".into()),
            (429, _) => Err(Failure::Retry(format!("LinkedIn HTTP 429 : {}", oauth::error_message(&v)))),
            (s, _) if s >= 500 => Err(Failure::Unknown(format!("LinkedIn HTTP {s} : {}", oauth::error_message(&v)))),
            (s, _) => Err(Failure::Refused(format!("LinkedIn HTTP {s} : {}", oauth::error_message(&v)))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_reserved_characters_but_keeps_hashtags() {
        assert_eq!(escape("Prix (bêta) : 5 € @Thomas #gamedev C# a_b"), r"Prix \(bêta\) : 5 € \@Thomas #gamedev C\# a\_b");
        assert_eq!(escape("#1 # seul \\ *gras* ~ | {x} [y] <z>"), r"#1 \# seul \\ \*gras\* \~ \| \{x\} \[y\] \<z\>");
        assert_eq!(escape("Ligne 1\n#hashtag"), "Ligne 1\n#hashtag");
    }

    #[test]
    fn member_post_body() {
        let b = post_body("urn:li:person:abc", "  Bonjour (test)  ", None);
        assert_eq!(b["author"], "urn:li:person:abc");
        assert_eq!(b["commentary"], r"Bonjour \(test\)");
        assert_eq!(b["lifecycleState"], "PUBLISHED");
        assert_eq!(b["visibility"], "PUBLIC");
        assert_eq!(b["distribution"]["feedDistribution"], "MAIN_FEED");
        assert!(b.get("content").is_none());
        let d = post_body("urn:li:person:abc", "Légende", Some(Media::Document { id: "urn:li:document:D1", title: "Bilan" }));
        assert_eq!(d["content"]["media"]["id"], "urn:li:document:D1");
        assert_eq!(d["content"]["media"]["title"], "Bilan");
        let i = post_body("urn:li:person:abc", "Texte", Some(Media::Image { id: "urn:li:image:I1", alt: "Le décor du jeu" }));
        assert_eq!(i["content"]["media"]["id"], "urn:li:image:I1");
        assert_eq!(i["content"]["media"]["altText"], "Le décor du jeu");
        let bare = post_body("urn:li:person:abc", "Texte", Some(Media::Image { id: "urn:li:image:I1", alt: " " }));
        assert!(bare["content"]["media"].get("altText").is_none());
    }

    #[test]
    fn scopes_and_urls() {
        assert_eq!(scopes_of(&json!({ "scope": "email,openid,profile,w_member_social" })), ["email", "openid", "profile", "w_member_social"]);
        assert_eq!(scopes_of(&json!({ "scope": "openid profile" })), ["openid", "profile"]);
        assert!(scopes_of(&json!({})).iter().any(|s| s == POST_SCOPE));
        assert_eq!(post_url("urn:li:share:6844785523593134080"), "https://www.linkedin.com/feed/update/urn:li:share:6844785523593134080/");
        assert_eq!(urn_path("urn:li:document:C5F10"), "urn%3Ali%3Adocument%3AC5F10");
    }
}
