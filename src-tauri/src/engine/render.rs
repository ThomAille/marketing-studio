use anyhow::{anyhow, Context, Result};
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
use super::carousel::element::{self, Element};
use super::config::{Game, Post, Scene, VideoDef, Zone};
use super::journal::Logger;
use super::media::video::{MAX_SCENE_SECONDS, MAX_SPEED, MIN_SPEED};
use super::soundtrack;
use super::state::{self, key, PostState, RenderInfo};
use super::voice;
use super::workspace::Workspace;

/// À incrémenter quand src/video change : les vidéos pas encore envoyées seront refaites.
pub const TEMPLATE_VERSION: &str = "short-v2";
const FPS: f64 = 30.0;
const DEFAULT_SCENE_SECONDS: f64 = 2.8;
/// Un clip sans passage choisi : ses premières secondes.
pub const DEFAULT_CLIP_SECONDS: f64 = 4.0;
const END_CARD_FRAMES: u32 = 81;
/// Le plus gros zoom d'un cadrage fait à la main.
const MAX_CROP_ZOOM: f64 = 5.0;

pub struct RenderJob {
    pub key: String,
    pub props: Value,
    pub out: PathBuf,
    pub poster: PathBuf,
    pub video_rel: String,
    pub poster_rel: String,
    pub hash: String,
    /// Montage propre au projet (montage.rs) : son nom, son fichier et son empreinte.
    pub montage: Option<Montage>,
    /// La couverture du Reel (video_style.rs), rendue à côté de la vidéo : (fichier, chemin relatif à data/).
    pub cover: Option<(PathBuf, String)>,
}

pub struct Montage {
    pub name: String,
    pub file: PathBuf,
    pub signature: String,
}

fn stable_hash(s: &str) -> u64 {
    let mut h = DefaultHasher::new();
    s.hash(&mut h);
    h.finish()
}

fn safe_name(name: &str) -> String {
    name.chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '-' }).collect()
}

/// Choisit un morceau (toujours le même pour un post) et le copie dans les assets : parmi ceux
/// composés pour le projet (data/music/<projet>/), sinon parmi ceux déposés dans data/music/.
fn pick_music(ws: &Workspace, project: &str, post_key: &str) -> Result<Option<String>> {
    let mut files = soundtrack::files(ws, project);
    if files.is_empty() {
        files = assets::music_files(ws);
    }
    if files.is_empty() {
        return Ok(None);
    }
    let src = &files[(stable_hash(post_key) % files.len() as u64) as usize];
    let name = safe_name(&src.strip_prefix(ws.music()).unwrap_or(src).to_string_lossy());
    let rel = format!("_music/{name}");
    let dest = ws.assets().join(&rel);
    if !dest.exists() {
        fs::create_dir_all(ws.assets().join("_music"))?;
        fs::copy(src, &dest).with_context(|| format!("Copie de {}", src.display()))?;
    }
    Ok(Some(rel))
}

/// La vitesse d'un clip dans une scène : 1 si elle n'en dit rien.
pub fn speed_of(scene: &Scene) -> f64 {
    scene.speed.filter(|s| s.is_finite()).map(|s| (s.clamp(MIN_SPEED, MAX_SPEED) * 100.0).round() / 100.0).unwrap_or(1.0)
}

/// Un bloc dit son propre texte : les rôles `text` et `number` lui feraient montrer celui de la scène, ou son numéro.
/// Il garde l'allure que ce rôle lui donnait.
pub fn own_words(b: &mut Element) {
    if matches!(b.role.as_deref(), Some("text" | "number")) {
        b.size = b.size.or(Some(element::default_size(b.role.as_deref())));
        b.font = b.font.take().or_else(|| element::title_font(b).then(|| "titre".to_string()));
        b.role = None;
    }
}

/// Le cadrage fait à la main pour une scène, dans les limites de l'image.
fn crop_of(scene: &Scene) -> Option<Zone> {
    scene.crop.as_ref().filter(|c| [c.x, c.y, c.zoom].iter().all(|v| v.is_finite())).map(|c| Zone {
        x: c.x.clamp(0.0, 1.0),
        y: c.y.clamp(0.0, 1.0),
        zoom: c.zoom.clamp(1.0, MAX_CROP_ZOOM),
        fit: c.fit.clone().filter(|f| f == "contain" || f == "cover"),
    })
}

