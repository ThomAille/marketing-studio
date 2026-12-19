//! Vue « Projets » : fiche produit, médiathèque et réserve de chaque jeu.

use anyhow::Result;
use chrono::{Duration, Utc};
use serde::Serialize;

use super::assets;
use super::config::{self, Game, Site, Social};
use super::locale::Coverage;
use super::media;
use super::pipeline::load_ctx;
use super::pipeline::Ctx;
use super::plan::Plan;
use super::plan::{build_plan, PlanStatus};
use super::state;
use super::time::local_date;
use super::video_style;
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
    /// Les cadrages en détail, pour les dessiner sur l'image.
    pub zone_defs: Vec<ZoneView>,
    /// Dimensions de l'image convertie (absentes tant qu'elle ne l'est pas).
    pub width: Option<u32>,
    pub height: Option<u32>,
    /// Nombre de posts de la réserve qui l'utilisent.
    pub used_by: usize,
    /// L'accroche des posts qui le montrent (cinq au plus).
    pub used_in: Vec<String>,
    pub end_card: bool,
    /// Clip vidéo : sa copie lisible, sa durée, son son et ses passages.
    pub video: Option<ClipView>,
    /// Rangement fait à la main : son dossier, ses étiquettes, et si sa description a été corrigée.
    pub folder: Option<String>,
    pub tags: Vec<String>,
    pub edited: bool,
    /// Pourquoi sa copie pour l'aperçu et le montage a échoué (data/assets/<projet>/echecs.json).
    pub sync_error: Option<String>,
}

#[derive(Serialize)]
pub struct ClipView {
    /// Chemin absolu de la copie préparée (absent tant qu'elle ne l'est pas).
    pub src: Option<String>,
    pub duration: f64,
    pub audio: bool,
    pub moments: Vec<MomentView>,
}

#[derive(Serialize)]
pub struct MomentView {
    pub name: String,
    pub start: f64,
    pub end: f64,
    pub description: String,
}

#[derive(Serialize)]
pub struct ZoneView {
    pub name: String,
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
    pub fit: Option<String>,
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
    /// Dossiers de la médiathèque, dans leur ordre.
    pub folders: Vec<crate::engine::config::LibraryFolder>,
    pub pending_media: usize,
    pub sites: Vec<Site>,
    pub platforms: Vec<String>,
    pub socials: Vec<SocialView>,
    /// Sections construites avec OpenClaudia (positioning, content, ideas, launch, growth, review).
    pub sections: Vec<String>,
    pub next: Option<NextPost>,
    pub published_30d: usize,
    /// Langue principale puis les autres langues du projet.
    pub languages: Vec<LanguageView>,
    /// Ce qu'est le projet (jeu, logiciel, perso, activite, page).
    pub kind: String,
    /// Formats publiés ; un projet d'avant les formats publie des vidéos.
    pub formats: Vec<String>,
    /// « auto » ou « me ».
    pub validation: String,
    pub objective: Option<String>,
    /// Autres projets que Claude lit pour écrire celui-ci.
    pub related: Vec<String>,
    /// Mode en vigueur sur chaque réseau qui en a deux (YouTube, Instagram) : celui du projet, sinon des Réglages.
    pub publish_modes: std::collections::BTreeMap<String, String>,
    /// Ce que Claude lit pour écrire : dossier du code (absolu) et documents.
    pub source: Option<String>,
    pub documents: Vec<String>,
    /// Le logo du projet (Identité › Logo), fichier absolu : il remplace les initiales dans le rail et les en-têtes.
    pub logo: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageView {
    pub lang: String,
    pub main: bool,
    pub name: String,
    pub active: bool,
    /// Compte où partent ses posts (profil du jeu ou de la langue, sinon compte studio).
    pub account: Option<String>,
    /// Une autre langue qui publie sur le compte de la langue principale.
    pub shared_account: bool,
    pub platforms: Vec<String>,
    pub rhythm: String,
    pub queued: usize,
    pub until: Option<String>,
    pub published_30d: usize,
    /// Traductions (autres langues seulement).
    pub coverage: Option<Coverage>,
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
    for (game, posts) in ctx.games.iter().filter(|(g, _)| g.locale.is_none()) {
        let all_posts = config::load_posts(ws, &game.id).unwrap_or_default();
        let manifest = assets::read_manifest(ws, &game.id);
        let failures = assets::read_failures(ws, &game.id);
        let planned: Vec<_> = plan.items.iter().filter(|i| i.unit == game.id && i.status == PlanStatus::Planned).collect();
        let mut media: Vec<MediaView> = game
            .images
            .iter()
            .map(|(id, def)| MediaView {
                id: id.clone(),
                file: def.file.clone(),
                thumb: manifest.get(id).map(|e| ws.assets().join(e.poster.as_ref().unwrap_or(&e.path)).to_string_lossy().into_owned()),
                kind: def.kind.clone(),
                usable: def.is_usable(),
                description: def.description.clone(),
                zones: def.zones.keys().cloned().collect(),
                zone_defs: def.zones.iter().map(|(name, z)| ZoneView { name: name.clone(), x: z.x, y: z.y, zoom: z.zoom, fit: z.fit.clone() }).collect(),
                width: manifest.get(id).map(|e| e.width),
                height: manifest.get(id).map(|e| e.height),
                used_by: all_posts.iter().filter(|p| video_style::shows(p, id, &def.file)).count(),
                used_in: all_posts.iter().filter(|p| video_style::shows(p, id, &def.file)).take(5).map(|p| p.hook.clone()).collect(),
                end_card: Some(id) == game.end_card.icon.as_ref() || Some(id) == game.end_card.backdrop.as_ref(),
                folder: game.cards.get(id).and_then(|c| c.folder.clone()),
                tags: game.cards.get(id).map(|c| c.tags.clone()).unwrap_or_default(),
                edited: game.cards.get(id).is_some_and(|c| c.description.is_some()),
                sync_error: failures.get(id).map(|f| f.reason.clone()),
                video: def.video.as_ref().map(|v| ClipView {
                    src: manifest.get(id).map(|e| ws.assets().join(&e.path).to_string_lossy().into_owned()),
                    duration: v.duration,
                    audio: v.audio,
                    moments: v
                        .ordered()
                        .into_iter()
                        .map(|(name, m)| MomentView { name: name.clone(), start: m.start, end: m.end, description: m.description.clone() })
                        .collect(),
                }),
            })
            .collect();
        media.sort_by(|a, b| b.usable.cmp(&a.usable).then(b.used_by.cmp(&a.used_by)).then(a.id.cmp(&b.id)));
        // Le logo : sa copie de la médiathèque (plus légère) si elle existe, sinon le fichier d'origine.
        let logo = game.end_card.icon.as_deref().filter(|i| i.trim() != super::carousel::render::LOGO).and_then(|icon| {
            media
                .iter()
                .find(|m| m.id == icon && m.video.is_none())
                .and_then(|m| m.thumb.clone())
                .or_else(|| super::carousel::render::image_file(ws, game, icon).map(|p| p.to_string_lossy().into_owned()))
        });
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
            folders: game.folders.clone(),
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
            next: plan.items.iter().filter(|i| i.unit == game.id && i.slot > now && i.status != PlanStatus::Failed).min_by_key(|i| i.slot).and_then(|i| {
                let post = posts.iter().find(|p| p.id == i.post_id)?;
                Some(NextPost { slot: i.slot.with_timezone(&ctx.tz).to_rfc3339(), hook: post.hook.clone(), status: format!("{:?}", i.status).to_lowercase() })
            }),
            published_30d: plan.items.iter().filter(|i| i.unit == game.id && i.status == PlanStatus::Published && i.slot > now - Duration::days(30)).count(),
            languages: languages(&ctx, &plan, game),
            sites: game.sites.clone(),
            platforms: game.platforms.clone().unwrap_or_else(|| ctx.studio.platforms.clone()),
            kind: game.kind().to_string(),
            formats: if game.formats.is_empty() { vec!["video".into()] } else { game.formats.clone() },
            validation: game.validation.clone().unwrap_or_else(|| "auto".into()),
            objective: game.objective.clone(),
            related: game.related.clone(),
            publish_modes: super::manual::DRAFTABLE.iter().map(|n| (n.to_string(), super::manual::mode_for(&ctx.studio, game, n).to_string())).collect(),
            source: source_dir(ws, game).map(|p| p.to_string_lossy().into_owned()),
            documents: game.chat_context.iter().map(|rel| config_path(ws, game, rel)).collect(),
            logo,
        });
    }
    Ok(out)
}

