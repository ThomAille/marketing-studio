//! Envoi d'un post sur ses réseaux et suivi. Un réseau connecté dans l'app part en direct :
//! YouTube programmé chez YouTube, TikTok en brouillon le jour J, Instagram et X publiés par
//! l'app à l'heure prévue (due.rs). Un Instagram pas connecté est à publier à la main (unlinked.rs) ;
//! un autre réseau sans compte relié ne part pas.

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use super::captions;
use super::config::{self, Game, Post, Studio};
use super::connections;
use super::journal::Logger;
use super::state::{self, key, Direct, DirectState, PostState, Status};
use super::time::local_date;
use super::workspace::Workspace;
use super::{instagram, tiktok, unlinked, youtube};

pub(super) fn label(p: &str) -> &str {
    match p {
        "tiktok" => "TikTok",
        "instagram" => "Instagram",
        "youtube" => "YouTube",
        "x" => "X",
        "linkedin" => "LinkedIn",
        other => other,
    }
}

fn labels(ps: &[String]) -> String {
    ps.iter().map(|p| label(p)).collect::<Vec<_>>().join(", ")
}

pub(super) fn local(tz: Tz, t: DateTime<Utc>) -> String {
    t.with_timezone(&tz).format("%d/%m à %H:%M").to_string()
}

/// Clients ouverts à la demande pendant un passage, un par compte.
pub struct Publishers<'a> {
    pub(super) ws: &'a Workspace,
    youtube: HashMap<String, Result<youtube::Client, String>>,
    tiktok: HashMap<String, Result<tiktok::Client, String>>,
    instagram: HashMap<String, Result<instagram::Client, String>>,
}

impl<'a> Publishers<'a> {
    pub fn new(ws: &'a Workspace) -> Result<Self> {
        Ok(Self {
            ws,
            youtube: HashMap::new(),
            tiktok: HashMap::new(),
            instagram: HashMap::new(),
        })
    }

    /// Un moyen de publier existe : un compte relié sur au moins un réseau.
    pub fn any(&self) -> bool {
        connections::status(self.ws).connections.values().any(|a| !a.is_empty())
    }

    pub(super) async fn youtube(&mut self, account: &str) -> Result<&youtube::Client, String> {
        if !self.youtube.contains_key(account) {
            let c = youtube::Client::for_account(self.ws, account).await.map_err(|e| format!("{e:#}"));
            self.youtube.insert(account.to_string(), c);
        }
        self.youtube[account].as_ref().map_err(Clone::clone)
    }

    pub(super) async fn tiktok(&mut self, account: &str) -> Result<&tiktok::Client, String> {
        if !self.tiktok.contains_key(account) {
            let c = tiktok::Client::for_account(self.ws, account).await.map_err(|e| format!("{e:#}"));
            self.tiktok.insert(account.to_string(), c);
        }
        self.tiktok[account].as_ref().map_err(Clone::clone)
    }

    pub(super) async fn instagram(&mut self, account: &str) -> Result<&instagram::Client, String> {
        if !self.instagram.contains_key(account) {
            let c = instagram::Client::for_account(self.ws, account).await.map_err(|e| format!("{e:#}"));
            self.instagram.insert(account.to_string(), c);
        }
        self.instagram[account].as_ref().map_err(Clone::clone)
    }

}