/// Le passage d'un clip joué par une scène : (début dans le clip, durée à l'écran) en secondes, dans les limites du
/// clip. Accéléré, un même passage dure moins longtemps à l'écran ; ralenti, plus longtemps.
pub fn clip_window(v: &VideoDef, duration: f64, scene: &Scene) -> (f64, f64) {
    let speed = speed_of(scene);
    let moment = match (&scene.moment, scene.start) {
        (Some(name), _) => v.moments.get(name),
        (None, None) => v.ordered().first().map(|(_, m)| *m),
        (None, Some(_)) => None,
    };
    let start = scene.start.or(moment.map(|m| m.start)).unwrap_or(0.0).clamp(0.0, (duration - 1.2 * speed).max(0.0));
    let natural = moment.map(|m| m.end - m.start).unwrap_or(DEFAULT_CLIP_SECONDS) / speed;
    let seconds = scene.seconds.unwrap_or(natural).clamp(1.2, MAX_SCENE_SECONDS).min(((duration - start) / speed).max(1.2));
    ((start * 100.0).round() / 100.0, (seconds * 10.0).round() / 10.0)
}

pub fn build_job(ws: &Workspace, game: &Game, post: &Post, manifest: &Manifest) -> Result<RenderJob> {
    // Les vidéos peuvent avoir leur propre identité (couleurs, polices, tailles).
    let game = &game.for_video();
    let failures = assets::read_failures(ws, &game.unit());
    let entry = |id: &str| {
        manifest.get(id).ok_or_else(|| match failures.get(id) {
            Some(f) => anyhow!(
                "le visuel « {id} » ({}) n'a pas pu être préparé pour la vidéo : {}. Médiathèque › Réessayer, ou choisis un autre visuel",
                f.file,
                f.reason
            ),
            None => anyhow!("{} : image « {id} » absente des assets synchronisés", post.id),
        })
    };
    let mut scenes = Vec::new();
    // Voix off : seulement les phrases déjà générées (voice::prepare) ; les autres scènes restent muettes.
    let voice = game.voice.as_ref().filter(|_| voice::wanted(game, post));
    let lines = if voice.is_some() { voice::lines(post) } else { Vec::new() };
    for (i, scene) in post.scenes.iter().enumerate() {
        let asset = entry(&scene.image)?;
        let def = game.images.get(&scene.image).ok_or_else(|| anyhow!("{} : image « {} » inconnue", post.id, scene.image))?;
        let named = || scene.zone.as_ref().and_then(|z| def.zones.get(z)).or_else(|| def.zones.values().next()).cloned();
        let focus = crop_of(scene).or_else(named).unwrap_or(Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None });
        let clip_len = def.video.as_ref().map(|v| asset.duration.unwrap_or(v.duration));
        let clip = def.video.as_ref().zip(clip_len).map(|(v, len)| clip_window(v, len, scene));
        let seconds = match &clip {
            Some((_, seconds)) => *seconds,
            None => scene.seconds.unwrap_or(DEFAULT_SCENE_SECONDS).clamp(1.2, 5.0),
        };
        let mut frames = (seconds * FPS).round() as u32;
        let said = voice.zip(lines.get(i).cloned().flatten()).and_then(|(v, text)| voice::cached(ws, v, &game.language, &text));
        if let Some((_, said_secs)) = &said {
            // La scène dure au moins sa phrase, sans dépasser la fin du clip ni 10 secondes.
            let room = match (clip, clip_len) {
                (Some((start, _)), Some(len)) => ((len - start) / speed_of(scene)).min(MAX_SCENE_SECONDS),
                _ => MAX_SCENE_SECONDS,
            };
            let need = voice::LEAD_FRAMES + (said_secs * FPS).ceil() as u32 + voice::TAIL_FRAMES;
            frames = frames.max(need.min((room * FPS).floor() as u32));
        }
        let hide = if scene.reveal == Some(true) { Vec::new() } else { def.spoilers.clone() };
        let mut item = json!({
            "src": asset.path,
            "width": asset.width,
            "height": asset.height,
            "focus": focus,
            "hide": hide,
            "text": scene.text,
            "position": scene.position.clone().unwrap_or_else(|| "top".into()),
            "frames": frames,
        });
        if let Some((src, said_secs)) = said {
            item["voice"] = json!({ "src": src, "frames": (said_secs * FPS).ceil() as u32 });
        }
        // Seulement pour un clip : les vidéos faites d'images ne changent pas.
        if let Some((start, _)) = clip {
            item["video"] = json!({ "start": start, "muted": scene.sound != Some(true), "poster": asset.poster });
            let speed = speed_of(scene);
            if speed != 1.0 {
                item["video"]["speed"] = json!(speed);
            }
        }
        // La transition choisie pour cette scène, seulement si elle n'est pas celle du modèle.
        if let Some(t) = super::templates::transition_of(post, i) {
            item["transition"] = json!(t);
        }
        // De même, les blocs de texte de la scène : seulement s'il y en a.
        if !scene.blocks.is_empty() {
            let mut blocks = scene.blocks.clone();
            element::normalize(&mut blocks);
            blocks.iter_mut().for_each(own_words);
            item["blocks"] = json!(blocks);
        }
        scenes.push(item);
    }
    let unit = game.unit();
    let post_key = key(&unit, &post.id);
    let mut props = json!({
        "hook": post.hook,
        "scenes": scenes,
        "endCard": {
            "icon": game.end_card.icon.as_deref().filter(|_| game.brand.logo_on("video")).map(|id| entry(id).map(|e| e.path.clone())).transpose()?,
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
            "font": format!("{unit}/{}", game.brand.font),
            "titleFont": format!("{unit}/{}", game.brand.title_font),
            "cardStyle": game.brand.card_style.clone().unwrap_or_else(|| "light".into()),
        },
        "music": pick_music(ws, &game.id, &post_key)?,
    });
    // Seulement s'il est choisi : les vidéos déjà prêtes des autres projets ne changent pas.
    if let Some(shade) = &game.brand.shade {
        props["brand"]["shade"] = json!(shade);
    }
    // De même, le modèle classique n'est pas écrit.
    if let Some(t) = post.template.as_deref().filter(|t| *t != super::templates::DEFAULT) {
        props["template"] = json!(t);
    }
    // Style vidéo et couverture du Reel : seulement s'ils sont choisis.
    let total = props["scenes"].as_array().map(|l| l.iter().filter_map(|s| s["frames"].as_u64()).sum::<u64>()).unwrap_or(0) as u32 + END_CARD_FRAMES;
    let styled = super::video_style::props(ws, game, post, manifest, total);
    let has_style = styled.as_ref().is_some_and(|v| v.get("style").is_some());
    let has_cover = styled.as_ref().is_some_and(|v| v.get("cover").is_some());
    if let Some(Value::Object(extra)) = styled {
        for (k, v) in extra {
            props[k] = v;
        }
    }
    // Une vidéo qui a un style est montée par l'app : le style remplace le montage du projet.
    let montage = if has_style { None } else { super::montage::of(ws, game)?.map(|(name, file)| Montage { signature: super::montage::signature(&file), name, file }) };
    // Le montage du projet compte dans l'empreinte : le changer refait les vidéos pas encore parties.
    let hash = match &montage {
        Some(m) => format!("{:016x}", stable_hash(&format!("{TEMPLATE_VERSION}\n{props}\nmontage {} {}", m.name, m.signature))),
        None => format!("{:016x}", stable_hash(&format!("{TEMPLATE_VERSION}\n{props}"))),
    };
    let video_rel = format!("renders/{unit}/{}.mp4", post.id);
    let poster_rel = format!("renders/{unit}/{}.jpg", post.id);
    let cover = has_cover.then(|| format!("renders/{unit}/{}.cover.jpg", post.id)).map(|rel| (ws.data().join(&rel), rel));
    Ok(RenderJob { key: post_key, out: ws.data().join(&video_rel), poster: ws.data().join(&poster_rel), props, video_rel, poster_rel, hash, montage, cover })
}

