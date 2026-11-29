//! Brouillons à valider : annonces Discord, posts Reddit, articles de blog.
//! Un brouillon = config/games/<jeu>/drafts/<id>.md, avec un en-tête :
//! ---
//! channel: reddit | discord | article
//! title: …
//! target: indiegames (subreddit) | id du site (article)
//! status: draft | done
//! ---
//! Texte en Markdown.

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use super::config::{self, Game};
use super::workspace::Workspace;

pub const CHANNELS: &[&str] = &["reddit", "discord", "article"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub game_id: String,
    pub game_name: String,
    pub game_color: String,
    pub id: String,
    pub channel: String,
    pub title: String,
    pub target: Option<String>,
    pub status: String,
    pub url: Option<String>,
    pub body: String,
    pub modified: Option<String>,
    /// Lien de publication Reddit pré-rempli (posts Reddit seulement).
    pub reddit_url: Option<String>,
}

fn drafts_dir(ws: &Workspace, game_id: &str) -> PathBuf {
    ws.game_dir(game_id).join("drafts")
}

fn parse(text: &str) -> (Vec<(String, String)>, String) {
    let Some(rest) = text.strip_prefix("---\n") else { return (Vec::new(), text.to_string()) };
    let Some(end) = rest.find("\n---") else { return (Vec::new(), text.to_string()) };
    let header = rest[..end]
        .lines()
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_string(), v.trim().trim_matches('"').to_string()))
        .collect();
    let body = rest[end + 4..].trim_start_matches(['\n', '-']).trim().to_string();
    (header, body)
}

fn render(header: &[(String, String)], body: &str) -> String {
    let head: String = header.iter().map(|(k, v)| format!("{k}: {v}\n")).collect();
    format!("---\n{head}---\n\n{}\n", body.trim())
}

fn get<'a>(header: &'a [(String, String)], key: &str) -> Option<&'a str> {
    header.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str()).filter(|v| !v.is_empty())
}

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
    format!(
        "https://www.reddit.com/r/{}/submit?selftext=true&title={}&text={}",
        encode(sub),
        encode(title),
        encode(body)
    )
}

fn load_one(game: &Game, path: &std::path::Path) -> Option<Draft> {
    let text = fs::read_to_string(path).ok()?;
    let (header, body) = parse(&text);
    let channel = get(&header, "channel").unwrap_or("article").to_string();
    let title = get(&header, "title").unwrap_or("Sans titre").to_string();
    let target = get(&header, "target").map(String::from).or_else(|| game.subreddits.first().cloned().filter(|_| channel == "reddit"));
    let modified = fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339());
    Some(Draft {
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        game_color: game.color.clone().unwrap_or_else(|| game.brand.gold.clone()),
        id: path.file_stem()?.to_string_lossy().into_owned(),
        reddit_url: (channel == "reddit").then(|| reddit_submit_url(target.as_deref().unwrap_or("indiegames"), &title, &body)),
        channel,
        title,
        target,
        status: get(&header, "status").unwrap_or("draft").to_string(),
        url: get(&header, "url").map(String::from),
        body,
        modified,
    })
}

pub fn list(ws: &Workspace) -> Result<Vec<Draft>> {
    let studio = config::load_studio(ws)?;
    let mut out = Vec::new();
    for id in &studio.games {
        let Ok(game) = config::load_game(ws, id) else { continue };
        let Ok(entries) = fs::read_dir(drafts_dir(ws, id)) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("md") {
                out.extend(load_one(&game, &path));
            }
        }
    }
    out.sort_by(|a, b| (a.status == "done").cmp(&(b.status == "done")).then(b.modified.cmp(&a.modified)));
    Ok(out)
}

fn path_of(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    if draft_id.contains('/') || draft_id.contains("..") {
        bail!("Brouillon invalide");
    }
    let path = drafts_dir(ws, game_id).join(format!("{draft_id}.md"));
    if !path.is_file() {
        bail!("Brouillon introuvable : {game_id}/{draft_id}");
    }
    Ok(path)
}

fn find(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<(Game, Draft)> {
    let game = config::load_game(ws, game_id)?;
    let path = path_of(ws, game_id, draft_id)?;
    let draft = load_one(&game, &path).ok_or_else(|| anyhow!("Brouillon illisible"))?;
    Ok((game, draft))
}

pub fn mark(ws: &Workspace, game_id: &str, draft_id: &str, status: &str, url: Option<&str>) -> Result<()> {
    let path = path_of(ws, game_id, draft_id)?;
    let (mut header, body) = parse(&fs::read_to_string(&path)?);
    for (key, value) in [("status", Some(status)), ("url", url)] {
        header.retain(|(k, _)| k != key);
        if let Some(v) = value {
            header.push((key.to_string(), v.to_string()));
        }
    }
    fs::write(&path, render(&header, &body))?;
    Ok(())
}

pub fn remove(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<()> {
    let path = path_of(ws, game_id, draft_id)?;
    let trash = ws.data().join("trash");
    fs::create_dir_all(&trash)?;
    fs::rename(&path, trash.join(format!("{game_id}-{draft_id}.md")))?;
    Ok(())
}

fn http() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(60)).user_agent("tool-marketing/0.1").build()?)
}

/// Annonce Discord via le webhook du projet (2000 caractères max).
pub async fn send_discord(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<()> {
    let (game, draft) = find(ws, game_id, draft_id)?;
    let webhook = config::secret(ws, &config::discord_secret(game_id))
        .ok_or_else(|| anyhow!("Ajoute le webhook Discord de {} dans le projet (réseaux)", game.name))?;
    let content = format!("**{}**\n\n{}", draft.title, draft.body);
    if content.chars().count() > 2000 {
        bail!("Message trop long pour Discord ({} caractères, 2000 max)", content.chars().count());
    }
    let resp = http()?
        .post(&webhook)
        .json(&serde_json::json!({ "content": content, "username": game.name }))
        .send()
        .await
        .context("Envoi à Discord")?;
    if !resp.status().is_success() {
        bail!("Discord a refusé le message (HTTP {})", resp.status().as_u16());
    }
    mark(ws, game_id, draft_id, "done", None)
}

/// Article sur un site WordPress du projet (mot de passe d'application dans .env).
pub async fn publish_article(ws: &Workspace, game_id: &str, draft_id: &str, site_id: &str, publish: bool) -> Result<String> {
    let (game, draft) = find(ws, game_id, draft_id)?;
    let site = game
        .sites
        .iter()
        .find(|s| s.id == site_id)
        .ok_or_else(|| anyhow!("Site « {site_id} » introuvable dans {}", game.name))?;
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_round_trip_and_reddit_link() {
        let text = "---\nchannel: reddit\ntitle: Mon jeu\ntarget: indiegames\nstatus: draft\n---\n\nBonjour **Reddit** !\n";
        let (header, body) = parse(text);
        assert_eq!(get(&header, "channel"), Some("reddit"));
        assert_eq!(body, "Bonjour **Reddit** !");
        assert_eq!(parse(&render(&header, &body)).1, body);
        let url = reddit_submit_url("r/indiegames", "Mon jeu", "a b&c");
        assert_eq!(url, "https://www.reddit.com/r/indiegames/submit?selftext=true&title=Mon%20jeu&text=a%20b%26c");
    }
}
