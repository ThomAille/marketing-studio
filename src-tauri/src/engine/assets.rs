use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::collections::BTreeMap;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use super::config::{self, Game, ImageDef};
use super::media::video;
use super::workspace::Workspace;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetEntry {
    /// Relatif à data/assets (le dossier public de Remotion).
    pub path: String,
    pub width: u32,
    pub height: u32,
    /// Clip vidéo : son affiche (relative à data/assets) et sa durée.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub poster: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<f64>,
}

/// id d'image → fichier converti
pub type Manifest = BTreeMap<String, AssetEntry>;

/// `unit` : `jeu` ou `jeu@lang` (chaque langue a ses captures).
fn manifest_path(ws: &Workspace, unit: &str) -> PathBuf {
    ws.assets().join(unit).join("manifest.json")
}

pub fn read_manifest(ws: &Workspace, unit: &str) -> Manifest {
    fs::read_to_string(manifest_path(ws, unit)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|m| m.modified()).ok()
}

fn up_to_date(src: &Path, dest: &Path) -> bool {
    matches!((modified(src), modified(dest)), (Some(s), Some(d)) if d >= s)
}

/// Copie les polices et convertit les images du jeu (PNG opaque → JPEG) dans data/assets/<unité>/.
/// Incrémental : un fichier n'est retraité que si sa source a changé.
pub fn sync_game(ws: &Workspace, game: &Game) -> Result<Manifest> {
    let source_root = ws.root.join(&game.assets.source);
    if !source_root.is_dir() {
        bail!("{} : dossier source des assets introuvable ({})", game.id, source_root.display());
    }
    let unit = game.unit();
    let game_dir = ws.assets().join(&unit);
    fs::create_dir_all(game_dir.join("img"))?;

    for (published, src_rel) in &game.assets.fonts {
        let src = config::font_path(ws, game, src_rel);
        let dest = game_dir.join(published);
        if !up_to_date(&src, &dest) {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::copy(&src, &dest).with_context(|| format!("Copie de la police {}", src.display()))?;
        }
    }

    let previous = read_manifest(ws, &unit);
    let mut manifest = Manifest::new();
    let mut missing = Vec::new();
    for (id, def) in &game.images {
        let src = config::image_path(ws, game, &def.file);
        if !src.is_file() {
            missing.push(def.file.clone());
            continue;
        }
        if def.video.is_some() || video::is_video(&src) {
            let entry = sync_clip(ws, &src, def, previous.get(id)).with_context(|| format!("Clip {}", src.display()))?;
            manifest.insert(id.clone(), entry);
            continue;
        }
        if let Some(entry) = previous.get(id) {
            if up_to_date(&src, &ws.assets().join(&entry.path)) {
                manifest.insert(id.clone(), entry.clone());
                continue;
            }
        }
        let (rel, width, height) = convert(ws, &src, &format!("{unit}/img/{id}"))?;
        manifest.insert(id.clone(), AssetEntry { path: rel, width, height, poster: None, duration: None });
    }
    if !missing.is_empty() {
        bail!("{} : images introuvables dans {} : {}", game.id, source_root.display(), missing.join(", "));
    }
    fs::write(manifest_path(ws, &unit), serde_json::to_string_pretty(&manifest)?)?;
    Ok(manifest)
}

/// Convertit une image (opaque : JPEG, sinon PNG) ; `base` : son chemin relatif à data/assets, sans extension.
fn convert(ws: &Workspace, src: &Path, base: &str) -> Result<(String, u32, u32)> {
    let img = image::open(src).with_context(|| format!("Lecture de l'image {}", src.display()))?;
    let opaque = !img.color().has_alpha() || img.to_rgba8().pixels().all(|p| p.0[3] == 255);
    let rel = format!("{base}.{}", if opaque { "jpg" } else { "png" });
    let dest = ws.assets().join(&rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    if opaque {
        let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(fs::File::create(&dest)?, 90);
        encoder.encode_image(&img.to_rgb8())?;
    } else {
        img.save(&dest)?;
    }
    Ok((rel, img.width(), img.height()))
}

/// Un fichier que la médiathèque n'a pas encore décrit (`@medias/…`, `@generated/…`), posé sur un écran ou la
/// couverture d'une vidéo : sa copie pour le montage, refaite si le fichier a changé. `None` : absent, ou illisible.
pub fn sync_file(ws: &Workspace, game: &Game, file: &str) -> Option<String> {
    if file.contains("..") || !(file.starts_with(config::GENERATED) || file.starts_with(config::IMPORTED)) {
        return None;
    }
    let src = config::image_path(ws, game, file);
    if !src.is_file() || video::is_video(&src) {
        return None;
    }
    let base = format!("{}/img/_fichiers/{:016x}", game.unit(), hash(file));
    let ready = ["jpg", "png"].iter().map(|ext| format!("{base}.{ext}")).find(|rel| up_to_date(&src, &ws.assets().join(rel)));
    ready.or_else(|| convert(ws, &src, &base).ok().map(|(rel, ..)| rel))
}

fn hash(s: &str) -> u64 {
    let mut h = DefaultHasher::new();
    s.hash(&mut h);
    h.finish()
}

/// Un clip : sa copie prête pour le montage et son affiche, dans data/assets/_clips (partagé par les langues).
fn sync_clip(ws: &Workspace, src: &Path, def: &ImageDef, previous: Option<&AssetEntry>) -> Result<AssetEntry> {
    let key = video::source_key(src).context("fichier illisible")?;
    let rel = format!("{}/{key}.mp4", video::CLIPS_DIR);
    let dest = ws.assets().join(&rel);
    let fresh = dest.is_file();
    if !fresh {
        video::proxy(ws, src, &dest)?;
    }
    let (width, height, duration) = match previous {
        Some(e) if fresh && e.path == rel && e.duration.is_some() => (e.width, e.height, e.duration.unwrap_or_default()),
        _ => {
            let p = video::probe(ws, &dest)?;
            (p.width, p.height, p.duration)
        }
    };
    // L'affiche : le premier passage choisi, sinon un peu après le début.
    let at = def.video.as_ref().and_then(|v| v.ordered().first().map(|(_, m)| m.start + 0.3)).unwrap_or((duration / 3.0).min(1.5));
    let at = at.min(duration - 0.1).max(0.0);
    let poster = format!("{}/{key}-{}.jpg", video::CLIPS_DIR, (at * 10.0).round() as i64);
    if !ws.assets().join(&poster).is_file() {
        video::still(ws, &dest, at, 1080, &ws.assets().join(&poster))?;
    }
    Ok(AssetEntry { path: rel, width, height, poster: Some(poster), duration: Some(duration) })
}

pub const MUSIC_EXTENSIONS: &[&str] = &["mp3", "m4a", "aac", "wav", "ogg"];

/// Morceaux déposés par l'utilisateur dans data/music/.
pub fn music_files(ws: &Workspace) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(ws.music())
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()).is_some_and(|e| MUSIC_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str())))
        .collect();
    files.sort();
    files
}