/// Envoie un post sur tous ses réseaux (vidéo déjà rendue).
#[allow(clippy::too_many_arguments)]
pub async fn schedule(
    pubs: &mut Publishers<'_>,
    studio: &Studio,
    tz: Tz,
    game: &Game,
    post: &Post,
    slot: DateTime<Utc>,
    video: &Path,
    log: &mut Logger,
) -> Result<()> {
    let ws = pubs.ws;
    let unit = game.unit();
    let k = key(&unit, &post.id);
    let account = config::account_for(studio, game, post);
    let caps = captions::build(game, post);
    let mut direct = BTreeMap::new();
    let mut unlinked_nets = Vec::new();
    let mut problems = Vec::new();
    // Vidéo YouTube déjà envoyée pour ce créneau par un passage interrompu : on la garde.
    let previous = state::load(ws)?
        .posts
        .get(&k)
        .filter(|e| e.slot == Some(slot))
        .and_then(|e| e.direct.get("youtube").filter(|d| matches!(d.state, DirectState::Scheduled | DirectState::Draft) && d.account == account).cloned());
    let draft = |p: &str| super::manual::is_draft(studio, game, p);
    for p in config::auto_platforms(studio, game) {
        // Projet publié à la main : rien ne part d'ici, même sur un réseau relié.
        if game.publishes_by_hand() {
            if unlinked::VIDEO_NETWORKS.contains(&p.as_str()) {
                direct.insert(p, unlinked::entry(&account));
            }
            continue;
        }
        match p.as_str() {
            "youtube" if previous.is_some() => {
                direct.insert(p, previous.clone().expect("vérifié juste avant"));
            }
            "youtube" if connections::get(ws, "youtube", &account).is_some() => {
                let up = youtube::Upload {
                    video,
                    title: &caps.youtube_title,
                    description: &caps.youtube_description,
                    publish_at: slot,
                    language: &game.language,
                    draft: draft("youtube"),
                };
                let sent = match pubs.youtube(&account).await {
                    Ok(c) => c.upload(&up).await.map_err(|e| format!("{e:#}")),
                    Err(e) => Err(e),
                };
                match sent {
                    Ok(id) => {
                        let st = if draft("youtube") { DirectState::Draft } else { DirectState::Scheduled };
                        let d = Direct::new(st, &account, Some(id)).manual(draft("youtube"));
                        // Enregistré tout de suite : un passage interrompu ne renverra pas la vidéo.
                        state::update_post(ws, &k, |e| {
                            e.direct.insert("youtube".into(), d.clone());
                            e.slot = Some(slot);
                        })?;
                        direct.insert(p, d);
                    }
                    Err(e) => problems.push(format!("YouTube : {e}")),
                }
            }
            "tiktok" | "instagram" | "x" if connections::get(ws, &p, &account).is_some() => {
                let manual = draft(&p);
                direct.insert(p, Direct::new(DirectState::Waiting, &account, None).manual(manual));
            }
            _ => unlinked_nets.push(p),
        }
    }
    // Instagram sans compte connecté : à publier à la main.
    if unlinked_nets.iter().any(|p| p == unlinked::NETWORK) && unlinked::needed(ws, studio, game, post) {
        unlinked_nets.retain(|p| p != unlinked::NETWORK);
        direct.insert(unlinked::NETWORK.to_string(), unlinked::entry(&account));
    }
    // Les autres réseaux sans compte relié ne partent pas.
    if !unlinked_nets.is_empty() {
        if direct.is_empty() {
            problems.push(format!("{} : aucun compte relié", labels(&unlinked_nets)));
        } else {
            log.info(format!("{k} : {} non publié (aucun compte relié)", labels(&unlinked_nets)));
        }
    }

    if direct.is_empty() {
        let msg = if problems.is_empty() { "aucun réseau du projet n'est connecté".to_string() } else { problems.join(" ; ") };
        state::update_post(ws, &k, |e| e.last_error = Some(msg.clone()))?;
        log.error(format!("{k} : {msg}"));
        return Ok(());
    }
    let platforms: Vec<String> = direct.keys().cloned().collect();
    let error = (!problems.is_empty()).then(|| problems.join(" ; "));
    state::update_post(ws, &k, |e| {
        e.status = Some(Status::Scheduled);
        e.slot = Some(slot);
        e.platforms = platforms.clone();
        e.direct = direct.clone();
        e.results.clear();
        e.last_error = error.clone();
    })?;
    if game.publishes_by_hand() {
        log.info(format!("Programmé : {k} le {} — à publier toi-même sur {}", local(tz, slot), labels(&platforms)));
        return Ok(());
    }
    let mut routes = Vec::new();
    match direct.get("youtube") {
        Some(d) if d.manual => routes.push("YouTube en brouillon privé, à publier depuis YouTube Studio".to_string()),
        Some(_) => routes.push("YouTube en direct".to_string()),
        None => {}
    }
    if direct.contains_key("tiktok") {
        routes.push("TikTok en brouillon le jour même".to_string());
    }
    match direct.get("instagram") {
        Some(d) if d.unlinked => routes.push(unlinked::ROUTE.to_string()),
        Some(d) if d.manual => routes.push("Instagram en brouillon (vidéo dans Photos le jour même)".to_string()),
        Some(_) => routes.push("Instagram en direct à l'heure prévue".to_string()),
        None => {}
    }
    if direct.contains_key("x") {
        routes.push("X par Iris dans Chrome à l'heure prévue".to_string());
    }
    log.info(format!("Programmé : {k} le {} — {}", local(tz, slot), routes.join(", ")));
    for p in &problems {
        log.error(format!("{k} : {p}"));
    }
    Ok(())
}

