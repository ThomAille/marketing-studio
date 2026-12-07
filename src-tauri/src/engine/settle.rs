//! Suivi des posts dont l'heure est passée : publiés, en échec ou encore en cours, réseau par
//! réseau (Upload-Post, YouTube en direct, brouillons TikTok, Instagram et X publiés par due.rs).

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use std::collections::{BTreeMap, HashMap};

use super::captions;
use super::config::{Game, Post};
use super::journal::Logger;
use super::publish::{label, local, Publishers};
use super::state::{self, Direct, DirectState, PlatformResult, PostState, Status};
use super::{tiktok, youtube};

/// Ce que l'interface montre pour un réseau publié en direct, une fois son sort connu.
fn result_of(net: &str, d: &Direct) -> Option<PlatformResult> {
    let r = |success: bool, message: Option<String>| Some(PlatformResult { success, url: d.url.clone(), message });
    // Compte pas connecté : rien à attendre de l'API, l'utilisateur publie lui-même.
    if d.unlinked && matches!(d.state, DirectState::Waiting | DirectState::Draft) {
        return r(true, Some("à publier toi-même sur instagram.com (compte pas connecté)".into()));
    }
    match d.state {
        DirectState::Published => r(true, None),
        DirectState::Failed => r(false, d.message.clone().or_else(|| Some("échec".into()))),
        DirectState::Draft => r(
            true,
            Some(match net {
                "youtube" => "brouillon privé sur ta chaîne : à publier depuis YouTube Studio".into(),
                "instagram" => format!("brouillon : vidéo dans {}, à publier depuis l'app Instagram", d.message.as_deref().unwrap_or("Photos")),
                _ => "brouillon dans ta boîte de réception TikTok : à publier depuis l'app".into(),
            }),
        ),
        DirectState::Waiting | DirectState::Sending | DirectState::Scheduled => None,
    }
}

/// Met à jour un réseau YouTube programmé. Renvoie vrai s'il faut encore attendre.
async fn settle_youtube(pubs: &mut Publishers<'_>, d: &mut Direct, slot: DateTime<Utc>, now: DateTime<Utc>, log: &mut Logger) -> bool {
    let stale = slot < now - Duration::days(2);
    let id = d.id.clone().unwrap_or_default();
    let state = match pubs.youtube(&d.account).await {
        Ok(c) => c.state(&id).await.map_err(|e| format!("{e:#}")),
        Err(e) => Err(e),
    };
    match state {
        Err(e) => {
            log.error(format!("Statut YouTube : {e}"));
            if stale {
                d.state = DirectState::Failed;
                d.message = Some(e);
            }
            !stale
        }
        Ok(None) => {
            d.state = DirectState::Failed;
            d.message = Some("vidéo supprimée de YouTube".into());
            false
        }
        Ok(Some(v)) if matches!(v.upload.as_str(), "failed" | "rejected" | "deleted") => {
            d.state = DirectState::Failed;
            d.message = Some(format!("refusée par YouTube{}", v.reason.map(|r| format!(" ({r})")).unwrap_or_default()));
            false
        }
        Ok(Some(v)) if v.privacy == "public" => {
            d.state = DirectState::Published;
            d.url = Some(youtube::video_url(&id));
            d.message = None;
            false
        }
        Ok(Some(v)) if v.upload == "processed" && slot < now - Duration::hours(3) => {
            d.state = DirectState::Failed;
            d.message =
                Some("YouTube a gardé la vidéo en privé : regarde dans YouTube Studio (le projet Google doit peut-être passer l'audit de l'API)".into());
            false
        }
        Ok(Some(_)) if stale => {
            d.state = DirectState::Failed;
            d.message = Some("toujours en traitement chez YouTube deux jours après".into());
            false
        }
        Ok(Some(_)) => true,
    }
}

