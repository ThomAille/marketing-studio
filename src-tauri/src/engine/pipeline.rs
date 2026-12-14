//! Passage quotidien : suivi des posts publiés, réserve, assets, rendu, programmation.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use std::collections::HashMap;
use std::fs;

use super::approval;
use super::assets::{self, Manifest};
use super::config::{self, Game, Post, Studio};
use super::due;
use super::generate::generate_posts;
use super::journal::Logger;
use super::locale::{self, Coverage};
use super::plan::{build_plan, PlanStatus};
use super::publish::{self, Publishers};
use super::render::{build_job, is_fresh, render_jobs};
use super::settle;
use super::state::{self, key, RunSummary, Status};
use super::time::parse_tz;
use super::translate;
use super::unlinked;
use super::validate::validate_game;
use super::voice;
use super::workspace::Workspace;

pub struct Ctx {
    pub studio: Studio,
    pub tz: Tz,
    /// Une entrée par langue de chaque projet (unité, voir locale.rs) : la langue principale
    /// d'abord, puis les autres. Seuls les posts publiables sont gardés.
    pub games: Vec<(Game, Vec<Post>)>,
    pub errors: Vec<String>,
    /// État des traductions de chaque langue autre que la principale, par unité.
    pub coverage: HashMap<String, Coverage>,
}

impl Ctx {
    /// Post d'une unité (`jeu` ou `jeu@lang`).
    pub fn find(&self, unit: &str, post_id: &str) -> Option<(&Game, &Post)> {
        let (game, posts) = self.unit(unit)?;
        Some((game, posts.iter().find(|p| p.id == post_id)?))
    }

    pub fn unit(&self, unit: &str) -> Option<&(Game, Vec<Post>)> {
        self.games.iter().find(|(g, _)| g.unit() == unit)
    }
}

pub fn load_ctx(ws: &Workspace) -> Result<Ctx> {
    let studio = config::load_studio(ws)?;
    let tz = parse_tz(&studio.timezone)?;
    let mut games = Vec::new();
    let mut errors = Vec::new();
    let mut coverage = HashMap::new();
    for id in &studio.games {
        let game = config::load_game(ws, id)?;
        let posts = config::load_posts(ws, id)?;
        let (errs, valid) = validate_game(&game, &posts);
        errors.extend(errs);
        errors.extend(locale::check_codes(&game));
        let posts: Vec<Post> = posts.into_iter().filter(|p| valid.contains(&p.id)).collect();
        let langs: Vec<String> = game.locales.keys().filter(|l| locale::valid_code(l) && **l != game.main_language).cloned().collect();
        for lang in langs {
            match config::load_locale(ws, id, &lang) {
                Err(e) => errors.push(format!("{id} ({lang}) : {e:#}")),
                Ok(unit) => {
                    let (ready, cov, errs) = locale::unit_posts(&unit, &posts);
                    errors.extend(errs.into_iter().map(|e| format!("{e} (en {})", locale::language_name(&lang))));
                    coverage.insert(unit.unit(), cov);
                    games.push((unit, ready));
                }
            }
        }
        let at = games.iter().position(|(g, _): &(Game, Vec<Post>)| g.id == *id).unwrap_or(games.len());
        games.insert(at, (game, posts));
    }
    Ok(Ctx { studio, tz, games, errors, coverage })
}

pub fn fmt_local(tz: Tz, t: DateTime<Utc>) -> String {
    t.with_timezone(&tz).format("%d/%m à %H:%M").to_string()
}

struct RunLock(std::path::PathBuf);

