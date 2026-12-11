//! Le HTML des diapositives : le même pour l'aperçu de l'Atelier (que l'utilisateur retouche à la
//! souris) et pour les exports (PDF, PNG). Couleurs et polices viennent de l'identité visuelle.

use std::path::{Path, PathBuf};

use super::super::config::{self, Game};
use super::super::workspace::Workspace;
use super::backdrop::{self, Backdrop};
use super::model::{self, BlockEdit, Design};

const CSS: &str = include_str!("slide.css");

/// Comment la page désigne un fichier : file:// pour l'export, le protocole de l'app pour l'aperçu.
pub enum Urls<'a> {
    File,
    /// Préfixe du protocole des fichiers de l'app (`convertFileSrc('')`, « asset://localhost/ »).
    Asset(&'a str),
}

impl Urls<'_> {
    pub fn of(&self, path: &Path) -> String {
        match self {
            Urls::File => file_url(path),
            Urls::Asset(base) => format!("{base}{}", encode(&path.to_string_lossy(), false)),
        }
    }
}

fn encode(s: &str, keep_slash: bool) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            b'/' if keep_slash => "/".into(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// Adresse file:// d'un fichier local (espaces et caractères spéciaux encodés).
pub fn file_url(path: &Path) -> String {
    format!("file://{}", encode(&path.to_string_lossy(), true))
}

pub fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Texte d'un bloc : `**mot**` en couleur de mise en avant, retours à la ligne gardés.
fn rich(s: &str) -> String {
    esc(s.trim())
        .split("**")
        .enumerate()
        .map(|(i, part)| if i % 2 == 1 { format!("<mark>{part}</mark>") } else { part.to_string() })
        .collect::<String>()
        .replace('\n', "<br>")
}

/// Une ligne de liste sans sa puce ni son numéro (« - », « • », « 2. », « 3) »).
fn item(line: &str) -> &str {
    let l = line.trim().trim_start_matches(['-', '•', '*', '–']).trim_start();
    let digits = l.chars().take_while(char::is_ascii_digit).count();
    match l[digits..].chars().next() {
        Some('.' | ')') if digits > 0 => l[digits + 1..].trim_start(),
        _ => l,
    }
}

// ------------------------------------------------------------------ couleurs

fn rgb(hex: &str) -> Option<[f32; 3]> {
    let h = hex.trim().strip_prefix('#')?;
    let full: String = match h.len() {
        3 => h.chars().flat_map(|c| [c, c]).collect(),
        6 => h.to_string(),
        _ => return None,
    };
    let v = |i: usize| u8::from_str_radix(&full[i..i + 2], 16).ok().map(|x| x as f32 / 255.0);
    Some([v(0)?, v(2)?, v(4)?])
}

fn luminance(hex: &str) -> f32 {
    let lin = |c: f32| if c <= 0.03928 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) };
    rgb(hex).map(|[r, g, b]| 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)).unwrap_or(0.0)
}

pub fn contrast(a: &str, b: &str) -> f32 {
    let (x, y) = (luminance(a), luminance(b));
    (x.max(y) + 0.05) / (x.min(y) + 0.05)
}

pub(super) fn best<'a>(bg: &str, options: &[&'a str]) -> &'a str {
    options.iter().copied().max_by(|a, b| contrast(a, bg).total_cmp(&contrast(b, bg))).unwrap_or("#ffffff")
}

// ------------------------------------------------------------------ le projet

/// Ce qu'une diapositive prend du projet.
#[derive(Debug, Clone)]
pub struct Look {
    pub ink: String,
    pub paper: String,
    pub vive: String,
    pub accent: String,
    pub shade: String,
    pub title_font: Option<PathBuf>,
    pub text_font: Option<PathBuf>,
    /// Le compte en bas de chaque diapositive (« @quiatueleroi »), sinon le nom du projet.
    pub handle: String,
    /// « Glisse », dans la langue du projet.
    pub swipe: &'static str,
    /// Logo de la dernière diapositive, et logo du coin de chaque diapositive, selon la charte.
    pub logo: Option<PathBuf>,
    pub corner: Option<PathBuf>,
    /// Taille des titres et des textes, en proportion de celle des mises en page (1 : telle quelle).
    pub title_scale: f32,
    pub text_scale: f32,
    /// Les fonds du projet (photos, fonds composés, couleurs avec effet), et celui des diapositives qui n'en choisissent pas.
    pub backdrops: Vec<Backdrop>,
    pub default_backdrop: Option<String>,
}

