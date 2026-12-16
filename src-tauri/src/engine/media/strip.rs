//! La pellicule d'un clip : des images prises à intervalles réguliers, côte à côte dans un seul JPEG, sur
//! lesquelles l'éditeur pose le curseur de début et de fin. Gardée dans data/assets/_clips avec la copie du clip.

use anyhow::{bail, Context, Result};
use image::{imageops, RgbImage};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

use super::super::config;
use super::super::workspace::Workspace;
use super::video;

/// Assez d'images pour une barre large ; l'éditeur en montre une partie dans une barre étroite.
const FRAMES: usize = 24;
/// La hauteur d'une image : le double de celle de la barre, pour un écran Retina.
const HEIGHT: u32 = 112;
const THREADS: usize = 6;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Strip {
    /// Chemin absolu, lisible par la page (data/assets est dans sa portée).
    pub path: String,
    pub frames: usize,
    /// La partie du clip montrée, en secondes.
    pub from: f64,
    pub to: f64,
    /// Largeur sur hauteur d'une image.
    pub ratio: f64,
}

/// Les instants montrés : le milieu de chaque part.
fn times(from: f64, to: f64) -> Vec<f64> {
    (0..FRAMES).map(|i| from + (i as f64 + 0.5) * (to - from) / FRAMES as f64).collect()
}

/// La partie demandée, dans le clip ; tout le clip si elle est absente ou trop courte.
fn span(duration: f64, from: Option<f64>, to: Option<f64>) -> (f64, f64) {
    let a = from.filter(|v| v.is_finite()).unwrap_or(0.0).clamp(0.0, duration);
    let b = to.filter(|v| v.is_finite()).unwrap_or(duration).clamp(0.0, duration);
    if b - a < 1.0 {
        (0.0, duration)
    } else {
        (a, b)
    }
}

/// La pellicule d'un clip décrit de la médiathèque, entière ou entre deux instants.
pub fn of(ws: &Workspace, game_id: &str, image_id: &str, from: Option<f64>, to: Option<f64>) -> Result<Strip> {
    let game = config::load_game(ws, game_id)?;
    let def = game.images.get(image_id).with_context(|| format!("« {image_id} » n'est pas dans la médiathèque"))?;
    // Le même chemin que la copie prête pour le montage (assets.rs) : sa clé en dépend.
    let src = config::image_path(ws, &game, &def.file.replace("{lang}", &game.language));
    if !video::is_video(&src) {
        bail!("« {image_id} » n'est pas un clip vidéo");
    }
    let key = video::source_key(&src).context("clip illisible")?;
    let dir = ws.assets().join(video::CLIPS_DIR);
    fs::create_dir_all(&dir)?;
    // La copie prête pour le montage est plus légère à parcourir que le fichier d'origine.
    let proxy = dir.join(format!("{key}.mp4"));
    let clip = if proxy.is_file() { proxy } else { src };
    let p = video::probe(ws, &clip)?;
    let (from, to) = span(p.duration, from, to);
    let whole = from == 0.0 && to == p.duration;
    let name = if whole { format!("{key}-bande.jpg") } else { format!("{key}-bande-{}-{}.jpg", (from * 10.0).round() as i64, (to * 10.0).round() as i64) };
    let dest = dir.join(name);
    if !dest.is_file() {
        build(ws, &clip, (p.width, p.height), &times(from, to), &dest)?;
    }
    Ok(Strip { path: dest.to_string_lossy().into_owned(), frames: FRAMES, from, to, ratio: f64::from(p.width) / f64::from(p.height) })
}

fn build(ws: &Workspace, clip: &Path, (w, h): (u32, u32), at: &[f64], dest: &Path) -> Result<()> {
    let tmp = dest.with_extension(format!("{}-tmp", std::process::id()));
    fs::create_dir_all(&tmp)?;
    let made = stills(ws, clip, (w, h), at, &tmp).and_then(|files| join(&files, dest));
    let _ = fs::remove_dir_all(&tmp);
    made
}