/// Brouillon YouTube (privé sans date) : l'utilisateur l'a-t-il rendu public ?
async fn settle_youtube_draft(pubs: &mut Publishers<'_>, d: &mut Direct, log: &mut Logger) {
    let Some(id) = d.id.clone() else { return };
    let state = match pubs.youtube(&d.account).await {
        Ok(c) => c.state(&id).await.map_err(|e| format!("{e:#}")),
        Err(e) => Err(e),
    };
    match state {
        Err(e) => log.error(format!("Statut YouTube : {e}")),
        Ok(None) => {
            d.state = DirectState::Failed;
            d.message = Some("brouillon supprimé de YouTube".into());
        }
        Ok(Some(v)) if v.privacy == "public" => {
            d.state = DirectState::Published;
            d.url = Some(youtube::video_url(&id));
            d.message = None;
        }
        Ok(_) => {}
    }
}

/// Texte comparable d'une légende : minuscules, espaces simples, sans hashtags, apostrophes et
/// guillemets droits (l'iPhone les rend typographiques quand on colle la légende).
fn caption_key(s: &str) -> String {
    let straight: String = s
        .chars()
        .map(|c| match c {
            '\u{2018}' | '\u{2019}' | '\u{02BC}' => '\'',
            '\u{201C}' | '\u{201D}' => '"',
            c => c,
        })
        .collect();
    let words: Vec<String> = straight.replace('…', "...").split_whitespace().filter(|w| !w.starts_with('#')).map(|w| w.to_lowercase()).collect();
    words.join(" ").chars().take(60).collect()
}

/// Brouillon Instagram : l'utilisateur l'a-t-il publié ? On cherche le Reel par le début de sa légende.
async fn settle_instagram_draft(pubs: &mut Publishers<'_>, d: &mut Direct, caption: &str, slot: DateTime<Utc>, log: &mut Logger) {
    let want: String = caption_key(caption).chars().take(40).collect();
    if want.chars().count() < 12 {
        return;
    }
    let media = match pubs.instagram(&d.account).await {
        Ok(c) => c.recent_media().await.map_err(|e| format!("{e:#}")),
        Err(e) => Err(e),
    };
    match media {
        Err(e) => log.error(format!("Médias Instagram : {e}")),
        Ok(list) => {
            let found = list.into_iter().find(|(_, cap, _, at)| at.is_none_or(|t| t > slot - Duration::hours(24)) && caption_key(cap).starts_with(&want));
            if let Some((id, _, url, _)) = found {
                d.state = DirectState::Published;
                d.id = Some(id);
                d.url = url;
                d.message = None;
                // Reel retrouvé par l'API : ses commentaires et ses chiffres sont lus comme les autres.
                d.unlinked = false;
            }
        }
    }
}

/// Met à jour un brouillon TikTok (publié depuis l'app ? refusé ?).
async fn settle_tiktok(pubs: &mut Publishers<'_>, d: &mut Direct, handle: Option<&str>, log: &mut Logger) {
    let Some(id) = d.id.clone() else { return };
    let status = match pubs.tiktok(&d.account).await {
        Ok(c) => c.status(&id).await.map_err(|e| format!("{e:#}")),
        Err(e) => Err(e),
    };
    match status {
        Err(e) => log.error(format!("Statut TikTok : {e}")),
        Ok(s) if s.status == "PUBLISH_COMPLETE" => {
            d.state = DirectState::Published;
            d.url = s.post_ids.first().and_then(|p| tiktok::video_url(handle, p));
            d.message = None;
        }
        Ok(s) if s.status == "FAILED" => {
            d.state = DirectState::Failed;
            d.message = Some(format!("refusé par TikTok ({})", s.fail_reason.unwrap_or_else(|| "sans détail".into())));
        }
        Ok(_) => {}
    }
}

