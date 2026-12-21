//! Ce que l'interface montre de l'atelier : la liste des vidéos (et celles du calendrier), puis
//! le détail d'une vidéo avec son aperçu jouable.

use anyhow::{anyhow, Result};
use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};

use super::super::config::{self, Game, Post};
use super::super::state::{self, State, Status};
use super::super::workspace::Workspace;
use super::super::{approval, assets, config::Studio, moment, plan, render, time, unlinked, validate, voice};
use super::content::{self, published_at, Contents};
use super::moment::{shown, PLAN_DAYS};
use super::{check, check_project, context, load_meta, same_content, work_or_last, Note, FPS};

// ---------------------------------------------------------------- liste

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub id: String,
    pub hook: Option<String>,
    /// Visuel de la première scène (id de la médiathèque).
    pub image: Option<String>,
    pub scenes: usize,
    /// Début de la légende : il distingue deux contenus à la même accroche.
    pub caption: String,
    pub updated_at: Option<DateTime<Utc>>,
    pub versions: usize,
    pub open_notes: usize,
    pub post_id: Option<String>,
    pub validated_at: Option<DateTime<Utc>>,
    /// posts.json contient exactement le fichier de travail.
    pub in_sync: bool,
    /// Sa fiche dans Contenus : une version en cours, pas encore validée. Sinon le contenu se montre par son post du calendrier.
    pub shown: bool,
    /// La dernière fois que ce contenu est sorti, dans une version d'avant.
    pub published: Option<DateTime<Utc>>,
    /// La version d'avant partira à cette date si celle-ci n'est pas validée.
    pub leaving: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarPost {
    pub id: String,
    pub hook: String,
    pub pillar: String,
    pub image: Option<String>,
    pub caption: String,
    /// pending (écrite par Claude, attend l'accord de l'utilisateur : approval.rs), planned (validée,
    /// dans la file d'attente), stock (validée, sans date : moment.rs), scheduled, published, failed, skipped.
    pub status: String,
    pub slot: Option<DateTime<Utc>>,
    /// Dans la file d'attente : le créneau libre qu'elle prendra si rien ne change.
    pub planned: Option<DateTime<Utc>>,
    pub validated_at: Option<DateTime<Utc>>,
    /// Sa fiche dans Contenus : un contenu n'en a qu'une, celle de sa dernière version (tout ce qui va partir se montre).
    pub shown: bool,
    /// La dernière fois que ce contenu est sorti, dans une version d'avant.
    pub published: Option<DateTime<Utc>>,
    /// En stock parce que sa date est passée sans que rien parte.
    pub missed: Option<DateTime<Utc>>,
    /// Où elle est sur le téléphone, envoyée depuis le stock.
    pub phone: Option<String>,
    /// L'utilisateur l'a programmée lui-même dans l'app du réseau.
    pub outside: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub drafts: Vec<Summary>,
    pub calendar: Vec<CalendarPost>,
}

fn first_image(post: &Value) -> Option<String> {
    post["scenes"][0]["image"].as_str().map(String::from)
}

/// Le début d'une légende, sur une ligne.
fn opening(caption: &str) -> String {
    let line = caption.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= 70 {
        return line;
    }
    line.chars().take(69).collect::<String>().trim_end().to_string() + "…"
}

fn studio_tz(studio: Studio) -> Result<chrono_tz::Tz> {
    time::parse_tz(&studio.timezone)
}

/// Le créneau que prendra chaque vidéo de la file d'attente, par id de post (Planning : plan.rs).
fn planned_slots(ws: &Workspace, game: &Game, posts: &[Post], st: &State) -> HashMap<String, DateTime<Utc>> {
    let now = Utc::now();
    let mut game = game.clone();
    let built = config::load_studio(ws).and_then(studio_tz).and_then(|tz| {
        moment::hold(ws, tz, &mut game);
        plan::build_plan(tz, &[(game, posts.to_vec())], st, now, now + Duration::days(PLAN_DAYS))
    });
    built.map(|p| p.items.into_iter().filter(|i| i.status == plan::PlanStatus::Planned).map(|i| (i.post_id, i.slot)).collect()).unwrap_or_default()
}

