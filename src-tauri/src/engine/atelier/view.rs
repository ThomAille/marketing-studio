//! Ce que l'interface montre de l'atelier : la liste des vidéos (et celles du calendrier), puis
//! le détail d'une vidéo avec son aperçu jouable.

use anyhow::{anyhow, Result};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;
use std::fs;

use super::super::config::{self, Game, Post};
use super::super::state::{self, Status};
use super::super::workspace::Workspace;
use super::super::{approval, assets, render, validate, voice};
use super::{check, check_project, context, is_sent, load_meta, meta_dir, read_work, valid_id, Note, FPS};

// ---------------------------------------------------------------- liste

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub id: String,
    pub hook: Option<String>,
    /// Visuel de la première scène (id de la médiathèque).
    pub image: Option<String>,
    pub scenes: usize,
    pub updated_at: Option<DateTime<Utc>>,
    pub versions: usize,
    pub open_notes: usize,
    pub post_id: Option<String>,
    pub validated_at: Option<DateTime<Utc>>,
    /// posts.json contient exactement le fichier de travail.
    pub in_sync: bool,
    pub sent: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarPost {
    pub id: String,
    pub hook: String,
    pub pillar: String,
    pub image: Option<String>,
    /// pending (écrite par Claude, attend l'accord de l'utilisateur : approval.rs), planned (validée,
    /// dans la file d'attente), scheduled, published, failed, skipped.
    pub status: String,
    pub slot: Option<DateTime<Utc>>,
    /// Vidéo de l'atelier qui travaille sur ce post.
    pub draft: Option<String>,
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

fn same_post(work: &Value, saved: &Post) -> bool {
    serde_json::from_value::<Post>(work.clone()).is_ok_and(|p| p == *saved)
}

pub fn list(ws: &Workspace, project: &str) -> Result<Listing> {
    check_project(ws, project)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let st = state::load(ws)?;
    let mut drafts = Vec::new();
    for entry in fs::read_dir(meta_dir(ws, project)).into_iter().flatten().flatten() {
        let path = entry.path();
        let Some(id) = path.file_stem().and_then(|s| s.to_str()).filter(|s| valid_id(s) && path.extension().is_some_and(|e| e == "json")) else {
            continue;
        };
        let Ok(meta) = load_meta(ws, project, id) else { continue };
        // La vidéo d'exemple d'un modèle n'est pas un contenu.
        if meta.model.is_some() {
            continue;
        }
        let work = read_work(ws, project, id).ok().flatten();
        let saved = meta.post_id.as_ref().and_then(|pid| posts.iter().find(|p| &p.id == pid));
        drafts.push(Summary {
            id: id.to_string(),
            hook: work.as_ref().and_then(|w| w["hook"].as_str()).map(String::from),
            image: work.as_ref().and_then(first_image),
            scenes: work.as_ref().and_then(|w| w["scenes"].as_array()).map_or(0, Vec::len),
            updated_at: meta.updated_at.or(meta.created_at),
            versions: meta.versions.len(),
            open_notes: meta.notes.iter().filter(|n| !n.sent).count(),
            in_sync: matches!((&work, saved), (Some(w), Some(s)) if same_post(w, s)),
            sent: meta.post_id.as_deref().is_some_and(|pid| is_sent(&st, project, pid)),
            post_id: meta.post_id,
            validated_at: meta.validated_at,
        });
    }
    drafts.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    let calendar = posts
        .iter()
        .map(|p| {
            let entry = st.posts.get(&state::key(project, &p.id));
            let status = match entry.and_then(|e| e.status) {
                None if approval::awaits(&game, &st, p) => "pending",
                None => "planned",
                Some(Status::Scheduled) => "scheduled",
                Some(Status::Published) => "published",
                Some(Status::Failed) => "failed",
                Some(Status::Skipped) => "skipped",
            };
            CalendarPost {
                id: p.id.clone(),
                hook: p.hook.clone(),
                pillar: p.pillar.clone(),
                image: p.scenes.first().map(|s| s.image.clone()),
                status: status.into(),
                slot: entry.and_then(|e| e.slot),
                draft: drafts.iter().find(|d| d.post_id.as_deref() == Some(&p.id)).map(|d| d.id.clone()),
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
    /// Post du calendrier, déjà programmé ou parti, dont cette vidéo est la copie à retoucher.
    pub copy_of: Option<String>,
    pub validated_at: Option<DateTime<Utc>>,
    pub in_sync: bool,
    pub sent: bool,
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
    let meta = load_meta(ws, project, id)?;
    let game = config::load_game(ws, project)?;
    let posts = config::load_posts(ws, project).unwrap_or_default();
    let (post, mut preview_error) = match read_work(ws, project, id) {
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
    let music = crate::engine::music::content_key(ws, project, id).ok().and_then(|k| crate::engine::music::load(ws).picks.remove(&k));
    Ok(Detail {
        id: id.to_string(),
        context: context(project, id),
        current: meta.versions.iter().rev().find(|v| Some(&v.post) == post.as_ref()).map(|v| v.n),
        in_sync: matches!((&post, saved), (Some(w), Some(s)) if same_post(w, s)),
        sent: meta.post_id.as_deref().is_some_and(|pid| is_sent(&st, project, pid)),
        awaiting: saved.is_some_and(|s| approval::awaits(&game, &st, s)),
        post,
        problems,
        preview,
        preview_error,
        versions: meta.versions.iter().map(|v| VersionInfo { n: v.n, at: v.at, by: v.by.clone(), label: v.label.clone() }).collect(),
        notes: meta.notes,
        post_id: meta.post_id,
        copy_of: meta.copy_of,
        validated_at: meta.validated_at,
        voice,
        music,
        talks: super::talks(ws, project, id),
        model: meta.model.as_deref().and_then(|m| crate::engine::blueprint::find(ws, project, m)),
        models: crate::engine::blueprint::video_models(ws, project),
    })
}