/// Réseaux passés par Upload-Post : résultats, ou `None` s'il faut encore attendre.
async fn settle_upload(pubs: &Publishers<'_>, entry: &PostState, stale: bool, log: &mut Logger) -> Option<BTreeMap<String, PlatformResult>> {
    let Some(job) = &entry.job_id else {
        return Some(BTreeMap::new());
    };
    let mine: Vec<&String> = entry.platforms.iter().filter(|p| !entry.direct.contains_key(*p)).collect();
    let fail_all = |msg: String| -> BTreeMap<String, PlatformResult> {
        mine.iter().map(|p| ((*p).clone(), PlatformResult { success: false, url: None, message: Some(msg.clone()) })).collect()
    };
    let Some(client) = &pubs.upload else {
        return stale.then(|| fail_all("clé Upload-Post retirée : statut inconnu".into()));
    };
    let status = match client.status(job).await {
        Ok(s) => s,
        Err(e) => {
            log.error(format!("Statut Upload-Post : {e:#}"));
            return stale.then(|| fail_all(format!("{e:#}")));
        }
    };
    let failed = matches!(status.status.as_str(), "failed" | "error");
    let done = failed || matches!(status.status.as_str(), "completed" | "success" | "done" | "finished");
    if !done {
        return stale.then(|| fail_all(format!("statut « {} » deux jours après l'heure prévue", status.status)));
    }
    let mut results: BTreeMap<String, PlatformResult> = status.results.into_iter().collect();
    if results.is_empty() {
        for p in mine {
            results.insert(p.clone(), PlatformResult { success: !failed, url: None, message: failed.then(|| "échec".into()) });
        }
    }
    Some(results)
}

/// Jours pendant lesquels on regarde si un brouillon a été publié depuis l'app du réseau.
pub const FOLLOW_DAYS: i64 = 7;

/// Minutes après l'heure du post avant de regarder où il en est. Regarder tôt ne coûte rien (un
/// réseau qui n'a pas encore publié reste « en attente ») ; plus long, un post publié à 18:00 n'était
/// vu qu'au passage suivant, jusqu'à 25 minutes plus tard (passage toutes les 15 min).
pub const GRACE_MINUTES: i64 = 2;

