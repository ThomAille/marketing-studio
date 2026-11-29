//! Connexions directes (YouTube, TikTok, Instagram, X) de chaque compte : le nom affiché est dans
//! data/connections.json, le jeton durable dans .env. X n'a pas de jeton : Claude publie dans
//! Chrome, sur la session X déjà ouverte.

use anyhow::Result;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;

use super::config;
use super::workspace::Workspace;
use super::bins;
use super::instagram;

pub const DIRECT_NETWORKS: &[&str] = &["youtube", "tiktok", "instagram", "x"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    /// Nom de la chaîne YouTube, nom affiché TikTok, @compte Instagram ou X.
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// @nom, pour construire les liens vers les vidéos.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handle: Option<String>,
    pub at: DateTime<Utc>,
    /// Instagram : dernier renouvellement du jeton (valable 60 jours).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refreshed: Option<DateTime<Utc>>,
}

/// réseau → compte → connexion
pub type Connections = BTreeMap<String, BTreeMap<String, Connection>>;

/// Identifiants de l'app (Google Cloud, TikTok for Developers, Meta) : (nom de l'id, nom du secret).
pub fn app_vars(network: &str) -> Option<(&'static str, &'static str)> {
    match network {
        "youtube" => Some(("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")),
        "tiktok" => Some(("TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET")),
        "instagram" => Some(("INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET")),
        _ => None,
    }
}

pub fn app_credentials(ws: &Workspace, network: &str) -> Option<(String, String)> {
    let (id, secret) = app_vars(network)?;
    Some((config::secret(ws, id)?, config::secret(ws, secret)?))
}

/// Réseau publié sans jeton (X, par Claude dans Chrome).
fn tokenless(network: &str) -> bool {
    network == "x"
}

/// Nom de la variable .env qui garde le jeton durable du compte sur ce réseau.
pub fn token_var(network: &str, account: &str) -> String {
    format!("{}_TOKEN_{}", network.to_ascii_uppercase(), config::env_part(account))
}

fn path(ws: &Workspace) -> std::path::PathBuf {
    ws.data().join("connections.json")
}

pub fn load(ws: &Workspace) -> Connections {
    fs::read_to_string(path(ws)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn write(ws: &Workspace, all: &Connections) -> Result<()> {
    fs::create_dir_all(ws.data())?;
    let p = path(ws);
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(all)? + "\n")?;
    fs::rename(&tmp, &p)?;
    Ok(())
}

fn insert(ws: &Workspace, network: &str, account: &str, conn: Connection) -> Result<()> {
    let mut all = load(ws);
    all.entry(network.to_string()).or_default().insert(account.to_string(), conn);
    write(ws, &all)
}

pub fn save(ws: &Workspace, network: &str, account: &str, token: &str, conn: Connection) -> Result<()> {
    config::save_secret(ws, &token_var(network, account), token)?;
    insert(ws, network, account, conn)
}

/// X : le compte à vérifier dans Chrome avant de publier.
pub fn save_x(ws: &Workspace, account: &str, handle: &str) -> Result<Connection> {
    let handle = handle.trim().trim_start_matches('@').to_string();
    let conn = Connection { name: format!("@{handle}"), id: None, handle: Some(handle), at: Utc::now(), refreshed: None };
    insert(ws, "x", account, conn.clone())?;
    Ok(conn)
}

pub fn remove(ws: &Workspace, network: &str, account: &str) -> Result<()> {
    if !tokenless(network) {
        config::save_secret(ws, &token_var(network, account), "")?;
    }
    let mut all = load(ws);
    if let Some(accounts) = all.get_mut(network) {
        accounts.remove(account);
    }
    write(ws, &all)
}

/// Connexion utilisable : l'app est configurée et le compte a un jeton (X : le compte est activé).
pub fn get(ws: &Workspace, network: &str, account: &str) -> Option<Connection> {
    if !tokenless(network) {
        app_credentials(ws, network)?;
        config::secret(ws, &token_var(network, account))?;
    }
    load(ws).get(network)?.get(account).cloned()
}

/// Identifiants enregistrés d'une app : début de l'ID (pour la reconnaître) et présence du secret.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct AppSetup {
    pub id: Option<String>,
    pub secret: bool,
    /// Instagram : adresse de retour https (page du site de l'utilisateur).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub redirect: Option<String>,
}

fn id_hint(id: &str) -> String {
    let start: String = id.chars().take(8).collect();
    if id.chars().count() > 8 { format!("{start}…") } else { start }
}

fn app_setup(ws: &Workspace, network: &str) -> Option<AppSetup> {
    let (id, secret) = app_vars(network)?;
    let redirect = if network == "instagram" { instagram::redirect(ws) } else { None };
    Some(AppSetup { id: config::secret(ws, id).map(|v| id_hint(&v)), secret: config::secret(ws, secret).is_some(), redirect })
}

/// Ce que l'interface affiche : apps configurées et comptes connectés.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectStatus {
    pub youtube_app: bool,
    pub tiktok_app: bool,
    pub instagram_app: bool,
    /// réseau → ce qui est déjà enregistré (l'un des deux peut manquer).
    pub apps: BTreeMap<String, AppSetup>,
    /// cloudflared installé : Instagram télécharge la vidéo par ce tunnel.
    pub cloudflared: bool,
    pub connections: Connections,
}

pub fn status(ws: &Workspace) -> DirectStatus {
    let mut connections = load(ws);
    for (network, accounts) in connections.iter_mut() {
        if !tokenless(network) {
            accounts.retain(|account, _| config::secret(ws, &token_var(network, account)).is_some());
        }
    }
    DirectStatus {
        youtube_app: app_credentials(ws, "youtube").is_some(),
        tiktok_app: app_credentials(ws, "tiktok").is_some(),
        instagram_app: app_credentials(ws, "instagram").is_some() && instagram::redirect(ws).is_some(),
        apps: ["youtube", "tiktok", "instagram"].iter().filter_map(|n| Some((n.to_string(), app_setup(ws, n)?))).collect(),
        cloudflared: bins::cloudflared().is_some(),
        connections,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shows_only_the_start_of_the_id() {
        assert_eq!(id_hint("123456789012-abc.apps.googleusercontent.com"), "12345678…");
        assert_eq!(id_hint("aw12cd"), "aw12cd");
    }

    #[test]
    fn tells_which_half_of_the_app_is_saved() {
        let root = std::env::temp_dir().join(format!("apps-test-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let ws = Workspace { root: root.clone() };
        config::save_secret(&ws, "INSTAGRAM_APP_ID", "1234567890123456").unwrap();
        let s = status(&ws);
        assert_eq!(s.apps["instagram"], AppSetup { id: Some("12345678…".into()), secret: false, redirect: None });
        assert!(!s.instagram_app);
        config::save_secret(&ws, "INSTAGRAM_APP_SECRET", "abc").unwrap();
        // Sans adresse de retour sur le site de l'utilisateur, la connexion n'est pas possible.
        assert!(!status(&ws).instagram_app);
        config::save_secret(&ws, instagram::REDIRECT_VAR, "https://exemple.fr/connexion/").unwrap();
        let s = status(&ws);
        assert!(s.instagram_app);
        assert_eq!(s.apps["instagram"].redirect.as_deref(), Some("https://exemple.fr/connexion/"));
        let _ = std::fs::remove_dir_all(root);
    }
}
