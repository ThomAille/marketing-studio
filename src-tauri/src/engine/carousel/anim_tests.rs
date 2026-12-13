use super::*;
use crate::engine::carousel::model::{self, Design};
use crate::engine::carousel::raster::{Drawn, Raster};
use crate::engine::carousel::render::Look;

fn design(json: &str) -> Design {
    let mut d: Design = serde_json::from_str(json).unwrap();
    model::normalize(&mut d);
    d
}

fn anim_of(d: &Design, k: usize) -> Option<Anim> {
    d.slides[0].elements.as_ref().unwrap()[k].anim.clone()
}

#[test]
fn claude_can_write_animations_loosely() {
    let d = design(
        r##"{"ratio":"4:5","slides":[{"layout":"texte","elements":[
          {"type":"text","text":"Titre","anim":"rise"},
          {"type":"text","text":"Un texte","anim":{"effect":"fade","by":"words"}},
          {"type":"text","text":"Pas une liste","anim":{"effect":"montée","by":"point"}},
          {"type":"text","text":"- un\n- deux","list":true,"animation":{"effet":"glisse","par":"puces"}},
          {"type":"image","src":"photo","anim":"typewriter"},
          {"type":"text","text":"Zoom","anim":{"effect":"zoom","by":"mot"}},
          {"type":"text","text":"Écrit","anim":{"effect":"fondu","by":"lettre"}},
          {"type":"shape","anim":"n'importe quoi"}
        ]}]}"##,
    );
    let a = |effect: &str, by: Option<&str>| Some(Anim { effect: effect.into(), by: by.map(String::from) });
    assert_eq!(anim_of(&d, 0), a("montee", None));
    assert_eq!(anim_of(&d, 1), a("fondu", Some("mot")));
    assert_eq!(anim_of(&d, 2), a("montee", None), "point par point ne va qu'aux listes");
    assert_eq!(anim_of(&d, 3), a("glisse", Some("point")));
    assert_eq!(anim_of(&d, 4), a("fondu", None), "une image ne s'écrit pas");
    assert_eq!(anim_of(&d, 5), a("zoom", None));
    assert_eq!(anim_of(&d, 6), a("machine", None));
    assert_eq!(anim_of(&d, 7), None);
    let json = serde_json::to_string(&d.slides[0].elements.as_ref().unwrap()[1]).unwrap();
    assert!(json.contains(r#""anim":{"effect":"fondu","by":"mot"}"#), "{json}");
}

#[test]
fn elements_follow_each_other_in_reading_order() {
    let d = design(
        r##"{"ratio":"4:5","slides":[{"layout":"texte","elements":[
          {"id":"photo","type":"image","src":"photo","x":10,"y":70,"w":40,"h":20,"anim":"montee"},
          {"id":"liste","type":"text","text":"- un\n- deux\n- trois","list":true,"x":8,"y":40,"w":84,"anim":{"effect":"montee","by":"point"}},
          {"id":"titre","type":"text","text":"Le titre","x":8,"y":10,"w":84,"anim":"fondu"},
          {"id":"fixe","type":"text","text":"Sans animation","x":8,"y":5,"w":84}
        ]}]}"##,
    );
    let tl = timeline(d.slides[0].elements.as_ref().unwrap()).unwrap();
    let ids: Vec<&str> = tl.tracks.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, ["titre", "liste", "photo"]);
    let close = |a: f32, b: f32| (a - b).abs() < 1e-4;
    assert!(close(tl.tracks[0].start, 0.3) && close(tl.tracks[1].start, 0.65));
    assert_eq!((tl.tracks[1].unit, tl.tracks[1].parts), (Some(Unit::Paragraph), 3));
    assert!(close(tl.tracks[1].at(2), 1.35) && close(tl.tracks[2].start, 1.7), "{:?}", tl.tracks);
    assert!(close(tl.total, 4.8) && tl.frames() == 144, "{}", tl.total);
    assert!(timeline(&[]).is_none());
}

#[test]
fn parts_are_counted_like_the_drawing_lays_them_out() {
    let text = |t: &str, list: bool| Element { kind: "text".into(), text: t.into(), list, ..Default::default() };
    assert_eq!(count(&text("Le cadeau **sous le sapin**", false), Unit::Word), 5);
    assert_eq!(count(&text("a\n\nb  c", false), Unit::Word), 3);
    assert_eq!(count(&text("- un deux\n- trois", true), Unit::Word), 3, "sans les tirets");
    assert_eq!(count(&text("e\u{301}t\u{e9}", false), Unit::Letter), 3, "un accent combinant reste sur sa lettre");
    assert_eq!(count(&text("👩\u{200d}💻 ok", false), Unit::Letter), 3, "un emoji composé compte pour un");
    assert_eq!(count(&text("10\u{a0}%", false), Unit::Word), 1, "l'espace insécable ne coupe pas le mot");
}

