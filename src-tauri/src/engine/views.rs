//! Données affichées par l'interface : semaine de posts et état de santé.

use anyhow::Result;
use chrono::{DateTime, Days, Duration, NaiveDate, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

use super::assets::{self, Manifest};
use super::bins;
use super::captions::{self, Captions};
use super::config::{Game, Post};
use super::connections::{self, DirectStatus};
use super::music::{self, MusicFile, Pick};
use super::pipeline::{load_ctx, Ctx};
use super::plan::{build_plan, PlanStatus};
use super::schedule;
use super::state::{self, key, Direct, DirectState, PlatformResult, RunSummary, State, Status};
use super::stats::{self, Counts, StatsFile};
use super::time::{local_date, parse_hhmm, start_of_local_day};
use super::unlinked;
use super::workspace::Workspace;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneView {
    pub image: Option<String>,
    pub text: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemView {
    pub key: String,
    pub game_id: String,
    /// Unité (jeu, langue) à donner aux actions : `jeu` ou `jeu@lang`.
    pub unit: String,
    pub language: String,
    /// Langue du post quand ce n'est pas la langue principale du projet.
    pub locale: Option<String>,
    pub game_name: String,
    pub game_color: String,
    pub post_id: String,
    pub pillar: String,
    pub hook: String,
    /// planned, scheduled, published, failed, skipped
    pub status: String,
    pub slot: Option<String>,
    pub local_date: Option<String>,
    pub local_time: Option<String>,
    /// Pour un post prévu : quand le passage quotidien l'enverra.
    pub sends_at: Option<String>,
    pub thumb: Option<String>,
    pub poster: Option<String>,
    pub video: Option<String>,
    pub captions: Captions,
    pub platforms: Vec<String>,
    pub results: BTreeMap<String, PlatformResult>,
    /// YouTube et TikTok publiés en direct : où ils en sont.
    pub direct: BTreeMap<String, Direct>,
    /// Derniers chiffres relevés, réseau par réseau (stats.rs).
    pub stats: BTreeMap<String, Counts>,
    /// Son tendance TikTok proposé (music.rs).
    pub music: Option<Pick>,
    pub error: Option<String>,
    pub scenes: Vec<SceneView>,
    pub generated: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayView {
    pub date: String,
    pub items: Vec<ItemView>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub now: String,
    pub timezone: String,
    pub week_start: String,
    pub days: Vec<DayView>,
    pub skipped: Vec<ItemView>,
    /// Posts qui ont un brouillon à publier soi-même (Planning › À publier aujourd'hui), du jour de
    /// leur créneau jusqu'à deux jours après.
    pub to_publish: Vec<ItemView>,
}

struct ViewCtx<'a> {
    ws: &'a Workspace,
    ctx: &'a Ctx,
    state: &'a State,
    stats: StatsFile,
    music: MusicFile,
    manifests: HashMap<String, Manifest>,
    daily_time: Option<NaiveTime>,
}

fn next_daily_run(tz: Tz, time: NaiveTime, after: DateTime<Utc>) -> DateTime<Utc> {
    let mut date = after.with_timezone(&tz).date_naive();
    for _ in 0..3 {
        if let Some(t) = tz.from_local_datetime(&date.and_time(time)).earliest() {
            let t = t.with_timezone(&Utc);
            if t >= after {
                return t;
            }
        }
        date = date + Days::new(1);
    }
    after
}

impl ViewCtx<'_> {
    fn asset_path(&self, unit: &str, image: &str) -> Option<String> {
        let entry = self.manifests.get(unit)?.get(image)?;
        Some(self.ws.assets().join(&entry.path).to_string_lossy().into_owned())
    }

    fn item(&self, game: &Game, post: &Post, slot: Option<DateTime<Utc>>, status: &str) -> ItemView {
        let tz = self.ctx.tz;
        let unit = game.unit();
        let k = key(&unit, &post.id);
        let entry = self.state.posts.get(&k);
        let data_file = |rel: &str| {
            let p = self.ws.data().join(rel);
            p.is_file().then(|| p.to_string_lossy().into_owned())
        };
        let render = entry.and_then(|e| e.render.as_ref());
        // Premier passage quotidien qui verra ce créneau dans son horizon.
        let sends_at = match (status, slot, self.daily_time) {
            ("planned", Some(s), Some(t)) => {
                let earliest = (s - Duration::days(self.ctx.studio.schedule_ahead_days.max(1))).max(Utc::now());
                Some(next_daily_run(tz, t, earliest).with_timezone(&tz).to_rfc3339())
            }
            _ => None,
        };
        ItemView {
            key: k.clone(),
            game_id: game.id.clone(),
            unit: unit.clone(),
            language: game.language.clone(),
            locale: game.locale.clone(),
            game_name: game.name.clone(),
            game_color: game.color.clone().unwrap_or_else(|| game.brand.gold.clone()),
            post_id: post.id.clone(),
            pillar: post.pillar.clone(),
            hook: post.hook.clone(),
            status: status.to_string(),
            slot: slot.map(|s| s.with_timezone(&tz).to_rfc3339()),
            local_date: slot.map(|s| local_date(tz, s).to_string()),
            local_time: slot.map(|s| s.with_timezone(&tz).format("%H:%M").to_string()),
            sends_at,
            thumb: post.scenes.first().and_then(|s| self.asset_path(&unit, &s.image)),
            poster: render.and_then(|r| data_file(&r.poster)),
            video: render.and_then(|r| data_file(&r.video)),
            captions: captions::build(game, post),
            platforms: entry.map(|e| e.platforms.clone()).unwrap_or_default(),
            results: entry.map(|e| e.results.clone()).unwrap_or_default(),
            direct: entry.map(|e| e.direct.clone()).unwrap_or_default(),
            stats: stats::latest(&self.stats, &k),
            music: self.music.picks.get(&k).cloned(),
            error: entry.and_then(|e| e.last_error.clone()),
            scenes: post.scenes.iter().map(|s| SceneView { image: self.asset_path(&unit, &s.image), text: s.text.clone() }).collect(),
            generated: post.source.as_deref() == Some("generated"),
        }
    }
}

fn status_name(s: PlanStatus) -> &'static str {
    match s {
        PlanStatus::Planned => "planned",
        PlanStatus::Scheduled => "scheduled",
        PlanStatus::Published => "published",
        PlanStatus::Failed => "failed",
    }
}

