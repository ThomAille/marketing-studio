//! Vue « Projets » : fiche produit, médiathèque et réserve de chaque jeu.

use anyhow::Result;
use chrono::{Duration, Utc};
use serde::Serialize;

use super::assets;
use super::config::{self, Game, Site, Social};
use super::media;
use super::pipeline::load_ctx;
use super::plan::{build_plan, PlanStatus};
use super::state;
use super::time::local_date;
use super::workspace::Workspace;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaView {
    pub id: String,
    pub file: String,
    pub thumb: Option<String>,
    pub kind: Option<String>,
    pub usable: bool,
    pub description: String,
    pub zones: Vec<String>,
    /// Nombre de posts de la réserve qui l'utilisent.
    pub used_by: usize,
    pub end_card: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectView {
    pub id: String,
    pub name: String,
    pub status: Option<String>,
    pub color: String,
    pub language: String,
    pub active: bool,
    /// Compte où partent ses posts.
    pub profile: Option<String>,
    pub own_account: bool,
    pub rhythm: String,
    pub product: Option<String>,
    pub product_path: String,
    pub posts_total: usize,
    pub queued: usize,
    pub until: Option<String>,
    pub media: Vec<MediaView>,
    pub pending_media: usize,
    pub sites: Vec<Site>,
    pub platforms: Vec<String>,
    pub socials: Vec<SocialView>,
    /// Sections construites avec OpenClaudia (positioning, content, ideas, launch, growth, review).
    pub sections: Vec<String>,
    pub next: Option<NextPost>,
    pub published_30d: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialView {
    pub platform: String,
    pub profile: String,
    pub url: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NextPost {
    pub slot: String,
    pub hook: String,
    pub status: String,
}

const DAYS: [&str; 7] = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];

fn rhythm(game: &Game) -> String {
    game.slots
        .iter()
        .map(|s| {
            let days = if s.days.len() == 7 {
                "chaque jour".to_string()
            } else {
                s.days.iter().filter_map(|d| DAYS.get(*d as usize - 1)).cloned().collect::<Vec<_>>().join(", ")
            };
            format!("{days} à {}", s.time)
        })
        .collect::<Vec<_>>()
        .join(" · ")
}

pub fn projects(ws: &Workspace) -> Result<Vec<ProjectView>> {
    let ctx = load_ctx(ws)?;
    let st = state::load(ws)?;
    let now = Utc::now();
    let plan = build_plan(ctx.tz, &ctx.games, &st, now, now + Duration::days(180))?;
    let mut out = Vec::new();
    for (game, posts) in &ctx.games {
        let all_posts = config::load_posts(ws, &game.id).unwrap_or_default();
        let manifest = assets::read_manifest(ws, &game.id);
        let planned: Vec<_> =
            plan.items.iter().filter(|i| i.game_id == game.id && i.status == PlanStatus::Planned).collect();
        let mut media: Vec<MediaView> = game
            .images
            .iter()
            .map(|(id, def)| MediaView {
                id: id.clone(),
                file: def.file.clone(),
                thumb: manifest.get(id).map(|e| ws.assets().join(&e.path).to_string_lossy().into_owned()),
                kind: def.kind.clone(),
                usable: def.is_usable(),
                description: def.description.clone(),
                zones: def.zones.keys().cloned().collect(),
                used_by: all_posts.iter().filter(|p| p.scenes.iter().any(|s| &s.image == id)).count(),
                end_card: Some(id) == game.end_card.icon.as_ref() || Some(id) == game.end_card.backdrop.as_ref(),
            })
            .collect();
        media.sort_by(|a, b| b.usable.cmp(&a.usable).then(b.used_by.cmp(&a.used_by)).then(a.id.cmp(&b.id)));
        out.push(ProjectView {
            id: game.id.clone(),
            name: game.name.clone(),
            status: game.status.clone(),
            color: game.color.clone().unwrap_or_else(|| game.brand.gold.clone()),
            language: game.language.clone(),
            active: game.active,
            profile: game.upload_post_profile.clone().or_else(|| ctx.studio.studio_profile.clone()),
            own_account: game.upload_post_profile.is_some(),
            rhythm: rhythm(game),
            product: config::product_md(ws, &game.id),
            product_path: ws.game_dir(&game.id).join("product.md").to_string_lossy().into_owned(),
            posts_total: posts.len(),
            queued: planned.len(),
            until: planned.last().map(|i| local_date(ctx.tz, i.slot).to_string()),
            pending_media: media::candidates(ws, game).len(),
            media,
            socials: game
                .socials
                .iter()
                .map(|s: &Social| SocialView { platform: s.platform.clone(), profile: s.profile.clone(), url: config::social_url(s) })
                .collect(),
            sections: {
                let s = super::strategy::load(ws, &game.id);
                [
                    ("positioning", s.positioning.is_some()),
                    ("content", s.content.is_some()),
                    ("ideas", s.ideas.is_some()),
                    ("launch", s.launch.is_some()),
                    ("growth", s.growth.is_some()),
                    ("review", s.review.is_some()),
                ]
                .into_iter()
                .filter(|(_, built)| *built)
                .map(|(name, _)| name.to_string())
                .collect()
            },
            next: plan
                .items
                .iter()
                .filter(|i| i.game_id == game.id && i.slot > now && i.status != PlanStatus::Failed)
                .min_by_key(|i| i.slot)
                .and_then(|i| {
                    let post = posts.iter().find(|p| p.id == i.post_id)?;
                    Some(NextPost {
                        slot: i.slot.with_timezone(&ctx.tz).to_rfc3339(),
                        hook: post.hook.clone(),
                        status: format!("{:?}", i.status).to_lowercase(),
                    })
                }),
            published_30d: plan
                .items
                .iter()
                .filter(|i| i.game_id == game.id && i.status == PlanStatus::Published && i.slot > now - Duration::days(30))
                .count(),
            sites: game.sites.clone(),
            platforms: game.platforms.clone().unwrap_or_else(|| ctx.studio.platforms.clone()),
        });
    }
    Ok(out)
}
