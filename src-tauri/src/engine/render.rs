use anyhow::{anyhow, bail, Context, Result};
use chrono::Utc;
use serde_json::{json, Value};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::PathBuf;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use super::assets::{self, Manifest};
use super::bins;
use super::config::{Game, Post, Zone};
use super::journal::Logger;
use super::state::{self, key, PostState, RenderInfo};
use super::workspace::Workspace;

/// À incrémenter quand src/video change : les vidéos pas encore envoyées seront refaites.
pub const TEMPLATE_VERSION: &str = "short-v2";
const FPS: f64 = 30.0;
const DEFAULT_SCENE_SECONDS: f64 = 2.8;
const END_CARD_FRAMES: u32 = 81;

pub struct RenderJob {
    pub key: String,
    pub props: Value,
    pub out: PathBuf,
    pub poster: PathBuf,
    pub video_rel: String,
    pub poster_rel: String,
    pub hash: String,
}

fn stable_hash(s: &str) -> u64 {
    let mut h = DefaultHasher::new();
    s.hash(&mut h);
    h.finish()
}

fn safe_name(name: &str) -> String {
    name.chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '-' })
        .collect()
}

/// Choisit un morceau de data/music/ (toujours le même pour un post) et le copie dans les assets.
fn pick_music(ws: &Workspace, post_key: &str) -> Result<Option<String>> {
    let files = assets::music_files(ws);
    if files.is_empty() {
        return Ok(None);
    }
    let src = &files[(stable_hash(post_key) % files.len() as u64) as usize];
    let name = safe_name(&src.file_name().unwrap_or_default().to_string_lossy());
    let rel = format!("_music/{name}");
    let dest = ws.assets().join(&rel);
    if !dest.exists() {
        fs::create_dir_all(ws.assets().join("_music"))?;
        fs::copy(src, &dest).with_context(|| format!("Copie de {}", src.display()))?;
    }
    Ok(Some(rel))
}

pub fn build_job(ws: &Workspace, game: &Game, post: &Post, manifest: &Manifest) -> Result<RenderJob> {
    let entry = |id: &str| {
        manifest
            .get(id)
            .ok_or_else(|| anyhow!("{} : image « {id} » absente des assets synchronisés", post.id))
    };
    let mut scenes = Vec::new();
    for scene in &post.scenes {
        let asset = entry(&scene.image)?;
        let def = game
            .images
            .get(&scene.image)
            .ok_or_else(|| anyhow!("{} : image « {} » inconnue", post.id, scene.image))?;
        let focus = scene
            .zone
            .as_ref()
            .and_then(|z| def.zones.get(z))
            .or_else(|| def.zones.values().next())
            .cloned()
            .unwrap_or(Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None });
        let seconds = scene.seconds.unwrap_or(DEFAULT_SCENE_SECONDS).clamp(1.2, 5.0);
        let hide = if scene.reveal == Some(true) { Vec::new() } else { def.spoilers.clone() };
        scenes.push(json!({
            "src": asset.path,
            "width": asset.width,
            "height": asset.height,
            "focus": focus,
            "hide": hide,
            "text": scene.text,
            "position": scene.position.clone().unwrap_or_else(|| "top".into()),
            "frames": (seconds * FPS).round() as u32,
        }));
    }
    let post_key = key(&game.id, &post.id);
    let props = json!({
        "hook": post.hook,
        "scenes": scenes,
        "endCard": {
            "icon": game.end_card.icon.as_deref().map(|id| entry(id).map(|e| e.path.clone())).transpose()?,
            "backdrop": game.end_card.backdrop.as_deref().map(|id| entry(id).map(|e| e.path.clone())).transpose()?,
            "title": game.end_card.title,
            "lines": game.end_card.lines,
            "frames": END_CARD_FRAMES,
        },
        "brand": {
            "ink": game.brand.ink,
            "accent": game.brand.accent,
            "parchment": game.brand.parchment,
            "gold": game.brand.gold,
            "font": format!("{}/{}", game.id, game.brand.font),
            "titleFont": format!("{}/{}", game.id, game.brand.title_font),
            "cardStyle": game.brand.card_style.clone().unwrap_or_else(|| "light".into()),
        },
        "music": pick_music(ws, &post_key)?,
    });
    let hash = format!("{:016x}", stable_hash(&format!("{TEMPLATE_VERSION}\n{props}")));
    let video_rel = format!("renders/{}/{}.mp4", game.id, post.id);
    let poster_rel = format!("renders/{}/{}.jpg", game.id, post.id);
    Ok(RenderJob {
        key: post_key,
        out: ws.data().join(&video_rel),
        poster: ws.data().join(&poster_rel),
        props,
        video_rel,
        poster_rel,
        hash,
    })
}