/// Les images, plusieurs à la fois ; une image qui manque (la toute fin de certains clips) reste vide.
fn stills(ws: &Workspace, clip: &Path, (w, h): (u32, u32), at: &[f64], dir: &Path) -> Result<Vec<Option<PathBuf>>> {
    let long = HEIGHT.max((f64::from(HEIGHT) * f64::from(w) / f64::from(h)).round() as u32);
    let jobs: Vec<(usize, f64, PathBuf)> = at.iter().enumerate().map(|(i, t)| (i, *t, dir.join(format!("{i:02}.jpg")))).collect();
    std::thread::scope(|scope| {
        for lane in 0..THREADS {
            let jobs = &jobs;
            scope.spawn(move || {
                for (_, t, file) in jobs.iter().filter(|(i, ..)| i % THREADS == lane) {
                    let _ = video::still(ws, clip, *t, long, file);
                }
            });
        }
    });
    let files: Vec<Option<PathBuf>> = jobs.into_iter().map(|(_, _, f)| f.is_file().then_some(f)).collect();
    if files.iter().all(Option::is_none) {
        bail!("Aucune image lisible dans ce clip");
    }
    Ok(files)
}

/// Les images côte à côte ; une image manquante reprend celle d'avant (ou d'après).
fn join(files: &[Option<PathBuf>], dest: &Path) -> Result<()> {
    let open = |p: &PathBuf| image::open(p).ok().map(|i| i.to_rgb8());
    let mut cells: Vec<Option<RgbImage>> = files.iter().map(|f| f.as_ref().and_then(open)).collect();
    let first = cells.iter().flatten().next().cloned().context("pellicule du clip")?;
    let (cw, ch) = first.dimensions();
    let mut last = first;
    let mut out = RgbImage::new(cw * cells.len() as u32, ch);
    for (i, cell) in cells.iter_mut().enumerate() {
        if let Some(c) = cell.take() {
            last = c;
        }
        imageops::replace(&mut out, &last, i64::from(cw) * i as i64, 0);
    }
    let tmp = dest.with_extension("part");
    let mut file = std::io::BufWriter::new(fs::File::create(&tmp)?);
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut file, 80).encode_image(&out).context("pellicule du clip")?;
    drop(file);
    fs::rename(&tmp, dest)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spans_stay_inside_the_clip() {
        assert_eq!(span(12.0, None, None), (0.0, 12.0));
        assert_eq!(span(90.0, Some(20.0), Some(50.0)), (20.0, 50.0));
        assert_eq!(span(90.0, Some(80.0), Some(110.0)), (80.0, 90.0));
        // Une partie vide ou à l'envers : tout le clip.
        assert_eq!(span(90.0, Some(50.0), Some(20.0)), (0.0, 90.0));
        assert_eq!(span(90.0, Some(f64::NAN), None), (0.0, 90.0));
        let t = times(20.0, 44.0);
        assert_eq!((t.len(), t[0], t[23]), (FRAMES, 20.5, 43.5));
    }

    #[test]
    fn a_missing_still_repeats_the_one_before() {
        let dir = std::env::temp_dir().join(format!("pellicule-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let cell = |name: &str, c: [u8; 3]| {
            let p = dir.join(name);
            RgbImage::from_pixel(20, 10, image::Rgb(c)).save(&p).unwrap();
            Some(p)
        };
        let dest = dir.join("bande.jpg");
        join(&[cell("a.png", [250, 0, 0]), None, cell("c.png", [0, 0, 250])], &dest).unwrap();
        let out = image::open(&dest).unwrap().to_rgb8();
        assert_eq!(out.dimensions(), (60, 10));
        assert!(out.get_pixel(30, 5)[0] > 200 && out.get_pixel(55, 5)[2] > 200);
        let _ = fs::remove_dir_all(&dir);
    }
}
