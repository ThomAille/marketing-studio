use super::*;
use crate::engine::carousel::element::Element;
use crate::engine::config::{ImageDef, Moment, Rect, Slot, VideoDef, Zone};
use crate::engine::plan::tests::{game, post};
use crate::engine::state::{key, Direct, DirectState};
use crate::engine::video_style::{self, ProjectStyles};
use chrono::TimeZone;
use std::fs;

// Lundi 21 décembre 2026, 15:00 UTC.
fn now() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, 21, 15, 0, 0).unwrap()
}

/// Un dossier de travail jetable avec un projet (« jeu »), ses vidéos et leur suivi.
fn workspace(name: &str, g: &Game, posts: &[Post], st: &[(&str, PostState)]) -> Workspace {
    let real = Workspace::locate().unwrap();
    let tmp = std::env::temp_dir().join(format!("tm-films-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(tmp.join("config/games").join(&g.id)).unwrap();
    fs::copy(real.config().join("studio.example.json"), tmp.join("config/studio.json")).unwrap();
    let ws = Workspace::at(&tmp).unwrap();
    config::save_posts(&ws, &g.id, posts).unwrap();
    state::update(&ws, |s| s.posts.extend(st.iter().map(|(id, e)| (key(&g.id, id), e.clone())))).unwrap();
    ws
}

fn evenings() -> Game {
    let mut g = game();
    g.slots = vec![Slot { days: vec![1, 2, 3, 4, 5, 6, 7], time: "18:00".into() }];
    g.platforms = Some(vec!["instagram".into(), "tiktok".into(), "youtube".into()]);
    g
}
fn at(day: u32, hour: u32) -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, day, hour, 0, 0).unwrap()
}
fn sent(status: Status, slot: DateTime<Utc>) -> PostState {
    PostState { status: Some(status), slot: Some(slot), platforms: vec!["instagram".into(), "youtube".into()], ..Default::default() }
}
fn row(f: &DeskFilm) -> (&str, &str, Option<DateTime<Utc>>, Option<&str>) {
    (f.id.as_str(), f.state, f.slot_at.and_then(DateTime::from_timestamp_millis), f.moment)
}

#[test]
fn every_video_leaves_with_the_date_the_queue_gives_it() {
    let g = evenings();
    let mut done = sent(Status::Published, at(20, 17));
    done.direct.insert("youtube".into(), Direct { url: Some("https://youtube.com/shorts/x".into()), ..Direct::new(DirectState::Published, "jeu", None) });
    let state = [
        ("hier", done),
        ("ce-soir", sent(Status::Scheduled, at(21, 17))),
        ("choisie", PostState { when: Some(When::At(at(30, 11))), ..Default::default() }),
        ("reserve", PostState { when: Some(When::Stock), ..Default::default() }),
        ("ratee", sent(Status::Failed, at(19, 17))),
        ("retiree", PostState { status: Some(Status::Skipped), ..Default::default() }),
    ];
    let posts = ["hier", "ce-soir", "demain", "choisie", "reserve", "ratee", "retiree", "apres-demain"].map(post);
    let ws = workspace("dates", &g, &posts, &state);
    let out = read(&ws, &g, now()).unwrap();
    assert_eq!(
        out.list.iter().map(row).collect::<Vec<_>>(),
        [
            ("hier", "published", Some(at(20, 17)), None),
            // Déjà programmée par l'app : elle s'en occupe jusqu'au bout.
            ("ce-soir", "ready", Some(at(21, 17)), Some("outside")),
            ("demain", "ready", Some(at(22, 17)), None),
            ("choisie", "ready", Some(at(30, 11)), None),
            ("reserve", "ready", None, Some("stock")),
            ("ratee", "draft", None, None),
            ("apres-demain", "ready", Some(at(23, 17)), None),
        ]
    );
    assert_eq!(out.stays, ["1 vidéo que tu avais retirée"]);
    // Ce qui est parti garde ses réseaux et son adresse ; le reste prend ceux du projet, avec la légende de chacun.
    let nets = |i: usize| out.list[i].networks.iter().map(|n| (n.network.as_str(), n.sent, n.url.as_deref())).collect::<Vec<_>>();
    assert_eq!(nets(0), [("instagram", true, None), ("youtube", true, Some("https://youtube.com/shorts/x"))]);
    assert_eq!(nets(2), [("instagram", false, None), ("tiktok", false, None), ("youtube", false, None)]);
    let text = |n: usize| out.list[2].networks[n].text.as_str();
    assert!(text(0).starts_with("Légende\n\nLien en bio"), "{}", text(0));
    assert!(text(1).starts_with("Légende\n\n#jeu"), "{}", text(1));
    assert!(text(2).contains("https://apps.apple.com/app/id1"), "{}", text(2));
    let _ = fs::remove_dir_all(&ws.root);
}