/// `days` jours (sept par défaut, six semaines au plus : le mois du Planning) à partir de `start` (AAAA-MM-JJ),
/// ou à partir d'aujourd'hui.
pub fn overview(ws: &Workspace, start: Option<&str>, days: Option<u32>) -> Result<Overview> {
    let span = u64::from(days.unwrap_or(7).clamp(1, 42));
    let ctx = load_ctx(ws)?;
    unlinked::settle_outside(ws)?;
    let st = state::load(ws)?;
    let tz = ctx.tz;
    let now = Utc::now();
    let monday = start.and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()).unwrap_or_else(|| local_date(tz, now));
    let start = start_of_local_day(tz, monday);
    let end = start_of_local_day(tz, monday + Days::new(span));
    let plan = build_plan(tz, &ctx.games, &st, now, end.max(now))?;
    let view = ViewCtx {
        ws,
        ctx: &ctx,
        state: &st,
        stats: stats::load(ws),
        music: music::load(ws),
        manifests: ctx.games.iter().map(|(g, _)| (g.unit(), assets::read_manifest(ws, &g.unit()))).collect(),
        daily_time: parse_hhmm(&ctx.studio.daily_run_time).ok(),
    };

    let mut days: Vec<DayView> = (0..span).map(|i| DayView { date: (monday + Days::new(i)).to_string(), items: Vec::new() }).collect();
    for item in plan.items.iter().filter(|i| i.slot >= start && i.slot < end) {
        let Some((game, post)) = ctx.find(&item.unit, &item.post_id) else {
            continue;
        };
        let date = local_date(tz, item.slot).to_string();
        if let Some(day) = days.iter_mut().find(|d| d.date == date) {
            day.items.push(view.item(game, post, Some(item.slot), status_name(item.status)));
        }
    }
    let skipped = ctx
        .games
        .iter()
        .flat_map(|(game, posts)| posts.iter().map(move |p| (game, p)))
        .filter(|(g, p)| st.posts.get(&key(&g.unit(), &p.id)).is_some_and(|e| e.status == Some(Status::Skipped)))
        .map(|(g, p)| view.item(g, p, None, "skipped"))
        .collect();
    Ok(Overview {
        now: now.with_timezone(&tz).to_rfc3339(),
        timezone: ctx.studio.timezone.clone(),
        week_start: monday.to_string(),
        days,
        skipped,
        to_publish: to_publish(&view, now),
    })
}

