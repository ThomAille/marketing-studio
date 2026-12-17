//! Mode « brouillon » : pour un réseau réglé ainsi, l'app prépare le post et l'utilisateur le
//! termine lui-même dans l'app du réseau (son du catalogue, effets), en une trentaine de secondes.
//! - TikTok : toujours en brouillon (boîte de réception TikTok, voir publish.rs).
//! - YouTube : vidéo privée sans date, déjà titrée et décrite, rendue publique depuis YouTube Studio.
//! - Instagram : le jour du post, la vidéo va dans Photos (album « Marketing Studio », synchronisé
//!   par iCloud avec l'iPhone) ; la légende se copie depuis l'app.
//!
//! Une seule notification par jour, à l'heure choisie, liste les brouillons du jour. L'app retrouve
//! ensuite le post publié (settle.rs) pour ses statistiques et ses commentaires.

use anyhow::Result;
use chrono::{Duration, TimeZone, Utc};
use chrono_tz::Tz;
use std::collections::BTreeMap;
use std::path::PathBuf;

use super::captions;
use super::config::{Game, Post, Studio};
use super::journal::Logger;
use super::notify;
use super::publish::{label, local};
use super::state::{self, DirectState, Status};
use super::time::{local_date, parse_hhmm, start_of_local_day};
use super::workspace::Workspace;

/// Réseaux qu'on peut passer en brouillon (TikTok l'est toujours, X jamais).
pub const DRAFTABLE: &[&str] = &["youtube", "instagram"];

fn resolve(network: &str, chosen: Option<&String>) -> &'static str {
    if network == "tiktok" || DRAFTABLE.contains(&network) && chosen.is_some_and(|m| m == "draft") {
        "draft"
    } else {
        "auto"
    }
}

/// Mode d'un réseau dans les Réglages (celui des projets qui n'ont rien choisi) : "draft" ou "auto".
pub fn mode(studio: &Studio, network: &str) -> &'static str {
    resolve(network, studio.publish_modes.get(network))
}

/// Mode d'un réseau pour ce projet : le sien s'il en a choisi un, sinon celui des Réglages.
pub fn mode_for(studio: &Studio, game: &Game, network: &str) -> &'static str {
    resolve(network, game.publish_modes.get(network).or_else(|| studio.publish_modes.get(network)))
}

pub fn is_draft(studio: &Studio, game: &Game, network: &str) -> bool {
    mode_for(studio, game, network) == "draft"
}

/// Les fichiers d'une vidéo pour Photos : elle, et la couverture de son Reel à côté (« Modifier la couverture ›
/// Ajouter depuis la pellicule »).
pub(super) fn files(ws: &Workspace, k: &str, render: &state::RenderInfo) -> Vec<(PathBuf, String)> {
    let base = k.replace(['/', '@'], "-");
    let cover = render.cover.as_ref().map(|c| ws.data().join(c)).filter(|c| c.is_file());
    std::iter::once((ws.data().join(&render.video), format!("{base}.mp4"))).chain(cover.map(|c| (c, format!("{base}-couverture.jpg")))).collect()
}

/// La légende à coller, pour le premier de ces réseaux.
pub(super) fn caption_for(game: &Game, post: &Post, nets: &[String]) -> String {
    let caps = captions::build(game, post);
    match nets.first().map(String::as_str) {
        Some("tiktok") => caps.tiktok,
        Some("youtube") => format!("{}\n\n{}", caps.youtube_title, caps.youtube_description),
        _ => caps.instagram,
    }
}

