//! Les images : PNG, JPEG, WebP, GIF ou SVG, tournées selon leur EXIF comme dans le navigateur, posées dans
//! leur cadre (`object-fit`, `object-position`) et découpées par sa forme : coins arrondis, rond, arche, bord
//! déchiré ; avec un liseré éventuel (`border`).

use image::RgbaImage;
use std::cell::RefCell;
use std::io::Cursor;
use std::rc::Rc;
use tiny_skia::{FillRule, FilterQuality, IntRect, Mask, Paint, Path, PathBuilder, Pixmap, PixmapPaint, Rect, Transform};

use super::{rect, svg, whole, Fit, Frame, Rgba};

#[derive(Clone, Debug, PartialEq)]
pub enum Clip {
    Rect,
    /// `border-radius` : haut gauche, haut droit, bas droit, bas gauche, en pixels.
    Rounded([f32; 4]),
    Ellipse,
    /// `clip-path: polygon(…)` : les points en % du cadre.
    Polygon(Vec<[f32; 2]>),
}

pub struct Picture<'a> {
    pub data: &'a [u8],
    pub frame: Frame,
    pub fit: Fit,
    /// Le point gardé au cadrage, en % (`object-position`).
    pub focus: [f32; 2],
    /// L'image agrandie autour de ce point (1 : elle remplit juste son cadre).
    pub zoom: f32,
    pub clip: Clip,
    /// Un liseré dans le cadre (`border`) : épaisseur et couleur.
    pub ring: Option<(f32, Rgba)>,
}

fn svg_text(data: &[u8]) -> Option<&str> {
    let s = std::str::from_utf8(data).ok()?;
    let t = s.trim_start_matches('\u{feff}').trim_start();
    (t.starts_with("<svg") || t.starts_with("<?xml") || t.starts_with("<!--")).then_some(s)
}

fn decoder(data: &[u8]) -> Result<impl image::ImageDecoder + '_, String> {
    image::ImageReader::new(Cursor::new(data)).with_guessed_format().map_err(|e| e.to_string())?.into_decoder().map_err(|e| format!("Image illisible : {e}"))
}

fn turned(o: image::metadata::Orientation) -> bool {
    use image::metadata::Orientation::*;
    matches!(o, Rotate90 | Rotate270 | Rotate90FlipH | Rotate270FlipH)
}

/// La taille d'une image telle qu'elle s'affiche (après sa rotation EXIF).
pub fn dimensions(data: &[u8]) -> Option<(u32, u32)> {
    use image::ImageDecoder;
    if let Some(doc) = svg_text(data) {
        let (w, h) = svg::size(&svg::tree(doc).ok()?);
        return Some((w.round() as u32, h.round() as u32));
    }
    let mut d = decoder(data).ok()?;
    let (w, h) = d.dimensions();
    let o = d.orientation().ok()?;
    Some(if turned(o) { (h, w) } else { (w, h) })
}

/// Une image décodée, retrouvée par l'adresse et la longueur de ses octets.
type Decoded = ((usize, usize), Rc<RgbaImage>);

thread_local! {
    /// Les images déjà décodées pendant le dessin d'une diapositive (la même photo dans plusieurs cadres).
    static DECODED: RefCell<Vec<Decoded>> = const { RefCell::new(Vec::new()) };
}

/// Oublie les images décodées : à la fin de chaque diapositive, quand leurs octets ne vivent plus.
pub(crate) fn forget() {
    DECODED.with(|d| d.borrow_mut().clear());
}

/// Les pixels d'une image, tournée selon son EXIF ; décodée une fois par diapositive.
fn pixels(data: &[u8]) -> Result<Rc<RgbaImage>, String> {
    use image::ImageDecoder;
    let key = (data.as_ptr() as usize, data.len());
    if let Some(img) = DECODED.with(|d| d.borrow().iter().find(|(k, _)| *k == key).map(|(_, i)| i.clone())) {
        return Ok(img);
    }
    let mut d = decoder(data)?;
    let o = d.orientation().map_err(|e| e.to_string())?;
    let mut img = image::DynamicImage::from_decoder(d).map_err(|e| format!("Image illisible : {e}"))?;
    img.apply_orientation(o);
    let img = Rc::new(img.to_rgba8());
    DECODED.with(|d| d.borrow_mut().push((key, img.clone())));
    Ok(img)
}

