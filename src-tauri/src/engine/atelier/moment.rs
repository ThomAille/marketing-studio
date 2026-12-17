//! Le moment d'une vidéo (moment.rs) : un souhait noté dans son suivi tant qu'elle n'est pas validée, puis
//! dans data/state.json. Là où l'utilisateur valide, une vidéo validée a toujours une date (ou reste en
//! stock) et n'en change pas toute seule ; là où l'app publie seule, « le prochain créneau libre » la met en
//! tête de la file et « suite » à la fin.

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use serde_json::Value;

use super::super::config::{self, Game, Post};
use super::super::moment::{self, Choice, Set, When};
use super::super::state::{self, DirectState, State, Status};
use super::super::workspace::Workspace;
use super::super::{approval, plan};
use super::content::{is_published, keys, same_post, unschedule};
use super::{check_project, exists, load_meta, open_post, save_meta, to_calendar, work_or_last, Meta};

/// Jusqu'où chercher un créneau libre.
pub(super) const PLAN_DAYS: i64 = 180;

/// Le créneau que prendrait ce post, déjà dans posts.json ou pas : le premier libre là où l'utilisateur
/// valide, celui de la tête de file ailleurs (`last` : celui de la fin).
pub(super) fn free_slot(tz: Tz, game: &Game, posts: &[Post], st: &State, post: &Post, last: bool, now: DateTime<Utc>) -> Option<DateTime<Utc>> {
    let mut posts: Vec<Post> = posts.iter().filter(|p| p.id != post.id).cloned().collect();
    let at = if last || approval::needed(game) { posts.len() } else { 0 };
    posts.insert(at, post.clone());
    let mut st = st.clone();
    let mine = state::PostState { approved: Some(approval::mark(post)), ..Default::default() };
    st.posts.insert(state::key(&game.id, &post.id), mine);
    let plan = plan::build_plan(tz, &[(game.clone(), posts)], &st, now, now + Duration::days(PLAN_DAYS)).ok()?;
    plan.items.into_iter().find(|i| i.post_id == post.id).map(|i| i.slot)
}

fn chosen(st: &State, project: &str, post_id: &str) -> Option<When> {
    st.posts.get(&state::key(project, post_id)).and_then(|e| e.when)
}

/// Le moment qu'une nouvelle version reprend à celle d'avant, pas encore sortie : son choix, ou la date où
/// elle allait partir (là où l'app publie seule, c'est sa place dans la file qu'elle reprend).
fn kept(tz: Tz, game: &Game, posts: &[Post], st: &State, post_id: &str, now: DateTime<Utc>) -> Option<When> {
    if let Some(w) = chosen(st, &game.id, post_id) {
        return Some(w).filter(|w| w.missed(now).is_none());
    }
    if !approval::needed(game) {
        return None;
    }
    let sent = st.posts.get(&state::key(&game.id, post_id)).filter(|e| e.status == Some(Status::Scheduled)).and_then(|e| e.slot);
    let planned = || plan::build_plan(tz, &[(game.clone(), posts.to_vec())], st, now, now + Duration::days(PLAN_DAYS)).ok()?.items.into_iter().find(|i| i.post_id == post_id).map(|i| i.slot);
    sent.or_else(planned).filter(|t| *t > now).map(When::At)
}

/// Le post du calendrier qui porte la version en cours, validée et pas encore sortie.
fn validated<'a>(ws: &Workspace, project: &str, id: &str, meta: &Meta, game: &Game, posts: &'a [Post], st: &State) -> Option<&'a Post> {
    let saved = posts.iter().find(|p| Some(&p.id) == meta.post_id.as_ref())?;
    let work = work_or_last(ws, project, id, meta).ok().flatten()?;
    (same_post(&work, saved) && !is_published(st, project, &saved.id) && !approval::awaits(game, st, saved)).then_some(saved)
}

/// Ce que l'éditeur montre de son moment : le choix en vigueur, la date manquée, et les créneaux qu'elle prendrait.
#[derive(Debug, Clone, Default)]
pub(super) struct Shown {
    pub when: Option<When>,
    pub missed: Option<DateTime<Utc>>,
    pub free: Option<DateTime<Utc>>,
    pub last: Option<DateTime<Utc>>,
}

