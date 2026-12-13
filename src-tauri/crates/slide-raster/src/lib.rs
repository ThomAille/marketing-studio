//! Une diapositive dessinée en image, sans navigateur. Le moteur de l'app décrit la diapositive en calques
//! simples (fonds et leurs effets, images dans leur cadre, formes SVG, textes, groupes tournés ou ombrés) ; ce
//! crate les dessine avec les règles du CSS des diapositives (slide.css) : interligne centré sur la police,
//! retours à la ligne permis comme dans le navigateur, ombres floues, dégradés, `object-fit`. Il ne lit aucun
//! fichier : tout arrive en octets, pour tourner aussi en WebAssembly.

mod blur;
mod fill;
mod font;
mod picture;
mod svg;
mod text;

use tiny_skia::{Color, PixmapPaint, Point, Rect, Transform};

pub use fill::{Blend, Fill};
pub use font::{covers, sfnt};
pub use picture::{dimensions, Clip, Picture};
pub use text::{measure, Align, Appear, Backing, Reveal, Shadow, Span, TextBox, Unit};
pub use tiny_skia::Pixmap;

/// Une couleur : rouge, vert, bleu (0 à 255) et opacité (0 à 1).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rgba(pub u8, pub u8, pub u8, pub f32);

impl Rgba {
    pub const WHITE: Rgba = Rgba(255, 255, 255, 1.0);
    pub const BLACK: Rgba = Rgba(0, 0, 0, 1.0);

    /// « #rrggbb » ou « #rgb ».
    pub fn hex(s: &str) -> Option<Rgba> {
        let h = s.trim().strip_prefix('#')?;
        let full: String = match h.len() {
            3 => h.chars().flat_map(|c| [c, c]).collect(),
            6 => h.to_string(),
            _ => return None,
        };
        let v = |i: usize| u8::from_str_radix(full.get(i..i + 2)?, 16).ok();
        Some(Rgba(v(0)?, v(2)?, v(4)?, 1.0))
    }

    pub fn alpha(self, a: f32) -> Rgba {
        Rgba(self.0, self.1, self.2, a)
    }

    /// `color-mix(in srgb, self t, other)`.
    pub fn mix(self, other: Rgba, t: f32) -> Rgba {
        let m = |a: u8, b: u8| (a as f32 * t + b as f32 * (1.0 - t)).round() as u8;
        Rgba(m(self.0, other.0), m(self.1, other.1), m(self.2, other.2), self.3 * t + other.3 * (1.0 - t))
    }

    pub(crate) fn color(self) -> Color {
        Color::from_rgba8(self.0, self.1, self.2, (self.3.clamp(0.0, 1.0) * 255.0).round() as u8)
    }
}

/// Comment une image remplit son cadre (`object-fit`).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Fit {
    Cover,
    Contain,
}

/// Un cadre en pixels : x, y, largeur, hauteur.
pub type Frame = [f32; 4];

pub enum Layer<'a> {
    /// Un fond (couleur, dégradé, motif, texture) sur un cadre, avec son opacité et son mode de fusion.
    Fill {
        frame: Frame,
        fill: Fill<'a>,
        opacity: f32,
        blend: Blend,
    },
    /// Un disque très flou (les formes d'un fond) : centre, rayon, couleur, flou (écart type) et opacité.
    Glow {
        center: [f32; 2],
        radius: f32,
        color: Rgba,
        sigma: f32,
        opacity: f32,
    },
    Picture(Picture<'a>),
    /// Un document SVG étiré au cadre (`stretch`) ou gardant ses proportions, centré.
    Svg {
        doc: String,
        frame: Frame,
        stretch: bool,
    },
    Text(TextBox<'a>),
    Group(Group<'a>),
}

/// Des calques dessinés ensemble : tournés autour du centre de `frame` (en degrés), avec une opacité et une
/// ombre portée (`filter: drop-shadow`, dont le flou est un écart type), comme un élément de diapositive.
/// `shift` (en pixels) et `scale` (autour du centre) le déplacent pendant une animation (`translate`, `scale`).
pub struct Group<'a> {
    pub layers: Vec<Layer<'a>>,
    pub frame: Frame,
    pub rotate: f32,
    pub opacity: f32,
    pub shadow: Option<Shadow>,
    pub shift: [f32; 2],
    pub scale: f32,
}

pub struct Scene<'a> {
    pub width: u32,
    pub height: u32,
    pub background: Rgba,
    pub layers: Vec<Layer<'a>>,
}

/// Les pixels sans prémultiplication, opaques : une diapositive n'a pas de transparence.
fn rgb(p: &Pixmap) -> Vec<u8> {
    p.data().chunks_exact(4).flat_map(|px| [px[0], px[1], px[2]]).collect()
}