/// L'image décodée et déjà à l'échelle de sa boîte (réduite avec un bon filtre, comme le navigateur).
fn decode(data: &[u8], w: f32, h: f32, fit: Fit) -> Result<Pixmap, String> {
    if let Some(doc) = svg_text(data) {
        return svg::raster(doc, w, h, fit);
    }
    let img = pixels(data)?;
    let s = scale_to(&img, w, h, fit);
    let (tw, th) = ((img.width() as f32 * s).round().max(1.0) as u32, (img.height() as f32 * s).round().max(1.0) as u32);
    let resized;
    let img: &RgbaImage = if (tw, th) == (img.width(), img.height()) {
        &img
    } else {
        resized = image::imageops::resize(&*img, tw, th, image::imageops::FilterType::CatmullRom);
        &resized
    };
    pixmap(img)
}

/// L'échelle qui fait remplir sa boîte à une image, ou l'y fait tenir entière.
fn scale_to(img: &RgbaImage, w: f32, h: f32, fit: Fit) -> f32 {
    let (a, b) = (w / img.width() as f32, h / img.height() as f32);
    match fit {
        Fit::Cover => a.max(b),
        Fit::Contain => a.min(b),
    }
}

/// Une image recadrée (agrandie `zoom` fois autour de `focus`) : seule la partie visible dans `inner` est mise à
/// l'échelle, avec la place de son coin. Le même calcul que `transform: scale()` depuis ce point.
fn zoomed(p: &Picture, inner: Frame, zoom: f32) -> Result<(Pixmap, f32, f32), String> {
    let img = pixels(p.data)?;
    let s = scale_to(&img, inner[2], inner[3], p.fit) * zoom;
    // Sur un axe : le coin de l'image entière, puis les pixels de la source qu'on voit (un de plus de chaque côté).
    let axis = |size: u32, at: f32, room: f32, focus: f32| {
        let corner = at + (room - size as f32 * s) * focus / 100.0;
        let from = (((at - corner) / s).floor() - 1.0).clamp(0.0, (size - 1) as f32);
        let to = (((at + room - corner) / s).ceil() + 1.0).clamp(from + 1.0, size as f32);
        (from as u32, (to - from) as u32, corner + from * s)
    };
    let (x, cw, dx) = axis(img.width(), inner[0], inner[2], p.focus[0]);
    let (y, ch, dy) = axis(img.height(), inner[1], inner[3], p.focus[1]);
    let part = image::imageops::crop_imm(&*img, x, y, cw, ch).to_image();
    let (tw, th) = ((cw as f32 * s).round().max(1.0) as u32, (ch as f32 * s).round().max(1.0) as u32);
    Ok((pixmap(&image::imageops::resize(&part, tw, th, image::imageops::FilterType::CatmullRom))?, dx, dy))
}

fn pixmap(img: &RgbaImage) -> Result<Pixmap, String> {
    let mut px = Pixmap::new(img.width(), img.height()).ok_or("Image vide")?;
    for (dst, src) in px.data_mut().chunks_exact_mut(4).zip(img.as_raw().chunks_exact(4)) {
        let a = src[3] as u32;
        let pre = |c: u8| ((c as u32 * a + 127) / 255) as u8;
        dst.copy_from_slice(&[pre(src[0]), pre(src[1]), pre(src[2]), src[3]]);
    }
    Ok(px)
}

/// Un rectangle aux coins arrondis, rayons réduits ensemble s'ils ne tiennent pas (règle du CSS).
pub(crate) fn rounded(f: Frame, r: [f32; 4]) -> Option<Path> {
    let (x, y, w, h) = (f[0], f[1], f[2], f[3]);
    let k = [w / (r[0] + r[1]), w / (r[3] + r[2]), h / (r[0] + r[3]), h / (r[1] + r[2])].into_iter().filter(|v| v.is_finite()).fold(1.0f32, f32::min);
    let r = r.map(|v| (v * k).max(0.0));
    // Un quart de cercle en courbe de Bézier.
    const K: f32 = 0.552_284_8;
    let mut p = PathBuilder::new();
    p.move_to(x + r[0], y);
    p.line_to(x + w - r[1], y);
    p.cubic_to(x + w - r[1] * (1.0 - K), y, x + w, y + r[1] * (1.0 - K), x + w, y + r[1]);
    p.line_to(x + w, y + h - r[2]);
    p.cubic_to(x + w, y + h - r[2] * (1.0 - K), x + w - r[2] * (1.0 - K), y + h, x + w - r[2], y + h);
    p.line_to(x + r[3], y + h);
    p.cubic_to(x + r[3] * (1.0 - K), y + h, x, y + h - r[3] * (1.0 - K), x, y + h - r[3]);
    p.line_to(x, y + r[0]);
    p.cubic_to(x, y + r[0] * (1.0 - K), x + r[0] * (1.0 - K), y, x + r[0], y);
    p.close();
    p.finish()
}

