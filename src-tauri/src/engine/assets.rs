use anyhow::{anyhow, bail, Context, Result};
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

/// Un visuel que la synchronisation n'a pas pu préparer : l'aperçu et le montage n'en ont pas de copie
/// (ou seulement celle d'avant, si le fichier a changé depuis).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Failure {
    /// Le fichier de la médiathèque (`@medias/…`, chemin du projet).
    pub file: String,
    pub reason: String,
    /// L'état du fichier au moment de l'échec : tant qu'il ne change pas, la synchronisation ne retente
    /// pas (l'Atelier la lance à chaque aperçu). « Réessayer » dans la médiathèque l'oublie.
    #[serde(default)]
    pub source: String,
}

/// id d'image → pourquoi sa copie manque
pub type Failures = BTreeMap<String, Failure>;

/// `unit` : `jeu` ou `jeu@lang` (chaque langue a ses captures).
fn manifest_path(ws: &Workspace, unit: &str) -> PathBuf {
    ws.assets().join(unit).join("manifest.json")
}

fn failures_path(ws: &Workspace, unit: &str) -> PathBuf {
    ws.assets().join(unit).join("echecs.json")
}

pub fn read_manifest(ws: &Workspace, unit: &str) -> Manifest {
    fs::read_to_string(manifest_path(ws, unit)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Les visuels de l'unité dont la copie a échoué à la dernière synchronisation.
pub fn read_failures(ws: &Workspace, unit: &str) -> Failures {
    fs::read_to_string(failures_path(ws, unit)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn write_failures(ws: &Workspace, unit: &str, failures: &Failures) -> Result<()> {
    let path = failures_path(ws, unit);
    if failures.is_empty() {
        if path.exists() {
            fs::remove_file(&path)?;
        }
        return Ok(());
    }
    fs::write(path, serde_json::to_string_pretty(failures)? + "\n")?;
    Ok(())
}

/// « Réessayer » : oublie les échecs et retente chaque visuel qui n'a pas de copie ; renvoie ceux qui échouent encore.
pub fn retry(ws: &Workspace, game: &Game) -> Result<Failures> {
    let path = failures_path(ws, &game.unit());
    if path.exists() {
        fs::remove_file(&path)?;
    }
    sync_game(ws, game)?;
    Ok(read_failures(ws, &game.unit()))
}

/// Les échecs en une ligne pour le journal (les trois premiers).
pub fn failures_line(failures: &Failures) -> String {
    let shown: Vec<String> = failures.iter().take(3).map(|(id, f)| format!("« {id} » ({})", f.reason)).collect();
    let more = failures.len().saturating_sub(shown.len());
    format!("{}{}", shown.join(" ; "), if more > 0 { format!(" et {more} autre(s)") } else { String::new() })
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|m| m.modified()).ok()
}

fn up_to_date(src: &Path, dest: &Path) -> bool {
    matches!((modified(src), modified(dest)), (Some(s), Some(d)) if d >= s)
}

/// Copie les polices et convertit les images du jeu (PNG opaque → JPEG) dans data/assets/<unité>/.
/// Incrémental : un fichier n'est retraité que si sa source a changé. Un fichier qui échoue n'arrête
/// pas les autres : il est noté dans echecs.json (voir `read_failures`), le manifeste est écrit quand même.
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
    let known = read_failures(ws, &unit);
    let mut manifest = Manifest::new();
    let mut failures = Failures::new();
    for (id, def) in &game.images {
        let src = config::image_path(ws, game, &def.file);
        let source = if src.is_file() { video::source_key(&src).unwrap_or_default() } else { String::new() };
        let result = if !src.is_file() {
            Err(anyhow!("fichier introuvable"))
        } else if let Some(f) = known.get(id).filter(|f| !source.is_empty() && f.source == source) {
            // Déjà raté sur ce même fichier : pas de nouvel essai avant « Réessayer » ou un nouveau fichier.
            Err(anyhow!("{}", f.reason))
        } else {
            prepare(ws, &unit, id, &src, def, previous.get(id))
        };
        match result {
            Ok(entry) => {
                manifest.insert(id.clone(), entry);
            }
            Err(e) => {
                failures.insert(id.clone(), Failure { file: def.file.clone(), reason: format!("{e:#}"), source });
                // La copie d'avant (fichier remplacé depuis) sert encore, plutôt qu'un aperçu noir.
                if let Some(old) = previous.get(id).filter(|old| ws.assets().join(&old.path).is_file()) {
                    manifest.insert(id.clone(), old.clone());
                }
            }
        }
    }
    fs::write(manifest_path(ws, &unit), serde_json::to_string_pretty(&manifest)?)?;
    write_failures(ws, &unit, &failures)?;
    Ok(manifest)
}

/// La copie d'un visuel pour l'aperçu et le montage : refaite seulement si son fichier a changé.
fn prepare(ws: &Workspace, unit: &str, id: &str, src: &Path, def: &ImageDef, previous: Option<&AssetEntry>) -> Result<AssetEntry> {
    if def.video.is_some() || video::is_video(src) {
        return sync_clip(ws, src, def, previous);
    }
    if let Some(entry) = previous.filter(|e| up_to_date(src, &ws.assets().join(&e.path))) {
        return Ok(entry.clone());
    }
    let (path, width, height) = convert(ws, src, &format!("{unit}/img/{id}"))?;
    Ok(AssetEntry { path, width, height, poster: None, duration: None })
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::plan::tests::game;
    use std::time::Duration;

    struct Temp(PathBuf);
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn photo(path: &Path) {
        image::RgbImage::from_pixel(40, 30, image::Rgb([200, 40, 40])).save(path).unwrap();
    }

    /// Le fichier passe pour plus récent que sa copie.
    fn touch(path: &Path) {
        fs::File::options().write(true).open(path).unwrap().set_modified(SystemTime::now() + Duration::from_secs(5)).unwrap();
    }

    /// Le cas du 19 déc. 2026 : un clip que ffmpeg ne sait pas convertir, entre des photos rangées après lui.
    #[test]
    fn one_broken_file_does_not_stop_the_others() {
        let root = std::env::temp_dir().join(format!("assets-sync-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let _t = Temp(root.clone());
        let ws = Workspace { root: root.clone() };
        photo(&root.join("a.png"));
        fs::write(root.join("b.mov"), b"pas une video").unwrap();
        photo(&root.join("c.png"));
        let mut g = game();
        g.images = [("a-photo", "a.png"), ("b-clip", "b.mov"), ("c-photo", "c.png"), ("d-absente", "d.png")]
            .into_iter()
            .map(|(id, file)| (id.to_string(), ImageDef { file: file.into(), ..Default::default() }))
            .collect();

        let m = sync_game(&ws, &g).unwrap();
        assert_eq!(m.keys().map(String::as_str).collect::<Vec<_>>(), ["a-photo", "c-photo"]);
        assert_eq!(read_manifest(&ws, "jeu").len(), 2, "le manifeste est écrit malgré les échecs");
        let failures = read_failures(&ws, "jeu");
        assert_eq!(failures.keys().map(String::as_str).collect::<Vec<_>>(), ["b-clip", "d-absente"]);
        assert_eq!(failures["d-absente"].reason, "fichier introuvable");

        // Même fichier, même échec : pas de nouvel essai à chaque aperçu.
        let mut marked = failures.clone();
        marked.get_mut("b-clip").unwrap().reason = "échec gardé".into();
        write_failures(&ws, "jeu", &marked).unwrap();
        sync_game(&ws, &g).unwrap();
        assert_eq!(read_failures(&ws, "jeu")["b-clip"].reason, "échec gardé");
        // « Réessayer » retente : le clip échoue à nouveau, pour de vrai.
        assert_ne!(retry(&ws, &g).unwrap()["b-clip"].reason, "échec gardé");

        // Le fichier manquant arrive : il est copié, son échec disparaît.
        photo(&root.join("d.png"));
        let m = sync_game(&ws, &g).unwrap();
        assert!(m.contains_key("d-absente"));
        assert!(!read_failures(&ws, "jeu").contains_key("d-absente"));

        // Une photo remplacée par un fichier illisible garde sa copie d'avant (pas d'aperçu noir).
        fs::write(root.join("a.png"), b"abime").unwrap();
        touch(&root.join("a.png"));
        let m = sync_game(&ws, &g).unwrap();
        assert!(m.contains_key("a-photo"));
        assert!(read_failures(&ws, "jeu").contains_key("a-photo"));

        // Tout réparé : plus de fichier d'échecs.
        photo(&root.join("a.png"));
        touch(&root.join("a.png"));
        g.images.remove("b-clip");
        sync_game(&ws, &g).unwrap();
        assert!(read_failures(&ws, "jeu").is_empty());
        assert!(!failures_path(&ws, "jeu").exists());
    }
}
