//! Publication à l'heure prévue des réseaux que personne ne programme à notre place : Instagram
//! (l'API ne programme pas) et X (Claude dans Chrome). Lancé toutes les 15 minutes par launchd
//! (`--publish-due`) et à la fin du passage quotidien ; il envoie aussi les brouillons TikTok et
//! les posts texte validés (postdue.rs).

use anyhow::Result;
use chrono::{Duration, Utc};
use chrono_tz::Tz;

use super::captions;
use super::config::{Game, Post};
use super::connections;
use super::journal::Logger;
use super::pipeline::Ctx;
use super::publish::{self, label, local, Publishers};
use super::settle;
use super::state::{self, DirectState, Status};
use super::workspace::Workspace;
use super::xpost::{self, Outcome};

/// Au-delà, le créneau est manqué (Mac éteint ou en veille) : on ne publie pas des heures après.
const LATE_HOURS: i64 = 6;
/// Réseaux publiés par l'app elle-même à l'heure prévue.
pub const AT_SLOT: &[&str] = &["instagram", "x"];

enum Sent {
    /// Publié : identifiant (Instagram) et adresse du post.
    Done(Option<String>, Option<String>),
    Retry(String),
    Failed(String),
}

fn set(ws: &Workspace, k: &str, net: &str, f: impl FnOnce(&mut state::Direct)) -> Result<()> {
    state::update_post(ws, k, |e| {
        if let Some(d) = e.direct.get_mut(net) {
            f(d);
        }
    })
}

fn fail(ws: &Workspace, k: &str, net: &str, msg: String) -> Result<()> {
    set(ws, k, net, |d| {
        d.state = DirectState::Failed;
        d.message = Some(msg);
    })
}

/// Publie ce qui est dû ; renvoie vrai si un post a changé d'état.
async fn at_slot(pubs: &mut Publishers<'_>, games: &[(Game, Vec<Post>)], tz: Tz, log: &mut Logger) -> Result<bool> {
    let ws = pubs.ws;
    let snapshot = state::load(ws)?;
    let now = Utc::now();
    let mut changed = false;
    for (k, entry) in &snapshot.posts {
        let Some(slot) = entry.slot else { continue };
        if entry.status != Some(Status::Scheduled) || slot > now {
            continue;
        }
        for net in AT_SLOT {
            // En mode brouillon, c'est l'utilisateur qui publie (manual.rs).
            let Some(d) = entry.direct.get(*net).filter(|d| !d.manual) else {
                continue;
            };
            let name = label(net);
            match d.state {
                // Un seul passage à la fois (verrou) : « en cours » au début veut dire interrompu.
                DirectState::Sending => {
                    fail(ws, k, net, format!("envoi interrompu : regarde sur {name} s'il est parti"))?;
                    log.error(format!("{name}, {k} : envoi interrompu au passage précédent"));
                    changed = true;
                    continue;
                }
                DirectState::Waiting => {}
                _ => continue,
            }
            changed = true;
            if slot < now - Duration::hours(LATE_HOURS) {
                let why = d.message.clone().map(|m| format!(" ; dernier essai : {m}")).unwrap_or_default();
                fail(ws, k, net, format!("créneau manqué (prévu le {}){why}", local(tz, slot)))?;
                log.error(format!("{name}, {k} : créneau manqué{why}"));
                continue;
            }
            let found = k.split_once('/').and_then(|(g, p)| {
                let (game, posts) = games.iter().find(|(x, _)| x.unit() == g)?;
                Some((game, posts.iter().find(|x| x.id == p)?))
            });
            let (Some((game, post)), Some(render)) = (found, entry.render.as_ref()) else {
                fail(ws, k, net, "post ou vidéo introuvable".into())?;
                continue;
            };
            let video = ws.data().join(&render.video);
            let caps = captions::build(game, post);
            set(ws, k, net, |d| d.state = DirectState::Sending)?;
            let sent = match *net {
                "instagram" => match pubs.instagram(&d.account).await {
                    // Une erreur d'Instagram survient avant la mise en ligne : rien n'est parti.
                    Ok(c) => match c.publish_reel(&video, &caps.instagram).await {
                        Ok(p) => Sent::Done(Some(p.id), p.url),
                        Err(e) => Sent::Retry(format!("{e:#}")),
                    },
                    Err(e) => Sent::Retry(e),
                },
                _ => match connections::get(ws, "x", &d.account).and_then(|c| c.handle) {
                    None => Sent::Failed("publication X désactivée pour ce compte".into()),
                    Some(h) => match xpost::post(ws, &h, &caps.x, &video).await {
                        Outcome::Posted(url) => Sent::Done(None, url),
                        Outcome::Retry(m) => Sent::Retry(m),
                        Outcome::Failed(m) => Sent::Failed(m),
                    },
                },
            };
            match sent {
                Sent::Done(id, url) => {
                    log.info(format!("{name} : {k} publié{}", url.as_ref().map(|u| format!(" — {u}")).unwrap_or_default()));
                    set(ws, k, net, |d| {
                        d.state = DirectState::Published;
                        d.id = id;
                        d.url = url;
                        d.message = None;
                    })?;
                }
                // Rien n'est parti : nouvel essai au prochain passage, tant que le créneau n'est pas manqué.
                Sent::Retry(msg) => {
                    log.error(format!("{name}, {k} : {msg} — nouvel essai dans 15 minutes"));
                    set(ws, k, net, |d| {
                        d.state = DirectState::Waiting;
                        d.message = Some(msg);
                    })?;
                }
                Sent::Failed(msg) => {
                    log.error(format!("{name}, {k} : {msg}"));
                    fail(ws, k, net, msg)?;
                }
            }
        }
    }
    Ok(changed)
}

