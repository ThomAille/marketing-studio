//! Le banc d'essai face à Chrome : chaque cas est dessiné par Chrome et en Rust, puis comparé pixel par pixel.
//!
//! - `MARKETING_HOME` : le dossier de travail (lu, jamais écrit) ; `RASTER_OUT` : où poser les images ;
//! - `RASTER_PROJECTS` : les projets et leur réseau, « qui-a-tue-le-roi:instagram,odyssea:instagram » ;
//! - `RASTER_SET` : « base » (mises en page, éléments ; par défaut), « fonds » (chaque effet sur chaque couleur,
//!   dans chaque format, les fonds du projet et les photos voilées) ou « tout » ;
//! - `RASTER_ONLY` : seulement les cas dont le nom contient ce texte.

use super::*;
use crate::engine::carousel::backdrop::{Backdrop, EFFECTS, NAMED};
use crate::engine::carousel::layouts;
use crate::engine::carousel::model::SlideDesign;
use std::time::Instant;

/// La photo des cas avec image ; elle vient de « Qui a tué le Roi ? », prêtée aux autres projets.
const PHOTO: &str = "noel-chateau-28-4x5";
const PHOTO_HOME: &str = "qui-a-tue-le-roi";
const TEXT: &str = "Le **majordome** ment : il dit avoir dormi, mais ses bottes sont encore mouillées — et porte-manteaux renversé.";
const RATIOS: [&str; 3] = ["4:5", "9:16", "1:1"];

/// Un cas : son nom, sa maquette, la diapositive comparée.
type Case = (String, Design, usize);

fn design(ratio: &str, slides: Vec<SlideDesign>) -> Design {
    let mut d = Design { ratio: ratio.into(), slides, model: None };
    model::normalize(&mut d);
    d
}

