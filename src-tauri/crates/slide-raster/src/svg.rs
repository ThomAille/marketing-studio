//! Les SVG : les formes des diapositives, les logos et images en SVG, les textures des fonds (bruit
//! `feTurbulence`). resvg les dessine avec le même tiny-skia que le reste de la diapositive.

use resvg::usvg;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use tiny_skia::{Pixmap, Transform};

use super::{Fit, Frame};

pub(crate) fn tree(doc: &str) -> Result<usvg::Tree, String> {
    usvg::Tree::from_str(doc, &usvg::Options::default()).map_err(|e| format!("SVG illisible : {e}"))
}

pub(crate) fn size(t: &usvg::Tree) -> (f32, f32) {
    (t.size().width(), t.size().height())
}

/// Un SVG dans son cadre : étiré (`preserveAspectRatio="none"`) ou entier et centré (`xMidYMid meet`). Ce qui
/// dépasse du cadre se voit (`overflow: visible`).
pub fn draw(canvas: &mut Pixmap, doc: &str, f: Frame, stretch: bool, ts: Transform) -> Result<(), String> {
    let t = tree(doc)?;
    let (sw, sh) = size(&t);
    let (sx, sy) = (f[2] / sw, f[3] / sh);
    let (sx, sy, ox, oy) = if stretch {
        (sx, sy, 0.0, 0.0)
    } else {
        let s = sx.min(sy);
        (s, s, (f[2] - sw * s) / 2.0, (f[3] - sh * s) / 2.0)
    };
    resvg::render(&t, ts.pre_translate(f[0] + ox, f[1] + oy).pre_scale(sx, sy), &mut canvas.as_mut());
    Ok(())
}

/// Un SVG en pixels, mis à l'échelle pour couvrir ou tenir dans une boîte de `w` × `h`.
pub(crate) fn raster(doc: &str, w: f32, h: f32, fit: Fit) -> Result<Pixmap, String> {
    let t = tree(doc)?;
    let (sw, sh) = size(&t);
    let s = match fit {
        Fit::Cover => (w / sw).max(h / sh),
        Fit::Contain => (w / sw).min(h / sh),
    };
    let mut p = Pixmap::new((sw * s).round().max(1.0) as u32, (sh * s).round().max(1.0) as u32).ok_or("SVG vide")?;
    resvg::render(&t, Transform::from_scale(s, s), &mut p.as_mut());
    Ok(p)
}

/// Une tuile de texture : le SVG à `side` pixels de côté (`background-size`), gardée pour les suivantes.
pub fn tile(doc: &str, side: f32) -> Result<Arc<Pixmap>, String> {
    type Tiles = Mutex<HashMap<(String, u32), Arc<Pixmap>>>;
    static TILES: OnceLock<Tiles> = OnceLock::new();
    let key = (doc.to_string(), side.round().max(1.0) as u32);
    let tiles = TILES.get_or_init(Default::default);
    if let Some(t) = tiles.lock().ok().and_then(|m| m.get(&key).cloned()) {
        return Ok(t);
    }
    let t = tree(doc)?;
    let (sw, sh) = size(&t);
    let mut p = Pixmap::new(key.1, key.1).ok_or("Tuile vide")?;
    resvg::render(&t, Transform::from_scale(key.1 as f32 / sw, key.1 as f32 / sh), &mut p.as_mut());
    let p = Arc::new(p);
    if let Ok(mut m) = tiles.lock() {
        m.insert(key, p.clone());
    }
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shapes_take_their_colour_and_frame() {
        let doc = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" color="#d0643c"><ellipse cx="50" cy="50" rx="50" ry="50" fill="currentColor"/></svg>"##;
        let mut p = Pixmap::new(200, 100).unwrap();
        draw(&mut p, doc, [0.0, 0.0, 200.0, 100.0], true, Transform::identity()).unwrap();
        let c = p.pixel(100, 50).unwrap();
        assert_eq!((c.red(), c.green(), c.blue(), c.alpha()), (0xd0, 0x64, 0x3c, 255));
        assert_eq!(p.pixel(190, 50).unwrap().alpha(), 255, "étiré : l'ellipse touche presque les bords");
        let mut q = Pixmap::new(200, 100).unwrap();
        draw(&mut q, doc, [0.0, 0.0, 200.0, 100.0], false, Transform::identity()).unwrap();
        assert_eq!(q.pixel(190, 50).unwrap().alpha(), 0, "entier : un rond de 100 au milieu");
        assert_eq!(q.pixel(100, 50).unwrap().alpha(), 255);
    }

    #[test]
    fn noise_tiles_are_kept() {
        let doc = r#"<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>"#;
        let a = tile(doc, 120.0).unwrap();
        let b = tile(doc, 120.0).unwrap();
        assert!(Arc::ptr_eq(&a, &b));
        let px = a.pixels();
        let grey = px.iter().filter(|c| c.alpha() > 0).count();
        assert!(grey > px.len() / 2, "du bruit sur la tuile");
        assert!(px.iter().all(|c| c.red() == c.green() && c.green() == c.blue()), "désaturé");
    }
}
