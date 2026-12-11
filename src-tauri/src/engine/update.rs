//! Nouvelle version de l'app : la dernière release publiée sur GitHub (les brouillons et les
//! préversions n'y comptent pas), comparée à la version de l'app. GitHub est relu au plus toutes les
//! 6 heures (une heure après un échec) ; la réponse et la version remise à plus tard sont gardées
//! dans data/update.json.

use anyhow::{bail, Context, Result};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::fs;

use super::install;
use super::workspace::Workspace;

/// Le dépôt public de l'app, où la CI publie le .dmg de chaque version.
pub const REPO: &str = "ThomAille/marketing-studio";
const EVERY: Duration = Duration::hours(6);
const AFTER_FAILURE: Duration = Duration::hours(1);
const MAX_CHANGES: usize = 12;

/// Une version publiée.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Release {
    /// « 0.2.9 », sans le v du tag.
    pub version: String,
    /// La page de la version sur GitHub.
    pub page: String,
    /// Le .dmg à télécharger, s'il est joint.
    pub dmg: Option<String>,
    pub published: Option<String>,
    /// Les lignes de sa section « Nouveautés ».
    pub changes: Vec<String>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Saved {
    tried_at: Option<DateTime<Utc>>,
    latest: Option<Release>,
    error: Option<String>,
    /// Version remise à plus tard : plus de pastille pour elle, la ligne reste dans Réglages.
    dismissed: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub current: String,
    pub latest: Option<Release>,
    /// Une version plus récente que celle de l'app est publiée.
    pub available: bool,
    pub dismissed: bool,
    pub checked_at: Option<String>,
    pub error: Option<String>,
    /// App installée depuis le .dmg ; sinon, dossier de développement mis à jour avec git.
    pub standalone: bool,
}

pub fn current() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// « v0.10.2 » → (0, 10, 2) ; ce qui suit un tiret ou un plus est ignoré.
fn parse(v: &str) -> Option<(u64, u64, u64)> {
    let core = v.trim().trim_start_matches('v').split(['-', '+']).next()?;
    let mut n = core.split('.').map(|x| x.parse::<u64>().ok());
    let major = n.next()??;
    Some((major, n.next().flatten().unwrap_or(0), n.next().flatten().unwrap_or(0)))
}

/// `latest` est plus récente que `installed`.
fn newer(latest: &str, installed: &str) -> bool {
    matches!((parse(latest), parse(installed)), (Some(a), Some(b)) if a > b)
}

/// Les lignes de la section « Nouveautés » des notes : des puces, jusqu'au titre suivant.
fn changes(body: &str) -> Vec<String> {
    let mut lines = body.lines().map(str::trim).skip_while(|l| !(l.starts_with('#') && l.to_lowercase().contains("nouveautés")));
    lines.next();
    lines
        .take_while(|l| !l.starts_with('#') && !l.starts_with("**"))
        .filter_map(|l| l.strip_prefix("- ").or_else(|| l.strip_prefix("* ")))
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .take(MAX_CHANGES)
        .collect()
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

fn release_of(r: GhRelease) -> Release {
    Release {
        version: r.tag_name.trim_start_matches('v').to_string(),
        page: r.html_url,
        dmg: r.assets.into_iter().find(|a| a.name.ends_with(".dmg")).map(|a| a.browser_download_url),
        published: r.published_at,
        changes: changes(r.body.as_deref().unwrap_or("")),
    }
}

/// La dernière version publiée, lue sur l'API de GitHub (sans compte : rien de l'utilisateur n'est envoyé).
async fn fetch() -> Result<Release> {
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(15)).user_agent(format!("Marketing-Studio/{}", current())).build()?;
    let resp = client
        .get(format!("https://api.github.com/repos/{REPO}/releases/latest"))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .context("GitHub injoignable (pas de connexion ?)")?;
    match resp.status().as_u16() {
        200 => {}
        404 => bail!("aucune version publiée sur GitHub"),
        403 | 429 => bail!("GitHub limite les vérifications pour l'instant, nouvel essai plus tard"),
        code => bail!("GitHub répond {code}"),
    }
    Ok(release_of(resp.json().await.context("réponse de GitHub illisible")?))
}

fn file(ws: &Workspace) -> std::path::PathBuf {
    ws.data().join("update.json")
}

