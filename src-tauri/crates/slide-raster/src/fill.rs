//! Les fonds : une couleur, les dégradés du CSS (linéaire à un angle, radial elliptique), des motifs (points,
//! rayures), une texture SVG en tuiles (grain, papier), une vignette (ombre intérieure) et des halos flous
//! (les formes d'un fond). Mêmes règles que le navigateur : un dégradé vers « transparent » garde sa teinte.

use tiny_skia::{
    BlendMode, FillRule, FilterQuality, GradientStop, LinearGradient, Paint, PathBuilder, Pattern, Pixmap, PixmapPaint, Point, RadialGradient, Shader,
    SpreadMode, Transform,
};

use super::{blur, rect, svg, whole, Frame, Rgba};

/// `mix-blend-mode`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Blend {
    Normal,
    Overlay,
    Multiply,
}

impl Blend {
    fn mode(self) -> BlendMode {
        match self {
            Blend::Normal => BlendMode::SourceOver,
            Blend::Overlay => BlendMode::Overlay,
            Blend::Multiply => BlendMode::Multiply,
        }
    }
}

pub enum Fill<'a> {
    Solid(Rgba),
    /// `linear-gradient(<angle>deg, …)` : l'angle du CSS (0 vers le haut, 90 vers la droite), arrêts de 0 à 1.
    Linear {
        angle: f32,
        stops: Vec<(f32, Rgba)>,
    },
    /// `radial-gradient(rx ry at cx cy, …)` : centre et rayons en pixels depuis le coin du cadre, arrêts de 0 à 1.
    Radial {
        center: [f32; 2],
        radii: [f32; 2],
        stops: Vec<(f32, Rgba)>,
    },
    /// Des points en grille : `radial-gradient(c solid, transparent fade) 0 0 / step step`.
    Dots {
        color: Rgba,
        step: f32,
        solid: f32,
        fade: f32,
    },
    /// Des rayures : `repeating-linear-gradient(angle, c 0 width, transparent width period)`.
    Stripes {
        angle: f32,
        color: Rgba,
        width: f32,
        period: f32,
    },
    /// Une image SVG en tuiles de `tile` pixels (`background-size`), dessinée une fois puis gardée.
    Texture {
        svg: &'a str,
        tile: f32,
    },
    /// `box-shadow: inset 0 0 <blur> <color>` : l'ombre qui vient des bords.
    Vignette {
        color: Rgba,
        blur: f32,
    },
}

fn stops(list: &[(f32, Rgba)], opacity: f32) -> Vec<GradientStop> {
    list.iter().map(|(at, c)| GradientStop::new(*at, c.alpha(c.3 * opacity).color())).collect()
}

/// La ligne d'un dégradé linéaire du CSS sur un cadre : elle passe par son centre, et ses bouts touchent les coins.
fn line(f: Frame, angle: f32) -> (Point, Point, [f32; 2]) {
    let a = angle.to_radians();
    let dir = [a.sin(), -a.cos()];
    let len = (f[2] * dir[0]).abs() + (f[3] * dir[1]).abs();
    let c = [f[0] + f[2] / 2.0, f[1] + f[3] / 2.0];
    (Point::from_xy(c[0] - dir[0] * len / 2.0, c[1] - dir[1] * len / 2.0), Point::from_xy(c[0] + dir[0] * len / 2.0, c[1] + dir[1] * len / 2.0), dir)
}