pub(super) fn shown(ws: &Workspace, tz: Tz, game: &Game, posts: &[Post], st: &State, meta: &Meta, work: &Value, now: DateTime<Utc>) -> Shown {
    let mut game = game.clone();
    moment::hold(ws, tz, &mut game);
    // Une vidéo sortie repart sous un autre id : son prochain créneau est celui d'un nouveau post.
    let out = meta.post_id.as_deref().is_some_and(|pid| is_published(st, &game.id, pid));
    let mut post: Option<Post> = serde_json::from_value(work.clone()).ok();
    if let Some(p) = post.as_mut() {
        p.id = if out { format!("{}-suite", p.id) } else { meta.post_id.clone().unwrap_or_else(|| p.id.clone()) };
    }
    let slot = |last| post.as_ref().and_then(|p| free_slot(tz, &game, posts, st, p, last, now));
    let open = meta.post_id.as_deref().filter(|_| !out);
    Shown {
        when: meta.when.or_else(|| open.and_then(|pid| kept(tz, &game, posts, st, pid, now))),
        missed: open.and_then(|pid| chosen(st, &game.id, pid)).and_then(|w| w.missed(now)),
        free: slot(false),
        last: if approval::needed(&game) { None } else { slot(true) },
    }
}

/// Rien n'est en train de partir, et rien n'est déjà en ligne : on peut changer sa date.
fn movable(st: &State, project: &str, post_id: &str) -> Result<()> {
    for k in keys(st, project, post_id) {
        for (net, d) in &st.posts[&k].direct {
            let net = super::super::publish::label(net);
            match d.state {
                DirectState::Sending => bail!("{net} : l'envoi est en cours, attends qu'il finisse"),
                DirectState::Published => bail!("Elle est déjà sur {net} : sa date ne change plus"),
                _ => {}
            }
        }
    }
    Ok(())
}

/// Elle n'est plus programmée nulle part, et repart de zéro si un envoi avait échoué ou si elle avait été retirée.
async fn clear(ws: &Workspace, project: &str, post_id: &str) -> Result<()> {
    unschedule(ws, project, post_id).await?;
    for k in keys(&state::load(ws)?, project, post_id) {
        state::update_post(ws, &k, |e| {
            if matches!(e.status, Some(Status::Failed | Status::Skipped)) {
                e.status = None;
                e.slot = None;
                e.platforms.clear();
                e.direct.clear();
                e.results.clear();
            }
            e.last_error = None;
        })?;
    }
    Ok(())
}

/// Retire une vidéo validée de ce qui était prévu (stock.rs) : refusé si un envoi est en cours ou déjà en ligne.
pub async fn release(ws: &Workspace, project: &str, post_id: &str) -> Result<()> {
    movable(&state::load(ws)?, project, post_id)?;
    clear(ws, project, post_id).await
}

/// Sa place dans la file : avant les vidéos pas encore programmées, ou à la fin.
fn requeue(ws: &Workspace, project: &str, post_id: &str, last: bool) -> Result<()> {
    let st = state::load(ws)?;
    let mut posts = config::load_posts(ws, project)?;
    let Some(i) = posts.iter().position(|p| p.id == post_id) else { return Ok(()) };
    let post = posts.remove(i);
    let unsent = |p: &Post| st.posts.get(&state::key(project, &p.id)).is_none_or(|e| e.status.is_none());
    let at = if last { posts.len() } else { posts.iter().position(unsent).unwrap_or(posts.len()) };
    posts.insert(at, post);
    config::save_posts(ws, project, &posts)
}

