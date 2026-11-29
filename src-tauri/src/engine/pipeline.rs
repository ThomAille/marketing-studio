//! Passage quotidien : suivi des posts publiés, réserve, assets, rendu, programmation.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use std::collections::HashMap;
use std::fs;

use super::assets::{self, Manifest};
use super::config::{self, Game, Post, Studio};
use super::due;
use super::generate::generate_posts;
use super::journal::Logger;
use super::plan::{build_plan, PlanStatus};
use super::render::{build_job, is_fresh, render_jobs};
use super::publish::{self, Publishers};
use super::settle;
use super::state::{self, key, RunSummary, Status};
use super::time::parse_tz;
use super::validate::validate_game;
use super::workspace::Workspace;

pub struct Ctx {
    pub studio: Studio,
    pub tz: Tz,
    /// Seuls les posts valides sont gardés.
    pub games: Vec<(Game, Vec<Post>)>,
    pub errors: Vec<String>,
}

impl Ctx {
    pub fn find(&self, game_id: &str, post_id: &str) -> Option<(&Game, &Post)> {
        let (game, posts) = self.games.iter().find(|(g, _)| g.id == game_id)?;
        Some((game, posts.iter().find(|p| p.id == post_id)?))
    }
}

pub fn load_ctx(ws: &Workspace) -> Result<Ctx> {
    let studio = config::load_studio(ws)?;
    let tz = parse_tz(&studio.timezone)?;
    let mut games = Vec::new();
    let mut errors = Vec::new();
    for id in &studio.games {
        let game = config::load_game(ws, id)?;
        let posts = config::load_posts(ws, id)?;
        let (errs, valid) = validate_game(&game, &posts);
        errors.extend(errs);
        let posts = posts.into_iter().filter(|p| valid.contains(&p.id)).collect();
        games.push((game, posts));
    }
    Ok(Ctx { studio, tz, games, errors })
}

pub fn fmt_local(tz: Tz, t: DateTime<Utc>) -> String {
    t.with_timezone(&tz).format("%d/%m à %H:%M").to_string()
}

struct RunLock(std::path::PathBuf);

impl RunLock {
    fn try_acquire(ws: &Workspace) -> Result<Option<Self>> {
        fs::create_dir_all(ws.data())?;
        let path = ws.data().join(".run.lock");
        if let Ok(meta) = fs::metadata(&path) {
            let age = meta.modified().ok().and_then(|m| m.elapsed().ok()).unwrap_or_default();
            if age < std::time::Duration::from_secs(3 * 3600) {
                return Ok(None);
            }
            let _ = fs::remove_file(&path);
        }
        match fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(_) => Ok(Some(Self(path))),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Ok(None),
            Err(e) => Err(e).context("Verrou du passage"),
        }
    }

    /// Attend la fin d'un passage en cours (une publication à l'heure dure quelques minutes).
    async fn acquire(ws: &Workspace, wait: std::time::Duration) -> Result<Self> {
        let start = std::time::Instant::now();
        loop {
            if let Some(lock) = Self::try_acquire(ws)? {
                return Ok(lock);
            }
            if start.elapsed() >= wait {
                bail!("Un passage est déjà en cours");
            }
            tokio::time::sleep(std::time::Duration::from_secs(15)).await;
        }
    }
}

impl Drop for RunLock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

pub async fn run_daily(ws: &Workspace, mut log: Logger) -> RunSummary {
    match RunLock::acquire(ws, std::time::Duration::from_secs(20 * 60)).await {
        Err(e) => {
            log.error(format!("{e:#}"));
            return log.finish();
        }
        Ok(lock) => {
            log.info("Début du passage");
            if let Err(e) = daily(ws, &mut log).await {
                log.error(format!("{e:#}"));
            }
            log.info("Fin du passage");
            drop(lock);
        }
    }
    let summary = log.finish();
    let _ = state::update(ws, |s| s.last_run = Some(summary.clone()));
    summary
}