pub fn is_fresh(ws: &Workspace, entry: Option<&PostState>, job: &RenderJob) -> bool {
    entry
        .and_then(|e| e.render.as_ref())
        .is_some_and(|r| r.hash == job.hash && ws.data().join(&r.video).is_file())
}

/// Rend les vidéos avec Remotion (un seul bundle pour toute la liste) et note le résultat dans l'état.
/// Renvoie les clés rendues avec succès.
pub async fn render_jobs(ws: &Workspace, jobs: Vec<RenderJob>, log: &mut Logger) -> Result<Vec<String>> {
    if jobs.is_empty() {
        return Ok(Vec::new());
    }
    let node = bins::node().ok_or_else(|| anyhow!("Node.js introuvable : installe-le ou définis NODE_BINARY"))?;
    if !ws.root.join("node_modules/@remotion/renderer").exists() {
        bail!("Dépendances Node absentes : lance « npm install » dans {}", ws.root.display());
    }
    fs::create_dir_all(ws.tmp())?;
    let jobs_file = ws.tmp().join(format!("render-{}.json", Utc::now().timestamp_millis()));
    let payload = json!({
        "publicDir": ws.assets(),
        "jobs": jobs.iter().map(|j| json!({
            "id": j.key, "props": j.props, "out": j.out, "poster": j.poster,
        })).collect::<Vec<_>>(),
    });
    fs::write(&jobs_file, serde_json::to_vec(&payload)?)?;
    log.info(format!("Rendu de {} vidéo(s)…", jobs.len()));

    let mut child = Command::new(node)
        .arg(ws.root.join("scripts/render-video.mjs"))
        .arg(&jobs_file)
        .current_dir(&ws.root)
        .env("PATH", bins::tool_path())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("Lancement du rendu Remotion")?;
    let stdout = child.stdout.take().context("stdout du rendu")?;
    let stderr = child.stderr.take().context("stderr du rendu")?;
    let stderr_tail = tokio::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        let mut tail = VecDeque::new();
        while let Ok(Some(line)) = lines.next_line().await {
            tail.push_back(line);
            if tail.len() > 25 {
                tail.pop_front();
            }
        }
        Vec::from(tail).join("\n")
    });

    let mut results: HashMap<String, Result<(), String>> = HashMap::new();
    let mut lines = BufReader::new(stdout).lines();
    while let Some(line) = lines.next_line().await? {
        let Some(rest) = line.strip_prefix("RESULT ") else { continue };
        let Ok(v) = serde_json::from_str::<Value>(rest) else { continue };
        let id = v["id"].as_str().unwrap_or_default().to_string();
        let outcome = if v["ok"].as_bool() == Some(true) {
            Ok(())
        } else {
            Err(v["error"].as_str().unwrap_or("erreur inconnue").to_string())
        };
        results.insert(id, outcome);
    }
    let status = child.wait().await?;
    let tail = stderr_tail.await.unwrap_or_default();
    let _ = fs::remove_file(&jobs_file);

    let mut done = Vec::new();
    for job in jobs {
        match results.remove(&job.key).unwrap_or_else(|| Err(format!("rendu interrompu ({status}) : {tail}"))) {
            Ok(()) => {
                log.info(format!("Vidéo prête : {}", job.key));
                state::update_post(ws, &job.key, |e| {
                    e.render = Some(RenderInfo {
                        video: job.video_rel.clone(),
                        poster: job.poster_rel.clone(),
                        hash: job.hash.clone(),
                        at: Utc::now(),
                    });
                    e.last_error = None;
                })?;
                done.push(job.key);
            }
            Err(msg) => {
                log.error(format!("Rendu de {} : {msg}", job.key));
                state::update_post(ws, &job.key, |e| e.last_error = Some(format!("Rendu : {msg}")))?;
            }
        }
    }
    Ok(done)
}