/// Les mises en page, les cadres, les formes, les textes, une story et le format carré.
fn base(handle: &str) -> Vec<Case> {
    let photo = Some(PHOTO.to_string());
    let fixed = |s: SlideDesign| layouts::from_fixed(&s, handle);
    let next = || fixed(SlideDesign { layout: "texte".into(), title: "La suite".into(), ..Default::default() });
    let mut out = Vec::new();
    let mut add = |name: &str, ratio: &str, slides: Vec<SlideDesign>| out.push((name.to_string(), design(ratio, slides), 0));
    let cover = SlideDesign {
        layout: "couverture".into(),
        kicker: "Énigme du jour".into(),
        title: "Qui a **tué** le roi cette nuit ?".into(),
        text: "Trois suspects, un seul coupable. À toi de trouver lequel avant minuit.".into(),
        ..Default::default()
    };
    add("couverture-photo", "4:5", vec![fixed(SlideDesign { image: photo.clone(), ..cover.clone() }), next()]);
    add("couverture", "4:5", vec![fixed(cover.clone()), next()]);
    for (layout, image) in [
        ("texte", None),
        ("image-haut", photo.clone()),
        ("plein-cadre", photo.clone()),
        ("photo", photo.clone()),
        ("chiffre", None),
        ("citation", None),
        ("liste", None),
        ("fin", None),
    ] {
        let s = SlideDesign {
            layout: layout.into(),
            kicker: "Indice n° 2".into(),
            title: if layout == "fin" { "Abonne-toi pour la suite".into() } else { "Le témoin a **menti**".into() },
            text: if layout == "liste" { "- Le majordome\n- La reine\n- Le bouffon du roi".into() } else { TEXT.into() },
            number: "87 %".into(),
            image,
            ..Default::default()
        };
        add(&format!("mise-en-page-{layout}"), "4:5", vec![fixed(s), next()]);
    }
    let free = |json: &str| -> SlideDesign { serde_json::from_str(json).unwrap() };
    add(
        "cadres",
        "4:5",
        vec![free(
            r##"{"layout":"libre","background":"clair","elements":[
              {"type":"image","src":"noel-chateau-28-4x5","frame":"polaroid","x":6,"y":6,"w":40,"h":36,"rot":-5,"shadow":true},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"arrondi","x":54,"y":6,"w":40,"h":30,"veil":0.6},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"rond","x":8,"y":50,"w":36,"h":28.8},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"arche","x":56,"y":42,"w":34,"h":34,"fit":"contain","shadow":true},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"dechire","x":30,"y":78,"w":44,"h":16,"focus":[50,20],"rot":3}
            ]}"##,
        )],
    );
    add(
        "recadrages",
        "4:5",
        vec![free(
            r##"{"layout":"libre","background":"clair","elements":[
              {"type":"image","src":"noel-chateau-28-4x5","frame":"polaroid","x":6,"y":6,"w":40,"h":36,"rot":-5,"zoom":2.2,"focus":[20,35],"shadow":true},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"arrondi","x":54,"y":6,"w":40,"h":30,"veil":0.6,"zoom":1.4},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"rond","x":8,"y":50,"w":36,"h":28.8,"zoom":3,"focus":[70,60]},
              {"type":"image","src":"noel-chateau-28-4x5","frame":"dechire","x":30,"y":78,"w":44,"h":16,"focus":[50,20],"zoom":1.8,"rot":3},
              {"type":"image","src":"noel-chateau-28-4x5","x":56,"y":44,"w":36,"h":30,"focus":[100,0],"zoom":2.5}
            ]}"##,
        )],
    );
    add(
        "fond-recadre",
        "4:5",
        vec![free(
            r##"{"layout":"libre","background":"photo:noel-chateau-28-4x5","focus":[30,70],"zoom":2.4,"elements":[
              {"type":"text","role":"title","text":"Photo de fond recadrée","x":7,"y":10,"w":80}
            ]}"##,
        )],
    );
    let shapes: Vec<String> = ["scotch", "rond", "carte", "etoile", "fleche", "vague", "coeur", "bulle", "guillemet", "flocon"]
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let (x, y) = (6 + (i % 3) * 32, 6 + (i / 3) * 23);
            let color = ["vive", "accent", "sombre", "encre", "#3fb6a8"][i % 5];
            format!(r#"{{"type":"shape","shape":"{s}","color":"{color}","x":{x},"y":{y},"w":24,"h":18,"rot":{},"shadow":{}}}"#, (i as i32 - 4) * 4, i % 4 == 0)
        })
        .collect();
    add("formes", "4:5", vec![free(&format!(r#"{{"layout":"libre","background":"clair","elements":[{}]}}"#, shapes.join(",")))]);
    add(
        "textes",
        "4:5",
        vec![
            free(
                r##"{"layout":"libre","background":"sombre","elements":[
              {"type":"text","role":"kicker","text":"Nouveauté","upper":true,"ls":0.12,"bg":{"style":"pastille","color":"vive"},"x":8,"y":6,"w":60},
              {"type":"text","role":"title","text":"Un titre **surligné** sur deux lignes","bg":{"style":"surligne","color":"accent"},"x":8,"y":13,"w":84},
              {"type":"text","role":"text","text":"Un bandeau plein, centré, pour une phrase qui compte.","bg":{"style":"bandeau","color":"vive"},"align":"center","x":8,"y":38,"w":84},
              {"type":"text","role":"text","text":"- Une puce\n- Puis une autre, assez longue pour passer à la ligne suivante\n- Et la dernière","list":true,"x":8,"y":52,"w":84},
              {"type":"text","role":"note","text":"Joyeux Noël 🎄✨ à tous !","align":"right","x":8,"y":76,"w":84,"rot":-4,"opacity":0.85},
              {"type":"text","role":"text","text":"anticonstitutionnellementanticonstitutionnellement","size":44,"x":8,"y":86,"w":60,"shadow":true}
            ]}"##,
            ),
            next(),
        ],
    );
    add(
        "story",
        "9:16",
        vec![free(
            r##"{"layout":"libre","elements":[
              {"type":"image","src":"noel-chateau-28-4x5","x":0,"y":0,"w":100,"h":100,"veil":0.7},
              {"type":"text","role":"title","text":"Ce soir, **minuit**","size":110,"x":8,"y":58,"w":84},
              {"type":"text","role":"text","text":"Le coupable sera révélé en story.","x":8,"y":72,"w":84}
            ]}"##,
        )],
    );
    add("carre", "1:1", vec![fixed(SlideDesign { layout: "texte".into(), title: "Au carré".into(), text: TEXT.into(), ..Default::default() }), next()]);
    out
}