async fn daily(ws: &Workspace, log: &mut Logger) -> Result<()> {
    let mut ctx = load_ctx(ws)?;
    for e in &ctx.errors {
        log.error(format!("Post ignoré : {e}"));
    }
    let mut pubs = Publishers::new(ws)?;
    let can_publish = pubs.any();
    if can_publish {
        settle::settle(&mut pubs, &ctx.games, ctx.tz, log).await?;
    } else {
        log.info("Ni clé Upload-Post, ni compte YouTube ou TikTok connecté : les vidéos sont préparées, rien n'est programmé.");
    }
    refill(ws, &mut ctx, log).await;
    let manifests = sync_assets(ws, &ctx, log);

    let now = Utc::now();
    let horizon = now + Duration::days(ctx.studio.schedule_ahead_days.max(1));
    let plan = build_plan(ctx.tz, &ctx.games, &state::load(ws)?, now, horizon)?;
    let due: Vec<_> = plan.items.into_iter().filter(|i| i.status == PlanStatus::Planned).collect();
    if due.is_empty() {
        log.info("Rien de nouveau à programmer.");
    } else {
        let keys: Vec<String> = due.iter().map(|i| key(&i.game_id, &i.post_id)).collect();
        render_keys(ws, &ctx, &manifests, &keys, log).await?;
        if can_publish {
            let current = state::load(ws)?;
            for item in due {
                let Some((game, post)) = ctx.find(&item.game_id, &item.post_id) else { continue };
                let k = key(&game.id, &post.id);
                let Some(render) = current.posts.get(&k).and_then(|e| e.render.clone()) else {
                    log.error(format!("{k} : pas de vidéo, programmation reportée"));
                    continue;
                };
                let video = ws.data().join(&render.video);
                publish::schedule(&mut pubs, &ctx.studio, ctx.tz, game, post, item.slot, &video, log).await?;
            }
        }
    }
    if can_publish {
        due::publish_due(&mut pubs, &ctx, true, log).await?;
    }
    Ok(())
}

/// Passage de publication à l'heure (`--publish-due`, toutes les 15 minutes) : Instagram, X et
/// brouillons TikTok. Silencieux s'il n'y a rien à faire ou si un passage est en cours.
pub async fn run_publish_due(ws: &Workspace, mut log: Logger) -> Result<()> {
    let Some(_lock) = RunLock::try_acquire(ws)? else { return Ok(()) };
    let ctx = load_ctx(ws)?;
    let mut pubs = Publishers::new(ws)?;
    if !pubs.any() {
        return Ok(());
    }
    due::publish_due(&mut pubs, &ctx, false, &mut log).await
}

/// Si la réserve ne couvre pas les `minBankDays` prochains jours, Claude écrit de nouveaux posts.
async fn refill(ws: &Workspace, ctx: &mut Ctx, log: &mut Logger) {
    let plan = match state::load(ws).and_then(|s| {
        let now = Utc::now();
        build_plan(ctx.tz, &ctx.games, &s, now, now + Duration::days(ctx.studio.min_bank_days.max(1)))
    }) {
        Ok(p) => p,
        Err(e) => return log.error(format!("Réserve : {e:#}")),
    };
    for idx in 0..ctx.games.len() {
        let game_id = ctx.games[idx].0.id.clone();
        let empty = plan.empty_slots.iter().filter(|(g, _)| *g == game_id).count();
        if !ctx.games[idx].0.active || empty == 0 {
            continue;
        }
        let count = ctx.studio.generate_batch.max(empty).min(14);
        let result = {
            let (game, posts) = &ctx.games[idx];
            generate_posts(ws, &ctx.studio, game, posts, count, log).await
        };
        let saved = result.and_then(|new_posts| {
            let mut all = config::load_posts(ws, &game_id)?;
            all.extend(new_posts.iter().cloned());
            config::save_posts(ws, &game_id, &all)?;
            Ok(new_posts)
        });
        match saved {
            Ok(new_posts) => {
                log.info(format!("{game_id} : {} nouveaux posts ajoutés à la réserve", new_posts.len()));
                ctx.games[idx].1.extend(new_posts);
            }
            Err(e) => log.error(format!("{game_id} : réserve bientôt vide et génération impossible — {e:#}")),
        }
    }
}