/// Brouillons à publier soi-même, quelle que soit la semaine affichée : créneau d'aujourd'hui ou de
/// la semaine passée, aussi longtemps que l'app suit le brouillon pour voir s'il est parti (settle.rs).
/// Un brouillon en retard reste donc à faire tant qu'il n'est pas publié.
fn to_publish(view: &ViewCtx, now: DateTime<Utc>) -> Vec<ItemView> {
    let tz = view.ctx.tz;
    let today = local_date(tz, now);
    let from = start_of_local_day(tz, today) - Duration::days(super::settle::FOLLOW_DAYS);
    let until = start_of_local_day(tz, today + Days::new(1));
    let mut list: Vec<(DateTime<Utc>, ItemView)> = Vec::new();
    for (k, e) in &view.state.posts {
        // Une vidéo publiée partout à la main n'est en ligne que quand il le dit : elle attend aussi longtemps qu'il faut.
        let waits = e.status == Some(Status::Scheduled) && unlinked::only_by_hand(e);
        let Some(slot) = e.slot.filter(|t| (*t >= from || waits) && *t < until) else {
            continue;
        };
        let status = match e.status {
            Some(Status::Scheduled) => "scheduled",
            Some(Status::Published) => "published",
            Some(Status::Failed) => "failed",
            _ => continue,
        };
        let todo = e.direct.iter().any(|(net, d)| (d.manual || net == "tiktok") && matches!(d.state, DirectState::Waiting | DirectState::Draft));
        let Some((game, post)) = k.split_once('/').and_then(|(unit, id)| view.ctx.find(unit, id)) else {
            continue;
        };
        if todo {
            list.push((slot, view.item(game, post, Some(slot), status)));
        }
    }
    list.sort_by_key(|a| a.0);
    list.into_iter().map(|(_, i)| i).collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameRunway {
    pub game_id: String,
    pub game_name: String,
    pub profile: String,
    /// Posts de la réserve pas encore envoyés.
    pub queued: usize,
    /// Dernier jour couvert par la réserve.
    pub until: Option<String>,
    /// Créneaux sans post dans les `minBankDays` prochains jours (les vidéos qui attendent d'être
    /// validées comptent comme s'ils étaient pris : il reste à les valider, pas à en écrire).
    pub empty_soon: usize,
    /// Vidéos écrites par Claude qui attendent l'accord de l'utilisateur (approval.rs).
    pub to_validate: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Health {
    pub workspace: String,
    pub schedule_program: Option<String>,
    pub current_exe: Option<String>,
    pub daily_run_time: String,
    pub schedule_ahead_days: i64,
    pub music_count: usize,
    pub music_dir: String,
    pub node: Option<String>,
    pub claude: Option<String>,
    /// CLI Codex : elle dessine les images (diapositives des carrousels, assistant).
    pub codex: Option<String>,
    pub platforms: Vec<String>,
    pub runway: Vec<GameRunway>,
    pub last_run: Option<RunSummary>,
    pub config_errors: Vec<String>,
    /// Publication par les API des réseaux : apps branchées, comptes connectés.
    pub direct: DirectStatus,
    /// App installée seule : ce qui empêche encore les vidéos (moteur en cours d'installation…).
    pub video_engine: Option<String>,
}

pub fn health(ws: &Workspace) -> Result<Health> {
    let ctx = load_ctx(ws)?;
    let st = state::load(ws)?;
    let now = Utc::now();
    let far = build_plan(ctx.tz, &ctx.games, &st, now, now + Duration::days(180))?;
    let soon_limit = now + Duration::days(ctx.studio.min_bank_days.max(1));
    let runway = ctx
        .games
        .iter()
        // Les langues en pause n'ont pas de réserve à surveiller, les projets sans vidéo non plus
        // (leur réserve, ce sont leurs brouillons).
        .filter(|(game, _)| (game.active || game.locale.is_none()) && game.makes_videos())
        .map(|(game, _)| {
            let unit = game.unit();
            let planned: Vec<_> = far.items.iter().filter(|i| i.unit == unit && i.status == PlanStatus::Planned).collect();
            // L'accord porte sur la langue principale : on compte sur ses posts.
            let to_validate =
                ctx.games.iter().find(|(g, _)| g.id == game.id && g.locale.is_none()).map_or(0, |(g, posts)| super::approval::waiting(g, &st, posts).len());
            let empty_soon = far.empty_slots.iter().filter(|(u, t)| *u == unit && *t <= soon_limit).count();
            GameRunway {
                game_id: unit.clone(),
                game_name: match &game.locale {
                    Some(l) => format!("{} ({l})", game.name),
                    None => game.name.clone(),
                },
                profile: game.upload_post_profile.clone().or_else(|| ctx.studio.studio_profile.clone()).unwrap_or_default(),
                queued: planned.len(),
                until: planned.last().map(|i| local_date(ctx.tz, i.slot).to_string()),
                empty_soon: empty_soon.saturating_sub(to_validate),
                to_validate,
            }
        })
        .collect();
    Ok(Health {
        workspace: ws.root.to_string_lossy().into_owned(),
        schedule_program: schedule::installed_program(),
        current_exe: std::env::current_exe().ok().map(|p| p.to_string_lossy().into_owned()),
        daily_run_time: ctx.studio.daily_run_time.clone(),
        schedule_ahead_days: ctx.studio.schedule_ahead_days,
        music_count: assets::music_files(ws).len(),
        music_dir: ws.music().to_string_lossy().into_owned(),
        node: bins::node().map(|p| p.to_string_lossy().into_owned()),
        claude: bins::claude().map(|p| p.to_string_lossy().into_owned()),
        codex: bins::codex().map(|p| p.to_string_lossy().into_owned()),
        platforms: ctx.studio.platforms.clone(),
        runway,
        last_run: st.last_run.clone(),
        config_errors: ctx.errors.clone(),
        direct: connections::status(ws),
        video_engine: super::install::video_engine_problem(ws),
    })
}
