//! Ce qui part d'un brouillon sans passer par un réseau relié : le lien Reddit pré-rempli, l'annonce Discord
//! (webhook du projet) et l'article WordPress (mot de passe d'application dans .env).

use anyhow::{anyhow, bail, Context, Result};
use std::time::Duration;

use super::super::config;
use super::super::workspace::Workspace;
use super::{find, mark};

fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub fn reddit_submit_url(subreddit: &str, title: &str, body: &str) -> String {
    let sub = subreddit.trim().trim_start_matches("r/");
    format!("https://www.reddit.com/r/{}/submit?selftext=true&title={}&text={}", encode(sub), encode(title), encode(body))
}

fn http() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(60)).user_agent("tool-marketing/0.1").build()?)
}

/// Annonce Discord via le webhook du projet (2000 caractères max).
pub async fn send_discord(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<()> {
    let (game, draft) = find(ws, game_id, draft_id)?;
    let webhook =
        config::secret(ws, &config::discord_secret(game_id)).ok_or_else(|| anyhow!("Ajoute le webhook Discord de {} dans le projet (réseaux)", game.name))?;
    let content = format!("**{}**\n\n{}", draft.title, draft.body);
    if content.chars().count() > 2000 {
        bail!("Message trop long pour Discord ({} caractères, 2000 max)", content.chars().count());
    }
    let resp = http()?.post(&webhook).json(&serde_json::json!({ "content": content, "username": game.name })).send().await.context("Envoi à Discord")?;
    if !resp.status().is_success() {
        bail!("Discord a refusé le message (HTTP {})", resp.status().as_u16());
    }
    mark(ws, game_id, draft_id, "done", None)
}

/// Article sur un site WordPress du projet (mot de passe d'application dans .env).
pub async fn publish_article(ws: &Workspace, game_id: &str, draft_id: &str, site_id: &str, publish: bool) -> Result<String> {
    let (game, draft) = find(ws, game_id, draft_id)?;
    let site = game.sites.iter().find(|s| s.id == site_id).ok_or_else(|| anyhow!("Site « {site_id} » introuvable dans {}", game.name))?;
    let user = site.user.clone().ok_or_else(|| anyhow!("Renseigne l'identifiant WordPress du site « {} »", site.label))?;
    let password = config::secret(ws, &config::site_secret(game_id, site_id))
        .ok_or_else(|| anyhow!("Renseigne le mot de passe d'application WordPress du site « {} »", site.label))?;
    let mut html = String::new();
    pulldown_cmark::html::push_html(&mut html, pulldown_cmark::Parser::new(&draft.body));
    let endpoint = format!("{}/wp-json/wp/v2/posts", site.url.trim_end_matches('/'));
    let resp = http()?
        .post(&endpoint)
        .basic_auth(user, Some(password))
        .json(&serde_json::json!({
            "title": draft.title,
            "content": html,
            "status": if publish { "publish" } else { "draft" },
        }))
        .send()
        .await
        .with_context(|| format!("Connexion à {endpoint}"))?;
    let status = resp.status();
    let v: serde_json::Value = resp.json().await.unwrap_or_default();
    if !status.is_success() {
        let msg = v["message"].as_str().unwrap_or("erreur inconnue");
        bail!("WordPress a refusé l'article (HTTP {}) : {msg}", status.as_u16());
    }
    let link = v["link"].as_str().unwrap_or(&site.url).to_string();
    mark(ws, game_id, draft_id, if publish { "done" } else { "draft" }, Some(&link))?;
    Ok(link)
}
