//! Le stock : des contenus validés, sans date (moment.rs). L'utilisateur y pioche quand il veut : il en envoie
//! plusieurs d'un coup sur son téléphone (Photos, avec leur légende), les programme lui-même dans l'app du
//! réseau, et le dit ici : l'app les montre alors à leur date et n'envoie rien.

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::collections::BTreeMap;

use super::config;
use super::journal::Logger;
use super::state::{self, Direct, DirectState, PlatformResult, Status};
use super::workspace::Workspace;
use super::{atelier, drafts, manual, moment, notify, phone, pipeline, textposts, time, unlinked};

/// Ce qu'a donné l'envoi d'un contenu sur le téléphone.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sent {
    pub id: String,
    pub place: Option<String>,
    pub error: Option<String>,
}

/// Le post de posts.json d'une vidéo du calendrier, donnée par son id ou celui de l'atelier.
fn post_of(ws: &Workspace, project: &str, id: &str) -> Result<String> {
    let pid = if atelier::exists(ws, project, id) { atelier::linked_post(ws, project, id) } else { Some(id.to_string()) };
    let pid = pid.ok_or_else(|| anyhow!("Valide d'abord cette vidéo"))?;
    if !atelier::is_validated(ws, project, id)? {
        bail!("Valide d'abord cette vidéo");
    }
    Ok(pid)
}

async fn video_to_phone(ws: &Workspace, project: &str, id: &str, log: &mut Logger) -> Result<String> {
    let pid = post_of(ws, project, id)?;
    // Montée si elle ne l'est pas encore, ou refaite si l'identité du projet a changé depuis.
    pipeline::render_one(ws, project, &pid, log).await?;
    let k = state::key(project, &pid);
    let render = state::load(ws)?.posts.get(&k).and_then(|e| e.render.clone()).ok_or_else(|| anyhow!("la vidéo n'est pas montée"))?;
    let ctx = pipeline::load_ctx(ws)?;
    let (game, post) = ctx.find(project, &pid).ok_or_else(|| anyhow!("vidéo introuvable"))?;
    let caption = manual::caption_for(game, post, &unlinked::by_hand(&ctx.studio, game));
    let place = notify::files_to_photos(ws, &manual::files(ws, &k, &render), &caption).await?;
    state::update_post(ws, &k, |e| {
        e.phone = Some(place.clone());
        // Déjà programmée à la main : la préparation du jour venu est faite.
        for d in e.direct.values_mut().filter(|d| d.unlinked && d.state == DirectState::Waiting) {
            d.state = DirectState::Draft;
            d.message = Some(place.clone());
        }
    })?;
    Ok(place)
}

/// Envoie ces contenus sur le téléphone, l'un après l'autre ; un échec n'arrête pas les suivants.
pub async fn to_phone(ws: &Workspace, project: &str, ids: &[String], log: &mut Logger) -> Vec<Sent> {
    let mut out = Vec::new();
    for id in ids {
        let done = if moment::is_video(ws, project, id) { video_to_phone(ws, project, id, log).await } else { phone::send_now(ws, project, id).await };
        match &done {
            Ok(place) => log.info(format!("{project}/{id} : sur le téléphone ({place})")),
            Err(e) => log.error(format!("{project}/{id} : pas arrivé sur le téléphone : {e:#}")),
        }
        out.push(match done {
            Ok(place) => Sent { id: id.clone(), place: Some(place), error: None },
            Err(e) => Sent { id: id.clone(), place: None, error: Some(format!("{e:#}")) },
        });
    }
    out
}

/// La légende à coller (le texte, pour un post texte).
pub fn caption(ws: &Workspace, project: &str, id: &str) -> Result<String> {
    if !moment::is_video(ws, project, id) {
        let d = drafts::one(ws, project, id)?;
        return Ok(if d.format == "text" { d.body } else { d.caption });
    }
    let pid = post_of(ws, project, id)?;
    let studio = config::load_studio(ws)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let post = posts.iter().find(|p| p.id == pid).ok_or_else(|| anyhow!("Vidéo introuvable : {pid}"))?;
    Ok(manual::caption_for(&game, post, &unlinked::by_hand(&studio, &game)))
}

/// Les réseaux où va une vidéo du projet, notés comme publiés par l'utilisateur.
fn by_hand(ws: &Workspace, project: &str, post_id: &str, state: DirectState) -> Result<BTreeMap<String, Direct>> {
    let studio = config::load_studio(ws)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let post = posts.iter().find(|p| p.id == post_id).ok_or_else(|| anyhow!("Vidéo introuvable : {post_id}"))?;
    let account = config::account_for(&studio, &game, post);
    let direct: BTreeMap<_, _> = unlinked::by_hand(&studio, &game).into_iter().map(|p| (p, Direct::new(state, &account, None).manual(true).unlinked(true))).collect();
    if direct.is_empty() {
        bail!("Ce projet n'a pas de réseau pour ses vidéos (page Réseaux)");
    }
    Ok(direct)
}

/// « Programmé dans Instagram » : l'utilisateur l'a programmé lui-même à cette heure, dans l'app du réseau.
pub async fn outside(ws: &Workspace, project: &str, id: &str, at: &str) -> Result<()> {
    let tz = time::parse_tz(&config::load_studio(ws)?.timezone)?;
    let t: DateTime<Utc> = textposts::parse_slot(tz, at).ok_or_else(|| anyhow!("Heure invalide : {at}"))?;
    if !moment::is_validated(ws, project, id)? {
        bail!("Valide d'abord ce contenu");
    }
    if !moment::is_video(ws, project, id) {
        return textposts::outside(ws, tz, project, id, t);
    }
    let pid = post_of(ws, project, id)?;
    let direct = by_hand(ws, project, &pid, DirectState::Scheduled)?;
    atelier::release(ws, project, &pid).await?;
    state::update_post(ws, &state::key(project, &pid), |e| {
        e.status = Some(Status::Scheduled);
        e.slot = Some(t);
        e.platforms = direct.keys().cloned().collect();
        e.direct = direct;
        e.when = None;
    })?;
    unlinked::settle_outside(ws)?;
    Ok(())
}

/// « C'est publié » d'une vidéo du stock : il l'a mise en ligne lui-même, sans date prévue.
pub async fn published(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    if !moment::is_video(ws, project, id) {
        return textposts::set_status(ws, project, id, "done", None, None);
    }
    let pid = post_of(ws, project, id)?;
    let direct = by_hand(ws, project, &pid, DirectState::Published)?;
    atelier::release(ws, project, &pid).await?;
    state::update_post(ws, &state::key(project, &pid), |e| {
        e.status = Some(Status::Published);
        e.slot = Some(Utc::now());
        e.platforms = direct.keys().cloned().collect();
        e.results = direct.keys().map(|n| (n.clone(), PlatformResult { success: true, ..Default::default() })).collect();
        e.direct = direct;
        e.when = None;
    })
}