/// Le jour du post (passage quotidien, sinon dès trois heures avant), la vidéo à publier soi-même (Instagram
/// en brouillon, ou tous les réseaux d'un projet publié à la main) part une fois dans Photos, avec sa légende.
/// Renvoie vrai si un post a changé d'état.
pub async fn prepare(ws: &Workspace, tz: Tz, games: &[(Game, Vec<Post>)], daily: bool, log: &mut Logger) -> Result<bool> {
    let snapshot = state::load(ws)?;
    let now = Utc::now();
    let today = local_date(tz, now);
    let mut changed = false;
    for (k, entry) in &snapshot.posts {
        if entry.status != Some(Status::Scheduled) {
            continue;
        }
        let todo = entry.direct.iter().filter(|(net, d)| d.state == DirectState::Waiting && (d.unlinked || d.manual && net.as_str() == "instagram"));
        let nets: Vec<String> = todo.clone().map(|(net, _)| net.clone()).collect();
        let Some((_, d)) = todo.clone().next() else { continue };
        let failed = todo.clone().any(|(_, d)| d.message.is_some());
        let Some(slot) = entry.slot else { continue };
        if local_date(tz, slot) > today || (!daily && (failed || now < slot - Duration::hours(3))) {
            continue;
        }
        let late = slot < now - Duration::days(2);
        let done = if late {
            Err("brouillon pas préparé à temps (aucun passage le jour prévu)".to_string())
        } else if let Some(render) = &entry.render {
            let caption = k.split_once('/').and_then(|(unit, pid)| {
                let (game, posts) = games.iter().find(|(g, _)| g.unit() == unit)?;
                Some(caption_for(game, posts.iter().find(|p| p.id == pid)?, &nets))
            });
            notify::files_to_photos(ws, &files(ws, k, render), caption.as_deref().unwrap_or_default()).await.map_err(|e| format!("{e:#}"))
        } else {
            Err("pas de vidéo".to_string())
        };
        let name = nets.iter().map(|n| label(n)).collect::<Vec<_>>().join(", ");
        let whereto = if d.unlinked { "depuis Aujourd'hui › Ton tour" } else { "depuis l'app Instagram" };
        match &done {
            Ok(place) => log.info(format!("{name} : {k} est prête ({place}) — publie-la {whereto} (prévue le {})", local(tz, slot))),
            Err(e) => log.error(format!("{name} (à publier à la main), {k} : {e}")),
        }
        changed = true;
        state::update_post(ws, k, |e| {
            for (_, i) in e.direct.iter_mut().filter(|(net, _)| nets.contains(net)) {
                match &done {
                    Ok(place) => {
                        i.state = DirectState::Draft;
                        i.url = None;
                        i.id = None;
                        // Brouillon prêt : le message dit où est la vidéo.
                        i.message = Some(place.clone());
                    }
                    Err(err) => {
                        i.message = Some(err.clone());
                        if late {
                            i.state = DirectState::Failed;
                        }
                    }
                }
            }
        })?;
    }
    Ok(changed)
}

/// Un post dont l'heure est passée attend encore un réseau : brouillon pas encore publié depuis
/// l'app (TikTok, YouTube, Instagram connecté) ou YouTube programmé pas encore confirmé public.
/// Ceux d'un compte pas connecté ne se suivent pas : l'utilisateur dit lui-même « C'est publié ».
pub fn following(ws: &Workspace) -> bool {
    let now = Utc::now();
    state::load(ws).is_ok_and(|s| {
        s.posts.values().any(|e| {
            e.slot.is_some_and(|t| t > now - Duration::days(super::settle::FOLLOW_DAYS) && t < now - Duration::minutes(super::settle::GRACE_MINUTES))
                && e.direct.values().any(|d| super::unlinked::readable(ws, d) && matches!(d.state, DirectState::Draft | DirectState::Scheduled))
        })
    })
}

/// Un brouillon à publier aujourd'hui.
#[derive(Debug, Clone, PartialEq)]
pub struct Todo {
    pub key: String,
    pub network: String,
    pub ready: bool,
}

