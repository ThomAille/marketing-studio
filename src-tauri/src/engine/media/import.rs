//! Fichiers ajoutés depuis l'app (glisser-déposer, « Ajouter des fichiers ») : copiés dans
//! config/games/<projet>/medias/, redressés et convertis en JPEG si besoin, prêts pour l'analyse.
//! Les clips vidéo sont copiés tels quels (l'app en prépare une copie pour le montage).

use anyhow::{bail, Context, Result};
use image::metadata::Orientation;
use image::{DynamicImage, ImageDecoder, ImageReader};
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Command;

use super::video::{self, MAX_SECONDS};
use super::{slug, MIN_SIDE};
use crate::engine::workspace::Workspace;
use crate::engine::{assets, config};

/// Gardés tels quels.
const DIRECT: &[&str] = &["png", "jpg", "jpeg"];
/// Convertis en JPEG par `sips` (macOS) : photos d'iPhone, WebP, TIFF…
const CONVERTED: &[&str] = &["heic", "heif", "webp", "tif", "tiff", "avif", "gif", "bmp"];
const MAX_FILES: usize = 60;
/// Empreinte du fichier d'origine → nom dans medias/, pour ne pas ajouter deux fois le même fichier.
const INDEX: &str = ".sources.json";

#[derive(Serialize)]
pub struct Skipped {
    pub name: String,
    pub reason: String,
}

#[derive(Serialize, Default)]
pub struct Imported {
    /// Les fichiers ajoutés, en `@medias/…` : ceux à analyser.
    pub files: Vec<String>,
    pub skipped: Vec<Skipped>,
}

fn ext_of(path: &Path) -> String {
    path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

fn known_ext(path: &Path) -> bool {
    let ext = ext_of(path);
    [DIRECT, CONVERTED, video::EXTENSIONS].iter().any(|list| list.contains(&ext.as_str()))
}

/// Les fichiers déposés, et ceux des dossiers déposés (deux niveaux, fichiers cachés exclus).
fn expand(paths: &[PathBuf]) -> Vec<PathBuf> {
    fn collect(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
        paths.sort();
        for path in paths {
            if path.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with('.')) {
                continue;
            }
            if path.is_dir() {
                if depth > 0 {
                    collect(&path, depth - 1, out);
                }
            } else if known_ext(&path) {
                out.push(path);
            }
        }
    }
    let mut out = Vec::new();
    for path in paths {
        if path.is_dir() {
            collect(path, 2, &mut out);
        } else {
            out.push(path.clone());
        }
    }
    out
}

fn fingerprint(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let mut h = DefaultHasher::new();
    bytes.hash(&mut h);
    Some(format!("{:016x}-{}", h.finish(), bytes.len()))
}

fn unique_dest(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut dest = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while dest.exists() {
        dest = dir.join(format!("{stem}-{n}.{ext}"));
        n += 1;
    }
    dest
}