/// Taille des titres ou des textes, en proportion : de 0,6 à 1,6 ; 1 sans réglage.
pub fn scale(v: Option<f32>) -> f32 {
    v.filter(|x| x.is_finite()).map(|x| (x.clamp(0.6, 1.6) * 100.0).round() / 100.0).unwrap_or(1.0)
}

impl Look {
    /// Un fond du projet par son id.
    pub fn backdrop(&self, id: &str) -> Option<&Backdrop> {
        self.backdrops.iter().find(|b| b.id == id)
    }

    /// (fond, texte, mise en avant) d'un fond nommé ou #rrggbb.
    pub fn colors(&self, background: &str) -> (String, String, String) {
        let bg = match background {
            "clair" => self.paper.clone(),
            "vive" => self.vive.clone(),
            "accent" => self.accent.clone(),
            b if b.starts_with('#') => b.to_string(),
            _ => self.shade.clone(),
        };
        let mut fg = best(&bg, &[&self.ink, &self.paper]).to_string();
        if contrast(&fg, &bg) < 4.5 {
            fg = best(&bg, &["#ffffff", "#000000"]).to_string();
        }
        let hi = best(&bg, &[&self.accent, &self.vive]);
        let hi = if contrast(hi, &bg) >= 2.2 { hi.to_string() } else { fg.clone() };
        (bg, fg, hi)
    }
}

fn swipe(lang: &str) -> &'static str {
    match lang.split(['-', '_']).next().unwrap_or("") {
        "fr" => "Glisse",
        "es" => "Desliza",
        "de" => "Wischen",
        "it" => "Scorri",
        "pt" => "Deslize",
        _ => "Swipe",
    }
}

/// Le compte du projet sur ce réseau, en « @nom » ; sinon le nom du projet.
pub fn handle(game: &Game, channel: &str) -> String {
    let profile = game.socials.iter().find(|s| s.platform == channel).map(|s| s.profile.trim()).filter(|p| !p.is_empty());
    let Some(p) = profile else {
        return game.name.clone();
    };
    let name = if p.starts_with("http") { p.trim_end_matches('/').rsplit('/').next().unwrap_or(p) } else { p };
    let name = name.trim_start_matches('@');
    if name.is_empty() || channel == "linkedin" {
        game.name.clone()
    } else {
        format!("@{name}")
    }
}

/// Fichier d'une image de diapositive : un visuel de la médiathèque (son id) ou `@generated/…`, `@medias/…`.
pub fn image_file(ws: &Workspace, game: &Game, reference: &str) -> Option<PathBuf> {
    let r = reference.trim();
    if r.contains("..") {
        return None;
    }
    let file = match game.images.get(r) {
        Some(def) if def.video.is_some() => return None,
        Some(def) => def.file.replace("{lang}", &game.language),
        None if r.starts_with(config::GENERATED) || r.starts_with(config::IMPORTED) => r.to_string(),
        None => return None,
    };
    existing(&config::image_path(ws, game, &file))
}

/// Le fichier, s'il existe, par son chemin simplifié : le protocole des fichiers de l'app refuse les « .. »
/// (les visuels d'un projet rangé à côté de l'app sont souvent en `tool-marketing/../projet/…`).
fn existing(path: &Path) -> Option<PathBuf> {
    path.canonicalize().ok().filter(|p| p.is_file())
}

/// Le fichier d'une police, désignée comme `assets.fonts` (voir `config::font_path`), s'il existe.
pub fn font_file(ws: &Workspace, game: &Game, source: &str) -> Option<PathBuf> {
    existing(&config::font_path(ws, game, source))
}

