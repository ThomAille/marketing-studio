//! « Tirer les couleurs d'une image » : les couleurs dominantes d'un logo ou d'un visuel, rangées
//! par usage (couleur vive, mise en avant, encre, papier, fond sombre) et rendues lisibles.

use anyhow::{bail, Context, Result};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Palette {
    pub gold: String,
    pub accent: String,
    pub ink: String,
    pub parchment: String,
    pub shade: String,
}

type Rgb = [f32; 3];

fn hsl([r, g, b]: Rgb) -> (f32, f32, f32) {
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let l = (max + min) / 2.0;
    if max - min < 1e-4 {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
    let h = if max == r {
        (g - b) / d + if g < b { 6.0 } else { 0.0 }
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    (h * 60.0, s, l)
}

fn from_hsl(h: f32, s: f32, l: f32) -> Rgb {
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - ((h / 60.0) % 2.0 - 1.0).abs());
    let m = l - c / 2.0;
    let (r, g, b) = match (h.rem_euclid(360.0) / 60.0) as u32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    [r + m, g + m, b + m]
}

fn hex(c: Rgb) -> String {
    let v = |x: f32| (x.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!("#{:02x}{:02x}{:02x}", v(c[0]), v(c[1]), v(c[2]))
}

fn lum(c: &Rgb) -> f32 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

fn dist(a: &Rgb, b: &Rgb) -> f32 {
    (0..3).map(|i| (a[i] - b[i]).powi(2)).sum()
}

/// Les `k` couleurs dominantes (k-moyennes), avec la part de l'image de chacune.
fn clusters(px: &[Rgb], k: usize) -> Vec<(Rgb, f32)> {
    let mut sorted: Vec<Rgb> = px.to_vec();
    sorted.sort_by(|a, b| lum(a).total_cmp(&lum(b)));
    let mut centers: Vec<Rgb> = (0..k).map(|i| sorted[((i as f32 + 0.5) / k as f32 * sorted.len() as f32) as usize]).collect();
    let mut counts = vec![0usize; k];
    for _ in 0..12 {
        let mut sums = vec![[0.0f32; 3]; k];
        counts = vec![0; k];
        for p in px {
            let i = (0..k).min_by(|&a, &b| dist(p, &centers[a]).total_cmp(&dist(p, &centers[b]))).unwrap_or(0);
            counts[i] += 1;
            (0..3).for_each(|c| sums[i][c] += p[c]);
        }
        for i in 0..k {
            if counts[i] > 0 {
                centers[i] = sums[i].map(|s| s / counts[i] as f32);
            }
        }
    }
    centers.into_iter().zip(counts).filter(|(_, n)| *n > 0).map(|(c, n)| (c, n as f32 / px.len() as f32)).collect()
}

fn hue_gap(a: f32, b: f32) -> f32 {
    let d = (a - b).abs() % 360.0;
    d.min(360.0 - d)
}

pub fn from_pixels(px: &[Rgb]) -> Palette {
    let cl = clusters(px, 8);
    // Une couleur « vive » : saturée, ni trop sombre ni trop claire, et assez présente.
    let score = |(c, share): &(Rgb, f32)| {
        let (_, s, l) = hsl(*c);
        if !(0.16..=0.84).contains(&l) { 0.0 } else { s * share.sqrt() }
    };
    let mut ranked = cl.clone();
    ranked.sort_by(|a, b| score(b).total_cmp(&score(a)));
    let vive = ranked.first().map(|x| x.0).unwrap_or([0.25, 0.71, 0.66]);
    let (hv, sv, lv) = hsl(vive);
    let accent = ranked
        .iter()
        .skip(1)
        .find(|x| score(x) > 0.03 && hue_gap(hsl(x.0).0, hv) > 35.0)
        .map(|x| x.0)
        .unwrap_or_else(|| from_hsl(hv - 30.0, sv.clamp(0.4, 0.9), (lv * 0.7).clamp(0.25, 0.5)));
    let by_lum = |a: &&(Rgb, f32), b: &&(Rgb, f32)| lum(&a.0).total_cmp(&lum(&b.0));
    let darkest = cl.iter().min_by(by_lum).map(|x| x.0).unwrap_or([0.1; 3]);
    let lightest = cl.iter().max_by(by_lum).map(|x| x.0).unwrap_or([0.95; 3]);
    // Une encre grise prend la teinte de la couleur vive, pour aller avec.
    let (hd, sd, ld) = hsl(darkest);
    let (hd, sd) = if sd < 0.08 { (hv, 0.3) } else { (hd, sd.min(0.6)) };
    let (hl, sl, ll) = hsl(lightest);
    let (hl, sl) = if sl < 0.05 { (hv, 0.35) } else { (hl, sl.min(0.6)) };
    Palette {
        gold: hex(vive),
        accent: hex(accent),
        ink: hex(from_hsl(hd, sd, ld.min(0.2))),
        parchment: hex(from_hsl(hl, sl, ll.max(0.93))),
        shade: hex(from_hsl(hd, sd, (ld * 0.55).min(0.09))),
    }
}

pub fn from_file(path: &Path) -> Result<Palette> {
    let img = image::open(path).with_context(|| format!("Lecture de {}", path.display()))?.thumbnail(96, 96).to_rgba8();
    let px: Vec<Rgb> = img.pixels().filter(|p| p[3] >= 128).map(|p| [p[0] as f32 / 255.0, p[1] as f32 / 255.0, p[2] as f32 / 255.0]).collect();
    if px.len() < 16 {
        bail!("Cette image est vide ou transparente");
    }
    Ok(from_pixels(&px))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rgb(h: &str) -> Rgb {
        let v = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).unwrap() as f32 / 255.0;
        [v(1), v(3), v(5)]
    }

    #[test]
    fn colours_go_where_they_read() {
        let mut px = Vec::new();
        for (c, n) in [("#d0643c", 40), ("#2f6fb0", 20), ("#f5efe0", 30), ("#1f3d34", 10)] {
            px.extend(std::iter::repeat_n(rgb(c), n * 10));
        }
        let p = from_pixels(&px);
        assert_eq!(p.gold, "#d0643c");
        assert_eq!(p.accent, "#2f6fb0");
        assert!(lum(&rgb(&p.ink)) < 0.25 && lum(&rgb(&p.shade)) < lum(&rgb(&p.ink)));
        assert!(lum(&rgb(&p.parchment)) > 0.8);
    }

    #[test]
    fn hsl_round_trips() {
        for c in ["#d0643c", "#2f6fb0", "#808080", "#1f3d34"] {
            let (h, s, l) = hsl(rgb(c));
            assert_eq!(hex(from_hsl(h, s, l)), c);
        }
    }
}