/// Voir moment::set.
pub async fn set_moment(ws: &Workspace, tz: Tz, project: &str, id: &str, wanted: Option<Choice>, validate: bool, now: DateTime<Utc>) -> Result<Set> {
    check_project(ws, project)?;
    let id = if exists(ws, project, id) { id.to_string() } else { open_post(ws, project, id)? };
    let mut meta = load_meta(ws, project, &id)?;
    let mut game = config::load_game(ws, project)?;
    moment::hold(ws, tz, &mut game);
    let posts = config::load_posts(ws, project)?;
    let st = state::load(ws)?;
    let standing = validated(ws, project, &id, &meta, &game, &posts, &st).map(|p| p.id.clone());
    if !validate && standing.is_none() {
        let out = posts.iter().find(|p| Some(&p.id) == meta.post_id.as_ref() && is_published(&st, project, &p.id));
        if out.is_some_and(|p| work_or_last(ws, project, &id, &meta).ok().flatten().is_some_and(|w| same_post(&w, p))) {
            bail!("Cette version est déjà publiée : change-la pour en faire une nouvelle.");
        }
        if let Some(c) = wanted {
            meta.when = match c {
                Choice::Free | Choice::Last => None,
                Choice::Is(w) => Some(w),
            };
            // Le souhait d'avant, gardé par la version validée, ne compte plus.
            if let (None, Some(pid)) = (meta.when, meta.post_id.as_deref().filter(|pid| chosen(&st, project, pid).is_some() && !is_published(&st, project, pid))) {
                state::update_post(ws, &state::key(project, pid), |e| e.when = None)?;
            }
            save_meta(ws, project, &id, &meta)?;
        }
        return Ok(Set::default());
    }
    let open = meta.post_id.clone().filter(|pid| !is_published(&st, project, pid));
    if let Some(pid) = &open {
        movable(&st, project, pid)?;
    }
    let kept = open.as_deref().and_then(|pid| kept(tz, &game, &posts, &st, pid, now));
    if let (Some(pid), None) = (&standing, wanted) {
        return Ok(done(kept, pid));
    }
    let choice = wanted.unwrap_or_else(|| meta.when.or(kept).map_or(Choice::Free, Choice::Is));
    let when = match choice {
        Choice::Is(When::Now) => Some(When::At(now)),
        Choice::Is(When::At(t)) if moment::late(t, now) => bail!("L'heure choisie est passée : choisis-en une autre, ou « Maintenant »"),
        Choice::Is(w) => Some(w),
        Choice::Free | Choice::Last if approval::needed(&game) => {
            let work = work_or_last(ws, project, &id, &meta)?.ok_or_else(|| anyhow!("La vidéo n'est pas encore écrite"))?;
            let mut post: Post = serde_json::from_value(work)?;
            if let Some(pid) = &open {
                post.id = pid.clone();
            } else if meta.post_id.is_some() {
                post.id = format!("{}-suite", post.id);
            }
            Some(When::At(free_slot(tz, &game, &posts, &st, &post, true, now).ok_or_else(|| anyhow!(moment::NO_SLOT))?))
        }
        Choice::Free | Choice::Last => None,
    };
    let last = choice == Choice::Last;
    let pid = match &standing {
        Some(pid) => pid.clone(),
        None => to_calendar(ws, project, &id, !last).await?,
    };
    clear(ws, project, &pid).await?;
    // Dans la file d'une app qui publie seule, une vidéo déjà là garde sa place, sauf si on la lui choisit.
    if when.is_none() && (wanted.is_some() || open.as_deref().is_some_and(|p| chosen(&st, project, p).is_some())) {
        requeue(ws, project, &pid, last)?;
    }
    let changed = standing.is_none();
    state::update_post(ws, &state::key(project, &pid), |e| {
        e.when = when;
        if changed {
            e.phone = None;
        }
    })?;
    let mut meta = load_meta(ws, project, &id)?;
    meta.when = None;
    save_meta(ws, project, &id, &meta)?;
    Ok(done(when, &pid))
}

fn done(when: Option<When>, post_id: &str) -> Set {
    let at = match when {
        Some(When::At(t)) => Some(t),
        _ => None,
    };
    Set { validated: true, at, stock: matches!(when, Some(When::Stock)), post_id: Some(post_id.to_string()) }
}

pub fn is_validated(ws: &Workspace, project: &str, id: &str) -> Result<bool> {
    check_project(ws, project)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let st = state::load(ws)?;
    if !exists(ws, project, id) {
        return Ok(posts.iter().find(|p| p.id == id).is_some_and(|p| !approval::awaits(&game, &st, p)));
    }
    let meta = load_meta(ws, project, id)?;
    Ok(validated(ws, project, id, &meta, &game, &posts, &st).is_some())
}

/// « Repasser à valider » : elle perd son accord et sa place ; son moment reste noté comme souhait.
pub async fn unvalidate(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    check_project(ws, project)?;
    let id = if exists(ws, project, id) { id.to_string() } else { open_post(ws, project, id)? };
    let mut meta = load_meta(ws, project, &id)?;
    let game = config::load_game(ws, project)?;
    if !approval::needed(&game) {
        bail!("Dans ce projet l'app publie seule : pour garder cette vidéo sans la publier, mets-la en stock");
    }
    let posts = config::load_posts(ws, project)?;
    let st = state::load(ws)?;
    let Some(pid) = validated(ws, project, &id, &meta, &game, &posts, &st).map(|p| p.id.clone()) else {
        bail!("Cette vidéo n'est pas validée");
    };
    movable(&st, project, &pid)?;
    clear(ws, project, &pid).await?;
    meta.when = chosen(&st, project, &pid).filter(|w| *w == When::Stock);
    state::update_post(ws, &state::key(project, &pid), |e| {
        e.approved = None;
        e.when = None;
    })?;
    save_meta(ws, project, &id, &meta)
}

#[cfg(test)]
#[path = "moment_tests.rs"]
mod tests;