/// L'image en PNG, compressée vite : une photo se compresse mal, et la compression par défaut coûte plus
/// que tout le dessin.
pub fn png(p: &Pixmap) -> Result<Vec<u8>, String> {
    use image::codecs::png::{CompressionType, FilterType, PngEncoder};
    use image::ImageEncoder;
    let mut out = Vec::new();
    PngEncoder::new_with_quality(&mut out, CompressionType::Fast, FilterType::Adaptive)
        .write_image(&rgb(p), p.width(), p.height(), image::ExtendedColorType::Rgb8)
        .map_err(|e| format!("PNG : {e}"))?;
    Ok(out)
}

/// L'image en JPEG (ce qu'Instagram demande pour les stories, et le plus léger pour une photo).
pub fn jpeg(p: &Pixmap, quality: u8) -> Result<Vec<u8>, String> {
    use image::ImageEncoder;
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality)
        .write_image(&rgb(p), p.width(), p.height(), image::ExtendedColorType::Rgb8)
        .map_err(|e| format!("JPEG : {e}"))?;
    Ok(out)
}

/// La diapositive en pixels.
pub fn draw(scene: &Scene) -> Result<Pixmap, String> {
    let mut canvas = Pixmap::new(scene.width, scene.height).ok_or("Taille de diapositive impossible")?;
    canvas.fill(scene.background.color());
    // Les images décodées ne valent que pour cette diapositive : une diapositive tombée en panique n'en laisse pas.
    picture::forget();
    let drawn = layers(&mut canvas, &scene.layers, Transform::identity());
    picture::forget();
    drawn?;
    Ok(canvas)
}

fn layers(canvas: &mut Pixmap, list: &[Layer], ts: Transform) -> Result<(), String> {
    for layer in list {
        match layer {
            Layer::Fill { frame, fill, opacity, blend } => fill::draw(canvas, *frame, fill, *opacity, *blend, ts)?,
            Layer::Glow { center, radius, color, sigma, opacity } => fill::glow(canvas, *center, *radius, *color, *sigma, *opacity, ts),
            Layer::Picture(p) => picture::draw(canvas, p, ts)?,
            Layer::Svg { doc, frame, stretch } => svg::draw(canvas, doc, *frame, *stretch, ts)?,
            Layer::Text(t) => text::draw(canvas, t, ts)?,
            Layer::Group(g) => group(canvas, g, ts)?,
        }
    }
    Ok(())
}

/// Un cadre agrandi de `m` de chaque côté, passé par `ts` : la boîte en pixels qui le contient.
pub(crate) fn bounds(f: Frame, m: f32, ts: Transform) -> [f32; 4] {
    let mut pts = [
        Point::from_xy(f[0] - m, f[1] - m),
        Point::from_xy(f[0] + f[2] + m, f[1] - m),
        Point::from_xy(f[0] - m, f[1] + f[3] + m),
        Point::from_xy(f[0] + f[2] + m, f[1] + f[3] + m),
    ];
    ts.map_points(&mut pts);
    let xs = pts.iter().map(|p| p.x);
    let ys = pts.iter().map(|p| p.y);
    [xs.clone().fold(f32::MAX, f32::min), ys.clone().fold(f32::MAX, f32::min), xs.fold(f32::MIN, f32::max), ys.fold(f32::MIN, f32::max)]
}

/// Un calque de la taille de `b` (x0, y0, x1, y1) gardé dans la diapositive, à `pad` près : (calque, x, y).
pub(crate) fn sublayer(canvas: &Pixmap, b: [f32; 4], pad: f32) -> Option<(Pixmap, i32, i32)> {
    let x0 = b[0].floor().max(-pad);
    let y0 = b[1].floor().max(-pad);
    let x1 = b[2].ceil().min(canvas.width() as f32 + pad);
    let y1 = b[3].ceil().min(canvas.height() as f32 + pad);
    if x1 <= x0 || y1 <= y0 {
        return None;
    }
    Some((Pixmap::new((x1 - x0) as u32, (y1 - y0) as u32)?, x0 as i32, y0 as i32))
}

/// Chaque pixel prend la couleur `c`, en gardant sa couverture (l'ombre d'un dessin).
pub(crate) fn colorize(p: &mut Pixmap, c: Rgba) {
    for px in p.data_mut().chunks_exact_mut(4) {
        let a = px[3] as u32;
        let pre = |v: u8| ((v as u32 * a + 127) / 255) as u8;
        px[0] = pre(c.0);
        px[1] = pre(c.1);
        px[2] = pre(c.2);
    }
}