fn load(ws: &Workspace) -> Saved {
    fs::read_to_string(file(ws)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn save(ws: &Workspace, saved: &Saved) -> Result<()> {
    fs::create_dir_all(ws.data())?;
    fs::write(file(ws), serde_json::to_string_pretty(saved)?)?;
    Ok(())
}

/// GitHub est à relire : jamais lu, lu il y a plus de 6 heures, ou échec il y a plus d'une heure.
fn due(saved: &Saved, now: DateTime<Utc>) -> bool {
    match saved.tried_at {
        None => true,
        Some(t) => now - t >= if saved.error.is_some() { AFTER_FAILURE } else { EVERY },
    }
}

fn status(saved: &Saved) -> UpdateStatus {
    let available = saved.latest.as_ref().is_some_and(|r| newer(&r.version, current()));
    UpdateStatus {
        current: current().to_string(),
        available,
        dismissed: available && saved.latest.as_ref().map(|r| &r.version) == saved.dismissed.as_ref(),
        latest: saved.latest.clone(),
        checked_at: saved.tried_at.map(|t| t.to_rfc3339()),
        error: saved.error.clone(),
        standalone: install::STANDALONE,
    }
}

/// Où en est l'app par rapport à GitHub ; `force` relit GitHub tout de suite (bouton « Rechercher »).
pub async fn check(ws: &Workspace, force: bool) -> UpdateStatus {
    let mut saved = load(ws);
    let now = Utc::now();
    if force || due(&saved, now) {
        match fetch().await {
            Ok(r) => {
                saved.latest = Some(r);
                saved.error = None;
            }
            Err(e) => saved.error = Some(format!("{e:#}")),
        }
        saved.tried_at = Some(now);
        let _ = save(ws, &saved);
    }
    status(&saved)
}

/// « Plus tard » : plus de pastille pour cette version ; la suivante la fera revenir.
pub fn dismiss(ws: &Workspace, version: &str) -> Result<UpdateStatus> {
    let mut saved = load(ws);
    saved.dismissed = Some(version.to_string());
    save(ws, &saved)?;
    Ok(status(&saved))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_compare_as_numbers() {
        assert!(newer("0.2.10", "0.2.9"));
        assert!(newer("v1.0.0", "0.9.9"));
        assert!(newer("0.3", "0.2.9"));
        assert!(!newer("0.2.8", "0.2.8"));
        assert!(!newer("0.2.7", "0.2.8"));
        assert!(!newer("0.2.9-beta", "0.2.9"));
        assert!(!newer("pas-une-version", "0.2.8"));
    }

    #[test]
    fn notes_give_their_changes_only() {
        let body = "## Nouveautés\n- Assistant : il produit musique et voix\n* Détection des nouvelles versions\n\n**Installer**\n1. Ouvre le .dmg\n- pas une nouveauté";
        assert_eq!(changes(body), ["Assistant : il produit musique et voix", "Détection des nouvelles versions"]);
        assert!(changes("Marketing Studio en .dmg.\n\n**Installer**\n- Ouvre le .dmg").is_empty());
    }

    #[test]
    fn a_github_release_becomes_a_version() {
        let r: GhRelease = serde_json::from_str(
            r###"{"tag_name":"v0.2.9","html_url":"https://github.com/ThomAille/marketing-studio/releases/tag/v0.2.9","body":"## Nouveautés\n- Une chose","published_at":"2026-12-12T10:00:00Z","draft":false,
                "assets":[{"name":"notes.txt","browser_download_url":"https://x/notes.txt"},{"name":"Marketing.Studio_0.2.9_universal.dmg","browser_download_url":"https://x/app.dmg"}]}"###,
        )
        .unwrap();
        let r = release_of(r);
        assert_eq!((r.version.as_str(), r.dmg.as_deref(), r.changes.len()), ("0.2.9", Some("https://x/app.dmg"), 1));
    }

    #[test]
    fn github_is_asked_again_after_six_hours_or_one_after_a_failure() {
        let now = Utc::now();
        let mut s = Saved::default();
        assert!(due(&s, now));
        s.tried_at = Some(now - Duration::hours(2));
        assert!(!due(&s, now));
        s.error = Some("hors ligne".into());
        assert!(due(&s, now));
        s.error = None;
        s.tried_at = Some(now - Duration::hours(7));
        assert!(due(&s, now));
    }

    #[test]
    fn a_dismissed_version_hides_until_the_next_one() {
        let release = |v: &str| Some(Release { version: v.into(), ..Default::default() });
        let mut s = Saved { latest: release("99.0.0"), dismissed: Some("99.0.0".into()), ..Default::default() };
        let st = status(&s);
        assert!(st.available && st.dismissed);
        s.latest = release("99.0.1");
        assert!(!status(&s).dismissed);
        s.latest = release(current());
        assert!(!status(&s).available);
    }

    /// `cargo test --lib live_latest_release -- --ignored --nocapture` : interroge le vrai GitHub.
    #[tokio::test]
    #[ignore]
    async fn live_latest_release() {
        let r = fetch().await.unwrap();
        eprintln!("{r:#?}");
        assert!(parse(&r.version).is_some());
    }
}