/// Des fonds comme ceux de la page Identité : seconde couleur choisie, couleurs libres, photos voilées ou non.
fn library() -> Vec<Backdrop> {
    let b = |id: &str, color: &str, color2: Option<&str>, effect: Option<&str>| Backdrop {
        id: id.into(),
        color: color.into(),
        color2: color2.map(String::from),
        effect: effect.map(String::from),
        ..Default::default()
    };
    vec![
        b("degrade-turquoise", "vive", Some("#3fb6a8"), Some("degrade")),
        b("formes-accent", "clair", Some("accent"), Some("formes")),
        b("halo-nuit", "#2b2d42", None, Some("halo")),
        b("lignes-creme", "#f2e9e4", None, Some("lignes")),
        b("grain-rouge", "#9b2226", None, Some("grain")),
        Backdrop { id: "photo-claire".into(), image: Some(PHOTO.into()), veil: Some(-0.55), focus: Some([30.0, 60.0]), ..Default::default() },
        Backdrop { id: "photo-auto".into(), image: Some(PHOTO.into()), ..Default::default() },
    ]
}

/// Chaque effet sur chaque couleur nommée, dans chaque format, sous quatre mises en page ;
/// puis les fonds du projet et les photos de fond, voilées en clair, en sombre ou automatiquement.
fn backgrounds(handle: &str) -> Vec<Case> {
    let fixed = |s: SlideDesign| layouts::from_fixed(&s, handle);
    let slide = |layout: &str, title: String| SlideDesign {
        layout: layout.into(),
        kicker: "Indice n° 2".into(),
        title,
        text: TEXT.into(),
        number: "87 %".into(),
        ..Default::default()
    };
    let mut out = Vec::new();
    for ratio in RATIOS {
        let r = ratio.replace(':', "x");
        for (effect, _) in EFFECTS {
            for (j, color) in NAMED.iter().enumerate() {
                let layout = ["texte", "couverture", "citation", "chiffre"][j];
                let s = SlideDesign { background: Some(color.to_string()), effect: Some(effect.to_string()), ..slide(layout, format!("Fond **{effect}**")) };
                out.push((format!("fond-{effect}-{color}-{r}"), design(ratio, vec![fixed(s)]), 0));
            }
        }
        for b in library() {
            let s = SlideDesign { background: Some(format!("fond:{}", b.id)), ..slide("texte", format!("Fond **{}**", b.id)) };
            out.push((format!("projet-{}-{r}", b.id), design(ratio, vec![fixed(s)]), 0));
        }
        for (name, veil) in [("auto", None), ("claire", Some(-0.6)), ("nue", Some(0.0)), ("sombre", Some(0.8))] {
            let s = SlideDesign { background: Some(format!("photo:{PHOTO}")), veil, ..slide("texte", format!("Photo **{name}**")) };
            out.push((format!("photo-{name}-{r}"), design(ratio, vec![fixed(s)]), 0));
        }
        for (layout, veil) in [("plein-cadre", -0.5), ("couverture", 0.4)] {
            let s = SlideDesign { image: Some(PHOTO.into()), veil: Some(veil), ..slide(layout, "Le témoin a **menti**".into()) };
            out.push((format!("voile-{layout}-{r}"), design(ratio, vec![fixed(s)]), 0));
        }
    }
    out
}