/// Écriture manuelle d'un lot de posts (`--generate`). Avec `dry_run`, rien n'est enregistré.
pub async fn generate_batch(
    ws: &Workspace,
    game_id: &str,
    count: usize,
    dry_run: bool,
    log: &mut Logger,
) -> Result<Vec<Post>> {
    let ctx = load_ctx(ws)?;
    let (game, posts) = ctx
        .games
        .iter()
        .find(|(g, _)| g.id == game_id)
        .ok_or_else(|| anyhow!("Jeu inconnu : {game_id}"))?;
    let new_posts = generate_posts(ws, &ctx.studio, game, posts, count, log).await?;
    if !dry_run {
        let mut all = config::load_posts(ws, game_id)?;
        all.extend(new_posts.iter().cloned());
        config::save_posts(ws, game_id, &all)?;
        log.info(format!("{game_id} : {} posts ajoutés à la réserve", new_posts.len()));
    }
    Ok(new_posts)
}

fn sync_assets(ws: &Workspace, ctx: &Ctx, log: &mut Logger) -> HashMap<String, Manifest> {
    let mut manifests = HashMap::new();
    for (game, _) in &ctx.games {
        match assets::sync_game(ws, game) {
            Ok(m) => {
                manifests.insert(game.id.clone(), m);
            }
            Err(e) => log.error(format!("Assets : {e:#}")),
        }
    }
    manifests
}

async fn render_keys(
    ws: &Workspace,
    ctx: &Ctx,
    manifests: &HashMap<String, Manifest>,
    keys: &[String],
    log: &mut Logger,
) -> Result<Vec<String>> {
    let current = state::load(ws)?;
    let mut jobs = Vec::new();
    for k in keys {
        let Some((game_id, post_id)) = k.split_once('/') else { continue };
        let Some((game, post)) = ctx.find(game_id, post_id) else { continue };
        let Some(manifest) = manifests.get(game_id) else { continue };
        match build_job(ws, game, post, manifest) {
            Ok(job) if !is_fresh(ws, current.posts.get(k), &job) => jobs.push(job),
            Ok(_) => {}
            Err(e) => log.error(format!("{e:#}")),
        }
    }
    render_jobs(ws, jobs, log).await
}

/// Aperçu à la demande depuis l'app.
pub async fn render_one(ws: &Workspace, game_id: &str, post_id: &str, log: &mut Logger) -> Result<()> {
    let ctx = load_ctx(ws)?;
    let (game, _) = ctx
        .find(game_id, post_id)
        .ok_or_else(|| anyhow!("Post introuvable ou invalide : {game_id}/{post_id}"))?;
    let mut manifests = HashMap::new();
    manifests.insert(game.id.clone(), assets::sync_game(ws, game)?);
    let k = key(game_id, post_id);
    let errors_before = log.error_count();
    render_keys(ws, &ctx, &manifests, std::slice::from_ref(&k), log).await?;
    if log.error_count() > errors_before {
        bail!("{}", log.last_error().unwrap_or("Rendu impossible"));
    }
    Ok(())
}

/// « Ne pas publier » : annule la programmation éventuelle et retire le post de la file.
pub async fn skip(ws: &Workspace, game_id: &str, post_id: &str) -> Result<()> {
    let k = key(game_id, post_id);
    let snapshot = state::load(ws)?;
    if let Some(entry) = snapshot.posts.get(&k) {
        match entry.status {
            Some(Status::Published) => bail!("Ce post est déjà publié"),
            Some(Status::Scheduled) => publish::cancel(ws, entry).await?,
            _ => {}
        }
    }
    state::update_post(ws, &k, |e| {
        e.status = Some(Status::Skipped);
        e.slot = None;
        e.job_id = None;
        e.platforms.clear();
        e.direct.clear();
    })
}

pub fn unskip(ws: &Workspace, game_id: &str, post_id: &str) -> Result<()> {
    state::update_post(ws, &key(game_id, post_id), |e| {
        if e.status == Some(Status::Skipped) {
            e.status = None;
        }
    })
}