pub fn draw(canvas: &mut Pixmap, f: Frame, fill: &Fill, opacity: f32, blend: Blend, ts: Transform) -> Result<(), String> {
    let Some(r) = rect(f) else { return Ok(()) };
    let tile;
    let shader = match fill {
        Fill::Solid(c) => Shader::SolidColor(c.alpha(c.3 * opacity).color()),
        Fill::Linear { angle, stops: s } => {
            let (a, b, _) = line(f, *angle);
            LinearGradient::new(a, b, stops(s, opacity), SpreadMode::Pad, Transform::identity()).ok_or("Dégradé impossible")?
        }
        Fill::Radial { center, radii, stops: s } => {
            let at = Transform::from_translate(f[0] + center[0], f[1] + center[1]).pre_scale(radii[0].max(0.01), radii[1].max(0.01));
            RadialGradient::new(Point::zero(), 0.0, Point::zero(), 1.0, stops(s, opacity), SpreadMode::Pad, at).ok_or("Dégradé impossible")?
        }
        Fill::Texture { svg: doc, tile: size } => {
            tile = svg::tile(doc, *size)?;
            Pattern::new(tile.as_ref().as_ref(), SpreadMode::Repeat, FilterQuality::Nearest, opacity, Transform::from_translate(f[0], f[1]))
        }
        Fill::Dots { .. } | Fill::Stripes { .. } | Fill::Vignette { .. } => {
            let p = pixels(f, fill).ok_or("Motif vide")?;
            let paint = PixmapPaint { opacity, blend_mode: blend.mode(), quality: FilterQuality::Bilinear };
            let at = ts.pre_translate(f[0], f[1]);
            match whole(at) {
                Some((x, y)) => canvas.draw_pixmap(x, y, p.as_ref(), &paint, Transform::identity(), None),
                None => canvas.draw_pixmap(0, 0, p.as_ref(), &paint, at, None),
            }
            return Ok(());
        }
    };
    let paint = Paint { shader, blend_mode: blend.mode(), anti_alias: false, ..Default::default() };
    canvas.fill_rect(r, &paint, ts, None);
    Ok(())
}

/// La fonction de répartition de la loi normale (Abramowitz et Stegun 7.1.26, à 1,5e-7 près).
fn phi(x: f32) -> f32 {
    let z = (x as f64) / std::f64::consts::SQRT_2;
    let t = 1.0 / (1.0 + 0.3275911 * z.abs());
    let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * (-z * z).exp();
    (0.5 * (1.0 + if z < 0.0 { -y } else { y })) as f32
}

/// Les motifs calculés pixel par pixel, au centre de chaque pixel comme le navigateur.
fn pixels(f: Frame, fill: &Fill) -> Option<Pixmap> {
    let (w, h) = (f[2].ceil().max(1.0) as u32, f[3].ceil().max(1.0) as u32);
    let mut p = Pixmap::new(w, h)?;
    let put = |px: &mut [u8], c: Rgba, a: f32| {
        let a = (c.3 * a).clamp(0.0, 1.0);
        let pre = |v: u8| (v as f32 * a).round() as u8;
        px.copy_from_slice(&[pre(c.0), pre(c.1), pre(c.2), (a * 255.0).round() as u8]);
    };
    match *fill {
        Fill::Dots { color, step, solid, fade } => {
            let mid = step / 2.0;
            for (i, px) in p.data_mut().chunks_exact_mut(4).enumerate() {
                let (x, y) = ((i as u32 % w) as f32 + 0.5, (i as u32 / w) as f32 + 0.5);
                let d = ((x.rem_euclid(step) - mid).powi(2) + (y.rem_euclid(step) - mid).powi(2)).sqrt();
                put(px, color, ((fade - d) / (fade - solid).max(0.01)).clamp(0.0, 1.0));
            }
        }
        Fill::Stripes { angle, color, width, period } => {
            let (start, _, dir) = line([0.0, 0.0, f[2], f[3]], angle);
            for (i, px) in p.data_mut().chunks_exact_mut(4).enumerate() {
                let (x, y) = ((i as u32 % w) as f32 + 0.5, (i as u32 / w) as f32 + 0.5);
                let t = (x - start.x) * dir[0] + (y - start.y) * dir[1];
                put(px, color, if t.rem_euclid(period) < width { 1.0 } else { 0.0 });
            }
        }
        Fill::Vignette { color, blur } => {
            // L'intérieur d'une boîte floutée vaut le produit de deux intégrales de gaussienne ; l'ombre, le reste.
            let s = (blur / 2.0).max(0.5);
            let inside = |n: u32, len: f32| (0..n).map(|i| i as f32 + 0.5).map(|v| phi((len - v) / s) + phi(v / s) - 1.0).collect::<Vec<f32>>();
            let (gx, gy) = (inside(w, f[2]), inside(h, f[3]));
            for (i, px) in p.data_mut().chunks_exact_mut(4).enumerate() {
                put(px, color, 1.0 - gx[i % w as usize] * gy[i / w as usize]);
            }
        }
        _ => return None,
    }
    Some(p)
}

