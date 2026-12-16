//! Les fonds des diapositives au-delà des couleurs unies : une photo, ou un fond déjà composé (une image), ou
//! une couleur avec un effet (dégradé, halo, grain, papier, formes, points, lignes). Le projet garde les siens
//! dans son identité (game.json › `brand.backgrounds`, dont un par défaut : `brand.background`) ; une diapositive
//! en prend un par `background: "fond:<id>"`, ou pose sa propre photo (`"photo:<visuel>"`), ou un effet sur sa
//! couleur (`effect`). Sur une image, un voile clair ou sombre (`veil`) garde le texte lisible : sans réglage,
//! l'app pose le plus léger qui suffit, d'après la couleur moyenne de l'image.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::SystemTime;

use super::model::{Design, SlideDesign};
use super::render::{best, contrast, esc, Ctx, Look, Urls};

/// Effets d'un fond de couleur : (id, nom).
pub const EFFECTS: &[(&str, &str)] =
    &[("degrade", "Dégradé"), ("halo", "Halo"), ("grain", "Grain"), ("papier", "Papier"), ("formes", "Formes"), ("points", "Points"), ("lignes", "Lignes")];
/// Voile sur une image : de -VEIL_MAX (clair) à VEIL_MAX (sombre).
pub const VEIL_MAX: f32 = 0.85;
pub const MAX_BACKDROPS: usize = 24;
/// Couleurs de la charte qu'un fond peut prendre par leur nom.
pub const NAMED: &[&str] = &["clair", "sombre", "vive", "accent"];
/// Contraste visé pour le texte (WCAG AA).
const READABLE: f32 = 4.5;

/// Un fond du projet (page Identité).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Backdrop {
    pub id: String,
    pub name: String,
    /// Une image de la médiathèque (son id, `@medias/…`, `@generated/…`) : une photo ou un fond déjà composé.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    /// Sa couleur : un des NAMED ou #rrggbb ; sous l'image, ou seule.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub color: String,
    /// Seconde couleur du dégradé et des formes ; absente : un mélange avec la couleur vive du projet.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color2: Option<String>,
    /// Un des EFFECTS, sur la couleur (sans image).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    /// Voile sur l'image ; absent : automatique.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub veil: Option<f32>,
    /// Point de l'image gardé au cadrage, en %.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focus: Option<[f32; 2]>,
}

pub fn is_hex(s: &str) -> bool {
    let h = s.strip_prefix('#').unwrap_or("");
    (h.len() == 6 || h.len() == 3) && h.chars().all(|c| c.is_ascii_hexdigit())
}

pub fn effect_ok(e: &str) -> bool {
    EFFECTS.iter().any(|(id, _)| *id == e)
}

pub fn veil(v: Option<f32>) -> Option<f32> {
    v.filter(|x| x.is_finite()).map(|x| (x.clamp(-VEIL_MAX, VEIL_MAX) * 100.0).round() / 100.0)
}

/// Une référence d'image acceptable (pas de remontée de dossier).
pub fn image_ref(r: &str) -> Option<String> {
    let r = r.trim();
    (!r.is_empty() && !r.contains("..")).then(|| r.to_string())
}