/// Met à jour les posts dont l'heure est passée : publiés, en échec ou toujours en cours. Suit
/// aussi les brouillons (TikTok, YouTube, Instagram) jusqu'à ce qu'ils soient publiés depuis l'app.
pub async fn settle(pubs: &mut Publishers<'_>, games: &[(Game, Vec<Post>)], tz: Tz, log: &mut Logger) -> Result<()> {
    let ws = pubs.ws;
    let snapshot = state::load(ws)?;
    let now = Utc::now();
    let handles: HashMap<String, &str> =
        games.iter().filter_map(|(g, _)| g.socials.iter().find(|s| s.platform == "tiktok").map(|s| (g.unit(), s.profile.as_str()))).collect();
    for (k, entry) in &snapshot.posts {
        let Some(slot) = entry.slot else { continue };
        let scheduled = entry.status == Some(Status::Scheduled);
        // Brouillons publiés à la main depuis l'app du réseau : suivis une semaine.
        let follow =
            entry.status == Some(Status::Published) && entry.direct.values().any(|d| d.state == DirectState::Draft) && slot > now - Duration::days(FOLLOW_DAYS);
        if !(scheduled || follow) || slot > now - Duration::minutes(GRACE_MINUTES) {
            continue;
        }
        let stale = slot < now - Duration::days(2);
        let handle = k.split_once('/').and_then(|(unit, _)| handles.get(unit).copied());
        let instagram_caption = k.split_once('/').and_then(|(unit, post_id)| {
            let (game, posts) = games.iter().find(|(g, _)| g.unit() == unit)?;
            Some(captions::build(game, posts.iter().find(|p| p.id == post_id)?).instagram)
        });
        let mut direct = entry.direct.clone();
        let mut pending = false;
        for (net, d) in direct.iter_mut() {
            match (net.as_str(), d.state) {
                ("youtube", DirectState::Scheduled) => pending |= settle_youtube(pubs, d, slot, now, log).await,
                ("tiktok", DirectState::Draft) => settle_tiktok(pubs, d, handle, log).await,
                ("youtube", DirectState::Draft) => settle_youtube_draft(pubs, d, log).await,
                // Compte pas connecté : aucun appel à l'API Instagram, le post n'attend pas (unlinked.rs).
                ("instagram", DirectState::Draft) if super::unlinked::readable(ws, d) => {
                    if let Some(c) = &instagram_caption {
                        settle_instagram_draft(pubs, d, c, slot, log).await;
                    }
                }
                (_, DirectState::Waiting | DirectState::Sending) if !d.unlinked => pending = true,
                _ => {}
            }
        }
        let upload = if scheduled { settle_upload(pubs, entry, stale, log).await } else { Some(BTreeMap::new()) };
        let mut results = entry.results.clone();
        match upload {
            Some(r) => results.extend(r),
            None => pending = true,
        }
        for (net, d) in &direct {
            if let Some(r) = result_of(net, d) {
                results.insert(net.clone(), r);
            }
        }
        if pending || follow {
            for (net, d) in &direct {
                let was = entry.direct.get(net).map(|x| x.state);
                if d.state == DirectState::Published && was == Some(DirectState::Draft) {
                    log.info(format!("{} : {k} publié depuis l'app", label(net)));
                }
            }
            state::update_post(ws, k, |e| {
                e.direct = direct.clone();
                e.results = results.clone();
            })?;
            continue;
        }
        let outcome = if results.values().any(|r| r.success) { Status::Published } else { Status::Failed };
        let failures: Vec<String> = results
            .iter()
            .filter(|(_, r)| !r.success)
            .map(|(p, r)| format!("{} : {}", label(p), r.message.clone().unwrap_or_else(|| "échec".into())))
            .collect();
        let message = (!failures.is_empty()).then(|| failures.join(" ; "));
        state::update_post(ws, k, |e| {
            e.status = Some(outcome);
            e.direct = direct.clone();
            e.results = results.clone();
            e.last_error = message.clone();
        })?;
        match outcome {
            Status::Published => log.info(format!("Publié : {k} ({}){}", local(tz, slot), message.map(|m| format!(" — {m}")).unwrap_or_default())),
            _ => log.error(format!("Échec de publication : {k} — {}", message.unwrap_or_default())),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_settled_direct_networks_show_a_result() {
        let mut d = Direct::new(DirectState::Scheduled, "studio", Some("abc".into()));
        assert!(result_of("youtube", &d).is_none());
        d.state = DirectState::Draft;
        assert!(result_of("tiktok", &d).unwrap().success);
        assert!(result_of("youtube", &d).unwrap().message.unwrap().contains("YouTube Studio"));
        d.state = DirectState::Failed;
        d.message = Some("refusée".into());
        let r = result_of("youtube", &d).unwrap();
        assert!(!r.success);
        assert_eq!(r.message.as_deref(), Some("refusée"));
    }

    #[test]
    fn captions_match_without_hashtags_or_spacing() {
        let ours = "Le roi est mort.  Un seul suspect ment…\n\nQui ?\n\nGratuit · lien en bio\n.\n#quiatueleroi #enigme";
        let pasted = "le roi est mort. Un seul suspect ment… Qui ? Gratuit · lien en bio #enigme";
        let want: String = caption_key(ours).chars().take(40).collect();
        assert!(caption_key(pasted).starts_with(&want));
        // Apostrophes typographiques de l'iPhone
        let ours = "Au pied du sapin, il n'y a plus de cadeaux ! Tout le mois de décembre…";
        let pasted = "Au pied du sapin, il n\u{2019}y a plus de cadeaux ! Tout le mois de décembre...";
        assert_eq!(caption_key(ours), caption_key(pasted));
    }
}