/// Le jour d'un post, envoie son brouillon dans la boîte de réception TikTok du compte : au
/// passage quotidien de ce jour, sinon (passage manqué) dès trois heures avant l'heure prévue.
/// Hors passage quotidien, un brouillon refusé attend le passage suivant (5 brouillons par jour au plus).
/// La notification des brouillons du jour part à l'heure choisie (manual.rs).
pub async fn send_tiktok_drafts(pubs: &mut Publishers<'_>, tz: Tz, daily: bool, log: &mut Logger) -> Result<()> {
    let ws = pubs.ws;
    let snapshot = state::load(ws)?;
    let now = Utc::now();
    let today = local_date(tz, now);
    for (k, entry) in &snapshot.posts {
        if entry.status != Some(Status::Scheduled) {
            continue;
        }
        let Some(d) = entry.direct.get("tiktok").filter(|d| d.state == DirectState::Waiting && !d.unlinked) else {
            continue;
        };
        let Some(slot) = entry.slot else { continue };
        if local_date(tz, slot) > today || (!daily && (d.message.is_some() || now < slot - Duration::hours(3))) {
            continue;
        }
        let sent = if slot < now - Duration::days(2) {
            Err("brouillon pas envoyé à temps (aucun passage le jour prévu)".to_string())
        } else if let Some(render) = &entry.render {
            let video = ws.data().join(&render.video);
            match pubs.tiktok(&d.account).await {
                Ok(c) => c.send_draft(&video).await.map_err(|e| format!("{e:#}")),
                Err(e) => Err(e),
            }
        } else {
            Err("pas de vidéo".to_string())
        };
        let late = slot < now - Duration::days(2);
        match &sent {
            Ok(_) => {
                log.info(format!("TikTok : brouillon de {k} envoyé dans ta boîte de réception TikTok — publie-le depuis l'app (prévu le {})", local(tz, slot)))
            }
            Err(e) => log.error(format!("TikTok, {k} : {e}")),
        }
        state::update_post(ws, k, |e| {
            if let Some(t) = e.direct.get_mut("tiktok") {
                match &sent {
                    Ok(id) => {
                        t.state = DirectState::Draft;
                        t.id = Some(id.clone());
                        t.message = None;
                    }
                    Err(err) => {
                        t.message = Some(err.clone());
                        if late {
                            t.state = DirectState::Failed;
                        }
                    }
                }
            }
        })?;
    }
    Ok(())
}

/// Annule ce qui peut l'être : la vidéo YouTube encore privée.
/// Un brouillon TikTok déjà dans la boîte de réception ne se retire que depuis l'app TikTok.
pub async fn cancel(ws: &Workspace, entry: &PostState) -> Result<()> {
    if let Some(d) = entry.direct.get("youtube").filter(|d| matches!(d.state, DirectState::Scheduled | DirectState::Draft)) {
        if let Some(id) = &d.id {
            youtube::Client::for_account(ws, &d.account).await?.delete(id).await?;
        }
    }
    Ok(())
}