/// Un id de fond : minuscules, chiffres et tirets.
pub fn slug(s: &str) -> String {
    let mut out = String::new();
    for c in s.trim().to_lowercase().chars() {
        let c = match c {
            'à' | 'â' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' => 'i',
            'ô' | 'ö' => 'o',
            'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        };
        if c != '-' || !out.ends_with('-') {
            out.push(c);
        }
    }
    out.trim_matches('-').chars().take(40).collect()
}

/// Remet un fond du projet dans les clous ; `None` s'il ne montre rien.
pub fn normalize(b: &Backdrop) -> Option<Backdrop> {
    let color = b.color.trim().to_lowercase();
    let color = if NAMED.contains(&color.as_str()) || is_hex(&color) { color } else { String::new() };
    let image = b.image.as_deref().and_then(image_ref);
    if image.is_none() && color.is_empty() {
        return None;
    }
    Some(Backdrop {
        id: slug(&b.id),
        name: b.name.trim().chars().take(60).collect(),
        image,
        color,
        color2: b.color2.as_deref().map(|c| c.trim().to_lowercase()).filter(|c| NAMED.contains(&c.as_str()) || is_hex(c)),
        effect: b.effect.as_deref().map(str::trim).filter(|e| effect_ok(e)).map(String::from),
        veil: veil(b.veil),
        focus: b.focus.map(|[x, y]| [x.clamp(0.0, 100.0), y.clamp(0.0, 100.0)]).filter(|f| f.iter().all(|v| v.is_finite())),
    })
}

/// Les fonds du projet, sans doublon d'id ; chacun reçoit un id et un nom s'il n'en a pas.
pub fn normalize_all(list: &[Backdrop]) -> Vec<Backdrop> {
    let mut out: Vec<Backdrop> = Vec::new();
    for b in list.iter().filter_map(normalize).take(MAX_BACKDROPS) {
        let n = out.len() + 1;
        let name = if b.name.is_empty() { format!("Fond {n}") } else { b.name.clone() };
        let base = if b.id.is_empty() { slug(&name) } else { b.id.clone() };
        let base = if base.is_empty() { format!("fond-{n}") } else { base };
        let mut id = base.clone();
        let mut k = 2;
        while out.iter().any(|o| o.id == id) {
            id = format!("{base}-{k}");
            k += 1;
        }
        out.push(Backdrop { id, name, ..b });
    }
    out
}

// ------------------------------------------------------------------ couleurs

fn rgb(hex: &str) -> Option<[f32; 3]> {
    let h = hex.trim().strip_prefix('#')?;
    let full: String = match h.len() {
        3 => h.chars().flat_map(|c| [c, c]).collect(),
        6 => h.to_string(),
        _ => return None,
    };
    let v = |i: usize| u8::from_str_radix(&full[i..i + 2], 16).ok().map(|x| x as f32);
    Some([v(0)?, v(2)?, v(4)?])
}

fn hex([r, g, b]: [f32; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", r.round().clamp(0.0, 255.0) as u8, g.round().clamp(0.0, 255.0) as u8, b.round().clamp(0.0, 255.0) as u8)
}

/// `a` mêlé de `t` (0 à 1) de `b`.
pub fn mix(a: &str, b: &str, t: f32) -> String {
    match (rgb(a), rgb(b)) {
        (Some(x), Some(y)) => hex([0, 1, 2].map(|i| x[i] + (y[i] - x[i]) * t)),
        _ => a.to_string(),
    }
}

/// La couleur de texte (parmi `options`) la plus lisible sur toutes les couleurs du fond à la fois.
fn readable<'a>(bgs: &[&str], options: &[&'a str]) -> &'a str {
    let worst = |fg: &str| bgs.iter().map(|b| contrast(fg, b)).fold(f32::MAX, f32::min);
    options.iter().copied().max_by(|a, b| worst(a).total_cmp(&worst(b))).unwrap_or("#ffffff")
}

/// Le texte : l'encre ou le papier du projet, le plus lisible ; le blanc ou le noir s'ils ne le sont pas assez.
fn text_on(look: &Look, bgs: &[&str]) -> String {
    let fg = readable(bgs, &[&look.ink, &look.paper]);
    if bgs.iter().all(|b| contrast(fg, b) >= READABLE) {
        return fg.to_string();
    }
    readable(bgs, &[&look.ink, &look.paper, "#ffffff", "#111111"]).to_string()
}

/// Couleur de mise en avant : la vive ou l'accent du projet, si elle se voit ; sinon celle du texte.
fn highlight(look: &Look, bg: &str, fg: &str) -> String {
    let hi = if contrast(&look.accent, bg) >= contrast(&look.vive, bg) { &look.accent } else { &look.vive };
    if contrast(hi, bg) >= 2.2 {
        hi.clone()
    } else {
        fg.to_string()
    }
}