fn status_of(game: &Game, st: &State, post: &Post) -> &'static str {
    let entry = st.posts.get(&state::key(&game.id, &post.id));
    match entry.and_then(|e| e.status) {
        None if approval::awaits(game, st, post) => "pending",
        None if entry.and_then(|e| e.when).is_some_and(|w| w.shelved(Utc::now())) => "stock",
        None => "planned",
        Some(Status::Scheduled) => "scheduled",
        Some(Status::Published) => "published",
        Some(Status::Failed) => "failed",
        Some(Status::Skipped) => "skipped",
    }
}

/// Les vidéos de l'atelier qui ne sont une version d'aucun post du calendrier (leur id, leur travail en cours), et combien
/// en sont une retouche pas encore validée. Lecture seule : « Passer en ligne » s'en sert (online/films.rs).
pub fn loose(ws: &Workspace, project: &str, posts: &[Post]) -> (Vec<(String, Post)>, usize) {
    let videos = content::all(ws, project);
    let contents = Contents::of(posts, &videos);
    let known: Vec<String> = posts.iter().map(|p| contents.post(&p.id)).collect();
    let mut out = Vec::new();
    let mut reworks = 0;
    for (id, meta) in &videos {
        let Some(work) = work_or_last(ws, project, id, meta).ok().flatten() else { continue };
        if known.contains(&contents.atelier(id)) {
            let saved = meta.post_id.as_ref().and_then(|pid| posts.iter().find(|p| &p.id == pid));
            reworks += usize::from(!saved.is_some_and(|s| content::same_post(&work, s)));
        } else if let Ok(post) = serde_json::from_value::<Post>(work) {
            if !post.scenes.is_empty() {
                out.push((id.clone(), post));
            }
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    (out, reworks)
}

/// La dernière sortie d'un contenu, hors du post `but`.
fn last_out(st: &State, project: &str, posts: &[Post], contents: &Contents, root: &str, but: Option<&str>) -> Option<DateTime<Utc>> {
    posts.iter().filter(|p| Some(p.id.as_str()) != but && contents.post(&p.id) == root).filter_map(|p| published_at(st, project, &p.id)).max()
}

pub fn list(ws: &Workspace, project: &str) -> Result<Listing> {
    check_project(ws, project)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let st = state::load(ws)?;
    let mut videos = content::all(ws, project);
    for (id, meta) in &mut videos {
        let _ = content::follow(ws, project, id, meta, &posts);
    }
    let contents = Contents::of(&posts, &videos);
    let slots = planned_slots(ws, &game, &posts, &st);
    let slot_of = |pid: &str| slots.get(pid).copied().or_else(|| st.posts.get(&state::key(project, pid)).filter(|e| e.status == Some(Status::Scheduled)).and_then(|e| e.slot));
    let mut drafts: Vec<Summary> = videos
        .iter()
        .map(|(id, meta)| {
            let work = work_or_last(ws, project, id, meta).ok().flatten();
            let saved = meta.post_id.as_ref().and_then(|pid| posts.iter().find(|p| &p.id == pid));
            let in_sync = matches!((&work, saved), (Some(w), Some(s)) if content::same_post(w, s));
            Summary {
                id: id.clone(),
                hook: work.as_ref().and_then(|w| w["hook"].as_str()).map(String::from),
                image: work.as_ref().and_then(first_image),
                scenes: work.as_ref().and_then(|w| w["scenes"].as_array()).map_or(0, Vec::len),
                caption: work.as_ref().and_then(|w| w["caption"].as_str()).map(opening).unwrap_or_default(),
                updated_at: meta.updated_at.or(meta.created_at),
                versions: meta.versions.len(),
                open_notes: meta.notes.iter().filter(|n| !n.sent).count(),
                in_sync,
                shown: !in_sync && !content::blank_copy(ws, project, id, meta),
                published: last_out(&st, project, &posts, &contents, &contents.atelier(id), None),
                leaving: meta.post_id.as_deref().and_then(slot_of),
                post_id: meta.post_id.clone(),
                validated_at: meta.validated_at,
            }
        })
        .collect();
    drafts.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    let statuses: Vec<(&Post, &'static str, String)> = posts.iter().map(|p| (p, status_of(&game, &st, p), contents.post(&p.id))).collect();
    let calendar = statuses
        .iter()
        .map(|(p, status, root)| {
            let out = published_at(&st, project, &p.id);
            let shown = match *status {
                "skipped" => false,
                // Une version plus récente du même contenu a sa fiche : en cours, sur le départ, ou sortie après.
                "published" => {
                    !drafts.iter().any(|d| d.shown && contents.atelier(&d.id) == *root)
                        && !statuses.iter().any(|(o, s, r)| r == root && o.id != p.id && (matches!(*s, "pending" | "planned" | "stock" | "scheduled" | "failed") || published_at(&st, project, &o.id) > out))
                }
                // La version en cours de ce même post le dit déjà sur sa fiche (`leaving`).
                _ => !drafts.iter().any(|d| d.shown && d.post_id.as_deref() == Some(&p.id)),
            };
            let entry = st.posts.get(&state::key(project, &p.id));
            CalendarPost {
                id: p.id.clone(),
                hook: p.hook.clone(),
                pillar: p.pillar.clone(),
                image: p.scenes.first().map(|s| s.image.clone()),
                caption: opening(&p.caption),
                status: (*status).into(),
                slot: entry.and_then(|e| e.slot),
                missed: entry.and_then(|e| e.when).filter(|_| *status == "stock").and_then(|w| w.missed(Utc::now())),
                phone: entry.and_then(|e| e.phone.clone()),
                outside: entry.is_some_and(unlinked::is_outside),
                planned: slots.get(&p.id).copied().filter(|_| *status == "planned"),
                validated_at: drafts.iter().find(|d| d.post_id.as_deref() == Some(&p.id)).and_then(|d| d.validated_at),
                shown,
                published: last_out(&st, project, &posts, &contents, root, Some(&p.id)),
            }
        })
        .collect();
    Ok(Listing { drafts, calendar })
}

// ---------------------------------------------------------------- détail et aperçu

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    pub n: u32,
    pub at: DateTime<Utc>,
    pub by: String,
    pub label: Option<String>,
    /// « published » (sortie sur les réseaux) ou « validated » (celle qui va partir).
    pub state: Option<&'static str>,
}

/// Où en est chaque version : celles qui sont sorties, celle qui va partir (la dernière à dire la même chose que le post).
fn version_states(meta: &super::Meta, id: &str, posts: &[Post], contents: &Contents, st: &State, game: &Game) -> HashMap<u32, &'static str> {
    let mut out = HashMap::new();
    for p in posts.iter().filter(|p| contents.post(&p.id) == contents.atelier(id)) {
        let state = match status_of(game, st, p) {
            "published" => "published",
            "planned" | "stock" | "scheduled" => "validated",
            _ => continue,
        };
        if let Some(v) = meta.versions.iter().rev().find(|v| content::same_post(&v.post, p)) {
            out.insert(v.n, state);
        }
    }
    out
}

/// Ce que le lecteur de l'app joue : les props de la composition Remotion, chemins relatifs à `assetsDir`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub props: Value,
    pub fps: u32,
    pub frames: u32,
    /// Images par scène, puis l'écran de fin.
    pub scenes: Vec<u32>,
    pub end_frames: u32,
    pub assets_dir: String,
    /// Le montage propre au projet, compilé pour le lecteur (absent : celui de l'app).
    pub montage: Option<PreviewMontage>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewMontage {
    pub name: String,
    pub signature: String,
    /// Script qui définit `__montage` (scripts/build-montage.mjs).
    pub code: String,
}

impl Preview {
    /// Ce que le lecteur joue pour un rendu : ses props, et le montage du projet s'il en a un.
    pub fn of(ws: &Workspace, job: render::RenderJob) -> Result<Self> {
        let scenes: Vec<u32> = job.props["scenes"].as_array().into_iter().flatten().map(|s| s["frames"].as_u64().unwrap_or(0) as u32).collect();
        let end_frames = job.props["endCard"]["frames"].as_u64().unwrap_or(0) as u32;
        let montage = match job.montage {
            Some(m) => {
                let code = crate::engine::montage::preview_code(ws, &m.file, &m.signature).map_err(|e| anyhow!("Montage « {} » : {e:#}", m.name))?;
                Some(PreviewMontage { name: m.name, signature: m.signature, code })
            }
            None => None,
        };
        Ok(Preview {
            frames: scenes.iter().sum::<u32>() + end_frames,
            props: job.props,
            fps: FPS,
            scenes,
            end_frames,
            assets_dir: ws.assets().to_string_lossy().into_owned(),
            montage,
        })
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    pub id: String,
    pub context: String,
    pub post: Option<Value>,
    /// Ce qui empêche l'ajout au calendrier (vérification de posts.json).
    pub problems: Vec<String>,
    pub preview: Option<Preview>,
    pub preview_error: Option<String>,
    pub versions: Vec<VersionInfo>,
    /// Version identique au fichier de travail.
    pub current: Option<u32>,
    pub notes: Vec<Note>,
    pub post_id: Option<String>,
    pub validated_at: Option<DateTime<Utc>>,
    pub in_sync: bool,
    /// Où en est son post du calendrier (comme `CalendarPost::status`).
    pub status: Option<String>,
    /// Quand ce post part (créneau pris ou à prendre), ou est parti.
    pub slot: Option<DateTime<Utc>>,
    /// Le moment choisi (moment.rs) : « maintenant », « stock » ou une date ; absent : le prochain créneau libre.
    pub when: Option<moment::When>,
    /// Sa date est passée sans que rien parte : elle est revenue en stock.
    pub missed: Option<DateTime<Utc>>,
    /// Le prochain créneau libre, et celui de la fin de la file (là où l'app publie seule).
    pub free: Option<DateTime<Utc>>,
    pub last: Option<DateTime<Utc>>,
    /// Où elle est sur le téléphone ; l'utilisateur l'a programmée lui-même dans l'app du réseau.
    pub phone: Option<String>,
    pub outside: bool,
    /// La dernière fois que ce contenu est sorti, et le post de cette sortie.
    pub published: Option<DateTime<Utc>>,
    pub published_post: Option<String>,
    /// Vidéo du calendrier qui attend l'accord de l'utilisateur (approval.rs) : le bouton Valider le donne.
    pub awaiting: bool,
    pub voice: Option<VoiceState>,
    /// Le morceau à ajouter dans Instagram ou TikTok en publiant (data/music.json).
    pub music: Option<crate::engine::music::Pick>,
    /// Les autres conversations sur la même vidéo du calendrier (celle de la vidéo d'origine…).
    pub talks: Vec<super::Talk>,
    /// Le modèle de vidéo dont c'est l'exemple : l'Atelier l'ouvre en éditeur de modèle.
    pub model: Option<crate::engine::blueprint::Blueprint>,
    /// Les modèles de vidéo du projet, pour en choisir un (Toute la vidéo › Modèle).
    pub models: Vec<crate::engine::blueprint::Blueprint>,
}

/// La voix off de la vidéo : celle du projet, et la phrase de chaque scène.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceState {
    /// Nom de la voix du projet (None : pas encore choisie).
    pub name: Option<String>,
    /// La vidéo veut la voix off (choix du post, sinon celui du modèle).
    pub on: bool,
    /// Le modèle la met d'office.
    pub by_template: bool,
    pub lines: Vec<voice::Line>,
}

fn voice_state(ws: &Workspace, game: &Game, post: &Post) -> VoiceState {
    let by_template = voice::default_on(post.template.as_deref());
    VoiceState {
        name: game.voice.as_ref().filter(|v| v.usable()).map(|v| v.name.clone()),
        on: post.voice.unwrap_or(by_template),
        by_template,
        lines: voice::line_status(ws, game, post),
    }
}

fn preview_of(ws: &Workspace, game: &Game, post: &Post) -> Result<Preview> {
    let manifest = assets::sync_game(ws, game).unwrap_or_else(|_| assets::read_manifest(ws, &game.unit()));
    Preview::of(ws, render::build_job(ws, game, post, &manifest)?)
}

pub fn detail(ws: &Workspace, project: &str, id: &str) -> Result<Detail> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project).unwrap_or_default();
    let _ = content::follow(ws, project, id, &mut meta, &posts);
    let (post, mut preview_error) = match work_or_last(ws, project, id, &meta) {
        Ok(p) => (p, None),
        Err(e) => (None, Some(format!("{e:#}"))),
    };
    let mut problems = Vec::new();
    let mut preview = None;
    let mut voice = None;
    if let Some(value) = &post {
        match serde_json::from_value::<Post>(value.clone()) {
            Ok(p) => {
                voice = Some(voice_state(ws, &game, &p));
                let known: HashSet<String> = posts.iter().filter(|x| meta.post_id.as_deref() != Some(x.id.as_str())).map(|x| x.id.clone()).collect();
                let prefix = format!("{} : ", p.id);
                problems = validate::validate_post(&game, &p, &known).into_iter().map(|e| e.strip_prefix(&prefix).map(String::from).unwrap_or(e)).collect();
                match preview_of(ws, &game, &p) {
                    Ok(pr) => preview = Some(pr),
                    Err(e) => preview_error = Some(format!("{e:#}")),
                }
            }
            Err(e) => preview_error = Some(format!("Le post n'a pas le format de posts.json : {e}")),
        }
    }
    let saved = meta.post_id.as_ref().and_then(|pid| posts.iter().find(|p| &p.id == pid));
    let st = state::load(ws).unwrap_or_default();
    let contents = Contents::of(&posts, &content::all(ws, project));
    let out = posts.iter().filter(|p| contents.post(&p.id) == contents.atelier(id)).filter_map(|p| published_at(&st, project, &p.id).map(|t| (t, p.id.clone()))).max();
    let states = version_states(&meta, id, &posts, &contents, &st, &game);
    let moment = match (&post, config::load_studio(ws).and_then(studio_tz)) {
        (Some(work), Ok(tz)) if meta.model.is_none() => shown(ws, tz, &game, &posts, &st, &meta, work, Utc::now()),
        _ => Default::default(),
    };
    let entry = saved.and_then(|s| st.posts.get(&state::key(project, &s.id)));
    let music = crate::engine::music::content_key(ws, project, id).ok().and_then(|k| crate::engine::music::load(ws).picks.remove(&k));
    Ok(Detail {
        id: id.to_string(),
        context: context(project, id),
        current: {
            let same = |v: &&super::Version| post.as_ref().is_some_and(|p| same_content(&v.post, p));
            meta.shown().filter(same).or_else(|| meta.versions.iter().rev().find(same)).map(|v| v.n)
        },
        in_sync: matches!((&post, saved), (Some(w), Some(s)) if content::same_post(w, s)),
        status: saved.map(|s| status_of(&game, &st, s).to_string()),
        slot: saved.and_then(|s| entry.and_then(|e| e.slot).or_else(|| planned_slots(ws, &game, &posts, &st).remove(&s.id))),
        when: moment.when,
        missed: moment.missed,
        free: moment.free,
        last: moment.last,
        phone: entry.and_then(|e| e.phone.clone()),
        outside: entry.is_some_and(unlinked::is_outside),
        published: out.as_ref().map(|(t, _)| *t),
        published_post: out.map(|(_, p)| p),
        awaiting: saved.is_some_and(|s| approval::awaits(&game, &st, s)),
        post,
        problems,
        preview,
        preview_error,
        versions: meta.versions.iter().map(|v| VersionInfo { n: v.n, at: v.at, by: v.by.clone(), label: v.label.clone(), state: states.get(&v.n).copied() }).collect(),
        notes: meta.notes,
        post_id: meta.post_id,
        validated_at: meta.validated_at,
        voice,
        music,
        talks: content::talks(ws, project, id, &posts),
        model: meta.model.as_deref().and_then(|m| crate::engine::blueprint::find(ws, project, m)),
        models: crate::engine::blueprint::video_models(ws, project),
    })
}