fn convert(src: &Path, dest: &Path) -> Result<()> {
    let out = Command::new("/usr/bin/sips")
        .args(["-s", "format", "jpeg", "-s", "formatOptions", "90"])
        .arg(src)
        .arg("--out")
        .arg(dest)
        .output()
        .context("conversion par sips")?;
    if !out.status.success() || !dest.is_file() {
        bail!("conversion impossible : {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(())
}

/// Applique l'orientation EXIF (photos de téléphone) : la vidéo et les vignettes l'ignorent.
fn upright(path: &Path) -> Result<()> {
    let mut decoder = ImageReader::open(path)?.with_guessed_format()?.into_decoder()?;
    let orientation = decoder.orientation()?;
    if orientation == Orientation::NoTransforms {
        return Ok(());
    }
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    if ext_of(path) == "png" {
        img.save(path)?;
    } else {
        let file = fs::File::create(path)?;
        image::codecs::jpeg::JpegEncoder::new_with_quality(file, 92).encode_image(&img.to_rgb8())?;
    }
    Ok(())
}

/// Copie (ou convertit) un fichier dans `dest`, le redresse et renvoie ses dimensions.
fn bring(src: &Path, dest: &Path, direct: bool) -> Result<(u32, u32)> {
    if direct {
        fs::copy(src, dest).context("copie")?;
    } else {
        convert(src, dest)?;
    }
    upright(dest).context("lecture")?;
    Ok(image::image_dimensions(dest)?)
}

/// Copie un clip après l'avoir mesuré : lisible, assez grand, pas trop long.
fn bring_clip(ws: &Workspace, src: &Path, dest: &Path) -> Result<()> {
    let p = video::probe(ws, src)?;
    if p.width.min(p.height) < MIN_SIDE {
        bail!("trop petite ({}×{}) : il faut au moins {MIN_SIDE} px de côté pour une vidéo", p.width, p.height);
    }
    if p.duration > MAX_SECONDS {
        bail!("trop long ({} min) : garde le passage utile (10 min au plus) avant de l'ajouter", (p.duration / 60.0).round());
    }
    fs::copy(src, dest).context("copie")?;
    Ok(())
}

/// Ajoute des fichiers à la médiathèque du projet. Ne lance pas l'analyse.
pub fn import(ws: &Workspace, game_id: &str, paths: &[PathBuf]) -> Result<Imported> {
    let dir = config::imports_dir(ws, game_id);
    fs::create_dir_all(&dir)?;
    let index_path = dir.join(INDEX);
    let mut index: BTreeMap<String, String> = fs::read_to_string(&index_path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let mut out = Imported::default();
    let failures = assets::read_failures(ws, game_id);
    let files = expand(paths);
    for (i, src) in files.iter().enumerate() {
        let name = src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let mut skip = |reason: String| out.skipped.push(Skipped { name: name.clone(), reason });
        if i >= MAX_FILES {
            skip(format!("plus de {MAX_FILES} fichiers d'un coup : ajoute la suite ensuite"));
            continue;
        }
        let ext = ext_of(src);
        let clip = video::EXTENSIONS.contains(&ext.as_str());
        let direct = DIRECT.contains(&ext.as_str());
        if !clip && !direct && !CONVERTED.contains(&ext.as_str()) {
            skip("format non pris en charge (images : PNG, JPEG, HEIC, WebP, TIFF ; vidéos : MP4, MOV, WebM, MKV)".into());
            continue;
        }
        let print = if clip { video::fingerprint(src) } else { fingerprint(src) };
        let Some(print) = print else {
            skip("fichier illisible".into());
            continue;
        };
        if let Some(existing) = index.get(&print).filter(|n| dir.join(n).is_file()) {
            // Le fichier y est, mais sa copie pour les vidéos a pu échouer : le dire plutôt que « tout va bien ».
            let file = format!("{}{existing}", config::IMPORTED);
            match failures.values().find(|f| f.file == file) {
                Some(f) => skip(format!(
                    "déjà dans la médiathèque ({existing}), mais pas prêt pour les vidéos : {}. Bouton « Réessayer » en haut de la médiathèque",
                    f.reason
                )),
                None => skip(format!("déjà dans la médiathèque ({existing})")),
            }
            continue;
        }
        let stem = slug(src.file_stem().and_then(|s| s.to_str()).unwrap_or(""));
        let stem = if stem.is_empty() { (if clip { "clip" } else { "visuel" }).to_string() } else { stem };
        if clip {
            let dest = unique_dest(&dir, &stem, &ext);
            match bring_clip(ws, src, &dest) {
                Err(e) => {
                    let _ = fs::remove_file(&dest);
                    skip(format!("{e:#}"));
                }
                Ok(()) => {
                    let stored = dest.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                    out.files.push(format!("{}{stored}", config::IMPORTED));
                    index.insert(print, stored);
                }
            }
            continue;
        }
        let dest = unique_dest(&dir, &stem, if direct && ext == "png" { "png" } else { "jpg" });
        match bring(src, &dest, direct) {
            Err(e) => {
                let _ = fs::remove_file(&dest);
                skip(format!("{e:#}"));
            }
            Ok((w, h)) if w.min(h) < MIN_SIDE => {
                let _ = fs::remove_file(&dest);
                skip(format!("trop petite ({w}×{h}) : il faut au moins {MIN_SIDE} px de côté pour une vidéo"));
            }
            Ok(_) => {
                let stored = dest.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                out.files.push(format!("{}{stored}", config::IMPORTED));
                index.insert(print, stored);
            }
        }
    }
    if !out.files.is_empty() {
        fs::write(&index_path, serde_json::to_string_pretty(&index)? + "\n")?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Temp(PathBuf);
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn png(path: &Path, w: u32, h: u32) {
        image::RgbImage::from_pixel(w, h, image::Rgb([200, 40, 40])).save(path).unwrap();
    }

    #[test]
    fn copies_skips_and_dedups() {
        let root = std::env::temp_dir().join(format!("media-import-{}", std::process::id()));
        let _guard = Temp(root.clone());
        let drop_dir = root.join("depot");
        fs::create_dir_all(drop_dir.join("sous-dossier")).unwrap();
        fs::create_dir_all(root.join("config/games/essai")).unwrap();
        let ws = Workspace { root: root.clone() };
        png(&drop_dir.join("Grande Photo.png"), 900, 1600);
        png(&drop_dir.join("sous-dossier/autre.png"), 1200, 800);
        png(&drop_dir.join("petite.png"), 300, 300);
        fs::write(drop_dir.join("clip.mp4"), b"x").unwrap();
        fs::write(drop_dir.join("notes.txt"), b"x").unwrap();

        let paths = vec![drop_dir.clone(), drop_dir.join("notes.txt")];
        let first = import(&ws, "essai", &paths).unwrap();
        assert_eq!(first.files, vec!["@medias/grande-photo.png", "@medias/autre.png"]);
        let reasons: Vec<&str> = first.skipped.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(reasons, vec!["clip.mp4", "petite.png", "notes.txt"]);
        assert!(config::imports_dir(&ws, "essai").join("grande-photo.png").is_file());
        assert!(!config::imports_dir(&ws, "essai").join("petite.png").exists());

        // Le même fichier une deuxième fois : déjà là.
        let again = import(&ws, "essai", &[drop_dir.join("Grande Photo.png")]).unwrap();
        assert!(again.files.is_empty());
        assert!(again.skipped[0].reason.starts_with("déjà"));
    }
}