/// Brouillons du jour (prêts ou en préparation), dans l'ordre des créneaux.
pub fn today(ws: &Workspace, tz: Tz) -> Vec<Todo> {
    let Ok(s) = state::load(ws) else {
        return Vec::new();
    };
    let day = local_date(tz, Utc::now());
    let mut list: Vec<(chrono::DateTime<Utc>, Todo)> = Vec::new();
    for (k, e) in &s.posts {
        let Some(slot) = e.slot.filter(|t| local_date(tz, *t) == day) else {
            continue;
        };
        if !matches!(e.status, Some(Status::Scheduled | Status::Published)) {
            continue;
        }
        for (net, d) in &e.direct {
            // TikTok est toujours un brouillon (même programmé avant le réglage des modes).
            if (d.manual || net == "tiktok") && matches!(d.state, DirectState::Waiting | DirectState::Draft) {
                list.push((slot, Todo { key: k.clone(), network: net.clone(), ready: d.state == DirectState::Draft }));
            }
        }
    }
    list.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.network.cmp(&b.1.network)));
    list.into_iter().map(|(_, t)| t).collect()
}

/// Posts de l'Atelier à publier aujourd'hui de ses mains (validés, qui ne partent pas seuls), avec le
/// texte à coller : la légende, le texte d'un post texte, les stickers d'une story.
fn hand_posts(ws: &Workspace, tz: Tz) -> Vec<(Todo, String)> {
    let day = local_date(tz, Utc::now()).format("%Y-%m-%d").to_string();
    let Ok(list) = super::drafts::list(ws) else {
        return Vec::new();
    };
    list.into_iter()
        .filter(|d| d.post && d.status == "ready" && !d.outside && (!d.auto || d.error.is_some()) && d.local_date.as_deref() == Some(day.as_str()))
        .map(|d| {
            let text = match d.format.as_str() {
                "text" => d.body.clone(),
                "story" => d.stickers.join("\n"),
                _ => d.caption.clone(),
            };
            (Todo { key: format!("{}/{}", d.game_id, d.id), network: d.channel.clone(), ready: d.phone.is_some() || !super::phone::has_visual(&d) }, text)
        })
        .collect()
}

/// Texte de la notification du jour.
pub fn session_text(todo: &[Todo], copied: bool) -> (String, String, String) {
    let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
    for t in todo {
        *counts.entry(label(&t.network)).or_default() += 1;
    }
    let waiting = todo.iter().filter(|t| !t.ready).count();
    (
        format!("{} brouillon{} à publier aujourd'hui", todo.len(), if todo.len() > 1 { "s" } else { "" }),
        counts.iter().map(|(n, c)| format!("{n} {c}")).collect::<Vec<_>>().join(" · "),
        format!(
            "Marketing Studio › Aujourd'hui › Ton tour : légendes à copier{}{}",
            if copied { " (celle-ci est déjà copiée)" } else { "" },
            if waiting > 0 { format!(", {waiting} encore en préparation") } else { String::new() }
        ),
    )
}