pub fn look(ws: &Workspace, game: &Game, channel: &str) -> Look {
    let b = &game.brand;
    let font = |published: &str| font_file(ws, game, &game.assets.fonts.get(published).cloned().unwrap_or_else(|| published.to_string()));
    let logo = game.end_card.icon.as_deref().and_then(|r| image_file(ws, game, r));
    let signature = b.handle.as_deref().map(str::trim).filter(|h| !h.is_empty());
    Look {
        ink: b.ink.clone(),
        paper: b.parchment.clone(),
        vive: b.gold.clone(),
        accent: b.accent.clone(),
        shade: b.shade.clone().unwrap_or_else(|| b.ink.clone()),
        title_font: font(&b.title_font),
        text_font: font(&b.font),
        handle: signature.map(String::from).unwrap_or_else(|| handle(game, channel)),
        swipe: swipe(&game.language),
        corner: logo.clone().filter(|_| b.logo_on("coin")),
        logo: logo.filter(|_| b.logo_on("fin")),
        title_scale: scale(b.title_scale),
        text_scale: scale(b.text_scale),
        backdrops: b.backgrounds.clone(),
        default_backdrop: b.background.clone().filter(|id| b.backgrounds.iter().any(|x| &x.id == id)),
    }
}

/// La feuille de style des diapositives, avec les polices et les couleurs du projet.
pub fn css(look: &Look, urls: &Urls) -> String {
    let face = |family: &str, path: &Option<PathBuf>| {
        path.as_ref()
            .map(|p| format!("@font-face {{ font-family: \"{family}\"; src: url(\"{}\"); font-weight: 100 900; font-display: block; }}\n", urls.of(p)))
            .unwrap_or_default()
    };
    format!(
        "{title}{text}.cs {{ --c-encre: {ink}; --c-papier: {paper}; --c-vive: {vive}; --c-accent: {accent}; --c-blanc: #ffffff;\n  \
--f-title: \"CsTitle\", \"CsText\", Geist, -apple-system, sans-serif; --f-text: \"CsText\", Geist, -apple-system, sans-serif; \
--k-title: {kt}; --k-text: {kx}; }}\n{CSS}",
        title = face("CsTitle", &look.title_font),
        text = face("CsText", &look.text_font),
        ink = look.ink,
        paper = look.paper,
        vive = look.vive,
        accent = look.accent,
        kt = look.title_scale,
        kx = look.text_scale,
    )
}

// ------------------------------------------------------------------ une diapositive

pub struct Ctx<'a> {
    pub look: &'a Look,
    pub urls: Urls<'a>,
    /// Fichier d'une image désignée par la maquette.
    pub image: &'a dyn Fn(&str) -> Option<PathBuf>,
    /// Dans l'Atelier : une image qui manque se montre en pointillés, pour la choisir ou la faire dessiner.
    pub app: bool,
    /// Un écran de story : ni compte en bas, ni numéro ; dans l'Atelier, son sticker et les zones qu'Instagram couvre.
    pub story: bool,
}

/// Style d'un bloc retouché : position, taille, alignement, couleur.
fn edit_style(e: Option<&BlockEdit>, image: bool) -> (bool, String) {
    let Some(e) = e else {
        return (false, String::new());
    };
    let mut css = String::new();
    let placed = e.placed();
    if placed {
        css += &format!("left:{}%;top:{}%;", e.x.unwrap_or(0.0), e.y.unwrap_or(0.0));
        if let Some(w) = e.w {
            css += &format!("width:{w}%;");
        }
    }
    if let (true, Some(h)) = (image, e.h) {
        css += &format!("height:{h}%;");
    }
    if let Some(s) = e.size {
        css += &format!("font-size:{s}px;");
    }
    if let Some(a) = &e.align {
        css += &format!("text-align:{a};");
    }
    if let Some(c) = &e.color {
        css += &if c.starts_with('#') { format!("color:{c};") } else { format!("color:var(--c-{c});") };
    }
    (placed, css)
}

