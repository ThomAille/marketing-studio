//! Un flou gaussien approché par trois flous de boîte successifs (à l'horizontale, puis à la verticale),
//! sur les pixels prémultipliés : c'est ce que fait un navigateur pour `text-shadow`.

use tiny_skia::Pixmap;

/// Les largeurs des trois boîtes qui approchent une gaussienne d'écart type `sigma`.
fn boxes(sigma: f32) -> [usize; 3] {
    let n = 3.0;
    let ideal = (12.0 * sigma * sigma / n + 1.0).sqrt();
    let mut lower = ideal.floor() as i32;
    if lower % 2 == 0 {
        lower -= 1;
    }
    let lower = lower.max(1);
    let l = lower as f32;
    let m = ((12.0 * sigma * sigma - n * l * l - 4.0 * n * l - 3.0 * n) / (-4.0 * l - 4.0)).round() as i32;
    let mut out = [0; 3];
    for (i, b) in out.iter_mut().enumerate() {
        *b = if (i as i32) < m { lower as usize } else { lower as usize + 2 };
    }
    out
}

/// Une passe : chaque valeur devient la moyenne de sa boîte de rayon `r`, le long de lignes de `len` valeurs
/// espacées de `step` (les bords comptent comme transparents).
fn pass(src: &[f32], dst: &mut [f32], lines: usize, len: usize, line_step: usize, step: usize, r: usize) {
    let norm = 1.0 / (2 * r + 1) as f32;
    for line in 0..lines {
        let base = line * line_step;
        let at = |i: isize| if i < 0 || i >= len as isize { 0.0 } else { src[base + i as usize * step] };
        let mut acc: f32 = (-(r as isize)..=r as isize).map(at).sum();
        for i in 0..len {
            dst[base + i * step] = acc * norm;
            acc += at(i as isize + r as isize + 1) - at(i as isize - r as isize);
        }
    }
}

pub fn gaussian(p: &mut Pixmap, sigma: f32) {
    if sigma < 0.3 {
        return;
    }
    let (w, h) = (p.width() as usize, p.height() as usize);
    for channel in 0..4 {
        let mut a: Vec<f32> = p.data().iter().skip(channel).step_by(4).map(|&v| v as f32).collect();
        let mut b = vec![0.0; a.len()];
        for size in boxes(sigma) {
            let r = (size - 1) / 2;
            pass(&a, &mut b, h, w, w, 1, r);
            pass(&b, &mut a, w, h, 1, w, r);
        }
        for (v, dst) in a.iter().zip(p.data_mut().iter_mut().skip(channel).step_by(4)) {
            *dst = v.round().clamp(0.0, 255.0) as u8;
        }
    }
    // Arrondis : une couleur prémultipliée ne dépasse jamais son opacité.
    for px in p.data_mut().chunks_exact_mut(4) {
        let a = px[3];
        for c in &mut px[..3] {
            *c = (*c).min(a);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boxes_match_the_spread() {
        // Trois boîtes de largeur w donnent une variance de 3 (w² - 1) / 12 : proche de sigma².
        for sigma in [2.0f32, 7.0, 11.0] {
            let var: f32 = boxes(sigma).iter().map(|&w| ((w * w - 1) as f32) / 12.0).sum();
            assert!((var.sqrt() - sigma).abs() < 0.6, "{sigma} → {:?}", boxes(sigma));
        }
    }

    #[test]
    fn a_square_spreads_and_keeps_its_weight() {
        let mut p = Pixmap::new(41, 41).unwrap();
        for y in 18..23 {
            for x in 18..23 {
                let i = (y * 41 + x) * 4;
                p.data_mut()[i..i + 4].copy_from_slice(&[255, 255, 255, 255]);
            }
        }
        gaussian(&mut p, 3.0);
        let total: u32 = p.data().iter().skip(3).step_by(4).map(|&v| v as u32).sum();
        assert!((5800..=6900).contains(&total), "{total}");
        let centre = p.data()[(20 * 41 + 20) * 4 + 3];
        assert!((60..200).contains(&centre), "{centre}");
    }
}
