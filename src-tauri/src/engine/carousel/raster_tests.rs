use super::*;

#[test]
fn spans_follow_the_marks() {
    let (a, b) = (Rgba::WHITE, Rgba(1, 2, 3, 1.0));
    let got = spans(" Qui a **tué** le roi ? ", true, a, b);
    assert_eq!(got.iter().map(|s| (s.text.as_str(), s.color)).collect::<Vec<_>>(), vec![("QUI A ", a), ("TUÉ", b), (" LE ROI ?", a)]);
    assert!(data_svg(backdrop::GRAIN).starts_with("<svg xmlns='http://www.w3.org/2000/svg'") && data_svg(backdrop::PAPER).contains("feTurbulence"));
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

fn px(p: &Pixmap, x: u32, y: u32) -> (u8, u8, u8) {
    let c = p.pixel(x, y).unwrap();
    (c.red(), c.green(), c.blue())
}

#[test]
fn free_slides_are_drawn_and_fixed_ones_left_to_the_browser() {
    let tmp = std::env::temp_dir().join(format!("cs-raster-{}", std::process::id()));
    std::fs::create_dir_all(&tmp).unwrap();
    let photo = tmp.join("photo.png");
    image::RgbImage::from_pixel(60, 80, image::Rgb([20, 120, 220])).save(&photo).unwrap();
    let p = photo.clone();
    let r = Raster::with(look(), Box::new(move |s: &str| (s == "photo").then(|| p.clone())), None, false).unwrap();
    let mut d: Design = serde_json::from_str(
        r##"{"ratio":"4:5","slides":[
          {"layout":"texte","background":"clair","effect":"points","elements":[
            {"type":"shape","shape":"carte","color":"vive","x":10,"y":10,"w":20,"h":10},
            {"type":"image","role":"image","src":"photo","frame":"polaroid","x":50,"y":10,"w":40,"h":40,"rot":-5,"shadow":true},
            {"type":"text","role":"kicker","text":"Nouveauté","upper":true,"bg":{"style":"pastille","color":"vive"},"x":8,"y":60,"w":60},
            {"type":"text","role":"title","text":"Un **titre** qui passe à la ligne","x":8,"y":66,"w":84},
            {"type":"text","role":"text","text":"- un\n- deux","list":true,"x":8,"y":85,"w":84,"opacity":0.8}
          ]},
          {"layout":"texte","title":"Fixe"}
        ]}"##,
    )
    .unwrap();
    model::normalize(&mut d);
    let Drawn::Image(p) = r.draw(&d, 0).unwrap() else { panic!("la diapositive libre doit se dessiner") };
    assert_eq!((p.width(), p.height()), (1080, 1350));
    assert_eq!(px(&p, 216, 202), (0xd0, 0x64, 0x3c), "la carte vive");
    assert_eq!(px(&p, 5, 5), (0xe8, 0xf9, 0xf7), "le fond clair, entre deux points");
    assert_eq!(px(&p, 756, 300), (20, 120, 220), "la photo dans son polaroïd");
    assert!(matches!(r.draw(&d, 1).unwrap(), Drawn::Browser(why) if why == "mise en page fixe"));
    // Le logo du coin : 104 de haut, à 52 du bord en haut à droite (78 de large pour une image de 60 × 80).
    let p2 = photo.clone();
    let with_logo =
        Raster::with(Look { corner: Some(photo.clone()), ..look() }, Box::new(move |s: &str| (s == "photo").then(|| p2.clone())), None, false).unwrap();
    let Drawn::Image(p) = with_logo.draw(&d, 0).unwrap() else { panic!() };
    assert_eq!((px(&p, 989, 104), px(&p, 1050, 30)), ((20, 120, 220), (0xe8, 0xf9, 0xf7)));
    // Une image illisible : le navigateur s'en charge.
    std::fs::write(&photo, b"pas une image").unwrap();
    assert!(matches!(r.draw(&d, 0).unwrap(), Drawn::Browser(why) if why.contains("illisible")));
    let _ = std::fs::remove_dir_all(&tmp);
}
