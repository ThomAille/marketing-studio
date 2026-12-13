//! Le banc d'essai des animations : la même diapositive animée, arrêtée à plusieurs instants, dessinée par
//! Chrome (l'aperçu de l'Atelier : slide.css, `.playing`, les animations mises en pause à l'instant voulu) et en
//! Rust (l'image de la vidéo), puis comparée. `RASTER_OUT` : où poser les images ; `MARKETING_HOME` : le dossier
//! de travail (lu, jamais écrit) ; `ANIM_PROJECT` : le projet dont viennent la charte et la photo.

use super::*;
use crate::engine::carousel::model::{self, Design};
use crate::engine::carousel::raster::{encode, Drawn, Raster};
use crate::engine::carousel::render::{self, Ctx, Urls};
use crate::engine::workspace::Workspace;
use std::path::PathBuf;

const SLIDE: &str = r##"{"ratio":"4:5","slides":[{"layout":"libre","background":"clair","elements":[
  {"id":"photo","type":"image","src":"noel-chateau-28-4x5","frame":"polaroid","x":52,"y":8,"w":40,"h":34,"rot":4,"shadow":true,"anim":"zoom"},
  {"id":"scotch","type":"shape","shape":"scotch","color":"accent","x":64,"y":6,"w":16,"h":5,"rot":-8,"anim":"glisse"},
  {"id":"surtitre","type":"text","role":"kicker","text":"Indice n° 2","upper":true,"bg":{"style":"pastille","color":"vive"},"x":8,"y":10,"w":40,"anim":"fondu"},
  {"id":"titre","type":"text","role":"title","text":"Le témoin a **menti**","x":8,"y":16,"w":42,"anim":"montee"},
  {"id":"liste","type":"text","text":"- Le majordome\n- La reine\n- Le bouffon du roi","list":true,"x":8,"y":50,"w":84,"anim":{"effect":"montee","by":"point"}},
  {"id":"mots","type":"text","text":"Ses bottes sont **encore mouillées** ce matin.","x":8,"y":72,"w":84,"anim":{"effect":"glisse","by":"mot"}},
  {"id":"machine","type":"text","role":"note","text":"À toi de jouer…","x":8,"y":84,"w":60,"anim":"machine"}
]}]}"##;

fn mean_gap(a: &image::RgbaImage, b: &image::RgbaImage) -> (f64, f64) {
    let (mut sum, mut far) = (0u64, 0u64);
    for (x, y, pa) in a.enumerate_pixels() {
        let pb = b.get_pixel(x, y);
        let d: [u32; 3] = std::array::from_fn(|c| (pa[c] as i32 - pb[c] as i32).unsigned_abs());
        sum += d.iter().sum::<u32>() as u64;
        far += (*d.iter().max().unwrap() > 40) as u64;
    }
    let n = (a.width() * a.height()) as f64;
    (sum as f64 / (n * 3.0), far as f64 / n * 100.0)
}

#[test]
#[ignore]
fn animations_match_the_preview() {
    let out = PathBuf::from(std::env::var("RASTER_OUT").expect("RASTER_OUT"));
    std::fs::create_dir_all(&out).unwrap();
    let ws = Workspace::locate().unwrap();
    let project = std::env::var("ANIM_PROJECT").unwrap_or_else(|_| "qui-a-tue-le-roi".into());
    let game = crate::engine::config::load_game(&ws, &project).unwrap();
    let look = render::look(&ws, &game, "instagram");
    let image = |r: &str| render::image_file(&ws, &game, r);
    let mut d: Design = serde_json::from_str(SLIDE).unwrap();
    model::normalize(&mut d);
    let tl = timeline(d.slides[0].elements.as_ref().unwrap()).unwrap();
    println!("durée {:.2} s, {} images ; {:?}", tl.total, tl.frames(), tl.tracks.iter().map(|t| (&t.id, t.start, t.parts)).collect::<Vec<_>>());
    let ctx = Ctx { look: &look, urls: Urls::File, image: &image, app: false, story: false };
    let page = render::page(&ctx, &d, Some(0), &super::super::export::geist(&ws.root));
    let browser = crate::engine::bins::headless_browser(&ws.root).expect("navigateur");
    let (g, w) = (game.clone(), ws.clone());
    let r = Raster::with(look.clone(), Box::new(move |s: &str| render::image_file(&w, &g, s)), Some(&ws.root), false).unwrap();
    let (width, height) = model::size(&d.ratio);
    let mut rows = String::new();
    for t in [0.2f32, 0.5, 0.8, 1.1, 1.5, 2.0, 2.6, 3.4, tl.total] {
        let name = format!("t{:04}", (t * 1000.0).round() as u32);
        // Les animations de l'aperçu, mises en pause à l'instant `t` (le délai compte dans `currentTime`).
        let script = format!(
            "<script>addEventListener('load',()=>{{document.querySelector('.cs').classList.add('playing');requestAnimationFrame(()=>document.getAnimations().forEach(a=>{{a.pause();a.currentTime={}}}))}})</script>",
            t * 1000.0
        );
        let html = out.join(format!("{name}.html"));
        std::fs::write(&html, page.replace("</body>", &format!("{script}</body>"))).unwrap();
        let chrome = out.join(format!("{name}-chrome.png"));
        let ok = std::process::Command::new(&browser)
            .args(["--headless", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1"])
            .args([
                format!("--window-size={width},{height}"),
                "--virtual-time-budget=3000".into(),
                format!("--screenshot={}", chrome.display()),
                render::file_url(&html),
            ])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .unwrap()
            .success();
        assert!(ok);
        let Drawn::Image(p) = r.draw_at(&d, 0, Some((&tl, t))).unwrap() else { panic!("dessinée") };
        std::fs::write(out.join(format!("{name}-rust.png")), encode(&p, false).unwrap()).unwrap();
        let a = image::open(&chrome).unwrap().to_rgba8();
        let b = image::RgbaImage::from_raw(p.width(), p.height(), p.data().to_vec()).unwrap();
        let (mean, far) = mean_gap(&a, &b);
        println!("{name} : écart moyen {mean:.2}/255, {far:.2} % de pixels loin");
        rows += &format!(
            r#"<h2>t = {t:.2} s — écart moyen {mean:.2}/255, {far:.2} % loin</h2><div class=row><figure><img src="{name}-chrome.png"><figcaption>Aperçu (Chrome)</figcaption></figure><figure><img src="{name}-rust.png"><figcaption>Vidéo (Rust)</figcaption></figure></div>"#
        );
    }
    // La vidéo de la diapositive, et le temps qu'elle prend.
    let ff = super::super::video::Ffmpeg::find(&ws.root).expect("ffmpeg");
    let started = std::time::Instant::now();
    assert!(super::super::video::slide(&ff, &r, &d, 0, &tl, &out.join("diapositive.mp4")).unwrap());
    println!("vidéo de {:.1} s faite en {:.1} s", tl.total, started.elapsed().as_secs_f32());
    std::fs::write(
        out.join("animations.html"),
        format!("<!doctype html><meta charset=utf-8><title>Animations</title><style>body{{font:14px -apple-system,sans-serif;margin:24px;background:#f4f1ea}}.row{{display:flex;gap:12px}}figure{{margin:0;flex:1}}img{{width:100%;display:block;border:1px solid #ccc}}figcaption{{text-align:center;color:#666}}</style>{rows}"),
    )
    .unwrap();
}