#[test]
fn a_video_written_by_claude_still_waits_for_approval() {
    let mut g = evenings();
    g.validation = Some("me".into());
    let (a, b) = (post("a"), post("b"));
    let ws = workspace("accord", &g, &[a, b.clone()], &[("b", PostState { approved: Some(approval::mark(&b)), ..Default::default() })]);
    let out = read(&ws, &g, now()).unwrap();
    assert_eq!(out.list.iter().map(row).collect::<Vec<_>>(), [("a", "draft", None, None), ("b", "ready", Some(at(21, 17)), None)]);
    let _ = fs::remove_dir_all(&ws.root);
}

#[test]
fn scenes_keep_their_words_frame_and_clip() {
    let mut g = game();
    let zone = |x, fit: Option<&str>| Zone { x, y: 0.3, zoom: 1.4, fit: fit.map(String::from) };
    g.images.insert("plan".into(), ImageDef { zones: [("bulle".to_string(), zone(0.2, Some("contain")))].into(), ..Default::default() });
    let moments = [("saut".to_string(), Moment { start: 4.5, end: 6.0, description: String::new() })].into();
    g.images.insert("clip".into(), ImageDef { video: Some(VideoDef { duration: 9.0, audio: true, moments }), ..Default::default() });
    let mut p = post("a");
    p.hook = "Une *accroche*".into();
    p.template = Some("avant-apres".into());
    p.scenes = vec![
        Scene { image: "plan".into(), zone: Some("bulle".into()), text: Some("jamais montré".into()), seconds: Some(2.6), ..Default::default() },
        Scene {
            image: "plan".into(),
            zone: Some("bulle".into()),
            crop: Some(zone(0.9, None)),
            text: Some("Deux".into()),
            position: Some("bottom".into()),
            say: Some("Dit".into()),
            transition: Some("coupe".into()),
            ..Default::default()
        },
        Scene { image: "clip".into(), moment: Some("saut".into()), sound: Some(true), speed: Some(2.0), ..Default::default() },
    ];
    let f = film(&g, &p, &ProjectStyles::default());
    assert_eq!((f["template"].as_str(), f["voice"]["on"].as_bool()), (Some("avant-apres"), Some(false)));
    assert_eq!(
        f["scenes"][0],
        json!({ "src": "plan", "text": "Une *accroche*", "at": "top", "say": "", "seconds": 2.6, "frame": { "x": 0.2, "y": 0.3, "zoom": 1.4, "fit": "contain" }, "clip": { "start": 0.0, "speed": 1.0, "sound": false }, "enter": null })
    );
    assert_eq!(
        (f["scenes"][1]["text"].as_str(), f["scenes"][1]["at"].as_str(), f["scenes"][1]["say"].as_str(), f["scenes"][1]["enter"].as_str()),
        (Some("Deux"), Some("bottom"), Some("Dit"), Some("coupe"))
    );
    assert_eq!((f["scenes"][1]["frame"]["x"].as_f64(), f["scenes"][1]["frame"]["fit"].as_str()), (Some(0.9), Some("cover")));
    assert_eq!(f["scenes"][2]["clip"], json!({ "start": 4.5, "speed": 2.0, "sound": true }));
    // Sans durée choisie, un clip dure ici le passage qu'il montre.
    assert_eq!(f["scenes"][2]["seconds"], json!(1.2));
    assert!(f.get("desk").is_none(), "{f}");
    // Sans passage nommé, le premier.
    let first = Scene { image: "clip".into(), ..Default::default() };
    assert_eq!(clip(&g, &first), (json!({ "start": 4.5, "speed": 1.0, "sound": false }), Some(1.5)));
    // Le style du projet l'emporte sur le modèle, qui garde sa façon de passer d'une scène à l'autre.
    let styled = film(&g, &p, &ProjectStyles { default: Some("liste".into()), ..Default::default() });
    assert_eq!(
        (styled["template"].as_str(), styled["scenes"][0]["enter"].as_str(), styled["scenes"][2]["enter"].as_str()),
        (Some("liste"), None, Some("volet"))
    );
}

