//! Publication à l'heure prévue des réseaux que personne ne programme à notre place : Instagram
//! (l'API ne programme pas) et X (Claude dans Chrome). Lancé toutes les 15 minutes par launchd
//! (`--publish-due`) et à la fin du passage quotidien ; il envoie aussi les brouillons TikTok et
//! les posts texte validés (postdue.rs).

use anyhow::{anyhow, bail, Result};
use chrono::Utc;
use chrono_tz::Tz;

use super::captions;
use super::config::{Game, Post};
use super::connections;
use super::journal::Logger;
use super::moment;
use super::pipeline::Ctx;
use super::publish::{self, label, local, Publishers};
use super::settle;
use super::state::{self, DirectState, PlatformResult, Status};
use super::workspace::Workspace;
use super::xpost::{self, Outcome};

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
            if moment::late(slot, now) {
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
            // La couverture du Reel, si la vidéo en a une (video_style.rs).
            let cover = render.cover.as_ref().map(|c| ws.data().join(c)).filter(|c| c.is_file());
            let caps = captions::build(game, post);
            set(ws, k, net, |d| d.state = DirectState::Sending)?;
            let sent = match *net {
                "instagram" => match pubs.instagram(&d.account).await {
                    // Une erreur d'Instagram survient avant la mise en ligne : rien n'est parti.
                    Ok(c) => match c.publish_reel(&video, cover.as_deref(), &caps.instagram).await {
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

/// Renvoie tout de suite sur X un post dont l'envoi a échoué (bouton « Renvoyer sur X » de sa fiche),
/// sans attendre de créneau. Seulement un échec : un post parti ou en cours n'est jamais renvoyé.
pub async fn resend_x(ws: &Workspace, ctx: &Ctx, k: &str, log: &mut Logger) -> Result<String> {
    let entry = state::load(ws)?.posts.get(k).cloned().ok_or_else(|| anyhow!("post introuvable"))?;
    let d = entry.direct.get("x").filter(|d| d.state == DirectState::Failed).cloned().ok_or_else(|| anyhow!("ce post n'a pas d'envoi X en échec"))?;
    let (game, post) = k.split_once('/').and_then(|(u, p)| ctx.find(u, p)).ok_or_else(|| anyhow!("post introuvable dans la réserve"))?;
    let video = entry.render.as_ref().map(|r| ws.data().join(&r.video)).filter(|v| v.is_file()).ok_or_else(|| anyhow!("vidéo introuvable : génère-la d'abord"))?;
    let handle = connections::get(ws, "x", &d.account)
        .and_then(|c| c.handle)
        .ok_or_else(|| anyhow!("publication X désactivée pour ce compte : active-la dans les Réglages du projet"))?;
    if !xpost::chrome_running() {
        bail!("navigateur fermé : ouvre Brave ou Chrome, avec l'extension Claude connectée, puis réessaie");
    }
    let caps = captions::build(game, post);
    set(ws, k, "x", |d| {
        d.state = DirectState::Sending;
        d.message = None;
    })?;
    match xpost::post(ws, &handle, &caps.x, &video).await {
        Outcome::Posted(url) => {
            state::update_post(ws, k, |e| {
                if let Some(x) = e.direct.get_mut("x") {
                    x.state = DirectState::Published;
                    x.url = url.clone();
                    x.message = None;
                }
                e.results.insert("x".into(), PlatformResult { success: true, url: url.clone(), message: None });
                if e.status == Some(Status::Failed) {
                    e.status = Some(Status::Published);
                }
                if e.results.values().all(|r| r.success) {
                    e.last_error = None;
                }
            })?;
            log.info(format!("X : {k} renvoyé et publié{}", url.as_ref().map(|u| format!(" — {u}")).unwrap_or_default()));
            Ok(url.map(|u| format!("Publié sur X — {u}")).unwrap_or_else(|| "Publié sur X".into()))
        }
        // Rien n'est parti (navigateur, extension) ou échec : le post reste en échec, à renvoyer plus tard.
        Outcome::Retry(m) | Outcome::Failed(m) => {
            log.error(format!("X, {k} (renvoi) : {m}"));
            fail(ws, k, "x", m.clone())?;
            bail!("{m}")
        }
    }
}

/// « Publié moi-même » sur X (fiche du post) : la vidéo est partie à la main, l'app ne l'enverra plus.
/// L'adresse, facultative, sert de lien ; donnée plus tard, elle complète un post X déjà publié.
pub fn mark_x_by_hand(ws: &Workspace, k: &str, url: Option<&str>) -> Result<()> {
    let url = url.map(str::trim).filter(|u| !u.is_empty()).map(x_url).transpose()?;
    let entry = state::load(ws)?.posts.get(k).cloned().ok_or_else(|| anyhow!("post introuvable"))?;
    let d = entry.direct.get("x").ok_or_else(|| anyhow!("ce post ne part pas sur X"))?;
    if d.state == DirectState::Sending {
        bail!("Iris est en train de le publier sur X : attends la fin de l'envoi");
    }
    state::update_post(ws, k, |e| {
        let Some(x) = e.direct.get_mut("x") else { return };
        x.state = DirectState::Published;
        if url.is_some() {
            x.url = url;
        }
        x.message = None;
        e.results.insert("x".into(), PlatformResult { success: true, url: x.url.clone(), message: None });
        if e.status == Some(Status::Failed) {
            e.status = Some(Status::Published);
        }
        if e.results.values().all(|r| r.success) {
            e.last_error = None;
        }
    })
}

/// Adresse d'un post X collée par l'utilisateur (x.com ou twitter.com), ramenée au post lui-même :
/// `https://x.com/<compte>/status/<id>`, sans `/analytics`, `/photo/1` ni `?s=20`.
fn x_url(raw: &str) -> Result<String> {
    let bad = || anyhow!("Colle l'adresse du post, du type https://x.com/ton-compte/status/…");
    let u = raw.trim();
    if u.chars().any(char::is_whitespace) {
        return Err(bad());
    }
    let rest = u.split_once("://").map(|(_, r)| r).unwrap_or(u);
    let rest = rest.split(['?', '#']).next().unwrap_or("");
    let mut parts = rest.split('/');
    let host = parts.next().unwrap_or("").to_ascii_lowercase();
    let host = host.strip_prefix("www.").or_else(|| host.strip_prefix("mobile.")).unwrap_or(&host);
    let (account, status, id) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    if !(host == "x.com" || host == "twitter.com") || account.is_empty() || status != "status" || id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err(bad());
    }
    Ok(format!("https://x.com/{account}/status/{id}"))
}

/// Envoie ce qui est dû : Instagram et X à l'heure, posts validés, brouillons TikTok du jour, fichiers sur le
/// téléphone, puis suivi si quelque chose a bougé.
pub async fn send(pubs: &mut Publishers<'_>, ctx: &Ctx, daily: bool, log: &mut Logger) -> Result<()> {
    let changed = at_slot(pubs, &ctx.games, ctx.tz, log).await?;
    // Posts texte et carrousels validés (LinkedIn), si le réseau est relié.
    if let Err(e) = super::postdue::run(pubs.ws, ctx.tz, log).await {
        log.error(format!("Posts à l'heure : {e:#}"));
    }
    publish::send_tiktok_drafts(pubs, ctx.tz, daily, log).await?;
    let prepared = super::manual::prepare(pubs.ws, ctx.tz, &ctx.games, daily, log).await?;
    // Carrousels, posts image, stories et posts texte avec image publiés à la main : leurs images dans Photos.
    if let Err(e) = super::phone::prepare(pubs.ws, ctx.tz, daily, log).await {
        log.error(format!("Images sur le téléphone : {e:#}"));
    }
    // Après l'heure : YouTube programmé devenu public ? brouillons publiés depuis l'app ? Vérifié à
    // chaque passage, pour que le Planning le montre vite et pour les commentaires et statistiques.
    if (changed || prepared || super::manual::following(pubs.ws)) && !daily {
        settle::settle(pubs, &ctx.games, ctx.tz, log).await?;
    }
    Ok(())
}

/// Ce qui est dû, puis la notification du jour, les commentaires et les chiffres.
pub async fn publish_due(pubs: &mut Publishers<'_>, ctx: &Ctx, daily: bool, log: &mut Logger) -> Result<()> {
    send(pubs, ctx, daily, log).await?;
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
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;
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

    /// Le renvoi ne touche qu'un X en échec, et ne lance rien sans compte X activé.
    #[tokio::test]
    async fn resend_x_only_retries_a_failed_x_with_an_active_account() {
        use crate::engine::plan::tests::{game, post};
        let root = std::env::temp_dir().join(format!("due-resend-{}", std::process::id()));
        std::fs::create_dir_all(root.join("data/renders")).unwrap();
        std::fs::write(root.join("data/renders/v.mp4"), b"mp4").unwrap();
        let ws = Workspace { root: root.clone() };
        let ctx = Ctx {
            studio: crate::engine::manual::tests::studio(&[]),
            tz: chrono_tz::Europe::Paris,
            games: vec![(game(), vec![post("a"), post("b")])],
            errors: vec![],
            coverage: Default::default(),
        };
        let x = |st: &str| json!({ "status": "published", "slot": Utc::now() - Duration::days(1), "render": { "video": "renders/v.mp4", "poster": "renders/v.jpg", "hash": "h", "at": Utc::now() },
            "direct": { "x": { "state": st, "account": "jeu", "message": "Claude in Chrome requires permission." } } });
        std::fs::write(ws.state_file(), json!({ "posts": { "jeu/a": x("failed"), "jeu/b": x("published") } }).to_string()).unwrap();
        let mut log = Logger::new(&ws);
        let err = |r: Result<String>| format!("{:#}", r.unwrap_err());
        let e = err(resend_x(&ws, &ctx, "jeu/b", &mut log).await);
        assert!(e.contains("pas d'envoi X en échec"), "{e}");
        assert!(err(resend_x(&ws, &ctx, "jeu/a", &mut log).await).contains("publication X désactivée"));
        // Rien n'a bougé : le post reste en échec, prêt à être renvoyé.
        assert_eq!(state::load(&ws).unwrap().posts["jeu/a"].direct["x"].state, DirectState::Failed);
        let _ = std::fs::remove_dir_all(root);
    }

    /// Publié à la main sur X : l'envoi s'arrête, l'adresse devient le lien, et se complète plus tard.
    #[test]
    fn a_post_published_by_hand_on_x_keeps_its_address() {
        let root = std::env::temp_dir().join(format!("due-xhand-{}", std::process::id()));
        std::fs::create_dir_all(root.join("data")).unwrap();
        let ws = Workspace { root: root.clone() };
        let x = |status: &str, st: &str| json!({ "status": status, "slot": Utc::now() + Duration::hours(2),
            "direct": { "x": { "state": st, "account": "jeu", "message": "Claude in Chrome requires permission." } } });
        let posts = json!({ "jeu/a": x("failed", "failed"), "jeu/b": x("scheduled", "waiting"), "jeu/c": x("scheduled", "sending") });
        std::fs::write(ws.state_file(), json!({ "posts": posts }).to_string()).unwrap();
        let err = |r: Result<()>| format!("{:#}", r.unwrap_err());
        assert!(err(mark_x_by_hand(&ws, "jeu/a", Some("https://www.instagram.com/p/1"))).contains("x.com"));
        assert!(err(mark_x_by_hand(&ws, "jeu/a", Some("https://x.com/jeu"))).contains("status"), "un profil n'est pas un post");
        assert!(err(mark_x_by_hand(&ws, "jeu/c", None)).contains("en train"));
        assert!(err(mark_x_by_hand(&ws, "jeu/z", None)).contains("introuvable"));

        mark_x_by_hand(&ws, "jeu/a", Some(" x.com/jeu/status/42 ")).unwrap();
        let st = state::load(&ws).unwrap();
        let a = &st.posts["jeu/a"];
        assert_eq!((a.direct["x"].state, a.direct["x"].url.as_deref(), a.direct["x"].message.as_deref()), (DirectState::Published, Some("https://x.com/jeu/status/42"), None));
        assert_eq!(a.status, Some(Status::Published), "plus d'échec : le post est publié");
        assert!(a.results["x"].success);

        // Avant l'heure : X ne partira plus, les autres réseaux suivent leur cours.
        mark_x_by_hand(&ws, "jeu/b", None).unwrap();
        let b = state::load(&ws).unwrap().posts["jeu/b"].clone();
        assert_eq!((b.direct["x"].state, b.direct["x"].url.as_deref(), b.status), (DirectState::Published, None, Some(Status::Scheduled)));
        // L'adresse de la page des chiffres, ou celle de twitter.com, revient à celle du post.
        mark_x_by_hand(&ws, "jeu/b", Some("https://twitter.com/jeu/status/7/analytics?s=20")).unwrap();
        let b = state::load(&ws).unwrap().posts["jeu/b"].clone();
        assert_eq!(b.direct["x"].url.as_deref(), Some("https://x.com/jeu/status/7"), "l'adresse se donne aussi après coup");
        assert_eq!(b.results["x"].url.as_deref(), Some("https://x.com/jeu/status/7"));
        let _ = std::fs::remove_dir_all(root);
    }
}
