//! Chiffres du bilan (suivi de la méthode content-calendar) : régularité, couverture des piliers,
//! part de promotion, chiffres de chaque vidéo et commentaires.

use anyhow::{anyhow, Result};
use chrono::{Datelike, Days, Duration, NaiveDate, Utc};
use serde::Serialize;
use std::collections::BTreeMap;

use super::config;
use super::pipeline::load_ctx;
use super::plan::{build_plan, PlanStatus};
use super::state;
use super::stats::{self, Counts};
use super::strategy;
use super::time::local_date;
use super::workspace::Workspace;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeekStat {
    pub start: String,
    pub planned: usize,
    pub scheduled: usize,
    pub published: usize,
    pub failed: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PillarStat {
    pub id: String,
    pub name: String,
    /// Part visée par la stratégie (null pour un pilier hors stratégie).
    pub target: Option<f64>,
    pub actual: f64,
    pub count: usize,
    pub promotional: bool,
}

/// Chiffres d'une vidéo publiée sur un réseau.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoStat {
    pub key: String,
    pub hook: String,
    /// Jour de publication (heure locale).
    pub date: String,
    pub network: String,
    pub url: Option<String>,
    #[serde(flatten)]
    pub counts: Counts,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewStats {
    pub weeks: Vec<WeekStat>,
    pub pillars: Vec<PillarStat>,
    pub promo_share: Option<f64>,
    pub promo_target: Option<f64>,
    pub capacity: Option<f64>,
    /// Commentaires : questions fréquentes, énigmes trouvées ou ratées, toutes langues.
    pub comments: super::comments::stats::CommentStats,
    /// Chiffres de chaque vidéo (stats.rs), les plus vues d'abord.
    pub videos: Vec<VideoStat>,
    /// Comptes dont on n'a pas les chiffres, et pourquoi.
    pub video_notes: Vec<String>,
}

fn monday(d: NaiveDate) -> NaiveDate {
    d - Days::new(u64::from(d.weekday().num_days_from_monday()))
}

/// Ce que l'app sait déjà : 4 semaines passées et 4 à venir.
pub fn local(ws: &Workspace, game_id: &str) -> Result<ReviewStats> {
    let ctx = load_ctx(ws)?;
    // Toutes les langues du projet comptent : la langue principale porte tous les posts.
    let (_, posts) = ctx.unit(game_id).ok_or_else(|| anyhow!("Projet inconnu : {game_id}"))?;
    let st = state::load(ws)?;
    let now = Utc::now();
    let plan = build_plan(ctx.tz, &ctx.games, &st, now, now + Duration::days(28))?;
    let first = monday(local_date(ctx.tz, now)) - Days::new(28);
    let mut weeks: Vec<WeekStat> =
        (0..8).map(|i| WeekStat { start: (first + Days::new(i * 7)).to_string(), planned: 0, scheduled: 0, published: 0, failed: 0 }).collect();
    let mut pillar_counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut total = 0;
    for item in plan.items.iter().filter(|i| super::locale::belongs(&i.unit, game_id)) {
        let date = local_date(ctx.tz, item.slot);
        if date < first {
            continue;
        }
        let idx = ((date - first).num_days() / 7) as usize;
        let Some(week) = weeks.get_mut(idx) else {
            continue;
        };
        match item.status {
            PlanStatus::Planned => week.planned += 1,
            PlanStatus::Scheduled => week.scheduled += 1,
            PlanStatus::Published => week.published += 1,
            PlanStatus::Failed => week.failed += 1,
        }
        if item.status != PlanStatus::Failed {
            if let Some(post) = posts.iter().find(|p| p.id == item.post_id) {
                *pillar_counts.entry(post.pillar.clone()).or_default() += 1;
                total += 1;
            }
        }
    }
    let content = strategy::content_of(&ws.game_dir(game_id));
    let share = |n: usize| {
        if total == 0 {
            0.0
        } else {
            (n as f64 * 100.0 / total as f64).round()
        }
    };
    let mut pillars: Vec<PillarStat> = content
        .as_ref()
        .map(|c| {
            c.pillars
                .iter()
                .map(|p| {
                    let count = pillar_counts.remove(&p.id).unwrap_or(0);
                    PillarStat { id: p.id.clone(), name: p.name.clone(), target: Some(p.share), actual: share(count), count, promotional: p.promotional }
                })
                .collect()
        })
        .unwrap_or_default();
    pillars.extend(pillar_counts.into_iter().map(|(id, count)| PillarStat {
        name: id.clone(),
        id,
        target: None,
        actual: share(count),
        count,
        promotional: false,
    }));
    let promo_share = content.as_ref().map(|_| pillars.iter().filter(|p| p.promotional).map(|p| p.actual).sum());
    Ok(ReviewStats {
        weeks,
        pillars,
        promo_share,
        promo_target: content.as_ref().map(|c| c.mix.promo),
        capacity: content.as_ref().and_then(|c| c.capacity_per_week),
        comments: super::comments::stats::stats(ws, game_id),
        videos: videos(ws, &st, ctx.tz, game_id, posts),
        video_notes: stats::load(ws).notes.into_values().collect(),
    })
}

fn videos(ws: &Workspace, st: &state::State, tz: chrono_tz::Tz, game_id: &str, posts: &[config::Post]) -> Vec<VideoStat> {
    let file = stats::load(ws);
    let mut out: Vec<VideoStat> = Vec::new();
    for (k, by_net) in &file.posts {
        let Some((unit, post_id)) = k.split_once('/') else { continue };
        if !super::locale::belongs(unit, game_id) {
            continue;
        }
        let hook = posts.iter().find(|p| p.id == post_id).map(|p| p.hook.clone()).unwrap_or_else(|| post_id.to_string());
        let date = st.posts.get(k).and_then(|e| e.slot).map(|s| local_date(tz, s).to_string()).unwrap_or_default();
        for (net, v) in by_net.iter().filter(|(_, v)| v.counts != Counts::default()) {
            out.push(VideoStat { key: k.clone(), hook: hook.clone(), date: date.clone(), network: net.clone(), url: v.url.clone(), counts: v.counts.clone() });
        }
    }
    out.sort_by(|a, b| b.counts.views.cmp(&a.counts.views).then_with(|| b.date.cmp(&a.date)));
    out
}