#[test]
fn a_hidden_answer_leaves_ready_and_only_its_scene_shows_it() {
    let mut g = evenings();
    g.images.insert("reponse".into(), ImageDef { spoilers: vec![Rect { x: 0.0, y: 0.1, w: 1.0, h: 0.2 }], ..Default::default() });
    let scene = |reveal| Scene { image: "reponse".into(), reveal, ..Default::default() };
    let (mut hides, mut shows, mut blocks) = (post("enigme"), post("solution"), post("blocs"));
    hides.scenes = vec![scene(None)];
    shows.scenes = vec![scene(Some(false)), scene(Some(true))];
    blocks.scenes[0].blocks = vec![Element { kind: "text".into(), text: "Un bloc".into(), ..Default::default() }];
    let ws = workspace("cache", &g, &[hides, shows, blocks], &[]);
    let out = read(&ws, &g, now()).unwrap();
    assert_eq!(
        out.list.iter().map(row).collect::<Vec<_>>(),
        [("enigme", "ready", Some(at(21, 17)), None), ("solution", "ready", Some(at(22, 17)), None), ("blocs", "ready", Some(at(23, 17)), None)]
    );
    // Le cache part avec l'image : la scène qui la montre est la seule à le dire.
    let reveals = |i: usize| out.list[i].film["scenes"].as_array().unwrap().iter().map(|s| s.get("reveal").cloned()).collect::<Vec<_>>();
    assert_eq!((reveals(0), reveals(1)), (vec![None], vec![None, Some(json!(true))]));
    // Les blocs partent avec elle.
    assert!(out.stays.is_empty(), "{:?}", out.stays);
    assert_eq!(out.list[2].film["desk"]["blocks"]["0"][0]["type"], "text");

    // Sans renvoyer les visuels : l'énigme attend d'être relue, avec sa date ; c'est dit si elle vient d'arriver.
    let list = onto_old_pictures(&out.list);
    assert_eq!(
        list.iter().map(row).collect::<Vec<_>>(),
        [("enigme", "draft", Some(at(21, 17)), None), ("solution", "draft", Some(at(22, 17)), None), ("blocs", "ready", Some(at(23, 17)), None)]
    );
    assert_eq!(to_reread(&list, &["blocs".into()]), None);
    let note = to_reread(&list, &["enigme".into(), "blocs".into()]).unwrap();
    assert!(note.ends_with(&format!("à vérifier avant de publier « {} »", list[0].title)), "{note}");
    let _ = fs::remove_dir_all(&ws.root);
}

#[test]
fn its_layout_leaves_as_drawn_here() {
    let mut g = game();
    g.brand.title_scale = Some(1.2);
    g.brand.handle = Some("@atelier".into());
    let mut p = post("habillee");
    p.template = Some("tuto".into());
    p.scenes = vec![
        Scene { image: "plan".into(), ..Default::default() },
        Scene { image: "plan".into(), text: Some("Un".into()), ..Default::default() },
        Scene { image: "plan".into(), ..Default::default() },
    ];
    let block = |role: &str| Element { kind: "text".into(), role: Some(role.into()), text: "Mon bloc".into(), ..Default::default() };
    p.scenes[1].blocks = vec![block("text"), block("number")];
    let mut mine = video_style::base()[0].scene.clone();
    mine.background = Some("papier".into());
    p.layout = Some(video_style::PostLayout { only: [("1".to_string(), mine), ("7".to_string(), Default::default())].into(), ..Default::default() });
    p.cover = Some(video_style::Cover { kind: "dessin".into(), ..Default::default() });
    let styles = ProjectStyles { default: Some("recit".into()), ..Default::default() };
    let d = film(&g, &p, &styles)["desk"].clone();
    assert_eq!((d["model"].as_str(), d["titleScale"].as_f64(), d["handle"].as_str()), (Some("tuto"), Some(1.2f32 as f64), Some("@atelier")));
    // Les écrans du style du projet, et la scène qui a les siens ; une scène qui n'existe pas est oubliée.
    assert_eq!(d["style"]["scene"]["elements"][0]["anim"]["by"], "mot");
    assert_eq!(d["style"]["only"].as_object().unwrap().keys().collect::<Vec<_>>(), ["1"]);
    assert_eq!(d["style"]["only"]["1"]["background"], "papier");
    // Un bloc dit son propre texte, avec la taille que son rôle lui donnait.
    let b = &d["blocks"]["1"];
    assert_eq!((b[0].get("role"), b[0]["text"].as_str(), b[1]["size"].as_f64(), b[1]["font"].as_str()), (None, Some("Mon bloc"), Some(240.0), Some("titre")));
    // La couverture dessinée de départ, en entier.
    assert_eq!((d["cover"]["kind"].as_str(), d["cover"]["elements"].as_array().map(Vec::len)), (Some("dessin"), Some(5)));
    // « modele » : elle garde son modèle, sans habillage.
    p.style = Some(video_style::MODEL.into());
    p.layout = None;
    p.cover = None;
    p.scenes[1].blocks.clear();
    assert!(film(&g, &p, &styles).get("desk").is_none());
}

#[test]
fn a_coded_montage_is_told() {
    let mut g = evenings();
    g.montage = Some("maison".into());
    let mut styled = post("stylee");
    styled.style = Some("classique".into());
    let ws = workspace("montage", &g, &[post("a"), post("b"), styled], &[]);
    fs::create_dir_all(ws.game_dir(&g.id).join("montages")).unwrap();
    fs::write(ws.game_dir(&g.id).join("montages/maison.tsx"), "export default () => null;").unwrap();
    assert_eq!(read(&ws, &g, now()).unwrap().stays, ["le montage « maison » codé pour le projet : en ligne, 2 vidéos prennent leur modèle"]);
    let _ = fs::remove_dir_all(&ws.root);
}