/// L'écart de deux images : moyen, part des pixels loin (plus de 40 niveaux), et le pire carré de 32 px.
fn gap(a: &image::RgbaImage, b: &image::RgbaImage, diff: &mut image::RgbaImage) -> (f64, f64, f64) {
    const BLOCK: u32 = 32;
    let (w, h) = a.dimensions();
    let (bw, bh) = (w.div_ceil(BLOCK), h.div_ceil(BLOCK));
    let mut blocks = vec![(0u64, 0u64); (bw * bh) as usize];
    let (mut sum, mut far) = (0u64, 0u64);
    for (x, y, pa) in a.enumerate_pixels() {
        let pb = b.get_pixel(x, y);
        let d: [u32; 3] = std::array::from_fn(|c| (pa[c] as i32 - pb[c] as i32).unsigned_abs());
        let (dsum, dmax) = (d.iter().sum::<u32>() as u64, *d.iter().max().unwrap());
        sum += dsum;
        far += (dmax > 40) as u64;
        let k = &mut blocks[((y / BLOCK) * bw + x / BLOCK) as usize];
        *k = (k.0 + dsum, k.1 + 3);
        let v = (dmax * 4).min(255) as u8;
        diff.put_pixel(x, y, image::Rgba([v, v / 3, v / 3, 255]));
    }
    let n = (w * h) as f64;
    let worst = blocks.iter().map(|(s, c)| *s as f64 / *c as f64).fold(0.0, f64::max);
    (sum as f64 / (n * 3.0), far as f64 / n * 100.0, worst)
}