/// La couleur moyenne d'une image (gardée tant que le fichier ne change pas).
pub fn average(path: &Path) -> Option<String> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, (SystemTime, String)>>> = OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    let modified = std::fs::metadata(path).and_then(|m| m.modified()).ok()?;
    if let Some((t, c)) = cache.lock().ok()?.get(path) {
        if *t == modified {
            return Some(c.clone());
        }
    }
    let img = image::open(path).ok()?.thumbnail(48, 48).to_rgb8();
    let n = (img.width() * img.height()).max(1) as f32;
    let sum = img.pixels().fold([0.0f32; 3], |s, p| [s[0] + p[0] as f32, s[1] + p[1] as f32, s[2] + p[2] as f32]);
    let c = hex(sum.map(|v| v / n));
    cache.lock().ok()?.insert(path.to_path_buf(), (modified, c.clone()));
    Some(c)
}

/// Le voile le plus léger (`min` au moins) qui rend le texte lisible sur une image de cette couleur moyenne : (voile, texte).
fn auto_veil(look: &Look, avg: &str, min: f32) -> (f32, String) {
    let mut best: Option<(f32, String)> = None;
    for fg in [&look.ink, &look.paper, &"#ffffff".to_string()] {
        // Un texte clair veut un voile sombre ; un texte sombre, un voile clair.
        let light = contrast(fg, "#000000") > contrast(fg, "#ffffff");
        let toward = if light { "#000000" } else { "#ffffff" };
        let found = (0..=17).map(|i| i as f32 * 0.05).filter(|v| *v >= min - 0.001).find(|v| contrast(fg, &mix(avg, toward, *v)) >= READABLE);
        if let Some(v) = found {
            let v = if light { v } else { -v };
            if best.as_ref().is_none_or(|(b, _)| v.abs() < b.abs()) {
                best = Some((v, fg.clone()));
            }
        }
    }
    best.unwrap_or((0.6, "#ffffff".into()))
}

// ------------------------------------------------------------------ le rendu

/// Ce qu'un fond pose sous les éléments, décrit pour le dessin sans navigateur (raster.rs) ; `Painted::html`
/// en est la version HTML.
#[derive(Debug, Clone, PartialEq)]
pub enum Base {
    /// La couleur `bg`, unie (les mises en page fixes y ajoutent la bande du haut).
    Plain,
    /// Une couleur et son effet : la couleur, la seconde, celle du texte (points, lignes) et l'effet.
    Effect { c: String, c2: String, fg: String, effect: String },
    /// Une image cadrée, sous un voile.
    Picture { path: PathBuf, crop: Crop, veil: Veil },
}

/// Le cadrage d'une image de fond : le point gardé (en %), et de combien elle est agrandie autour de lui.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Crop {
    pub focus: Option<[f32; 2]>,
    pub zoom: Option<f32>,
}

impl Crop {
    pub fn of(s: &SlideDesign) -> Self {
        Crop { focus: s.focus, zoom: s.zoom }
    }

    /// Les variables que lit slide.css (`--focus`, `--zoom`) ; vide : le milieu, sans zoom.
    pub fn css(&self) -> String {
        let focus = self.focus.map(|[x, y]| format!("--focus:{x}% {y}%;")).unwrap_or_default();
        focus + &self.zoom.map(|z| format!("--zoom:{z};")).unwrap_or_default()
    }
}

/// Le voile d'une image de fond.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Veil {
    None,
    /// Uni, blanc ou noir (`.veil.even`, ou réglé).
    Even {
        light: bool,
        alpha: f32,
    },
    /// Le dégradé sombre sous le texte d'une couverture (`.veil`).
    Rise,
}

/// Ce qu'un fond donne à une diapositive.
pub struct Painted {
    /// Les calques sous les blocs.
    pub html: String,
    pub base: Base,
    pub bg: String,
    pub fg: String,
    pub hi: String,
    /// Une image en fond : le texte prend une ombre (`--sh`).
    pub image: bool,
    pub shadow: &'static str,
}