#[test]
fn the_ease_matches_the_css_curve() {
    assert!(ease(0.0).abs() < 1e-4 && (ease(1.0) - 1.0).abs() < 1e-4);
    let mut last = 0.0;
    for k in 1..=20 {
        let v = ease(k as f32 / 20.0);
        assert!(v >= last, "croissante");
        last = v;
    }
    // cubic-bezier(.22,.61,.36,1) à mi-course : x(0,662) = 0,5 et y(0,662) = 0,873.
    assert!((ease(0.5) - 0.873).abs() < 0.005, "{}", ease(0.5));
}

#[test]
fn the_preview_carries_each_part_delay() {
    let tr = |unit, parts| Track { id: "e1".into(), effect: "montee".into(), unit: Some(unit), parts, start: 0.3, step: 0.1, dur: 0.45 };
    let e = Element { kind: "text".into(), text: "Le **beau** sapin".into(), ..Default::default() };
    let html = text_html(&e, &tr(Unit::Word, 3));
    assert_eq!(
        html,
        r#"<span class="ap w" style="--a-at:0.3s">Le</span> <span class="ap w" style="--a-at:0.4s"><mark>beau</mark></span> <span class="ap w" style="--a-at:0.5s">sapin</span>"#
    );
    let list = Element { kind: "text".into(), text: "- un\n- deux".into(), list: true, ..Default::default() };
    let html = text_html(&list, &tr(Unit::Paragraph, 2));
    assert_eq!(html, r#"<span class="li ap" style="--a-at:0.3s"><i></i>un</span><span class="li ap" style="--a-at:0.4s"><i></i>deux</span>"#);
    let html = text_html(&list, &tr(Unit::Word, 2));
    assert!(html.starts_with(r#"<span class="li"><i class="ap w" style="--a-at:0.3s"></i><span class="ap w" style="--a-at:0.3s">un</span></span>"#), "{html}");
    let typed = text_html(&Element { kind: "text".into(), text: "ab c".into(), ..Default::default() }, &tr(Unit::Letter, 3));
    assert_eq!(typed.matches(r#"class="ap l""#).count(), 3);
    let (class, style) = attrs(&Track { unit: None, ..tr(Unit::Word, 1) });
    assert_eq!((class.as_str(), style.as_str()), (" a-montee anim", "--a-at:0.3s;"));
}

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
        corner: None,
        title_scale: 1.0,
        text_scale: 1.0,
        backdrops: Vec::new(),
        default_backdrop: None,
    }
}

#[test]
fn a_moving_slide_is_drawn_at_each_instant() {
    let r = Raster::with(look(), Box::new(|_: &str| None), None, false).unwrap();
    let d = design(
        r##"{"ratio":"4:5","slides":[{"layout":"texte","background":"clair","foot":false,"elements":[
          {"type":"shape","shape":"carte","color":"vive","x":10,"y":10,"w":20,"h":10,"anim":"montee"},
          {"type":"text","role":"title","text":"Un titre qui arrive mot par mot","x":8,"y":40,"w":84,"anim":{"effect":"fondu","by":"mot"}}
        ]}]}"##,
    );
    let tl = timeline(d.slides[0].elements.as_ref().unwrap()).unwrap();
    let px = |t: Option<f32>, x: u32, y: u32| {
        let Drawn::Image(p) = r.draw_at(&d, 0, t.map(|t| (&tl, t))).unwrap() else { panic!("dessinée") };
        let c = p.pixel(x, y).unwrap();
        (c.red(), c.green(), c.blue())
    };
    let paper = (0xe8, 0xf9, 0xf7);
    assert_eq!(px(Some(0.0), 216, 202), paper, "la carte n'est pas encore là");
    assert_eq!(px(Some(tl.total), 216, 202), (0xd0, 0x64, 0x3c), "puis elle est arrivée");
    // À la fin, la diapositive est celle des images fixes.
    let still = |t: Option<f32>| match r.draw_at(&d, 0, t.map(|t| (&tl, t))).unwrap() {
        Drawn::Image(p) => p.data().to_vec(),
        Drawn::Browser(why) => panic!("{why}"),
    };
    let last = still(Some(tl.total));
    assert_eq!(last, still(None), "l'état final");
    let words = tl.tracks[1].clone();
    let mid = still(Some(words.at(2) + 0.01));
    assert_ne!(mid, last, "au milieu, des mots manquent encore");
    assert_ne!(mid, still(Some(words.start - 0.01)), "et d'autres sont déjà là");
}

#[test]
fn an_animation_follows_its_text_into_another_layout() {
    use crate::engine::carousel::layouts;
    let d = design(
        r##"{"ratio":"4:5","slides":[{"layout":"texte","elements":[
          {"type":"text","role":"title","text":"Le titre","x":8,"y":10,"w":84,"anim":"montee"}
        ]}]}"##,
    );
    let t = layouts::base().iter().find(|t| t.elements.iter().any(|e| e.role.as_deref() == Some("title") && e.anim.is_none())).unwrap();
    let (s, _) = layouts::apply(&d.slides[0], t, "@histoire");
    let title = s.elements.unwrap().into_iter().find(|e| e.role.as_deref() == Some("title")).unwrap();
    assert_eq!((title.text.as_str(), title.anim.map(|a| a.effect)), ("Le titre", Some("montee".to_string())));
}
