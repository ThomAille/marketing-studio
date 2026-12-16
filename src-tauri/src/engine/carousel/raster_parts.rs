//! Les images dans leur cadre et le pied de page d'une diapositive dessinée (raster.rs).

use slide_raster::{Align, Blend, Clip, Fill, Fit, Layer, Picture, Rgba, Shadow, Span, TextBox};

use super::super::model::Design;
use super::{hex, Colors, Element, Raster, W};

const DECHIRE: &[[f32; 2]] = &[
    [0.0, 3.0],
    [8.0, 0.0],
    [17.0, 2.5],
    [26.0, 0.5],
    [36.0, 3.0],
    [47.0, 0.0],
    [58.0, 2.5],
    [69.0, 0.5],
    [80.0, 3.0],
    [90.0, 0.0],
    [100.0, 2.5],
    [99.0, 30.0],
    [100.0, 62.0],
    [99.0, 97.0],
    [90.0, 100.0],
    [79.0, 97.5],
    [68.0, 100.0],
    [57.0, 97.0],
    [46.0, 99.5],
    [35.0, 97.0],
    [24.0, 100.0],
    [13.0, 97.5],
    [3.0, 100.0],
    [0.0, 97.0],
    [1.0, 64.0],
    [0.0, 33.0],
];

impl Raster<'_> {
    /// Une image ou un décor et son cadre (free.rs › `frame`) ; renvoie ses calques et sa boîte.
    pub(super) fn picture<'f>(&self, e: &Element, frame: [f32; 4], data: &'f [u8], (iw, ih): (u32, u32)) -> (Vec<Layer<'f>>, [f32; 4]) {
        let [x, y, w, _] = frame;
        let ratio = ih as f32 / iw.max(1) as f32;
        let r = |k: f32| (w * k).round();
        let focus = e.focus.unwrap_or([50.0, 50.0]);
        if e.kind == "decor" {
            let h = e.h.map(|_| frame[3]).unwrap_or(w * ratio);
            let f = [x, y, w, h];
            return (vec![Layer::Picture(Picture { data, frame: f, fit: Fit::Contain, focus: [50.0, 50.0], zoom: 1.0, clip: Clip::Rect, ring: None })], f);
        }
        let fit = if e.fit.as_deref() == Some("contain") { Fit::Contain } else { Fit::Cover };
        let pic = |frame: [f32; 4], clip: Clip, ring: Option<(f32, Rgba)>| Layer::Picture(Picture { data, frame, fit, focus, zoom: e.zoom.unwrap_or(1.0), clip, ring });
        let paper = Rgba::hex("#fffdf8").unwrap_or(Rgba::WHITE);
        let mut out = Vec::new();
        let f = match e.frame.as_deref() {
            Some("polaroid") => {
                let (a, b) = (r(0.045), r(0.16));
                let h = e.h.map(|_| frame[3]).unwrap_or((w - 2.0 * a) * ratio + a + b);
                let f = [x, y, w, h];
                out.push(Layer::Fill { frame: [x, y + h, w, 2.0], fill: Fill::Solid(Rgba(0, 0, 0, 0.04)), opacity: 1.0, blend: Blend::Normal });
                out.push(Layer::Fill { frame: f, fill: Fill::Solid(paper), opacity: 1.0, blend: Blend::Normal });
                out.push(pic([x + a, y + a, w - 2.0 * a, h - a - b], Clip::Rect, None));
                f
            }
            Some("rond") => {
                let bw = r(0.025);
                let f = [x, y, w, e.h.map(|_| frame[3]).unwrap_or((w - 2.0 * bw) * ratio + 2.0 * bw)];
                out.push(pic(f, Clip::Ellipse, Some((bw, paper))));
                f
            }
            other => {
                let f = [x, y, w, e.h.map(|_| frame[3]).unwrap_or(w * ratio)];
                let clip = match other {
                    Some("arrondi") => Clip::Rounded([r(0.05); 4]),
                    Some("arche") => Clip::Rounded([r(0.5), r(0.5), r(0.04), r(0.04)]),
                    Some("dechire") => Clip::Polygon(DECHIRE.to_vec()),
                    _ => Clip::Rect,
                };
                out.push(pic(f, clip, None));
                f
            }
        };
        if let Some(v) = e.veil {
            // `linear-gradient(to top, color-mix(in srgb, sombre v%, transparent) 0%, transparent 75%)`.
            let c = hex(&self.look.shade).alpha((v * 100.0).round() / 100.0);
            out.push(Layer::Fill {
                frame: f,
                fill: Fill::Linear { angle: 0.0, stops: vec![(0.0, c), (0.75, c.alpha(0.0))] },
                opacity: 1.0,
                blend: Blend::Normal,
            });
        }
        (out, f)
    }

    /// Le pied de page (render::foot) : le compte à gauche, « Glisse → » ou le numéro à droite.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn foot<'f>(&self, d: &Design, i: usize, h: f32, colors: &Colors, bg: Rgba, full: bool, fonts: &'f [&'f [u8]]) -> Vec<TextBox<'f>> {
        let total = d.slides.len();
        let c = if full { Rgba::WHITE } else { colors.fg.mix(bg, 0.8) };
        let right = match (total, i) {
            (1, _) => (String::new(), c),
            (_, 0) => (format!("{} →", self.look.swipe), colors.hi),
            _ => (format!("{} / {total}", i + 1), c),
        };
        let (side, bottom) = match d.ratio.as_str() {
            "1:1" => (90.0, 52.0),
            "9:16" => (96.0, 250.0),
            _ => (96.0, 70.0),
        };
        [(self.look.handle.clone(), Align::Left, c), (right.0, Align::Right, right.1)]
            .into_iter()
            .filter(|(t, _, _)| !t.is_empty())
            .map(|(text, align, color)| TextBox {
                x: side,
                y: h - bottom,
                width: W - 2.0 * side,
                from_bottom: true,
                paragraphs: vec![vec![Span { text, color }]],
                fonts,
                size: 28.0,
                weight: 600.0,
                line_height: None,
                letter_spacing: 0.0,
                align,
                shadow: full.then_some(Shadow { dx: 0.0, dy: 2.0, blur: 22.0, color: Rgba(0, 0, 0, 0.55) }),
                backing: None,
                bullet: None,
                reveal: None,
            })
            .collect()
    }
}