/// Une couleur de la charte par son nom, ou #rrggbb.
pub fn named(look: &Look, name: &str) -> String {
    match name {
        "clair" => look.paper.clone(),
        "vive" => look.vive.clone(),
        "accent" => look.accent.clone(),
        "sombre" => look.shade.clone(),
        c if is_hex(c) => c.to_string(),
        _ => look.shade.clone(),
    }
}

/// Luminance relative (0 noir, 1 blanc).
fn lum(c: &str) -> f32 {
    contrast(c, "#000000") * 0.05 - 0.05
}

/// Seconde couleur d'un effet : celle donnée ; sinon, sur une couleur claire, une teinte de la couleur vive du projet
/// (de l'accent si c'est la même) ; sur une couleur sombre, une lueur de l'accent ; entre les deux, la même en plus clair.
/// Jamais le mélange de deux couleurs opposées, qui tourne au gris.
fn second(look: &Look, c: &str, color2: Option<&str>) -> String {
    if let Some(n) = color2 {
        return named(look, n);
    }
    let pick = |a: &String, b: &String| if contrast(c, a) < 1.15 { b.clone() } else { a.clone() };
    match lum(c) {
        l if l > 0.6 => mix(c, &pick(&look.vive, &look.accent), 0.4),
        l if l < 0.08 => mix(c, &pick(&look.accent, &look.vive), 0.35),
        _ => mix(c, "#ffffff", 0.35),
    }
}

pub(super) const GRAIN: &str = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='360' height='360'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E";
pub(super) const PAPER: &str = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='540' height='540'%3E%3Cfilter id='p'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.045 .09' numOctaves='5' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23p)'/%3E%3C/svg%3E";

