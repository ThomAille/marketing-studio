//! Le HTML d'une diapositive en mise en page fixe (model::LAYOUTS) : ses blocs dans l'ordre de la mise en page,
//! posés par slide.css, sauf ceux que l'utilisateur a déplacés (`edits`). Les diapositives libres ont free.rs.

use super::backdrop;
use super::model::{self, BlockEdit, Design, SlideDesign};
use super::render::{esc, foot, item, rich, Ctx};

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

pub fn slide(ctx: &Ctx, d: &Design, i: usize, s: &SlideDesign) -> String {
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
    let foot = if ctx.story { String::new() } else { foot(ctx, d.slides.len(), i) };
    blocks += &super::story::video_tag(ctx, s);
    if ctx.story && app {
        if let Some(k) = &s.sticker {
            blocks += &super::story::html(k, edit("sticker"));
        }
        blocks += r#"<i class="safe top"></i><i class="safe bottom"></i>"#;
    }
    if let (Some(p), false, false) = (&ctx.look.corner, ctx.story, lay.id == "fin") {
        blocks += &format!(r#"<img class="corner" src="{}" alt="">"#, esc(&ctx.urls.of(p)));
    }
    let backdrop::Painted { html: back, bg, fg, hi, image: full, shadow, .. } = painted;
    format!(
        r#"<section class="cs l-{layout} r-{ratio}{full}" data-i="{i}" style="--h:{h}px;--bg:{bg};--fg:{fg};--hi:{hi};--sh:{shadow}">{back}{blocks}{foot}</section>"#,
        layout = lay.id,
        ratio = d.ratio.replace(':', "-"),
        full = format!("{}{}", if full { " full" } else { "" }, if ctx.story { " story" } else { "" }),
    )
}