/// Dossier du code du projet, s'il en a un.
fn source_dir(ws: &Workspace, game: &Game) -> Option<std::path::PathBuf> {
    if game.assets.source.trim().is_empty() {
        return None;
    }
    ws.root.join(&game.assets.source).canonicalize().ok()
}

/// Dossier de documents (relatif au dossier du code, ou absolu) en chemin absolu lisible.
fn config_path(ws: &Workspace, game: &Game, rel: &str) -> String {
    let p = ws.root.join(&game.assets.source).join(rel);
    p.canonicalize().unwrap_or(p).to_string_lossy().into_owned()
}

/// Une ligne par langue du projet : compte, état, réserve et traductions.
fn languages(ctx: &Ctx, plan: &Plan, main: &Game) -> Vec<LanguageView> {
    let now = Utc::now();
    let account = |g: &Game| g.upload_post_profile.clone().or_else(|| ctx.studio.studio_profile.clone());
    let main_account = account(main);
    ctx.games
        .iter()
        .filter(|(g, _)| g.id == main.id)
        .map(|(g, _)| {
            let unit = g.unit();
            let planned: Vec<_> = plan.items.iter().filter(|i| i.unit == unit && i.status == PlanStatus::Planned).collect();
            LanguageView {
                lang: g.language.clone(),
                main: g.locale.is_none(),
                name: g.name.clone(),
                active: g.active,
                account: account(g),
                shared_account: g.locale.is_some() && account(g) == main_account,
                platforms: g.platforms.clone().unwrap_or_else(|| ctx.studio.platforms.clone()),
                rhythm: rhythm(g),
                queued: planned.len(),
                until: planned.last().map(|i| local_date(ctx.tz, i.slot).to_string()),
                published_30d: plan.items.iter().filter(|i| i.unit == unit && i.status == PlanStatus::Published && i.slot > now - Duration::days(30)).count(),
                coverage: ctx.coverage.get(&unit).cloned(),
            }
        })
        .collect()
}
