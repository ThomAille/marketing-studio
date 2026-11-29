//! Données affichées par l'interface : semaine de posts et état de santé.

use anyhow::Result;
use chrono::{DateTime, Days, Duration, NaiveDate, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

use super::assets::{self, Manifest};
use super::bins;
use super::captions::{self, Captions};
use super::config::{self, Game, Post};
use super::pipeline::{load_ctx, Ctx};
use super::plan::{build_plan, PlanStatus};
use super::schedule;
use super::connections::{self, DirectStatus};
use super::state::{self, key, Direct, PlatformResult, RunSummary, State, Status};
use super::time::{local_date, parse_hhmm, start_of_local_day};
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
}

struct ViewCtx<'a> {
    ws: &'a Workspace,
    ctx: &'a Ctx,
    state: &'a State,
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
    fn asset_path(&self, game_id: &str, image: &str) -> Option<String> {
        let entry = self.manifests.get(game_id)?.get(image)?;
        Some(self.ws.assets().join(&entry.path).to_string_lossy().into_owned())
    }

    fn item(&self, game: &Game, post: &Post, slot: Option<DateTime<Utc>>, status: &str) -> ItemView {
        let tz = self.ctx.tz;
        let k = key(&game.id, &post.id);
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
            thumb: post.scenes.first().and_then(|s| self.asset_path(&game.id, &s.image)),
            poster: render.and_then(|r| data_file(&r.poster)),
            video: render.and_then(|r| data_file(&r.video)),
            captions: captions::build(game, post),
            platforms: entry.map(|e| e.platforms.clone()).unwrap_or_default(),
            results: entry.map(|e| e.results.clone()).unwrap_or_default(),
            direct: entry.map(|e| e.direct.clone()).unwrap_or_default(),
            error: entry.and_then(|e| e.last_error.clone()),
            scenes: post
                .scenes
                .iter()
                .map(|s| SceneView { image: self.asset_path(&game.id, &s.image), text: s.text.clone() })
                .collect(),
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

/// Sept jours à partir de `start` (AAAA-MM-JJ), ou à partir d'aujourd'hui.
pub fn overview(ws: &Workspace, start: Option<&str>) -> Result<Overview> {
    let ctx = load_ctx(ws)?;
    let st = state::load(ws)?;
    let tz = ctx.tz;
    let now = Utc::now();
    let monday = start
        .and_then(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
        .unwrap_or_else(|| local_date(tz, now));
    let start = start_of_local_day(tz, monday);
    let end = start_of_local_day(tz, monday + Days::new(7));
    let plan = build_plan(tz, &ctx.games, &st, now, end.max(now))?;
    let view = ViewCtx {
        ws,
        ctx: &ctx,
        state: &st,
        manifests: ctx.games.iter().map(|(g, _)| (g.id.clone(), assets::read_manifest(ws, &g.id))).collect(),
        daily_time: parse_hhmm(&ctx.studio.daily_run_time).ok(),
    };

    let mut days: Vec<DayView> = (0..7)
        .map(|i| DayView { date: (monday + Days::new(i)).to_string(), items: Vec::new() })
        .collect();
    for item in plan.items.iter().filter(|i| i.slot >= start && i.slot < end) {
        let Some((game, post)) = ctx.find(&item.game_id, &item.post_id) else { continue };
        let date = local_date(tz, item.slot).to_string();
        if let Some(day) = days.iter_mut().find(|d| d.date == date) {
            day.items.push(view.item(game, post, Some(item.slot), status_name(item.status)));
        }
    }
    let skipped = ctx
        .games
        .iter()
        .flat_map(|(game, posts)| posts.iter().map(move |p| (game, p)))
        .filter(|(g, p)| st.posts.get(&key(&g.id, &p.id)).is_some_and(|e| e.status == Some(Status::Skipped)))
        .map(|(g, p)| view.item(g, p, None, "skipped"))
        .collect();
    Ok(Overview {
        now: now.with_timezone(&tz).to_rfc3339(),
        timezone: ctx.studio.timezone.clone(),
        week_start: monday.to_string(),
        days,
        skipped,
    })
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
    /// Créneaux sans post dans les `minBankDays` prochains jours.
    pub empty_soon: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Health {
    pub workspace: String,
    pub api_key: bool,
    pub schedule_program: Option<String>,
    pub current_exe: Option<String>,
    pub daily_run_time: String,
    pub schedule_ahead_days: i64,
    pub music_count: usize,
    pub music_dir: String,
    pub node: Option<String>,
    pub claude: Option<String>,
    pub platforms: Vec<String>,
    pub runway: Vec<GameRunway>,
    pub last_run: Option<RunSummary>,
    pub config_errors: Vec<String>,
    /// Publication directe : apps Google et TikTok configurées, comptes connectés.
    pub direct: DirectStatus,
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
        .map(|(game, _)| {
            let planned: Vec<_> = far
                .items
                .iter()
                .filter(|i| i.game_id == game.id && i.status == PlanStatus::Planned)
                .collect();
            GameRunway {
                game_id: game.id.clone(),
                game_name: game.name.clone(),
                profile: game
                    .upload_post_profile
                    .clone()
                    .or_else(|| ctx.studio.studio_profile.clone())
                    .unwrap_or_default(),
                queued: planned.len(),
                until: planned.last().map(|i| local_date(ctx.tz, i.slot).to_string()),
                empty_soon: far
                    .empty_slots
                    .iter()
                    .filter(|(g, t)| *g == game.id && *t <= soon_limit)
                    .count(),
            }
        })
        .collect();
    Ok(Health {
        workspace: ws.root.to_string_lossy().into_owned(),
        api_key: config::api_key(ws).is_some(),
        schedule_program: schedule::installed_program(),
        current_exe: std::env::current_exe().ok().map(|p| p.to_string_lossy().into_owned()),
        daily_run_time: ctx.studio.daily_run_time.clone(),
        schedule_ahead_days: ctx.studio.schedule_ahead_days,
        music_count: assets::music_files(ws).len(),
        music_dir: ws.music().to_string_lossy().into_owned(),
        node: bins::node().map(|p| p.to_string_lossy().into_owned()),
        claude: bins::claude().map(|p| p.to_string_lossy().into_owned()),
        platforms: ctx.studio.platforms.clone(),
        runway,
        last_run: st.last_run.clone(),
        config_errors: ctx.errors.clone(),
        direct: connections::status(ws),
    })
}
