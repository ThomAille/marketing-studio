//! Le HTML d'une diapositive libre : le fond (backdrop.rs), puis chaque élément posé en % de la diapositive,
//! dans l'ordre (le dernier est devant), puis le pied de page. Le même HTML sert à l'aperçu de l'Atelier
//! (qui déplace les éléments à la souris), aux mises en page, à l'identité et aux exports.

use super::anim::{self, Timeline, Track};
use super::backdrop::{self, Painted};
use super::element::{self, Element};
use super::model::{self, Design, SlideDesign};
use super::render::{best, esc, foot, item, rich, Ctx};

const W: f32 = 1080.0;

/// Une couleur d'élément en CSS : un nom de la charte devient sa variable.
fn css_color(c: &str) -> String {
    match c {
        "hi" => "var(--hi)".into(),
        c if c.starts_with('#') => c.to_string(),
        c => format!("var(--c-{c})"),
    }
}

/// Position, taille, rotation, opacité : ce que l'éditeur réécrit pendant qu'on glisse l'élément.
fn place(e: &Element) -> String {
    let mut s = format!("left:{}%;top:{}%;width:{}%;", e.x, e.y, e.w);
    if let Some(h) = e.h {
        s += &format!("height:{h}%;");
    }
    if let Some(r) = e.rot {
        s += &format!("transform:rotate({r}deg);");
    }
    if let Some(o) = e.opacity {
        s += &format!("opacity:{o};");
    }
    s
}