pub fn is_fresh(ws: &Workspace, entry: Option<&PostState>, job: &RenderJob) -> bool {
    entry.and_then(|e| e.render.as_ref()).is_some_and(|r| r.hash == job.hash && ws.data().join(&r.video).is_file())
}

/// Rend les vidéos avec Remotion (un bundle par montage) et note le résultat dans l'état.
/// Renvoie les clés rendues avec succès.
pub async fn render_jobs(ws: &Workspace, jobs: Vec<RenderJob>, log: &mut Logger) -> Result<Vec<String>> {
    if jobs.is_empty() {
        return Ok(Vec::new());
    }
    let node = bins::node().ok_or_else(|| anyhow!("Node.js introuvable : installe-le ou définis NODE_BINARY"))?;
    super::install::ensure_video_engine(ws, log).await?;
    fs::create_dir_all(ws.tmp())?;
    let jobs_file = ws.tmp().join(format!("render-{}.json", Utc::now().timestamp_millis()));
    let payload = json!({
        "publicDir": ws.assets(),
        "jobs": jobs.iter().map(|j| json!({
            "id": j.key, "props": j.props, "out": j.out, "poster": j.poster, "montage": j.montage.as_ref().map(|m| &m.file),
            "cover": j.cover.as_ref().map(|(file, _)| file),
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
        let Some(rest) = line.strip_prefix("RESULT ") else {
            continue;
        };
        let Ok(v) = serde_json::from_str::<Value>(rest) else {
            continue;
        };
        let id = v["id"].as_str().unwrap_or_default().to_string();
        let outcome = if v["ok"].as_bool() == Some(true) { Ok(()) } else { Err(v["error"].as_str().unwrap_or("erreur inconnue").to_string()) };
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
                    let cover = job.cover.as_ref().map(|(_, rel)| rel.clone());
                    e.render = Some(RenderInfo { video: job.video_rel.clone(), poster: job.poster_rel.clone(), hash: job.hash.clone(), at: Utc::now(), cover });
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::Moment;

    #[test]
    fn clip_scenes_stay_inside_the_clip() {
        let mut v = VideoDef { duration: 12.0, audio: true, ..Default::default() };
        v.moments.insert("victoire".into(), Moment { start: 6.0, end: 9.0, description: String::new() });
        v.moments.insert("debut".into(), Moment { start: 1.0, end: 3.5, description: String::new() });
        let scene = |moment: Option<&str>, start: Option<f64>, seconds: Option<f64>| Scene {
            image: "clip".into(),
            moment: moment.map(String::from),
            start,
            seconds,
            ..Default::default()
        };
        // Sans passage choisi : le premier du clip.
        assert_eq!(clip_window(&v, 12.0, &scene(None, None, None)), (1.0, 2.5));
        assert_eq!(clip_window(&v, 12.0, &scene(Some("victoire"), None, None)), (6.0, 3.0));
        // Le début donné prime ; la durée ne dépasse pas la fin du clip.
        assert_eq!(clip_window(&v, 12.0, &scene(Some("victoire"), Some(10.0), Some(6.0))), (10.0, 2.0));
        assert_eq!(clip_window(&v, 12.0, &scene(None, Some(30.0), None)), (10.8, 1.2));
        assert_eq!(clip_window(&v, 12.0, &scene(None, Some(2.0), Some(20.0))), (2.0, 10.0));
    }

    #[test]
    fn a_clip_plays_faster_or_slower() {
        let mut v = VideoDef { duration: 12.0, audio: true, ..Default::default() };
        v.moments.insert("victoire".into(), Moment { start: 4.0, end: 8.0, description: String::new() });
        let scene = |speed: f64, start: Option<f64>, seconds: Option<f64>| Scene { image: "clip".into(), start, seconds, speed: Some(speed), ..Default::default() };
        // Deux fois plus vite, le passage de 4 s dure 2 s à l'écran ; à moitié vitesse, 8 s.
        assert_eq!(clip_window(&v, 12.0, &scene(2.0, None, None)), (4.0, 2.0));
        assert_eq!(clip_window(&v, 12.0, &scene(0.5, None, None)), (4.0, 8.0));
        // La durée s'arrête à la fin du clip, comptée à cette vitesse.
        assert_eq!(clip_window(&v, 12.0, &scene(2.0, Some(8.0), Some(5.0))), (8.0, 2.0));
        assert_eq!(clip_window(&v, 12.0, &scene(2.0, Some(11.5), None)), (9.6, 1.2));
        // Une vitesse hors limites y revient.
        assert_eq!(speed_of(&scene(40.0, None, None)), MAX_SPEED);
        assert_eq!(speed_of(&Scene::default()), 1.0);
    }

    #[test]
    fn a_block_shows_its_own_words() {
        let text = |role: Option<&str>| Element { kind: "text".into(), role: role.map(String::from), text: "12 €".into(), ..Default::default() };
        let mut b = text(Some("number"));
        own_words(&mut b);
        assert_eq!((b.role, b.size, b.font.as_deref()), (None, Some(240.0), Some("titre")));
        let mut b = Element { size: Some(50.0), font: Some("texte".into()), ..text(Some("text")) };
        own_words(&mut b);
        assert_eq!((b.role, b.size, b.font.as_deref()), (None, Some(50.0), Some("texte")));
        let mut b = text(Some("handle"));
        own_words(&mut b);
        assert_eq!(b.role.as_deref(), Some("handle"));
    }

    #[test]
    fn a_hand_made_crop_stays_inside_the_image() {
        let crop = |x: f64, zoom: f64, fit: Option<&str>| Scene { crop: Some(Zone { x, y: 0.2, zoom, fit: fit.map(String::from) }), ..Default::default() };
        assert_eq!(crop_of(&crop(1.4, 0.2, Some("plein"))), Some(Zone { x: 1.0, y: 0.2, zoom: 1.0, fit: None }));
        assert_eq!(crop_of(&crop(0.3, 2.0, Some("contain"))).and_then(|c| c.fit).as_deref(), Some("contain"));
        assert_eq!(crop_of(&crop(f64::NAN, 2.0, None)), None);
        assert_eq!(crop_of(&Scene::default()), None);
    }
}