/// Un disque flou (`filter: blur(σ)` sur un rond) : dessiné et flouté en quart de taille, puis agrandi ;
/// à ce flou, la différence ne se voit pas, et le calcul va seize fois plus vite.
pub fn glow(canvas: &mut Pixmap, center: [f32; 2], radius: f32, color: Rgba, sigma: f32, opacity: f32, ts: Transform) {
    let k = if sigma >= 8.0 { 4.0 } else { 1.0 };
    let reach = radius + sigma * 3.0;
    let (x0, y0) = ((center[0] - reach).floor(), (center[1] - reach).floor());
    let side = ((reach * 2.0) / k).ceil() as u32 + 2;
    let Some(mut small) = Pixmap::new(side, side) else { return };
    let mut paint = Paint { anti_alias: true, ..Default::default() };
    paint.set_color(color.alpha(1.0).color());
    if let Some(circle) = PathBuilder::from_circle((center[0] - x0) / k, (center[1] - y0) / k, radius / k) {
        small.fill_path(&circle, &paint, FillRule::Winding, Transform::identity(), None);
    }
    blur::gaussian(&mut small, sigma / k);
    let paint = PixmapPaint { opacity: (opacity * color.3).clamp(0.0, 1.0), quality: FilterQuality::Bilinear, ..Default::default() };
    canvas.draw_pixmap(0, 0, small.as_ref(), &paint, ts.pre_translate(x0, y0).pre_scale(k, k), None);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(p: &Pixmap, x: u32, y: u32) -> (u8, u8, u8) {
        let c = p.pixel(x, y).unwrap();
        (c.red(), c.green(), c.blue())
    }

    #[test]
    fn a_css_gradient_runs_corner_to_corner() {
        let mut p = Pixmap::new(100, 50).unwrap();
        let fill = Fill::Linear { angle: 90.0, stops: vec![(0.0, Rgba::BLACK), (1.0, Rgba::WHITE)] };
        draw(&mut p, [0.0, 0.0, 100.0, 50.0], &fill, 1.0, Blend::Normal, Transform::identity()).unwrap();
        assert!(at(&p, 0, 25).0 < 5 && at(&p, 99, 25).0 > 250);
        assert!((at(&p, 50, 0).0 as i32 - 128).abs() < 4);
        // 180deg : de haut en bas.
        let fill = Fill::Linear { angle: 180.0, stops: vec![(0.0, Rgba::BLACK), (1.0, Rgba::WHITE)] };
        draw(&mut p, [0.0, 0.0, 100.0, 50.0], &fill, 1.0, Blend::Normal, Transform::identity()).unwrap();
        assert!(at(&p, 50, 1).0 < 10 && at(&p, 50, 48).0 > 245);
    }

    #[test]
    fn dots_stripes_and_vignette() {
        let mut p = Pixmap::new(92, 92).unwrap();
        p.fill(tiny_skia::Color::WHITE);
        draw(&mut p, [0.0, 0.0, 92.0, 92.0], &Fill::Dots { color: Rgba::BLACK, step: 46.0, solid: 2.6, fade: 3.2 }, 1.0, Blend::Normal, Transform::identity())
            .unwrap();
        assert_eq!(at(&p, 23, 23), (0, 0, 0));
        assert_eq!(at(&p, 69, 69), (0, 0, 0));
        assert_eq!(at(&p, 40, 10), (255, 255, 255));
        let v = pixels([0.0, 0.0, 400.0, 400.0], &Fill::Vignette { color: Rgba::BLACK, blur: 240.0 }).unwrap();
        let a = |x: u32, y: u32| v.pixel(x, y).unwrap().alpha();
        assert!(a(0, 200) > 120 && a(0, 200) < 140, "la moitié au bord : {}", a(0, 200));
        assert!(a(200, 200) < a(100, 200) && a(100, 200) < a(0, 200));
        let s = pixels([0.0, 0.0, 200.0, 100.0], &Fill::Stripes { angle: 135.0, color: Rgba::BLACK, width: 3.0, period: 34.0 }).unwrap();
        let dark = s.pixels().iter().filter(|c| c.alpha() > 0).count() as f32 / (200.0 * 100.0);
        assert!((dark - 3.0 / 34.0).abs() < 0.02, "{dark}");
    }

    #[test]
    fn a_glow_fades_out() {
        let mut p = Pixmap::new(300, 300).unwrap();
        p.fill(tiny_skia::Color::WHITE);
        glow(&mut p, [150.0, 150.0], 60.0, Rgba::BLACK, 30.0, 1.0, Transform::identity());
        assert!(at(&p, 150, 150).0 < 60, "{:?}", at(&p, 150, 150));
        assert!(at(&p, 150, 60).0 > at(&p, 150, 150).0 && at(&p, 150, 5).0 > 245);
    }
}