fn text(e: &Element, track: Option<&Track>) -> (String, String) {
    let titled = element::title_font(e);
    let size = e.size.unwrap_or_else(|| element::default_size(e.role.as_deref()));
    let mut s = format!(
        "font-family:var(--f-{f});font-size:calc({size}px * var(--k-{f}, 1));font-weight:{w};line-height:{lh};text-align:{a};",
        f = if titled { "title" } else { "text" },
        w = e.weight.unwrap_or(if titled { 700.0 } else { 500.0 }),
        lh = e.lh.unwrap_or(if titled { 1.05 } else { 1.38 }),
        a = e.align.as_deref().unwrap_or("left"),
    );
    if let Some(c) = &e.color {
        s += &format!("color:{};", css_color(c));
    }
    if let Some(c) = &e.hi {
        s += &format!("--hi:{};", css_color(c));
    }
    if let Some(ls) = e.ls {
        s += &format!("letter-spacing:{ls}em;");
    }
    if e.upper {
        s += "text-transform:uppercase;";
    }
    if e.shadow {
        s += "text-shadow:0 3px 14px rgb(0 0 0 / .35);";
    }
    let bg = e.bg.as_ref().map(|b| {
        let c = css_color(b.color.as_deref().unwrap_or("accent"));
        match b.style.as_str() {
            "pastille" => format!("background:{c};padding:.16em .7em .2em;border-radius:999px;display:inline-block;"),
            "bandeau" => format!("background:{c};padding:.22em .45em;display:block;"),
            _ => format!("background:linear-gradient(transparent 52%,{c} 52%,{c} 90%,transparent 90%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .12em;"),
        }
    });
    let body = if let Some(tr) = track.filter(|t| t.unit.is_some()) {
        anim::text_html(e, tr)
    } else if e.list {
        e.text.lines().map(item).filter(|l| !l.is_empty()).map(|l| format!(r#"<span class="li"><i></i>{}</span>"#, rich(l))).collect()
    } else {
        rich(&e.text)
    };
    let span_style = bg.map(|b| format!(r#" style="{b}""#)).unwrap_or_default();
    (s, format!(r#"<span class="tx{}"{span_style}>{body}</span>"#, if e.list { " is-list" } else { "" }))
}

/// Le cadre d'une image : (style de la boîte, style de l'image).
fn frame(e: &Element) -> (String, String) {
    let px = e.w / 100.0 * W;
    let r = |k: f32| (px * k).round();
    match e.frame.as_deref() {
        Some("polaroid") => (format!("background:#fffdf8;padding:{a}px {a}px {b}px;box-shadow:0 2px 0 rgb(0 0 0 / .04);", a = r(0.045), b = r(0.16)), String::new()),
        Some("arrondi") => (String::new(), format!("border-radius:{}px;", r(0.05))),
        Some("rond") => (String::new(), format!("border-radius:50%;border:{}px solid #fffdf8;", r(0.025))),
        Some("arche") => (String::new(), format!("border-radius:{h}px {h}px {b}px {b}px;", h = r(0.5), b = r(0.04))),
        Some("dechire") => (
            String::new(),
            "clip-path:polygon(0 3%,8% 0,17% 2.5%,26% .5%,36% 3%,47% 0,58% 2.5%,69% .5%,80% 3%,90% 0,100% 2.5%,99% 30%,100% 62%,99% 97%,90% 100%,79% 97.5%,68% 100%,57% 97%,46% 99.5%,35% 97%,24% 100%,13% 97.5%,3% 100%,0 97%,1% 64%,0 33%);".into(),
        ),
        _ => (String::new(), String::new()),
    }
}

/// Ce qu'une image (ou un décor) sans fichier montre dans l'Atelier, pour la choisir ou la faire dessiner.
fn wanted(e: &Element) -> String {
    let said = match (e.kind.as_str(), e.prompt.is_empty(), e.src.as_deref()) {
        (_, _, Some("@logo")) => "Le logo du projet : choisis-le dans Identité".to_string(),
        ("decor", true, _) => "Un décor : Codex le dessine, sans texte".to_string(),
        ("decor", false, _) => format!("Décor à dessiner : {}", e.prompt),
        (_, true, _) => "Choisis une image ou fais-la dessiner".to_string(),
        (_, false, _) => format!("Image à dessiner : {}", e.prompt),
    };
    format!(r#"<div class="wanted"><span>{}</span></div>"#, esc(&said))
}

fn el(ctx: &Ctx, e: &Element, timeline: Option<&Timeline>) -> String {
    let mut style = place(e);
    let track = timeline.and_then(|t| t.track(&e.id));
    let (moving, delay) = track.map(anim::attrs).unwrap_or_default();
    style += &delay;
    let state = format!("{}{}{moving}", if e.hidden { " is-hidden" } else { "" }, if e.locked { " is-locked" } else { "" });
    if e.shadow && e.kind != "text" {
        style += "filter:drop-shadow(0 14px 22px rgb(40 24 10 / .28));";
    }
    let inner = match e.kind.as_str() {
        "text" => {
            let (s, inner) = text(e, track);
            style += &s;
            inner
        }
        "image" | "decor" => match e.src.as_deref().and_then(|r| (ctx.image)(r)) {
            Some(p) => {
                let url = esc(&ctx.urls.of(&p));
                if e.kind == "decor" {
                    format!(r#"<img src="{url}" alt="">"#)
                } else {
                    let (boxed, img) = frame(e);
                    let [fx, fy] = e.focus.unwrap_or([50.0, 50.0]);
                    let veil = e
                        .veil
                        .map(|v| format!(r#"<span class="imveil" style="background:linear-gradient(to top,color-mix(in srgb,var(--c-sombre) {}%,transparent) 0%,transparent 75%)"></span>"#, (v * 100.0).round()))
                        .unwrap_or_default();
                    let (alt, fit) = (esc(&e.prompt), e.fit.as_deref().unwrap_or("cover"));
                    // Recadrée, l'image grandit autour du point gardé, dans une boîte qui prend la forme du cadre.
                    let pic = match e.zoom {
                        Some(z) => format!(r#"<span class="zm" style="{img}"><img src="{url}" alt="{alt}" style="object-fit:{fit};object-position:{fx}% {fy}%;transform:scale({z});transform-origin:{fx}% {fy}%"></span>"#),
                        None => format!(r#"<img src="{url}" alt="{alt}" style="{img}object-fit:{fit};object-position:{fx}% {fy}%">"#),
                    };
                    format!(r#"<div class="im" style="{boxed}">{pic}{veil}</div>"#)
                }
            }
            None if ctx.app => wanted(e),
            None => return String::new(),
        },
        _ => {
            let s = element::shape(e.shape.as_deref().unwrap_or(""));
            if let Some(c) = &e.color {
                style += &format!("color:{};", css_color(c));
            }
            format!(r#"<svg viewBox="0 0 100 100" preserveAspectRatio="{}">{}</svg>"#, if s.stretch { "none" } else { "xMidYMid meet" }, s.svg)
        }
    };
    format!(r#"<div class="el el-{kind}{state}" data-el="{id}" style="{style}">{inner}</div>"#, kind = e.kind, id = esc(&e.id))
}

/// Une image qui couvre toute la diapositive : le pied de page passe en blanc, avec une ombre.
fn full_bleed(list: &[Element]) -> bool {
    list.iter().any(|e| e.kind == "image" && !e.hidden && e.src.is_some() && e.x <= 0.5 && e.y <= 0.5 && e.x + e.w >= 99.5 && e.y + e.h.unwrap_or(0.0) >= 99.5)
}

pub fn slide(ctx: &Ctx, d: &Design, i: usize, s: &SlideDesign, list: &[Element]) -> String {
    let (_, h) = model::size(&d.ratio);
    // Sans fond écrit : celui du projet, sinon celui de la mise en page fixe du même nom (couverture sombre, fin vive…).
    let Painted { html: back, bg, mut fg, mut hi, mut shadow, .. } = backdrop::paint(ctx, s, &s.layout, false, None);
    // La bande du haut va avec les mises en page fixes ; une diapositive libre pose ses propres formes.
    let back = back.replace(r#"<i class="band"></i>"#, "");
    let full = full_bleed(list);
    if full {
        // Une photo couvre la diapositive : texte blanc sous son voile, comme une couverture illustrée.
        let l = ctx.look;
        (fg, hi, shadow) = ("#ffffff".into(), best(&l.shade, &[&l.vive, &l.accent]).to_string(), "rgba(0,0,0,0.55)");
    }
    let timeline = anim::timeline(list);
    let mut body: String = list.iter().filter(|e| ctx.app || !e.hidden).map(|e| el(ctx, e, timeline.as_ref())).collect();
    body += &super::story::video_tag(ctx, s);
    if ctx.story && ctx.app {
        if let Some(k) = &s.sticker {
            body += &super::story::html(ctx, k, s.edits.get("sticker"));
        }
        body += r#"<i class="safe top"></i><i class="safe bottom"></i>"#;
    }
    let logo = list.iter().any(|e| e.role.as_deref() == Some("logo") && !e.hidden);
    if let (Some(p), false, false) = (&ctx.look.corner, ctx.story, logo) {
        body += &format!(r#"<img class="corner" src="{}" alt="">"#, esc(&ctx.urls.of(p)));
    }
    let footer = if ctx.story || s.foot == Some(false) { String::new() } else { foot(ctx, d.slides.len(), i) };
    format!(
        r#"<section class="cs free r-{ratio}{full}{story}" data-i="{i}" style="--h:{h}px;--bg:{bg};--fg:{fg};--hi:{hi};--sh:{shadow}">{back}{body}{footer}</section>"#,
        ratio = d.ratio.replace(':', "-"),
        full = if full { " full" } else { "" },
        story = if ctx.story { " story" } else { "" },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::carousel::render::{Look, Urls};
    use std::path::PathBuf;

    fn look() -> Look {
        Look {
            ink: "#376b58".into(),
            paper: "#e8f9f7".into(),
            vive: "#d0643c".into(),
            accent: "#ffc577".into(),
            shade: "#1f3d34".into(),
            title_font: None,
            text_font: None,
            handle: "@histoire".into(),
            swipe: "Glisse",
            logo: None,
            corner: Some("/img/logo.png".into()),
            title_scale: 1.0,
            text_scale: 1.0,
            backdrops: Vec::new(),
            default_backdrop: None,
        }
    }

    #[test]
    fn free_slides_render_their_elements() {
        let l = look();
        let image = |r: &str| (r == "sapin").then(|| PathBuf::from("/img/sapin.png"));
        let mut d: Design = serde_json::from_str(
            r##"{"ratio":"4:5","slides":[
              {"layout":"carnet-couv","background":"vive","elements":[
                {"type":"image","role":"image","src":"sapin","frame":"polaroid","x":14,"y":14,"w":44,"h":50,"rot":-5,"shadow":true},
                {"type":"shape","shape":"etoile","color":"accent","x":7,"y":6.5,"w":8,"h":6.4},
                {"type":"text","role":"kicker","text":"Nouveauté","size":28,"weight":700,"upper":true,"color":"blanc","bg":{"style":"pastille","color":"vive"},"x":55,"y":14,"w":40},
                {"type":"text","role":"title","text":"Le cadeau **sous le sapin**","font":"titre","size":124,"hi":"vive","x":7,"y":68,"w":86,"align":"center"},
                {"type":"decor","prompt":"un brin de houx","x":60,"y":46,"w":30,"h":13},
                {"type":"text","role":"text","text":"- un\n- deux","list":true,"hidden":true,"x":8,"y":80,"w":84}
              ]},
              {"layout":"fin","foot":false,"elements":[{"type":"image","role":"logo","src":"@logo","x":25,"y":20,"w":50,"h":12}]}
            ]}"##,
        )
        .unwrap();
        model::normalize(&mut d);
        let ctx = Ctx { look: &l, urls: Urls::File, image: &image, app: false, story: false };
        let html = super::super::render::slide(&ctx, &d, 0);
        assert!(html.starts_with(r#"<section class="cs free r-4-5" data-i="0""#), "{html}");
        assert!(!html.contains(r#"class="band""#));
        assert!(html.contains(r#"<div class="el el-image" data-el="e1" style="left:14%;top:14%;width:44%;height:50%;transform:rotate(-5deg);filter:drop-shadow("#));
        assert!(html.contains("padding:21px 21px 76px") && html.contains(r#"src="file:///img/sapin.png""#));
        assert!(html.contains(r#"style="left:7%;top:6.5%;width:8%;height:6.4%;color:var(--c-accent);"><svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">"#));
        assert!(html.contains("font-size:calc(28px * var(--k-text, 1));font-weight:700;") && html.contains("text-transform:uppercase;"));
        assert!(html.contains(r#"<span class="tx" style="background:var(--c-vive);padding:.16em .7em .2em;border-radius:999px;display:inline-block;">Nouveauté</span>"#));
        assert!(html.contains("font-family:var(--f-title);font-size:calc(124px * var(--k-title, 1))") && html.contains("--hi:var(--c-vive);") && html.contains("Le cadeau <mark>sous le sapin</mark>"));
        assert!(!html.contains("el-decor"), "un décor pas encore dessiné n'est pas exporté");
        assert!(!html.contains("un</span>"), "un élément caché n'est pas exporté");
        assert!(html.contains(r#"<span class="swipe">Glisse →</span>"#) && html.contains(r#"<img class="corner""#));
        let app = Ctx { look: &l, urls: Urls::File, image: &image, app: true, story: false };
        let shown = super::super::render::slide(&app, &d, 0);
        assert!(shown.contains("Décor à dessiner : un brin de houx") && shown.contains("el-text is-hidden"));
        assert!(shown.contains(r#"<span class="tx is-list"><span class="li"><i></i>un</span><span class="li"><i></i>deux</span></span>"#));
        let end = super::super::render::slide(&app, &d, 1);
        assert!(!end.contains("<footer") && !end.contains("corner"), "sans pied de page, et le logo n'est pas en double");
        assert!(end.contains("Le logo du projet"));
    }
}
