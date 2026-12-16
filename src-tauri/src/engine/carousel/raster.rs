//! Les diapositives libres dessinées en image sans navigateur (crate slide-raster), calque par calque comme le
//! HTML de free.rs et slide.css : le fond et son effet, chaque élément (texte, image dans son cadre, forme,
//! décor) avec sa rotation, son opacité et son ombre, le logo du coin, le pied de page. Ce que ce dessin ne sait
//! pas faire (mise en page fixe, police WOFF2, image illisible, caractère qu'aucune police n'a) est dit : l'export
//! repasse alors par le navigateur pour cette diapositive.

use anyhow::{anyhow, Result};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

use slide_raster::{Align, Appear, Backing, Blend, Clip, Fill, Fit, Group, Layer, Picture, Pixmap, Reveal, Rgba, Scene, Shadow, Span, TextBox};

use super::super::config::Game;
use super::super::workspace::Workspace;
use super::anim::{Timeline, Track};
use super::backdrop::{self, Base, Painted, Veil};
use super::element::{self, Element};
use super::model::{self, Design};
use super::render::{self, best, item, Ctx, Look, Urls};

#[path = "raster_fonts.rs"]
mod fonts;
use fonts::Fonts;
#[path = "raster_parts.rs"]
mod parts;

const W: f32 = 1080.0;
const SHOWN: Appear = Appear { alpha: 1.0, dx: 0.0, dy: 0.0 };

/// Une diapositive dessinée, ou la raison de la laisser au navigateur.
pub enum Drawn {
    Image(Pixmap),
    Browser(String),
}

/// Le fichier d'une image désignée par la maquette (render::image_file).
pub type Images<'a> = Box<dyn Fn(&str) -> Option<PathBuf> + Send + Sync + 'a>;
/// Les images lues d'une diapositive, avec leur taille affichée.
type Files = HashMap<PathBuf, (Vec<u8>, (u32, u32))>;

pub struct Raster<'a> {
    look: Look,
    image: Images<'a>,
    fonts: Fonts,
    story: bool,
    grain: String,
    paper: String,
}