/// Compare les cas d'un projet ; rend ses lignes de rapport (JSON) et ses rangées de page.
fn compare(ws: &Workspace, game_id: &str, channel: &str, set: &str, out: &Path, only: Option<&str>) -> (Vec<String>, String) {
    std::fs::create_dir_all(out).unwrap();
    let game = crate::engine::config::load_game(ws, game_id).unwrap();
    let lender = crate::engine::config::load_game(ws, PHOTO_HOME).unwrap();
    let mut look = render::look(ws, &game, channel);
    look.backdrops.extend(library());
    let image = |r: &str| render::image_file(ws, &game, r).or_else(|| render::image_file(ws, &lender, r));
    let browser = crate::engine::bins::headless_browser(&ws.root).expect("navigateur");
    let geist = super::super::export::geist(&ws.root);
    let mut cases = Vec::new();
    if set != "fonds" {
        cases.extend(base(&look.handle));
    }
    if set != "base" {
        cases.extend(backgrounds(&look.handle));
    }
    let (mut report, mut rows) = (Vec::new(), String::new());
    for (name, d, i) in cases {
        if only.is_some_and(|o| !name.contains(o)) {
            continue;
        }
        let story = name == "story";
        let ctx = Ctx { look: &look, urls: Urls::File, image: &image, app: false, story };
        let html = out.join(format!("{name}.html"));
        std::fs::write(&html, render::page(&ctx, &d, Some(i), &geist)).unwrap();
        let (w, h) = model::size(&d.ratio);
        let chrome = out.join(format!("{name}-chrome.png"));
        let t = Instant::now();
        let status = std::process::Command::new(&browser)
            .args(["--headless", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1"])
            .args([
                format!("--window-size={w},{h}"),
                "--virtual-time-budget=3000".into(),
                format!("--screenshot={}", chrome.display()),
                render::file_url(&html),
            ])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .unwrap();
        assert!(status.success());
        let chrome_ms = t.elapsed().as_millis();

        let t = Instant::now();
        let (g, l) = (game.clone(), lender.clone());
        let lent = Box::new(move |r: &str| render::image_file(ws, &g, r).or_else(|| render::image_file(ws, &l, r)));
        let r = Raster::with(look.clone(), lent, Some(&ws.root), story).unwrap();
        let drawn = r.draw(&d, i).unwrap();
        let rust_ms = t.elapsed().as_millis();
        let p = match drawn {
            Drawn::Image(p) => p,
            Drawn::Browser(why) => {
                let line = format!(r#"{{"project":"{game_id}","name":"{name}","browser":"{why}"}}"#);
                println!("{line}");
                report.push(line);
                continue;
            }
        };
        std::fs::write(out.join(format!("{name}-rust.png")), encode(&p, false).unwrap()).unwrap();
        let a = image::open(&chrome).unwrap().to_rgba8();
        let b = image::RgbaImage::from_raw(p.width(), p.height(), p.data().to_vec()).unwrap();
        assert_eq!(a.dimensions(), b.dimensions(), "{name}");
        let mut diff = image::RgbaImage::new(a.width(), a.height());
        let (mean, far, worst) = gap(&a, &b, &mut diff);
        diff.save(out.join(format!("{name}-diff.png"))).unwrap();
        let line = format!(
            r#"{{"project":"{game_id}","name":"{name}","mean":{mean:.2},"far":{far:.3},"worstBlock":{worst:.1},"chromeMs":{chrome_ms},"rustMs":{rust_ms}}}"#
        );
        println!("{line}");
        report.push(line);
        rows += &format!(
            r#"<h2 id="{game_id}-{name}">{game_id} · {name} — écart moyen {mean:.2}/255, {far:.2} % de pixels loin, pire carré {worst:.1} · Chrome {chrome_ms} ms, Rust {rust_ms} ms</h2><div class="row"><figure><img loading="lazy" src="{game_id}/{name}-chrome.png"><figcaption>Chrome</figcaption></figure><figure><img loading="lazy" src="{game_id}/{name}-rust.png"><figcaption>Rust</figcaption></figure><figure><img loading="lazy" src="{game_id}/{name}-diff.png"><figcaption>Écart (×4)</figcaption></figure></div>"#
        );
    }
    (report, rows)
}

/// Dessine chaque cas avec Chrome et en Rust, pour chaque projet, compare les images et pose un rapport :
/// report.json et compare.html dans `RASTER_OUT`, les images dans un dossier par projet.
#[test]
#[ignore]
fn compare_with_chrome() {
    let out = PathBuf::from(std::env::var("RASTER_OUT").expect("RASTER_OUT"));
    let ws = Workspace::locate().unwrap();
    let projects = std::env::var("RASTER_PROJECTS").unwrap_or_else(|_| format!("{PHOTO_HOME}:instagram"));
    let set = std::env::var("RASTER_SET").unwrap_or_else(|_| "base".into());
    let only = std::env::var("RASTER_ONLY").ok();
    let (mut report, mut rows) = (Vec::new(), String::new());
    for p in projects.split(',').map(str::trim).filter(|p| !p.is_empty()) {
        let (id, channel) = p.split_once(':').unwrap_or((p, "instagram"));
        let (r, h) = compare(&ws, id, channel, &set, &out.join(id), only.as_deref());
        report.extend(r);
        rows += &h;
    }
    std::fs::write(out.join("report.json"), format!("[{}]", report.join(","))).unwrap();
    std::fs::write(
        out.join("compare.html"),
        format!(
            "<!doctype html><meta charset=utf-8><title>Rendu Rust face à Chrome</title><style>body{{font:14px -apple-system,sans-serif;margin:24px;background:#f4f1ea}}.row{{display:flex;gap:12px}}figure{{margin:0;flex:1}}img{{width:100%;display:block;border:1px solid #ccc}}figcaption{{text-align:center;color:#666}}h2{{font-size:15px;margin:28px 0 8px}}</style><h1>Rendu Rust face à Chrome</h1>{rows}"
        ),
    )
    .unwrap();
}
