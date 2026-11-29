//! Suivi des posts dont l'heure est passée : publiés, en échec ou encore en cours, réseau par
//! réseau (Upload-Post, YouTube en direct, brouillons TikTok, Instagram et X publiés par due.rs).

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use std::collections::{BTreeMap, HashMap};

use super::config::{Game, Post};
use super::journal::Logger;
use super::publish::{label, local, Publishers};
use super::state::{self, Direct, DirectState, PlatformResult, PostState, Status};
use super::{tiktok, youtube};

/// Ce que l'interface montre pour un réseau publié en direct, une fois son sort connu.
fn result_of(d: &Direct) -> Option<PlatformResult> {
    let r = |success: bool, message: Option<String>| Some(PlatformResult { success, url: d.url.clone(), message });
    match d.state {
        DirectState::Published => r(true, None),
        DirectState::Failed => r(false, d.message.clone().or_else(|| Some("échec".into()))),
        DirectState::Draft => r(true, Some("brouillon dans ta boîte de réception TikTok : à publier depuis l'app".into())),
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
            d.message = Some("YouTube a gardé la vidéo en privé : regarde dans YouTube Studio (le projet Google doit peut-être passer l'audit de l'API)".into());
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
async fn settle_upload(
    pubs: &Publishers<'_>,
    entry: &PostState,
    stale: bool,
    log: &mut Logger,
) -> Option<BTreeMap<String, PlatformResult>> {
    let Some(job) = &entry.job_id else { return Some(BTreeMap::new()) };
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

/// Met à jour les posts dont l'heure est passée : publiés, en échec ou toujours en cours. Suit
/// aussi quelques jours les brouillons TikTok, jusqu'à ce qu'ils soient publiés depuis l'app.
pub async fn settle(pubs: &mut Publishers<'_>, games: &[(Game, Vec<Post>)], tz: Tz, log: &mut Logger) -> Result<()> {
    let ws = pubs.ws;
    let snapshot = state::load(ws)?;
    let now = Utc::now();
    let handles: HashMap<&str, &str> = games
        .iter()
        .filter_map(|(g, _)| g.socials.iter().find(|s| s.platform == "tiktok").map(|s| (g.id.as_str(), s.profile.as_str())))
        .collect();
    for (k, entry) in &snapshot.posts {
        let Some(slot) = entry.slot else { continue };
        let scheduled = entry.status == Some(Status::Scheduled);
        let follow = entry.status == Some(Status::Published)
            && entry.direct.get("tiktok").is_some_and(|d| d.state == DirectState::Draft)
            && slot > now - Duration::days(3);
        if !(scheduled || follow) || slot > now - Duration::minutes(10) {
            continue;
        }
        let stale = slot < now - Duration::days(2);
        let handle = k.split_once('/').and_then(|(g, _)| handles.get(g).copied());
        let mut direct = entry.direct.clone();
        let mut pending = false;
        for (net, d) in direct.iter_mut() {
            match (net.as_str(), d.state) {
                ("youtube", DirectState::Scheduled) => pending |= settle_youtube(pubs, d, slot, now, log).await,
                ("tiktok", DirectState::Draft) => settle_tiktok(pubs, d, handle, log).await,
                (_, DirectState::Waiting | DirectState::Sending) => pending = true,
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
            if let Some(r) = result_of(d) {
                results.insert(net.clone(), r);
            }
        }
        if pending || follow {
            if follow && direct.get("tiktok").is_some_and(|d| d.state == DirectState::Published) {
                log.info(format!("TikTok : {k} publié depuis l'app"));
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
        assert!(result_of(&d).is_none());
        d.state = DirectState::Draft;
        assert!(result_of(&d).unwrap().success);
        d.state = DirectState::Failed;
        d.message = Some("refusée".into());
        let r = result_of(&d).unwrap();
        assert!(!r.success);
        assert_eq!(r.message.as_deref(), Some("refusée"));
    }
}