/// Les calques d'un fond de couleur avec son effet.
fn color_layers(c: &str, c2: &str, fg: &str, effect: Option<&str>) -> String {
    let layer = |bg: String| format!(r#"<i class="bk" style="background:{bg}"></i>"#);
    match effect {
        Some("degrade") => layer(format!("linear-gradient(155deg,{c} 0%,{c2} 100%)")),
        Some("halo") => layer(format!(
            "radial-gradient(95% 70% at 22% 12%,{} 0%,transparent 70%),radial-gradient(80% 60% at 88% 92%,{c2} 0%,transparent 72%),{c}",
            mix(c, "#ffffff", 0.5)
        )),
        Some("grain") => format!(r#"{}<i class="bk tex" style="background-image:url(&quot;{GRAIN}&quot;);opacity:.42"></i>"#, layer(c.to_string())),
        Some("papier") => format!(
            r#"{}<i class="bk tex" style="background-image:url(&quot;{PAPER}&quot;);opacity:.22;mix-blend-mode:multiply"></i><i class="bk vignette"></i>"#,
            layer(mix(c, "#fff8ec", 0.12))
        ),
        Some("formes") => format!(
            r#"{}<i class="blob" style="left:-18%;top:-12%;width:66%;background:{c2}"></i><i class="blob" style="right:-22%;top:38%;width:58%;background:{}"></i><i class="blob" style="left:6%;bottom:-24%;width:52%;background:{}"></i>"#,
            layer(c.to_string()),
            mix(c2, "#ffffff", 0.3),
            mix(c2, c, 0.4)
        ),
        Some("points") => layer(format!("radial-gradient(color-mix(in srgb,{fg} 17%,transparent) 2.6px,transparent 3.2px) 0 0/46px 46px,{c}")),
        Some("lignes") => layer(format!("repeating-linear-gradient(135deg,color-mix(in srgb,{fg} 9%,transparent) 0 3px,transparent 3px 34px),{c}")),
        _ => layer(c.to_string()),
    }
}

/// Un fond de couleur (une couleur de la charte ou #rrggbb), avec ou sans effet.
pub fn color(look: &Look, name: &str, color2: Option<&str>, effect: Option<&str>) -> Painted {
    let c = named(look, name);
    let effect = effect.filter(|e| effect_ok(e));
    let c2 = second(look, &c, color2);
    // Sur un dégradé ou des formes, le texte doit se lire sur les deux couleurs.
    let both = matches!(effect, Some("degrade" | "formes"));
    let bgs: Vec<&str> = if both { vec![&c, &c2] } else { vec![&c] };
    let fg = text_on(look, &bgs);
    let hi = highlight(look, &c, &fg);
    if effect.is_none() {
        // Un fond uni reste comme avant les effets : ses couleurs, et la bande du haut.
        let (bg, fg, hi) = look.colors(name);
        return Painted { html: r#"<i class="band"></i>"#.into(), base: Base::Plain, bg, fg, hi, image: false, shadow: "none" };
    }
    let base = Base::Effect { c: c.clone(), c2: c2.clone(), fg: fg.clone(), effect: effect.unwrap_or_default().to_string() };
    Painted { html: color_layers(&c, &c2, &fg, effect), base, bg: c, fg, hi, image: false, shadow: "none" }
}

/// Voile automatique minimal d'une photo posée en fond : une photo est chargée, le texte s'y perd sans voile.
/// Un fond déjà composé pour recevoir du texte (un fond du projet) n'en a pas.
pub const PHOTO_VEIL: f32 = 0.3;

/// Une image en fond (photo ou fond composé), sous un voile ; `veil` absent : le plus léger qui suffit, `min` au moins.
pub fn picture(look: &Look, urls: &Urls, path: &Path, veil: Option<f32>, crop: Crop, min: f32) -> Painted {
    let avg = average(path).unwrap_or_else(|| look.shade.clone());
    let (v, fg) = match veil {
        Some(v) => {
            let toward = if v < 0.0 { "#ffffff" } else { "#000000" };
            let under = mix(&avg, toward, v.abs());
            (v, text_on(look, &[&under]))
        }
        None => auto_veil(look, &avg, min),
    };
    let under = mix(&avg, if v < 0.0 { "#ffffff" } else { "#000000" }, v.abs());
    let css = crop.css();
    let crop_css = if css.is_empty() { css } else { format!(" style=\"{css}\"") };
    let tint = if v < 0.0 { "255,255,255" } else { "0,0,0" };
    let veil_html = if v.abs() < 0.01 { String::new() } else { format!(r#"<i class="veil" style="background:rgba({tint},{:.2})"></i>"#, v.abs()) };
    let light = contrast(&fg, "#000000") > contrast(&fg, "#ffffff");
    let veil = if v.abs() < 0.01 { Veil::None } else { Veil::Even { light: v < 0.0, alpha: (v.abs() * 100.0).round() / 100.0 } };
    Painted {
        html: format!(r#"<img class="bgimg" src="{}" alt=""{crop_css}>{veil_html}"#, esc(&urls.of(path))),
        base: Base::Picture { path: path.to_path_buf(), crop, veil },
        hi: highlight(look, &under, &fg),
        bg: under,
        fg,
        image: true,
        shadow: if light { "rgba(0,0,0,0.45)" } else { "rgba(255,255,255,0.55)" },
    }
}

/// Un fond du projet ; `veil` : celui de la diapositive, qui prime sur celui du fond.
pub fn project(look: &Look, urls: &Urls, b: &Backdrop, file: Option<PathBuf>, veil: Option<f32>) -> Painted {
    match file {
        Some(path) => picture(look, urls, &path, veil.or(b.veil), Crop { focus: b.focus, zoom: None }, 0.0),
        None if !b.color.is_empty() => color(look, &b.color, b.color2.as_deref(), b.effect.as_deref()),
        None => color(look, "sombre", None, None),
    }
}

/// Une vignette d'un fond du projet : une diapositive vide, pour la page Identité et l'éditeur.
pub fn thumb(look: &Look, urls: &Urls, b: &Backdrop, file: Option<PathBuf>) -> String {
    let p = project(look, urls, b, file, None);
    let html = p.html.replace(r#"<i class="band"></i>"#, "");
    format!(
        r#"<section class="cs r-4-5{}" style="--h:1350px;--bg:{};--fg:{};--hi:{};--sh:{}">{html}<p class="b b-title thumb-aa">Aa</p></section>"#,
        if p.image { " full" } else { "" },
        p.bg,
        p.fg,
        p.hi,
        p.shadow
    )
}

/// Les images des fonds du projet et des photos de fond d'une maquette : l'aperçu doit pouvoir les lire.
pub fn files(look: &Look, d: &Design, image: &dyn Fn(&str) -> Option<PathBuf>) -> Vec<PathBuf> {
    let own = look.backdrops.iter().filter_map(|b| b.image.as_deref());
    let photos = d.slides.iter().filter_map(|s| s.background.as_deref()?.strip_prefix("photo:"));
    own.chain(photos).filter_map(image).collect()
}

/// Le fond d'une diapositive. L'image de la diapositive en plein cadre d'abord (mises en page `plein-cadre` et
/// `photo`, fond « image », couverture illustrée) ; sinon le fond choisi : une couleur (avec son effet), un fond
/// du projet (`fond:<id>`), une photo (`photo:<visuel>`) ; sinon le fond par défaut du projet, puis celui de la mise en page.
pub fn paint(ctx: &Ctx, s: &SlideDesign, layout: &str, full: bool, own: Option<&Path>) -> Painted {
    let look = ctx.look;
    let crop = Crop::of(s);
    if let Some(p) = own {
        if s.veil.is_some() {
            return picture(look, &ctx.urls, p, s.veil, crop, 0.0);
        }
        // Comme avant les voiles réglables : texte blanc, voile en dégradé sous le texte (aucun sur une photo seule).
        let (veil, kind) = match layout {
            "photo" => ("", Veil::None),
            "plein-cadre" | "couverture" => (r#"<i class="veil"></i>"#, Veil::Rise),
            _ => (r#"<i class="veil even"></i>"#, Veil::Even { light: false, alpha: 0.55 }),
        };
        let hi = best(&look.shade, &[&look.vive, &look.accent]).to_string();
        let html = format!(r#"<img class="bgimg" src="{}" alt="" style="{}">{veil}"#, esc(&ctx.urls.of(p)), crop.css());
        let base = Base::Picture { path: p.to_path_buf(), crop, veil: kind };
        return Painted { html, base, bg: look.shade.clone(), fg: "#ffffff".into(), hi, image: true, shadow: "rgba(0,0,0,0.55)" };
    }
    let fallback = || color(look, if full { "sombre" } else { super::model::layout(layout).background }, None, s.effect.as_deref());
    let chosen = s.background.clone().filter(|b| b != "image").or_else(|| (!full).then(|| look.default_backdrop.as_ref().map(|id| format!("fond:{id}"))).flatten());
    let Some(chosen) = chosen else {
        return fallback();
    };
    if let Some(id) = chosen.strip_prefix("fond:") {
        return match look.backdrop(id) {
            Some(b) => project(look, &ctx.urls, b, b.image.as_deref().and_then(|r| (ctx.image)(r)), s.veil),
            None => fallback(),
        };
    }
    if let Some(r) = chosen.strip_prefix("photo:") {
        return match (ctx.image)(r) {
            // Le cadrage d'une mise en page fixe est celui de son image ; celui d'une diapositive libre, de sa photo de fond.
            Some(p) => picture(look, &ctx.urls, &p, s.veil, if s.elements.is_some() { crop } else { Crop::default() }, PHOTO_VEIL),
            None => fallback(),
        };
    }
    color(look, &chosen, None, s.effect.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look() -> Look {
        Look {
            ink: "#2b1745".into(),
            paper: "#f8ebc8".into(),
            vive: "#e3a83a".into(),
            accent: "#b3122e".into(),
            shade: "#2b1745".into(),
            title_font: None,
            text_font: None,
            handle: "@roi".into(),
            swipe: "Glisse",
            logo: None,
            corner: None,
            title_scale: 1.0,
            text_scale: 1.0,
            backdrops: Vec::new(),
            default_backdrop: None,
        }
    }

    #[test]
    fn project_backdrops_are_cleaned() {
        let list = vec![
            Backdrop { name: "Aquarelle bleue".into(), image: Some("@medias/fond.png".into()), veil: Some(3.0), ..Default::default() },
            Backdrop { id: "aquarelle-bleue".into(), color: "Vive".into(), effect: Some("degrade".into()), color2: Some("rouge".into()), ..Default::default() },
            Backdrop { name: "Rien".into(), color: "rouge".into(), image: Some("../secret.png".into()), ..Default::default() },
            Backdrop { color: "#ABC".into(), effect: Some("paillettes".into()), ..Default::default() },
        ];
        let got = normalize_all(&list);
        assert_eq!(got.iter().map(|b| (b.id.as_str(), b.name.as_str())).collect::<Vec<_>>(), [("aquarelle-bleue", "Aquarelle bleue"), ("aquarelle-bleue-2", "Fond 2"), ("fond-3", "Fond 3")]);
        assert_eq!((got[0].veil, got[1].color.as_str(), got[1].color2.as_deref(), got[2].effect.as_deref()), (Some(VEIL_MAX), "vive", None, None));
        assert_eq!(slug("  Fond d'été — Noël !"), "fond-d-ete-noel");
    }

    #[test]
    fn text_stays_readable_on_effects() {
        let l = look();
        let p = color(&l, "clair", None, Some("degrade"));
        assert!(p.html.contains("linear-gradient(155deg,#f8ebc8 0%,") && !p.html.contains("band"));
        assert!(contrast(&p.fg, "#f8ebc8") >= READABLE);
        // Uni : la bande du haut reste, comme avant.
        assert!(color(&l, "sombre", None, None).html.contains(r#"class="band""#));
        for e in EFFECTS.iter().map(|(id, _)| *id) {
            let p = color(&l, "accent", Some("#000000"), Some(e));
            assert!(p.html.contains(r#"class="bk"#), "{e}");
        }
        assert!(color(&l, "vive", None, Some("grain")).html.contains("feTurbulence"));
    }

    #[test]
    fn veils_follow_the_picture() {
        let tmp = std::env::temp_dir().join(format!("cs-backdrop-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let light = tmp.join("clair.png");
        image::RgbImage::from_pixel(8, 8, image::Rgb([245, 240, 230])).save(&light).unwrap();
        let mid = tmp.join("moyen.png");
        image::RgbImage::from_pixel(8, 8, image::Rgb([120, 130, 140])).save(&mid).unwrap();
        let l = look();
        assert_eq!(average(&light).as_deref(), Some("#f5f0e6"));
        // Un fond clair déjà composé : le texte prend l'encre, sans voile.
        let p = picture(&l, &Urls::File, &light, None, Crop::default(), 0.0);
        assert_eq!((p.fg.as_str(), p.html.contains("veil")), ("#2b1745", false));
        // La même en photo de diapositive : un voile tout de même.
        assert!(picture(&l, &Urls::File, &light, None, Crop::default(), PHOTO_VEIL).html.contains("rgba(255,255,255,0.30)"));
        // Une photo moyenne : le voile le plus léger qui suffit.
        let p = picture(&l, &Urls::File, &mid, None, Crop::default(), 0.0);
        assert!(p.html.contains("veil") && contrast(&p.fg, &p.bg) >= READABLE, "{} sur {}", p.fg, p.bg);
        // Un voile clair choisi : texte sombre, ombre claire.
        let p = picture(&l, &Urls::File, &mid, Some(-0.7), Crop { focus: Some([20.0, 80.0]), zoom: Some(1.5) }, 0.0);
        assert!(p.html.contains("rgba(255,255,255,0.70)") && p.html.contains("--focus:20% 80%;--zoom:1.5;"));
        assert_eq!((p.fg.as_str(), p.shadow), ("#2b1745", "rgba(255,255,255,0.55)"));
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