/// À l'heure choisie, une seule notification liste les brouillons du jour. S'il n'y en a qu'un,
/// sa légende est déjà dans le presse-papiers.
pub fn session(ws: &Workspace, studio: &Studio, tz: Tz, games: &[(Game, Vec<Post>)], log: &mut Logger) -> Result<()> {
    let now = Utc::now();
    let day = local_date(tz, now);
    let Ok(time) = parse_hhmm(&studio.draft_session_time) else {
        return Ok(());
    };
    let Some(at) = tz.from_local_datetime(&day.and_time(time)).earliest() else {
        return Ok(());
    };
    if now < at.with_timezone(&Utc) || now > start_of_local_day(tz, day) + Duration::days(1) {
        return Ok(());
    }
    if state::load(ws)?.draft_session == Some(day) {
        return Ok(());
    }
    state::update(ws, |s| s.draft_session = Some(day))?;
    let posts = hand_posts(ws, tz);
    let mut todo = today(ws, tz);
    todo.extend(posts.iter().map(|(t, _)| t.clone()));
    if todo.is_empty() {
        return Ok(());
    }
    // Une seule légende à copier : on la met dans le presse-papiers (YouTube a déjà la sienne).
    let mut copied = false;
    if let ([_], [(_, text)]) = (todo.as_slice(), posts.as_slice()) {
        copied = !text.trim().is_empty() && notify::copy(text).is_ok();
    } else if let [only] = todo.as_slice() {
        let found = only.key.split_once('/').and_then(|(unit, post_id)| {
            let (game, posts) = games.iter().find(|(g, _)| g.unit() == unit)?;
            Some((game, posts.iter().find(|p| p.id == post_id)?))
        });
        if let Some((game, post)) = found {
            let c = captions::build(game, post);
            let text = match only.network.as_str() {
                "tiktok" => Some(c.tiktok),
                "instagram" => Some(c.instagram),
                _ => None,
            };
            if let Some(t) = text {
                copied = notify::copy(&t).is_ok();
            }
        }
    }
    let (title, subtitle, mut body) = session_text(&todo, copied);
    // Le morceau à ajouter en finissant le brouillon (Instagram ou TikTok) : choisi avec Claude, ou la tendance TikTok du jour.
    let picks = super::music::load(ws).picks;
    let music = todo.iter().filter(|t| t.network == "tiktok" || t.network == "instagram").find_map(|t| picks.get(&t.key).map(|p| (t, p)));
    if let Some((t, p)) = music {
        let net = if t.network == "tiktok" { "TikTok" } else { "Instagram" };
        body.push_str(&format!(" · Musique {net} : « {} » — {}", p.title, p.artist));
    }
    if let Err(e) = notify::show(&title, &subtitle, &body) {
        log.error(format!("Notification des brouillons : {e:#}"));
    }
    log.info(format!("{title} ({subtitle})"));
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) fn studio(modes: &[(&str, &str)]) -> Studio {
        Studio {
            studio: "S".into(),
            timezone: "Europe/Paris".into(),
            platforms: vec![],
            schedule_ahead_days: 3,
            min_bank_days: 10,
            generate_batch: 7,
            daily_run_time: "09:00".into(),
            claude_model: None,
            claude_mode: None,
            claude_effort: None,
            generation_skills: vec![],
            studio_profile: None,
            studio_pillars: vec![],
            games: vec![],
            publish_modes: modes.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect(),
            draft_session_time: "18:00".into(),
        }
    }

    #[test]
    fn tiktok_is_always_a_draft_and_x_never() {
        let s = studio(&[("instagram", "draft"), ("x", "draft"), ("youtube", "auto")]);
        let g = crate::engine::plan::tests::game();
        assert!(is_draft(&s, &g, "tiktok") && is_draft(&s, &g, "instagram"));
        assert!(!is_draft(&s, &g, "youtube") && !is_draft(&s, &g, "x"));
        assert!(!is_draft(&studio(&[]), &g, "instagram"));
    }

    #[test]
    fn a_project_mode_wins_over_the_settings() {
        let s = studio(&[("instagram", "draft")]);
        let mut g = crate::engine::plan::tests::game();
        g.publish_modes.insert("instagram".into(), "auto".into());
        g.publish_modes.insert("youtube".into(), "draft".into());
        g.publish_modes.insert("tiktok".into(), "auto".into());
        assert!(!is_draft(&s, &g, "instagram") && is_draft(&s, &g, "youtube"));
        assert!(is_draft(&s, &g, "tiktok"), "TikTok reste un brouillon");
        assert_eq!(mode(&s, "instagram"), "draft", "les Réglages gardent leur valeur");
    }

    #[test]
    fn one_notification_sums_up_the_day() {
        let t = |n: &str, ready: bool| Todo { key: "jeu/a".into(), network: n.into(), ready };
        let (title, sub, body) = session_text(&[t("tiktok", true), t("instagram", false), t("tiktok", true)], false);
        assert_eq!(title, "3 brouillons à publier aujourd'hui");
        assert_eq!(sub, "Instagram 1 · TikTok 2");
        assert!(body.contains("1 encore en préparation"));
        let (title, _, body) = session_text(&[t("youtube", true)], true);
        assert_eq!(title, "1 brouillon à publier aujourd'hui");
        assert!(body.contains("déjà copiée"));
    }
}