fn block(name: &str, tag: &str, class: &str, inner: &str, e: Option<&BlockEdit>, extra_style: &str) -> String {
    let (placed, style) = edit_style(e, name == "image");
    let style = format!("{extra_style}{style}");
    format!(
        r#"<{tag} class="b b-{name}{class}{placed}" data-b="{name}"{style}>{inner}</{tag}>"#,
        placed = if placed { " placed" } else { "" },
        style = if style.is_empty() { String::new() } else { format!(r#" style="{style}""#) },
    )
}

pub fn slide(ctx: &Ctx, d: &Design, i: usize) -> String {
    let Some(s) = d.slides.get(i) else {
        return String::new();
    };
    let lay = model::layout(&s.layout);
    let (_, h) = model::size(&d.ratio);
    let picture = s.image.as_deref().and_then(|r| (ctx.image)(r));
    let named = s.background.as_deref();
    // L'image passe en fond : plein cadre, fond « image », ou couverture illustrée sans fond choisi.
    let full = matches!(lay.id, "plein-cadre" | "photo") || named == Some("image") || (lay.id == "couverture" && named.is_none() && picture.is_some());
    let backdrop = if full { picture.clone() } else { None };
    let painted = backdrop::paint(ctx, s, lay.id, full, backdrop.as_deref());
    let focus = s.focus.map(|[x, y]| format!("--focus:{x}% {y}%;")).unwrap_or_default();
    let fit = s.fit.as_deref().map(|f| format!("--fit:{f};")).unwrap_or_default();
    let edit = |b: &str| s.edits.get(b);
    let app = ctx.app;
    let mut blocks = String::new();
    for &b in lay.blocks {
        blocks += &match b {
            "kicker" if !s.kicker.trim().is_empty() => block(b, "p", "", &rich(&s.kicker), edit(b), ""),
            "title" if !s.title.trim().is_empty() => block(b, "h2", "", &rich(&s.title), edit(b), ""),
            "number" if !s.number.trim().is_empty() => block(b, "p", "", &esc(s.number.trim()), edit(b), ""),
            "text" if lay.id == "liste" && !s.text.trim().is_empty() => {
                let items: String = s.text.lines().map(item).filter(|l| !l.is_empty()).map(|l| format!("<li>{}</li>", rich(l))).collect();
                block(b, "ol", " b-list", &items, edit(b), "")
            }
            "text" if !s.text.trim().is_empty() => block(b, "div", "", &rich(&s.text), edit(b), ""),
            "image" if lay.id == "photo" && picture.is_none() && app => {
                let said = if s.image_prompt.is_empty() { "Choisis la photo ou fais-la dessiner".to_string() } else { format!("Image à dessiner : {}", s.image_prompt) };
                block(b, "figure", " wanted", &esc(&said), edit(b), "")
            }
            "image" if !full => {
                let logo = if lay.id == "fin" { ctx.look.logo.clone() } else { None };
                match picture.clone().or(logo) {
                    Some(p) => block(
                        b,
                        "figure",
                        "",
                        &format!(r#"<img src="{}" alt="{}">"#, esc(&ctx.urls.of(&p)), esc(&s.image_prompt)),
                        edit(b),
                        &format!("{fit}{focus}"),
                    ),
                    None if app && (!s.image_prompt.is_empty() || lay.id == "image-haut") => {
                        let said = if s.image_prompt.is_empty() {
                            "Choisis une image ou fais-la dessiner".to_string()
                        } else {
                            format!("Image à dessiner : {}", s.image_prompt)
                        };
                        block(b, "figure", " wanted", &esc(&said), edit(b), "")
                    }
                    None => String::new(),
                }
            }
            _ => String::new(),
        };
    }
    let total = d.slides.len();
    let right = match (total, i) {
        (1, _) => String::new(),
        (_, 0) => format!(r#"<span class="swipe">{} →</span>"#, ctx.look.swipe),
        _ => format!("{} / {total}", i + 1),
    };
    let foot = if ctx.story { String::new() } else { format!(r#"<footer class="foot"><span>{}</span><span>{right}</span></footer>"#, esc(&ctx.look.handle)) };
    if ctx.story && app {
        if let Some(k) = &s.sticker {
            blocks += &super::story::html(k, edit("sticker"));
        }
        blocks += r#"<i class="safe top"></i><i class="safe bottom"></i>"#;
    }
    if let (Some(p), false, false) = (&ctx.look.corner, ctx.story, lay.id == "fin") {
        blocks += &format!(r#"<img class="corner" src="{}" alt="">"#, esc(&ctx.urls.of(p)));
    }
    let backdrop::Painted { html: back, bg, fg, hi, image: full, shadow } = painted;
    format!(
        r#"<section class="cs l-{layout} r-{ratio}{full}" data-i="{i}" style="--h:{h}px;--bg:{bg};--fg:{fg};--hi:{hi};--sh:{shadow}">{back}{blocks}{foot}</section>"#,
        layout = lay.id,
        ratio = d.ratio.replace(':', "-"),
        full = format!("{}{}", if full { " full" } else { "" }, if ctx.story { " story" } else { "" }),
    )
}

/// Toutes les diapositives, une page par diapositive (impression en PDF).
pub fn page(ctx: &Ctx, d: &Design, only: Option<usize>, head_css: &str) -> String {
    let (w, h) = model::size(&d.ratio);
    let sections: String = (0..d.slides.len()).filter(|i| only.is_none_or(|o| o == *i)).map(|i| slide(ctx, d, i)).collect();
    format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><style>\n@page {{ size: {w}px {h}px; margin: 0; }}\nhtml, body {{ margin: 0; background: #ffffff; }}\n.cs {{ break-after: page; }}\n{head_css}\n{css}</style></head><body>{sections}</body></html>",
        css = css(ctx.look, &ctx.urls),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::carousel::model::SlideDesign;

    fn look() -> Look {
        Look {
            ink: "#2b1745".into(),
            paper: "#f8ebc8".into(),
            vive: "#e3a83a".into(),
            accent: "#b3122e".into(),
            shade: "#2b1745".into(),
            title_font: Some("/fonts/Titre Royal.ttf".into()),
            text_font: None,
            handle: "@roi".into(),
            swipe: "Glisse",
            logo: Some("/img/logo.png".into()),
            corner: None,
            title_scale: 1.0,
            text_scale: 1.0,
            backdrops: Vec::new(),
            default_backdrop: None,
        }
    }

    #[test]
    fn colours_stay_readable() {
        let l = look();
        assert_eq!(l.colors("clair"), ("#f8ebc8".into(), "#2b1745".into(), "#b3122e".into()));
        assert_eq!(l.colors("sombre"), ("#2b1745".into(), "#f8ebc8".into(), "#e3a83a".into()));
        // Sur l'or, le rouge reste lisible en grand ; sur une couleur trop proche, la mise en avant prend celle du texte.
        let (_, fg, hi) = l.colors("vive");
        assert_eq!((fg.as_str(), hi.as_str()), ("#2b1745", "#b3122e"));
        let teal = Look { accent: "#3fb6a8".into(), vive: "#3fb6a8".into(), ..look() };
        let (_, fg, hi) = teal.colors("vive");
        assert_eq!(hi, fg);
        let (_, fg, _) = l.colors("#777777");
        assert!(contrast(&fg, "#777777") >= 4.5);
    }

    #[test]
    fn slides_render_blocks_edits_and_footer() {
        let l = look();
        let image = |r: &str| (r == "trone").then(|| PathBuf::from("/img/trône 1.png"));
        let mut edits = std::collections::BTreeMap::new();
        edits.insert(
            "title".to_string(),
            BlockEdit {
                x: Some(10.0),
                y: Some(20.0),
                w: Some(80.0),
                size: Some(96.0),
                align: Some("center".into()),
                color: Some("vive".into()),
                ..Default::default()
            },
        );
        let d = Design {
            ratio: "4:5".into(),
            slides: vec![
                SlideDesign { layout: "couverture".into(), title: "Qui a **tué** <le> roi ?".into(), image: Some("trone".into()), ..Default::default() },
                SlideDesign { layout: "liste".into(), title: "Récap".into(), text: "- un\n2. deux\n\n3) trois".into(), edits, ..Default::default() },
                SlideDesign { layout: "fin".into(), title: "Abonne-toi".into(), ..Default::default() },
            ],
        };
        let ctx = Ctx { look: &l, urls: Urls::File, image: &image, app: false, story: false };
        let cover = slide(&ctx, &d, 0);
        assert!(cover.contains(r#"class="cs l-couverture r-4-5 full""#) && cover.contains(r#"<img class="bgimg" src="file:///img/tr%C3%B4ne%201.png""#));
        assert!(cover.contains("Qui a <mark>tué</mark> &lt;le&gt; roi ?") && cover.contains(r#"<span class="swipe">Glisse →</span>"#));
        assert!(!cover.contains("data-b=\"kicker\""), "bloc vide absent de l'export");
        let list = slide(&ctx, &d, 1);
        assert!(list.contains("<li>un</li><li>deux</li><li>trois</li>") && list.contains("2 / 3") && list.contains(r#"<i class="band"></i>"#));
        assert!(list
            .contains(r#"class="b b-title placed" data-b="title" style="left:10%;top:20%;width:80%;font-size:96px;text-align:center;color:var(--c-vive);""#));
        assert!(slide(&ctx, &d, 2).contains(r#"<img src="file:///img/logo.png""#), "le logo du projet sur l'appel à l'action");
        let app = Ctx { look: &l, urls: Urls::Asset("asset://localhost/"), image: &image, app: true, story: false };
        assert!(!slide(&app, &d, 0).contains(r#"data-b="kicker""#), "l'aperçu montre ce que l'export montrera");
        let wanted = Design { ratio: "4:5".into(), slides: vec![SlideDesign { layout: "image-haut".into(), title: "Vue".into(), ..Default::default() }] };
        assert!(slide(&app, &wanted, 0).contains("b-image wanted") && !slide(&ctx, &wanted, 0).contains("b-image"));
        assert!(css(&l, &app.urls).contains(r#"src: url("asset://localhost/%2Ffonts%2FTitre%20Royal.ttf")"#));
        let pdf = page(&ctx, &d, None, "");
        assert_eq!(pdf.matches("<section").count(), 3);
        assert!(pdf.contains("@page { size: 1080px 1350px;") && page(&ctx, &d, Some(1), "").matches("<section").count() == 1);
    }

    #[test]
    fn files_are_named_without_parent_dirs() {
        let tmp = std::env::temp_dir().join(format!("cs-existing-{}", std::process::id()));
        std::fs::create_dir_all(tmp.join("app")).unwrap();
        std::fs::create_dir_all(tmp.join("projet")).unwrap();
        std::fs::write(tmp.join("projet/fond.png"), b"x").unwrap();
        let found = existing(&tmp.join("app/../projet/fond.png")).unwrap();
        assert!(!found.components().any(|c| c == std::path::Component::ParentDir), "{}", found.display());
        assert!(found.ends_with("projet/fond.png"));
        assert!(existing(&tmp.join("app/../projet/absente.png")).is_none());
        assert!(existing(&tmp.join("projet")).is_none(), "un dossier n'est pas une image");
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn single_slide_has_no_counter() {
        let l = look();
        let d = Design { ratio: "1:1".into(), slides: vec![SlideDesign { layout: "texte".into(), title: "Seul".into(), ..Default::default() }] };
        let s = slide(&Ctx { look: &l, urls: Urls::File, image: &|_| None, app: false, story: false }, &d, 0);
        assert!(s.contains("r-1-1") && s.contains("<span>@roi</span><span></span>"));
    }
}