/// Un passage tourne en ce moment (ici ou lancé par launchd) : son verrou a moins de 3 heures.
pub fn run_in_progress(ws: &Workspace) -> bool {
    fs::metadata(ws.data().join(".run.lock"))
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|m| m.elapsed().ok())
        .is_some_and(|age| age < std::time::Duration::from_secs(3 * 3600))
}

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
    // Avant tout rendu : un montage retouché à la main et mis de côté par une mise à jour est repris.
    super::montage_rescue::run(ws, log);
    let mut ctx = load_ctx(ws)?;
    for e in &ctx.errors {
        log.error(format!("Post ignoré : {e}"));
    }
    let mut pubs = Publishers::new(ws)?;
    // Instagram à publier à la main compte aussi : il ne demande aucune connexion.
    let can_publish = pubs.any() || unlinked::possible(&ctx.studio, &ctx.games);
    if can_publish {
        settle::settle(&mut pubs, &ctx.games, ctx.tz, log).await?;
        // Posts programmés avant ce mode : leur Reel Instagram à publier à la main.
        if let Err(e) = unlinked::catch_up(&mut pubs, &ctx.studio, ctx.tz, &ctx.games, log).await {
            log.error(format!("Instagram à la main : {e:#}"));
        }
    } else {
        log.info("Ni clé Upload-Post, ni compte YouTube ou TikTok connecté : les vidéos sont préparées, rien n'est programmé.");
    }
    refill(ws, &mut ctx, log).await;
    if translate::fill(ws, &ctx, log).await {
        ctx = load_ctx(ws)?;
    }
    let manifests = sync_assets(ws, &ctx, log);

    let now = Utc::now();
    let horizon = now + Duration::days(ctx.studio.schedule_ahead_days.max(1));
    let plan = build_plan(ctx.tz, &ctx.games, &state::load(ws)?, now, horizon)?;
    let due: Vec<_> = plan.items.into_iter().filter(|i| i.status == PlanStatus::Planned).collect();
    if due.is_empty() {
        log.info("Rien de nouveau à programmer.");
    } else {
        let keys: Vec<String> = due.iter().map(|i| key(&i.unit, &i.post_id)).collect();
        render_keys(ws, &ctx, &manifests, &keys, log).await?;
        if can_publish {
            let current = state::load(ws)?;
            for item in due {
                let Some((game, post)) = ctx.find(&item.unit, &item.post_id) else {
                    continue;
                };
                // Projet publié à la main : la vidéo est prête, l'utilisateur la publie lui-même.
                if game.publishes_by_hand() {
                    continue;
                }
                let k = key(&item.unit, &post.id);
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
    let Some(_lock) = RunLock::try_acquire(ws)? else {
        return Ok(());
    };
    let ctx = load_ctx(ws)?;
    let mut pubs = Publishers::new(ws)?;
    if !pubs.any() && !unlinked::possible(&ctx.studio, &ctx.games) {
        return Ok(());
    }
    due::publish_due(&mut pubs, &ctx, false, &mut log).await
}

/// Si la réserve ne couvre pas les `minBankDays` prochains jours, Claude écrit de nouveaux posts
/// (seulement dans les projets qui publient seuls : approval::writes_alone).
async fn refill(ws: &Workspace, ctx: &mut Ctx, log: &mut Logger) {
    let plan = match state::load(ws).and_then(|s| {
        let now = Utc::now();
        build_plan(ctx.tz, &ctx.games, &s, now, now + Duration::days(ctx.studio.min_bank_days.max(1)))
    }) {
        Ok(p) => p,
        Err(e) => return log.error(format!("Réserve : {e:#}")),
    };
    for idx in 0..ctx.games.len() {
        // On écrit dans la langue principale ; il manque des posts dès qu'une langue en manque.
        if ctx.games[idx].0.locale.is_some() {
            continue;
        }
        let game_id = ctx.games[idx].0.id.clone();
        let empty = ctx
            .games
            .iter()
            .filter(|(g, _)| g.id == game_id && g.active)
            .map(|(g, _)| {
                let unit = g.unit();
                plan.empty_slots.iter().filter(|(u, _)| *u == unit).count()
            })
            .max()
            .unwrap_or(0);
        if empty == 0 {
            continue;
        }
        // Projet où l'utilisateur valide chaque post : rien ne s'écrit (ni ne se paie) sans sa demande.
        if !approval::writes_alone(&ctx.games[idx].0) {
            log.info(format!(
                "{} : {empty} créneau(x) vidéo sans vidéo validée ; le projet valide chaque post, le passage n'en écrit pas (Créer un contenu, dans Contenus)",
                ctx.games[idx].0.name
            ));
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
pub async fn generate_batch(ws: &Workspace, game_id: &str, count: usize, dry_run: bool, log: &mut Logger) -> Result<Vec<Post>> {
    let ctx = load_ctx(ws)?;
    let (game, posts) = ctx.games.iter().find(|(g, _)| g.unit() == game_id).ok_or_else(|| anyhow!("Jeu inconnu : {game_id}"))?;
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
    // Les langues en pause n'ont rien à rendre.
    for (game, _) in ctx.games.iter().filter(|(g, _)| g.active) {
        match assets::sync_game(ws, game) {
            Ok(m) => {
                manifests.insert(game.unit(), m);
            }
            Err(e) => log.error(format!("Assets : {e:#}")),
        }
    }
    manifests
}

async fn render_keys(ws: &Workspace, ctx: &Ctx, manifests: &HashMap<String, Manifest>, keys: &[String], log: &mut Logger) -> Result<Vec<String>> {
    let current = state::load(ws)?;
    let mut jobs = Vec::new();
    // Voix off : le modèle de voix a échoué (ou n'est pas installé), inutile de le relancer pour chaque vidéo.
    let mut voice_down = false;
    for k in keys {
        let Some((unit, post_id)) = k.split_once('/') else {
            continue;
        };
        let Some((game, post)) = ctx.find(unit, post_id) else {
            continue;
        };
        let Some(manifest) = manifests.get(unit) else {
            continue;
        };
        if !voice_down && voice::wanted(game, post) {
            match voice::prepare(ws, game, post).await {
                Ok(0) => {}
                Ok(n) => log.info(format!("Voix off de {k} : {n} phrase(s) générée(s)")),
                Err(e) => {
                    voice_down = true;
                    log.warn(format!("Voix off de {k} : {e:#}. La vidéo part sans voix ; elle sera refaite avec quand la voix marchera."));
                }
            }
        }
        match build_job(ws, game, post, manifest) {
            Ok(job) if !is_fresh(ws, current.posts.get(k), &job) => jobs.push(job),
            Ok(_) => {}
            Err(e) => log.error(format!("{e:#}")),
        }
    }
    render_jobs(ws, jobs, log).await
}

/// Aperçu à la demande depuis l'app (`unit` : `jeu` ou `jeu@lang`).
pub async fn render_one(ws: &Workspace, unit: &str, post_id: &str, log: &mut Logger) -> Result<()> {
    let ctx = load_ctx(ws)?;
    let (game, _) = ctx.find(unit, post_id).ok_or_else(|| anyhow!("Post introuvable ou pas encore traduit : {unit}/{post_id}"))?;
    let mut manifests = HashMap::new();
    manifests.insert(unit.to_string(), assets::sync_game(ws, game)?);
    let k = key(unit, post_id);
    let errors_before = log.error_count();
    render_keys(ws, &ctx, &manifests, std::slice::from_ref(&k), log).await?;
    if log.error_count() > errors_before {
        bail!("{}", log.last_error().unwrap_or("Rendu impossible"));
    }
    Ok(())
}

/// « Ne pas publier » (dans une langue) : annule la programmation éventuelle et retire le post de la file.
pub async fn skip(ws: &Workspace, unit: &str, post_id: &str) -> Result<()> {
    let k = key(unit, post_id);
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

pub fn unskip(ws: &Workspace, unit: &str, post_id: &str) -> Result<()> {
    state::update_post(ws, &key(unit, post_id), |e| {
        if e.status == Some(Status::Skipped) {
            e.status = None;
        }
    })
}
