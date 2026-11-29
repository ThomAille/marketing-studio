use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use super::config::Game;
use super::workspace::Workspace;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetEntry {
    /// Relatif à data/assets (le dossier public de Remotion).
    pub path: String,
    pub width: u32,
    pub height: u32,
}

/// id d'image → fichier converti
pub type Manifest = BTreeMap<String, AssetEntry>;

fn manifest_path(ws: &Workspace, game_id: &str) -> PathBuf {
    ws.assets().join(game_id).join("manifest.json")
}

pub fn read_manifest(ws: &Workspace, game_id: &str) -> Manifest {
    fs::read_to_string(manifest_path(ws, game_id))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|m| m.modified()).ok()
}

fn up_to_date(src: &Path, dest: &Path) -> bool {
    matches!((modified(src), modified(dest)), (Some(s), Some(d)) if d >= s)
}

/// Copie les polices et convertit les images du jeu (PNG opaque → JPEG) dans data/assets/<jeu>/.
/// Incrémental : un fichier n'est retraité que si sa source a changé.
pub fn sync_game(ws: &Workspace, game: &Game) -> Result<Manifest> {
    let source_root = ws.root.join(&game.assets.source);
    if !source_root.is_dir() {
        bail!("{} : dossier source des assets introuvable ({})", game.id, source_root.display());
    }
    let game_dir = ws.assets().join(&game.id);
    fs::create_dir_all(game_dir.join("img"))?;

    for (published, src_rel) in &game.assets.fonts {
        // « @studio/… » : police fournie par l'app (config/defaults/), pour les projets sans police.
        let src = match src_rel.strip_prefix("@studio/") {
            Some(rest) => ws.config().join("defaults").join(rest),
            None => source_root.join(src_rel),
        };
        let dest = game_dir.join(published);
        if !up_to_date(&src, &dest) {
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::copy(&src, &dest).with_context(|| format!("Copie de la police {}", src.display()))?;
        }
    }

    let previous = read_manifest(ws, &game.id);
    let mut manifest = Manifest::new();
    let mut missing = Vec::new();
    for (id, def) in &game.images {
        let src = super::config::image_path(ws, game, &def.file);
        if !src.is_file() {
            missing.push(def.file.clone());
            continue;
        }
        if let Some(entry) = previous.get(id) {
            if up_to_date(&src, &ws.assets().join(&entry.path)) {
                manifest.insert(id.clone(), entry.clone());
                continue;
            }
        }
        let img = image::open(&src).with_context(|| format!("Lecture de l'image {}", src.display()))?;
        let (width, height) = (img.width(), img.height());
        let opaque = !img.color().has_alpha() || img.to_rgba8().pixels().all(|p| p.0[3] == 255);
        let (rel, dest) = if opaque {
            let rel = format!("{}/img/{id}.jpg", game.id);
            let dest = ws.assets().join(&rel);
            let file = fs::File::create(&dest)?;
            let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(file, 90);
            encoder.encode_image(&img.to_rgb8())?;
            (rel, dest)
        } else {
            let rel = format!("{}/img/{id}.png", game.id);
            let dest = ws.assets().join(&rel);
            img.save(&dest)?;
            (rel, dest)
        };
        debug_assert!(dest.exists());
        manifest.insert(id.clone(), AssetEntry { path: rel, width, height });
    }
    if !missing.is_empty() {
        bail!("{} : images introuvables dans {} : {}", game.id, source_root.display(), missing.join(", "));
    }
    fs::write(manifest_path(ws, &game.id), serde_json::to_string_pretty(&manifest)?)?;
    Ok(manifest)
}

pub const MUSIC_EXTENSIONS: &[&str] = &["mp3", "m4a", "aac", "wav", "ogg"];

/// Morceaux déposés par l'utilisateur dans data/music/.
pub fn music_files(ws: &Workspace) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(ws.music())
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| MUSIC_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        })
        .collect();
    files.sort();
    files
}