/// Le SVG d'une adresse `data:image/svg+xml,…` (les textures des fonds).
fn data_svg(uri: &str) -> String {
    let s = uri.trim_start_matches("data:image/svg+xml,");
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match (b[i], b.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok())) {
            (b'%', Some(v)) => {
                out.push(v);
                i += 3;
            }
            (c, _) => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex(c: &str) -> Rgba {
    Rgba::hex(c).unwrap_or(Rgba::WHITE)
}

fn css_hex(c: Rgba) -> String {
    format!("#{:02x}{:02x}{:02x}", c.0, c.1, c.2)
}

/// `**mot**` dans la couleur de mise en avant, comme `rich` pour le HTML.
fn spans(text: &str, upper: bool, base: Rgba, hi: Rgba) -> Vec<Span> {
    text.trim()
        .split("**")
        .enumerate()
        .filter(|(_, part)| !part.is_empty())
        .map(|(i, part)| Span { text: if upper { part.to_uppercase() } else { part.to_string() }, color: if i % 2 == 1 { hi } else { base } })
        .collect()
}

/// Une image couvre toute la diapositive (même règle que free.rs).
fn full_bleed(list: &[Element]) -> bool {
    list.iter().any(|e| e.kind == "image" && !e.hidden && e.src.is_some() && e.x <= 0.5 && e.y <= 0.5 && e.x + e.w >= 99.5 && e.y + e.h.unwrap_or(0.0) >= 99.5)
}

/// Les couleurs d'une diapositive : le texte et la mise en avant.
struct Colors {
    fg: Rgba,
    hi: Rgba,
}

impl<'a> Raster<'a> {
    pub fn new(ws: &'a Workspace, game: &'a Game, channel: &str, story: bool) -> Result<Raster<'a>, String> {
        let look = render::look(ws, game, channel);
        Raster::with(look, Box::new(move |r: &str| render::image_file(ws, game, r)), Some(&ws.root), story)
    }

    pub fn with(look: Look, image: Images<'a>, root: Option<&Path>, story: bool) -> Result<Raster<'a>, String> {
        let fonts = Fonts::load(&look, root)?;
        Ok(Raster { look, image, fonts, story, grain: data_svg(backdrop::GRAIN), paper: data_svg(backdrop::PAPER) })
    }

    /// Une couleur d'élément : « hi », un nom de la charte ou #rrggbb (comme `css_color` de free.rs).
    fn named(&self, c: &str, hi: Rgba) -> Option<Rgba> {
        let l = &self.look;
        Some(match c {
            "hi" => hi,
            "encre" => hex(&l.ink),
            "papier" => hex(&l.paper),
            "blanc" => Rgba::WHITE,
            "vive" => hex(&l.vive),
            "accent" => hex(&l.accent),
            "sombre" => hex(&l.shade),
            c => Rgba::hex(c)?,
        })
    }

    /// La diapositive `i`, dessinée (dans son état final, si elle est animée).
    pub fn draw(&self, d: &Design, i: usize) -> Result<Drawn> {
        self.draw_at(d, i, None)
    }

    /// La diapositive `i` au temps `t` de son animation (`motion` : son calendrier et `t`, anim.rs).
    pub fn draw_at(&self, d: &Design, i: usize, motion: Option<(&Timeline, f32)>) -> Result<Drawn> {
        let s = d.slides.get(i).ok_or_else(|| anyhow!("Diapositive introuvable"))?;
        let Some(list) = &s.elements else { return Ok(Drawn::Browser("mise en page fixe".into())) };
        let (_, h) = model::size(&d.ratio);
        let h = h as f32;
        let ctx = Ctx { look: &self.look, urls: Urls::File, image: &*self.image, app: false, story: self.story };
        let painted = backdrop::paint(&ctx, s, &s.layout, false, None);
        let full = full_bleed(list);
        let colors = if full {
            Colors { fg: Rgba::WHITE, hi: hex(best(&self.look.shade, &[&self.look.vive, &self.look.accent])) }
        } else {
            Colors { fg: hex(&painted.fg), hi: hex(&painted.hi) }
        };
        let visible: Vec<&Element> = list.iter().filter(|e| !e.hidden).collect();
        let logo_el = visible.iter().any(|e| e.role.as_deref() == Some("logo"));
        let corner = self.look.corner.clone().filter(|_| !self.story && !logo_el);

        // Les fichiers d'abord : une image illisible renvoie la diapositive au navigateur.
        let mut wanted: Vec<PathBuf> =
            visible.iter().filter(|e| e.kind == "image" || e.kind == "decor").filter_map(|e| e.src.as_deref().and_then(|r| (self.image)(r))).collect();
        if let Base::Picture { path, .. } = &painted.base {
            wanted.push(path.clone());
        }
        wanted.extend(corner.clone());
        wanted.sort();
        wanted.dedup();
        let mut files = Files::new();
        for p in wanted {
            let Ok(data) = std::fs::read(&p) else { return Ok(Drawn::Browser(format!("image {} absente", p.display()))) };
            let Some(size) = slide_raster::dimensions(&data) else { return Ok(Drawn::Browser(format!("image {} illisible", p.display()))) };
            files.insert(p, (data, size));
        }

        // Les polices d'un texte selon qu'il est un titre et selon sa graisse (Geist en a trois).
        let chains: Vec<Vec<Vec<&[u8]>>> = [false, true].iter().map(|t| [400.0, 600.0, 700.0].iter().map(|w| self.fonts.chain(*t, *w)).collect()).collect();
        let chain = |titled: bool, weight: f32| -> &[&[u8]] {
            &chains[titled as usize][if weight <= 500.0 {
                0
            } else if weight <= 600.0 {
                1
            } else {
                2
            }]
        };
        // Les éléments animés : où en est chacun, et chaque morceau d'un texte qui apparaît par morceaux.
        let now = motion.map_or(f32::INFINITY, |(_, t)| t);
        let tracks: Vec<Option<&Track>> = visible.iter().map(|e| motion.and_then(|(tl, _)| tl.track(&e.id))).collect();
        let reveals: Vec<Box<dyn Fn(usize) -> Appear + '_>> =
            tracks.iter().map(|&tr| Box::new(move |n: usize| tr.map_or(SHOWN, |tr| tr.appear(n, now))) as Box<dyn Fn(usize) -> Appear>).collect();
        let mut layers = Vec::new();
        let background = self.base(&painted, &files, h, &mut layers);
        for (k, e) in visible.iter().enumerate() {
            let track = tracks[k];
            let frame = [e.x / 100.0 * W, e.y / 100.0 * h, e.w / 100.0 * W, e.h.unwrap_or(0.0) / 100.0 * h];
            let (inner, frame, shadow) = match e.kind.as_str() {
                "text" if e.text.trim().is_empty() => continue,
                "text" => {
                    let titled = element::title_font(e);
                    let weight = e.weight.unwrap_or(if titled { 700.0 } else { 500.0 });
                    let fonts = chain(titled, weight);
                    if let Some(c) = slide_raster::covers(fonts, &e.text) {
                        return Ok(Drawn::Browser(format!("caractère « {c} » sans police")));
                    }
                    let mut t = match self.text(e, frame, &colors, full, fonts, weight) {
                        Ok(t) => t,
                        Err(why) => return Ok(Drawn::Browser(why)),
                    };
                    t.reveal = track.and_then(|tr| tr.unit).map(|unit| Reveal { unit, part: &*reveals[k] });
                    let height = slide_raster::measure(&t).map_err(|e| anyhow!(e))?;
                    (vec![Layer::Text(t)], [frame[0], frame[1], frame[2], height], None)
                }
                "image" | "decor" => {
                    let Some(p) = e.src.as_deref().and_then(|r| (self.image)(r)) else { continue };
                    let Some((data, size)) = files.get(&p) else { continue };
                    let (inner, frame) = self.picture(e, frame, data, *size);
                    (inner, frame, e.shadow.then_some(Shadow { dx: 0.0, dy: 14.0, blur: 22.0, color: Rgba(40, 24, 10, 0.28) }))
                }
                _ => {
                    let s = element::shape(e.shape.as_deref().unwrap_or(""));
                    let c = e.color.as_deref().and_then(|c| self.named(c, colors.hi)).unwrap_or(colors.fg);
                    let doc = format!(
                        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" color="{}">{}</svg>"#,
                        css_hex(c),
                        s.svg
                    );
                    let frame = [frame[0], frame[1], frame[2], e.h.map(|_| frame[3]).unwrap_or(frame[2])];
                    (
                        vec![Layer::Svg { doc, frame, stretch: s.stretch }],
                        frame,
                        e.shadow.then_some(Shadow { dx: 0.0, dy: 14.0, blur: 22.0, color: Rgba(40, 24, 10, 0.28) }),
                    )
                }
            };
            // Un élément qui arrive d'un bloc : son opacité, son décalage et sa taille du moment.
            let whole = track.filter(|tr| tr.unit.is_none() && now < tr.end());
            let (a, scale) = whole.map_or((SHOWN, 1.0), |tr| (tr.appear(0, now), tr.scale(now)));
            if a.alpha <= 0.001 {
                continue;
            }
            let rotate = e.rot.unwrap_or(0.0);
            let opacity = e.opacity.unwrap_or(1.0) * a.alpha;
            if rotate.abs() > 0.01 || opacity < 0.999 || shadow.is_some() || whole.is_some() {
                layers.push(Layer::Group(Group { layers: inner, frame, rotate, opacity, shadow, shift: [a.dx, a.dy], scale }));
            } else {
                layers.extend(inner);
            }
        }
        if let Some((data, (iw, ih))) = corner.as_ref().and_then(|p| files.get(p)) {
            // `height: 104px; width: auto; max-width: 260px; object-fit: contain`, en haut à droite.
            let w = (104.0 * *iw as f32 / (*ih).max(1) as f32).min(260.0);
            layers.push(Layer::Picture(Picture {
                data,
                frame: [W - 52.0 - w, 52.0, w, 104.0],
                fit: Fit::Contain,
                focus: [50.0, 50.0],
                zoom: 1.0,
                clip: Clip::Rounded([18.0; 4]),
                ring: None,
            }));
        }
        let foot_fonts = chain(false, 600.0);
        if !self.story && s.foot != Some(false) {
            let foot = self.foot(d, i, h, &colors, hex(&painted.bg), full, foot_fonts);
            if let Some(c) = foot.iter().find_map(|t| t.paragraphs.iter().flatten().find_map(|s| slide_raster::covers(foot_fonts, &s.text))) {
                return Ok(Drawn::Browser(format!("caractère « {c} » sans police")));
            }
            layers.extend(foot.into_iter().map(Layer::Text));
        }
        let scene = Scene { width: W as u32, height: h as u32, background, layers };
        Ok(Drawn::Image(slide_raster::draw(&scene).map_err(|e| anyhow!(e))?))
    }

    /// Le fond sous les éléments ; renvoie la couleur de la diapositive.
    fn base<'f>(&'f self, painted: &Painted, files: &'f Files, h: f32, layers: &mut Vec<Layer<'f>>) -> Rgba {
        let whole = [0.0, 0.0, W, h];
        let fill = |fill: Fill<'f>, opacity: f32, blend: Blend| Layer::Fill { frame: whole, fill, opacity, blend };
        match &painted.base {
            Base::Plain => hex(&painted.bg),
            Base::Picture { path, crop, veil } => {
                if let Some((data, _)) = files.get(path) {
                    layers.push(Layer::Picture(Picture {
                        data,
                        frame: whole,
                        fit: Fit::Cover,
                        focus: crop.focus.unwrap_or([50.0, 50.0]),
                        zoom: crop.zoom.unwrap_or(1.0),
                        clip: Clip::Rect,
                        ring: None,
                    }));
                }
                match *veil {
                    Veil::None => {}
                    Veil::Even { light, alpha } => {
                        layers.push(fill(Fill::Solid(if light { Rgba::WHITE } else { Rgba::BLACK }.alpha(alpha)), 1.0, Blend::Normal))
                    }
                    Veil::Rise => {
                        let stops = vec![(0.22, Rgba::BLACK.alpha(0.0)), (0.52, Rgba::BLACK.alpha(0.6)), (1.0, Rgba::BLACK.alpha(0.9))];
                        layers.push(fill(Fill::Linear { angle: 180.0, stops }, 1.0, Blend::Normal));
                    }
                }
                hex(&painted.bg)
            }
            Base::Effect { c, c2, fg, effect } => {
                let (cc, c2c, fgc) = (hex(c), hex(c2), hex(fg));
                match effect.as_str() {
                    "degrade" => layers.push(fill(Fill::Linear { angle: 155.0, stops: vec![(0.0, cc), (1.0, c2c)] }, 1.0, Blend::Normal)),
                    "halo" => {
                        let light = hex(&backdrop::mix(c, "#ffffff", 0.5));
                        let low = Fill::Radial { center: [0.88 * W, 0.92 * h], radii: [0.8 * W, 0.6 * h], stops: vec![(0.0, c2c), (0.72, c2c.alpha(0.0))] };
                        let high =
                            Fill::Radial { center: [0.22 * W, 0.12 * h], radii: [0.95 * W, 0.7 * h], stops: vec![(0.0, light), (0.7, light.alpha(0.0))] };
                        layers.push(fill(low, 1.0, Blend::Normal));
                        layers.push(fill(high, 1.0, Blend::Normal));
                    }
                    "grain" => layers.push(fill(Fill::Texture { svg: &self.grain, tile: 360.0 }, 0.42, Blend::Overlay)),
                    "papier" => {
                        layers.push(fill(Fill::Texture { svg: &self.paper, tile: 360.0 }, 0.22, Blend::Multiply));
                        layers.push(fill(Fill::Vignette { color: Rgba(60, 40, 10, 0.2), blur: 240.0 }, 1.0, Blend::Normal));
                        return hex(&backdrop::mix(c, "#fff8ec", 0.12));
                    }
                    "formes" => {
                        // Les trois taches de `color_layers` : (gauche, haut, largeur) en part de la diapositive.
                        let blobs = [
                            (-0.18 * W, -0.12 * h, 0.66 * W, c2.clone()),
                            (W + 0.22 * W - 0.58 * W, 0.38 * h, 0.58 * W, backdrop::mix(c2, "#ffffff", 0.3)),
                            (0.06 * W, h + 0.24 * h - 0.52 * W, 0.52 * W, backdrop::mix(c2, c, 0.4)),
                        ];
                        for (x, y, d, color) in blobs {
                            layers.push(Layer::Glow { center: [x + d / 2.0, y + d / 2.0], radius: d / 2.0, color: hex(&color), sigma: 70.0, opacity: 0.7 });
                        }
                    }
                    "points" => layers.push(fill(Fill::Dots { color: fgc.alpha(0.17), step: 46.0, solid: 2.6, fade: 3.2 }, 1.0, Blend::Normal)),
                    "lignes" => layers.push(fill(Fill::Stripes { angle: 135.0, color: fgc.alpha(0.09), width: 3.0, period: 34.0 }, 1.0, Blend::Normal)),
                    _ => {}
                }
                cc
            }
        }
    }

    fn text<'f>(&self, e: &Element, frame: [f32; 4], colors: &Colors, full: bool, fonts: &'f [&'f [u8]], weight: f32) -> Result<TextBox<'f>, String> {
        let titled = element::title_font(e);
        let scale = if titled { self.look.title_scale } else { self.look.text_scale };
        let size = e.size.unwrap_or_else(|| element::default_size(e.role.as_deref())) * scale;
        let base = e.color.as_deref().and_then(|c| self.named(c, colors.hi)).unwrap_or(colors.fg);
        let mark = e.hi.as_deref().and_then(|c| self.named(c, colors.hi)).unwrap_or(colors.hi);
        let paragraphs = if e.list {
            e.text.lines().map(item).filter(|l| !l.is_empty()).map(|l| spans(l, e.upper, base, mark)).collect()
        } else {
            vec![spans(&e.text, e.upper, base, mark)]
        };
        let backing = match &e.bg {
            Some(b) => {
                let c = self.named(b.color.as_deref().unwrap_or("accent"), mark).unwrap_or(colors.hi);
                match (b.style.as_str(), e.list) {
                    ("pastille", false) => Some(Backing::Pill(c)),
                    ("bandeau", _) => Some(Backing::Band(c)),
                    ("pastille" | "surligne", true) => return Err(format!("liste sur fond « {} »", b.style)),
                    _ => Some(Backing::Highlight(c)),
                }
            }
            None => None,
        };
        let shadow = if e.shadow {
            Some(Shadow { dx: 0.0, dy: 3.0, blur: 14.0, color: Rgba(0, 0, 0, 0.35) })
        } else {
            full.then_some(Shadow { dx: 0.0, dy: 2.0, blur: 22.0, color: Rgba(0, 0, 0, 0.55) })
        };
        Ok(TextBox {
            x: frame[0],
            y: frame[1],
            width: frame[2],
            from_bottom: false,
            paragraphs,
            fonts,
            size,
            weight,
            line_height: Some(e.lh.unwrap_or(if titled { 1.05 } else { 1.38 })),
            letter_spacing: e.ls.unwrap_or(0.0) * size,
            align: match e.align.as_deref() {
                Some("center") => Align::Center,
                Some("right") => Align::Right,
                _ => Align::Left,
            },
            shadow,
            backing,
            bullet: e.list.then_some(mark),
            reveal: None,
        })
    }
}

/// L'image d'une diapositive en PNG, ou en JPEG (les stories, qu'Instagram ne prend qu'ainsi).
pub fn encode(p: &Pixmap, jpeg: bool) -> Result<Vec<u8>> {
    if jpeg {
        slide_raster::jpeg(p, 92).map_err(|e| anyhow!(e))
    } else {
        slide_raster::png(p).map_err(|e| anyhow!(e))
    }
}

#[cfg(test)]
#[path = "raster_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "raster_bench.rs"]
mod bench;