fn group(canvas: &mut Pixmap, g: &Group, ts: Transform) -> Result<(), String> {
    let f = g.frame;
    let (cx, cy) = (f[0] + f[2] / 2.0, f[1] + f[3] / 2.0);
    // Comme le CSS : `translate`, puis la rotation de `transform`, puis `scale`, autour du centre de l'élément.
    let full = ts
        .pre_translate(g.shift[0], g.shift[1])
        .pre_concat(Transform::from_rotate_at(g.rotate, cx, cy))
        .pre_concat(Transform::from_translate(cx, cy).pre_scale(g.scale, g.scale).pre_translate(-cx, -cy));
    // `drop-shadow` : le flou est l'écart type lui-même (le double de celui de `text-shadow`), mesuré face à Chrome.
    let sigma = g.shadow.map(|s| s.blur).unwrap_or(0.0);
    let reach = g.shadow.map(|s| s.dx.abs().max(s.dy.abs())).unwrap_or(0.0) + sigma * 3.0;
    // Ce qui dépasse du cadre (traits d'une forme, ombre d'un texte) reste dans le calque.
    let margin = 48.0 + 0.1 * f[2].max(f[3]) + reach;
    let Some((mut layer, ox, oy)) = sublayer(canvas, bounds(f, margin, full), reach + 2.0) else { return Ok(()) };
    layers(&mut layer, &g.layers, Transform::from_translate(-ox as f32, -oy as f32).pre_concat(full))?;
    if let Some(sh) = g.shadow {
        // L'ombre suit l'élément : son décalage tourne avec lui.
        let (s, c) = (g.rotate.to_radians().sin(), g.rotate.to_radians().cos());
        let (dx, dy) = (sh.dx * c - sh.dy * s, sh.dx * s + sh.dy * c);
        let mut shade = layer.clone();
        colorize(&mut shade, sh.color.alpha(1.0));
        blur::gaussian(&mut shade, sigma);
        let mut both = Pixmap::new(layer.width(), layer.height()).ok_or("Calque vide")?;
        let paint = PixmapPaint { opacity: sh.color.3, ..Default::default() };
        both.draw_pixmap(dx.round() as i32, dy.round() as i32, shade.as_ref(), &paint, Transform::identity(), None);
        both.draw_pixmap(0, 0, layer.as_ref(), &PixmapPaint::default(), Transform::identity(), None);
        layer = both;
    }
    let paint = PixmapPaint { opacity: g.opacity.clamp(0.0, 1.0), ..Default::default() };
    canvas.draw_pixmap(ox, oy, layer.as_ref(), &paint, Transform::identity(), None);
    Ok(())
}

pub(crate) fn rect(f: Frame) -> Option<Rect> {
    Rect::from_xywh(f[0], f[1], f[2], f[3])
}

/// Une translation entière (ou rien) : on peut poser les pixels tels quels.
pub(crate) fn whole(ts: Transform) -> Option<(i32, i32)> {
    let int = |v: f32| (v - v.round()).abs() < 1e-3;
    (ts.is_translate() && int(ts.tx) && int(ts.ty)).then(|| (ts.tx.round() as i32, ts.ty.round() as i32))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colours() {
        assert_eq!(Rgba::hex("#2b1745"), Some(Rgba(0x2b, 0x17, 0x45, 1.0)));
        assert_eq!(Rgba::hex("#fff"), Some(Rgba::WHITE));
        assert_eq!(Rgba::hex("rouge"), None);
        assert_eq!(Rgba::hex("#ééé"), None);
        assert_eq!(Rgba::WHITE.mix(Rgba(0, 0, 0, 1.0), 0.8), Rgba(204, 204, 204, 1.0));
    }

    #[test]
    fn a_plain_scene_has_its_background() {
        let p = draw(&Scene { width: 40, height: 50, background: Rgba::hex("#2b1745").unwrap(), layers: Vec::new() }).unwrap();
        assert_eq!(p.pixel(10, 10).map(|c| (c.red(), c.green(), c.blue())), Some((0x2b, 0x17, 0x45)));
    }

    #[test]
    fn a_turned_group_keeps_its_square_and_casts_a_shadow() {
        let red = Rgba(200, 0, 0, 1.0);
        let square = Layer::Fill { frame: [40.0, 40.0, 40.0, 40.0], fill: Fill::Solid(red), opacity: 1.0, blend: Blend::Normal };
        let shadow = Shadow { dx: 0.0, dy: 14.0, blur: 22.0, color: Rgba(40, 24, 10, 0.28) };
        let g =
            Group { layers: vec![square], frame: [40.0, 40.0, 40.0, 40.0], rotate: 45.0, opacity: 1.0, shadow: Some(shadow), shift: [0.0, 0.0], scale: 1.0 };
        let p = draw(&Scene { width: 120, height: 140, background: Rgba::WHITE, layers: vec![Layer::Group(g)] }).unwrap();
        let at = |x, y| p.pixel(x, y).map(|c| (c.red(), c.green(), c.blue())).unwrap();
        assert_eq!(at(60, 60), (200, 0, 0), "le centre reste rouge");
        let corner = at(42, 42);
        assert!(corner.1 > 230, "un coin du carré tourné est vide (à peine l'ombre) : {corner:?}");
        let under = at(60, 98);
        assert!(under.0 < 250 && under.0 > 180, "l'ombre tombe sous la pointe : {under:?}");
    }
}