/// Instagram et X à l'heure, brouillons TikTok du jour, puis suivi si quelque chose a bougé.
pub async fn publish_due(pubs: &mut Publishers<'_>, ctx: &Ctx, daily: bool, log: &mut Logger) -> Result<()> {
    let changed = at_slot(pubs, &ctx.games, ctx.tz, log).await?;
    // Posts texte et carrousels validés (LinkedIn), si le réseau est relié.
    if let Err(e) = super::postdue::run(pubs.ws, ctx.tz, log).await {
        log.error(format!("Posts à l'heure : {e:#}"));
    }
    publish::send_tiktok_drafts(pubs, ctx.tz, daily, log).await?;
    let prepared = super::manual::prepare_instagram(pubs.ws, ctx.tz, daily, log).await?;
    // Carrousels, posts image, stories et posts texte avec image publiés à la main : leurs images dans Photos.
    if let Err(e) = super::phone::prepare(pubs.ws, ctx.tz, daily, log).await {
        log.error(format!("Images sur le téléphone : {e:#}"));
    }
    // Après l'heure : YouTube programmé devenu public ? brouillons publiés depuis l'app ? Vérifié à
    // chaque passage, pour que le Planning le montre vite et pour les commentaires et statistiques.
    if (changed || prepared || super::manual::following(pubs.ws)) && !daily {
        settle::settle(pubs, &ctx.games, ctx.tz, log).await?;
    }
    if let Err(e) = super::manual::session(pubs.ws, &ctx.studio, ctx.tz, &ctx.games, log) {
        log.error(format!("Brouillons du jour : {e:#}"));
    }
    // Commentaires des vidéos publiées : lecture, classement, réponses (une erreur n'arrête rien).
    if let Err(e) = super::comments::run(pubs, ctx, log).await {
        log.error(format!("Commentaires : {e:#}"));
    }
    // Chiffres des vidéos publiées, quand leur relevé est dû.
    let stats = match super::state::load(pubs.ws) {
        Ok(st) => super::stats::run(pubs, &st, log).await,
        Err(e) => Err(e),
    };
    if let Err(e) = stats {
        log.error(format!("Statistiques : {e:#}"));
    }
    // Sons tendance TikTok à suggérer pour les vidéos du jour et du lendemain.
    if let Err(e) = super::music::run(pubs.ws, ctx, log).await {
        log.error(format!("Sons suggérés : {e:#}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn missed_interrupted_and_unknown_posts_fail_without_sending() {
        let root = std::env::temp_dir().join(format!("due-test-{}", std::process::id()));
        std::fs::create_dir_all(root.join("data")).unwrap();
        let ws = Workspace { root: root.clone() };
        let now = Utc::now();
        let post = |slot: chrono::DateTime<Utc>, net: &str, st: &str| json!({ "status": "scheduled", "slot": slot, "direct": { net: { "state": st, "account": "studio" } } });
        let state = json!({ "posts": {
            "g/late": post(now - Duration::hours(8), "instagram", "waiting"),
            "g/cut": post(now - Duration::hours(1), "x", "sending"),
            "g/gone": post(now - Duration::hours(1), "x", "waiting"),
            "g/later": post(now + Duration::hours(1), "instagram", "waiting"),
        }});
        std::fs::write(ws.state_file(), state.to_string()).unwrap();
        let mut pubs = Publishers::new(&ws).unwrap();
        let mut log = Logger::new(&ws);
        assert!(at_slot(&mut pubs, &[], chrono_tz::Europe::Paris, &mut log).await.unwrap());
        let s = state::load(&ws).unwrap();
        let d = |k: &str, net: &str| s.posts[k].direct[net].clone();
        assert_eq!(d("g/late", "instagram").state, DirectState::Failed);
        assert!(d("g/late", "instagram").message.unwrap().contains("créneau manqué"));
        assert_eq!(d("g/cut", "x").state, DirectState::Failed);
        assert!(d("g/cut", "x").message.unwrap().contains("interrompu"));
        assert_eq!(d("g/gone", "x").state, DirectState::Failed);
        assert_eq!(d("g/later", "instagram").state, DirectState::Waiting);
        let _ = std::fs::remove_dir_all(root);
    }
}