fn oval(f: Frame) -> Option<Path> {
    PathBuilder::from_oval(rect(f)?)
}

fn polygon(f: Frame, points: &[[f32; 2]]) -> Option<Path> {
    let mut p = PathBuilder::new();
    for (i, [px, py]) in points.iter().enumerate() {
        let (x, y) = (f[0] + f[2] * px / 100.0, f[1] + f[3] * py / 100.0);
        if i == 0 {
            p.move_to(x, y);
        } else {
            p.line_to(x, y);
        }
    }
    p.close();
    p.finish()
}

fn mask_of(canvas: &Pixmap, path: &Path, ts: Transform) -> Option<Mask> {
    let mut m = Mask::new(canvas.width(), canvas.height())?;
    m.fill_path(path, FillRule::Winding, true, ts);
    Some(m)
}

pub fn draw(canvas: &mut Pixmap, p: &Picture, ts: Transform) -> Result<(), String> {
    let f = p.frame;
    let bw = p.ring.map(|r| r.0).unwrap_or(0.0);
    let inner = [f[0] + bw, f[1] + bw, f[2] - 2.0 * bw, f[3] - 2.0 * bw];
    if inner[2] < 0.5 || inner[3] < 0.5 {
        return Ok(());
    }
    let zoom = p.zoom.max(1.0);
    let (img, dx, dy) = if zoom > 1.0 && svg_text(p.data).is_none() {
        zoomed(p, inner, zoom)?
    } else {
        let img = decode(p.data, inner[2] * zoom, inner[3] * zoom, p.fit)?;
        let (w, h) = (img.width() as f32, img.height() as f32);
        (img, inner[0] + (inner[2] - w) * p.focus[0] / 100.0, inner[1] + (inner[3] - h) * p.focus[1] / 100.0)
    };
    let (tw, th) = (img.width() as f32, img.height() as f32);
    let shape = match &p.clip {
        Clip::Rect => None,
        Clip::Rounded(r) => rounded(f, *r),
        Clip::Ellipse => oval(inner),
        Clip::Polygon(pts) => polygon(f, pts),
    };
    match (whole(ts), &shape) {
        // Le cas courant : une image droite dans un rectangle, posée au pixel près sans masque.
        (Some((tx, ty)), None) => {
            let (x, y) = (dx.round() as i32, dy.round() as i32);
            let (bx, by) = (inner[0].round() as i32, inner[1].round() as i32);
            let (bx1, by1) = ((inner[0] + inner[2]).round() as i32, (inner[1] + inner[3]).round() as i32);
            let (cx, cy) = (bx.max(x), by.max(y));
            let (cx1, cy1) = (bx1.min(x + tw as i32), by1.min(y + th as i32));
            if let Some(r) = IntRect::from_xywh(cx - x, cy - y, (cx1 - cx).max(0) as u32, (cy1 - cy).max(0) as u32) {
                if let Some(part) = img.clone_rect(r) {
                    let paint = PixmapPaint { quality: FilterQuality::Nearest, ..Default::default() };
                    canvas.draw_pixmap(cx + tx, cy + ty, part.as_ref(), &paint, Transform::identity(), None);
                }
            }
        }
        _ => {
            let clip = match shape {
                Some(s) => s,
                None => PathBuilder::from_rect(Rect::from_xywh(inner[0], inner[1], inner[2], inner[3]).ok_or("Cadre vide")?),
            };
            let mask = mask_of(canvas, &clip, ts);
            let paint = PixmapPaint { quality: FilterQuality::Bilinear, ..Default::default() };
            match whole(ts) {
                Some((tx, ty)) => {
                    canvas.draw_pixmap(dx.round() as i32 + tx, dy.round() as i32 + ty, img.as_ref(), &paint, Transform::identity(), mask.as_ref())
                }
                None => canvas.draw_pixmap(0, 0, img.as_ref(), &paint, ts.pre_translate(dx, dy), mask.as_ref()),
            }
        }
    }
    if let (Some((w, c)), Some(out), Some(inn)) = (p.ring, oval(f), oval(inner)) {
        if w > 0.0 {
            let mut pb = PathBuilder::new();
            pb.push_path(&out);
            pb.push_path(&inn);
            if let Some(ring) = pb.finish() {
                let mut paint = Paint { anti_alias: true, ..Default::default() };
                paint.set_color(c.color());
                canvas.fill_path(&ring, &paint, FillRule::EvenOdd, ts, None);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn photo(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbImage::from_fn(w, h, |x, _| if x < w / 2 { image::Rgb([200, 30, 30]) } else { image::Rgb([30, 30, 200]) });
        let mut out = Vec::new();
        image::DynamicImage::ImageRgb8(img).write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png).unwrap();
        out
    }

    fn at(p: &Pixmap, x: u32, y: u32) -> (u8, u8, u8, u8) {
        let c = p.pixel(x, y).unwrap();
        (c.red(), c.green(), c.blue(), c.alpha())
    }

    #[test]
    fn cover_crops_on_the_focus() {
        let data = photo(400, 100);
        assert_eq!(dimensions(&data), Some((400, 100)));
        // Une image large dans un carré : cadrée à gauche, on ne voit que le rouge.
        let mut p = Pixmap::new(100, 100).unwrap();
        let pic = Picture { data: &data, frame: [0.0, 0.0, 100.0, 100.0], fit: Fit::Cover, focus: [0.0, 50.0], zoom: 1.0, clip: Clip::Rect, ring: None };
        draw(&mut p, &pic, Transform::identity()).unwrap();
        assert_eq!(at(&p, 95, 50), (200, 30, 30, 255));
        // Au centre : le rouge à gauche, le bleu à droite.
        let mut p = Pixmap::new(100, 100).unwrap();
        draw(&mut p, &Picture { focus: [50.0, 50.0], ..pic }, Transform::identity()).unwrap();
        assert_eq!((at(&p, 10, 50).0, at(&p, 90, 50).2), (200, 200));
    }

    #[test]
    fn zoom_grows_the_picture_around_its_focus() {
        // Rouge à gauche, bleu à droite ; agrandie 4 fois autour du bord gauche, on ne voit plus que le rouge.
        let data = photo(100, 100);
        let pic = Picture { data: &data, frame: [0.0, 0.0, 100.0, 100.0], fit: Fit::Cover, focus: [0.0, 50.0], zoom: 4.0, clip: Clip::Rect, ring: None };
        let mut p = Pixmap::new(100, 100).unwrap();
        draw(&mut p, &pic, Transform::identity()).unwrap();
        assert_eq!((at(&p, 2, 2), at(&p, 97, 97)), ((200, 30, 30, 255), (200, 30, 30, 255)));
        // Au centre, la limite entre les deux reste au milieu, et l'image couvre tout le cadre.
        let mut p = Pixmap::new(100, 100).unwrap();
        draw(&mut p, &Picture { focus: [50.0, 50.0], clip: Clip::Ellipse, ..pic }, Transform::identity()).unwrap();
        assert_eq!((at(&p, 30, 50).0, at(&p, 70, 50).2), (200, 200));
        assert_eq!(at(&p, 1, 1).3, 0, "toujours découpée par son cadre");
    }

    #[test]
    fn frames_cut_the_picture() {
        let data = photo(100, 100);
        let base =
            Picture { data: &data, frame: [10.0, 10.0, 80.0, 80.0], fit: Fit::Cover, focus: [50.0, 50.0], zoom: 1.0, clip: Clip::Ellipse, ring: Some((4.0, Rgba::WHITE)) };
        let mut p = Pixmap::new(100, 100).unwrap();
        draw(&mut p, &base, Transform::identity()).unwrap();
        assert_eq!(at(&p, 12, 12).3, 0, "hors du rond");
        assert_eq!(at(&p, 50, 11), (255, 255, 255, 255), "le liseré");
        assert_eq!(at(&p, 30, 50), (200, 30, 30, 255));
        let mut p = Pixmap::new(100, 100).unwrap();
        draw(&mut p, &Picture { clip: Clip::Rounded([40.0, 40.0, 3.0, 3.0]), ring: None, ..base }, Transform::identity()).unwrap();
        assert_eq!((at(&p, 12, 12).3, at(&p, 12, 88).3), (0, 255), "une arche : arrondie en haut seulement");
    }

    #[test]
    fn radii_shrink_together() {
        let p = rounded([0.0, 0.0, 100.0, 40.0], [999.0; 4]).unwrap();
        let b = p.bounds();
        assert!((b.width() - 100.0).abs() < 0.01 && (b.height() - 40.0).abs() < 0.01);
    }
}
