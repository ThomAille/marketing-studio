//! Les styles vidéo : de départ, rangés, et pris par une vidéo avec ses retouches.

use super::*;

#[test]
fn base_styles_are_clean() {
    assert_eq!(base().iter().map(|t| t.id.as_str()).collect::<Vec<_>>(), ["classique", "recit", "liste"]);
    for t in base() {
        assert!(t.hook.elements.iter().any(|e| e.role.as_deref() == Some("title")), "{} : l'accroche a sa place", t.id);
        assert!(t.scene.elements.iter().any(|e| e.role.as_deref() == Some("text")), "{} : le texte des scènes a sa place", t.id);
        assert!(t.end.elements.iter().any(|e| e.role.as_deref() == Some("title")), "{} : le titre de fin a sa place", t.id);
    }
    let c = &base()[0];
    assert_eq!((c.hook.veil.as_deref(), c.hook.elements[0].bg.as_ref().map(|b| b.style.as_str())), (Some("haut"), Some("contour")));
    assert_eq!(base()[1].end.background.as_deref(), Some("papier"));
    assert_eq!(base_of_template(Some("tuto")).id, "liste");
    assert_eq!(base_of_template(None).id, "classique");
    let title = base_cover().iter().find(|e| e.role.as_deref() == Some("title")).unwrap();
    assert_eq!(title.mark, Some(element::Mark { style: "souligne".into(), font: Some("titre".into()) }));
}

#[test]
fn marks_and_frames_are_tamed() {
    let mut list: Vec<Element> = serde_json::from_str(
        r#"[{"type":"text","text":"Et si vos *élèves*","mark":"Entouré","bg":"card"},
            {"type":"text","text":"x","mark":{"style":"underline","font":"Title"},"bg":{"style":"outline","color":"ink"}},
            {"type":"text","text":"y","mark":"vague"},
            {"type":"shape","shape":"carte","mark":"souligne"}]"#,
    )
    .unwrap();
    element::normalize(&mut list);
    assert_eq!((list[0].mark.as_ref().map(|m| m.style.as_str()), list[0].bg.as_ref().map(|b| b.style.as_str())), (Some("entoure"), Some("carte")));
    assert_eq!(list[1].mark, Some(element::Mark { style: "souligne".into(), font: Some("titre".into()) }));
    assert_eq!(list[1].bg.as_ref().map(|b| (b.style.as_str(), b.color.as_deref())), Some(("contour", Some("encre"))));
    assert_eq!(list[2].mark, None, "une façon inconnue s'en va");
    assert_eq!(list[3].mark, None, "une forme n'a pas de mots");
}

fn workspace(tag: &str) -> Workspace {
    let real = Workspace::locate().unwrap();
    let tmp = std::env::temp_dir().join(format!("tm-vstyles-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(tmp.join("config/games/essai")).unwrap();
    fs::create_dir_all(tmp.join("config/games/jeu")).unwrap();
    fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
    Workspace::at(&tmp).unwrap()
}

#[test]
fn project_styles_are_kept_tidy() {
    let ws = workspace("tidy");
    fs::write(
        file(&ws, "essai"),
        r#"{"freedom":"STRICT","cover":"dessin","default":"carnet","styles":[
          {"id":"Carnet","name":" Carnet ","hook":{"background":"image","veil":"milieu","elements":[{"type":"text","role":"accroche","text":"x","mark":"souligne"}]}},
          {"id":"classique","name":"Doublon","by":"toi","scene":{"background":"Papier","elements":[{"type":"text","role":"text","text":"y"}]}},
          {"name":"Vide"},
          "cassé"
        ]}"#,
    )
    .unwrap();
    let p = load(&ws, "essai");
    assert_eq!((p.freedom.as_str(), p.cover.as_str(), p.default.as_deref()), ("strict", "dessin", Some("carnet")));
    assert_eq!(p.styles.iter().map(|t| (t.id.as_str(), t.by.as_str())).collect::<Vec<_>>(), [("carnet", "claude"), ("classique-2", "toi")]);
    assert_eq!((p.styles[0].hook.background.as_deref(), p.styles[0].hook.veil.as_deref()), (None, None));
    assert_eq!(p.styles[0].hook.elements[0].role.as_deref(), Some("title"));
    assert_eq!(p.styles[1].scene.background.as_deref(), Some("papier"));
    set(&ws, "essai", "default", "nulle-part").unwrap_err();
    set(&ws, "essai", "default", "recit").unwrap();
    set(&ws, "essai", "cover", "image").unwrap();
    set(&ws, "essai", "freedom", "tout").unwrap_err();
    rename(&ws, "essai", "carnet", "Mon carnet").unwrap();
    remove(&ws, "essai", "classique-2").unwrap();
    let p = load(&ws, "essai");
    assert_eq!((p.default.as_deref(), p.cover.as_str(), p.styles.len(), p.styles[0].name.as_str()), (Some("recit"), "image", 1, "Mon carnet"));
    assert_eq!(catalog(&ws, "essai").styles.len(), 1 + base().len());
    let _ = fs::remove_dir_all(&ws.root);
}

fn post(json: &str) -> Post {
    let mut v: Value = serde_json::from_str(
        r#"{"id":"v","pillar":"p","hook":"Et si vos *élèves* écrivaient ?","scenes":[{"image":"a"},{"image":"b","text":"On lit"},{"image":"a","text":"On écrit"}],"caption":"c","youtubeTitle":"t"}"#,
    )
    .unwrap();
    for (k, x) in serde_json::from_str::<serde_json::Map<String, Value>>(json).unwrap() {
        v[k] = x;
    }
    serde_json::from_value(v).unwrap()
}

#[test]
fn a_video_takes_its_style_and_its_own_edits() {
    let ws = workspace("props");
    let game = crate::engine::plan::tests::game();
    let manifest = Manifest::new();
    assert_eq!(props(&ws, &game, &post("{}"), &manifest, 300), None, "sans style ni couverture, rien ne change");
    let s = props(&ws, &game, &post(r#"{"style":"recit"}"#), &manifest, 300).unwrap();
    assert_eq!(s["style"]["scene"]["elements"][0]["bg"]["style"], "contour");
    assert!(s.get("cover").is_none() && s["look"]["colors"]["blanc"] == "#ffffff");
    // Ses retouches passent avant le style, et une scène peut avoir la sienne.
    let mine = post(
        r#"{"template":"liste","layout":{"hook":{"elements":[{"type":"text","role":"title","x":3,"y":40,"w":90}]},"only":{"2":{"elements":[]},"0":{"elements":[]},"9":{"elements":[]}}}}"#,
    );
    let s = props(&ws, &game, &mine, &manifest, 300).unwrap();
    assert_eq!(s["style"]["hook"]["elements"][0]["y"], 40.0);
    assert_eq!(s["style"]["scene"]["elements"][1]["role"], "number", "le reste vient du style de son modèle");
    assert_eq!(s["style"]["only"].as_object().unwrap().keys().collect::<Vec<_>>(), ["2"], "seulement les scènes après l'accroche");
    // Le style par défaut du projet, puis la couverture.
    set(&ws, &game.id, "default", "liste").unwrap();
    let s = props(&ws, &game, &post(r#"{"cover":{"kind":"image","at":20}}"#), &manifest, 300).unwrap();
    assert_eq!((s["style"]["scene"]["elements"][1]["role"].as_str(), s["cover"]["frame"].as_u64()), (Some("number"), Some(299)));
    assert!(props(&ws, &game, &post(r#"{"style":"modele"}"#), &manifest, 300).is_none(), "« modele » garde le modèle malgré le style par défaut");
    set(&ws, &game.id, "default", "").unwrap();
    set(&ws, &game.id, "cover", "dessin").unwrap();
    let s = props(&ws, &game, &post("{}"), &manifest, 300).unwrap();
    assert!(s.get("style").is_none());
    assert_eq!(s["cover"]["elements"].as_array().unwrap().len(), base_cover().len());
    // Enregistrer les écrans d'une vidéo comme style du projet.
    let id = save_from(&ws, &game.id, &mine, "Mon style", None).unwrap();
    assert_eq!(id, "mon-style");
    let saved = find(&load(&ws, &game.id), &id).unwrap();
    assert_eq!((saved.hook.elements[0].y, saved.scene.elements.len(), saved.by.as_str()), (40.0, 2, "toi"));
    save_from(&ws, &game.id, &post(r#"{"style":"mon-style"}"#), "", Some("mon-style")).unwrap();
    assert!(save_from(&ws, &game.id, &mine, "", Some("classique")).is_err(), "un style de départ ne se remplace pas");
    assert_eq!(used(&ws, &game.id).get("mon-style"), None);
    let _ = fs::remove_dir_all(&ws.root);
}

/// Une image posée sur la couverture : celle de la médiathèque, ou un fichier qu'Iris n'a pas encore décrit.
#[test]
fn a_cover_shows_its_own_pictures() {
    let ws = workspace("couverture");
    let mut game = crate::engine::plan::tests::game();
    for (id, clip) in [("a", false), ("b", false), ("clip", true)] {
        let mut def = json!({ "file": format!("{id}.png"), "description": "", "zones": { "tout": { "x": 0.5, "y": 0.5, "zoom": 1.0 } } });
        if clip {
            def["video"] = json!({ "duration": 5.0, "audio": false, "moments": {} });
        }
        game.images.insert(id.into(), serde_json::from_value(def).unwrap());
    }
    let dir = crate::engine::config::imports_dir(&ws, &game.id);
    fs::create_dir_all(&dir).unwrap();
    image::RgbaImage::from_pixel(8, 6, image::Rgba([200, 10, 10, 255])).save(dir.join("affiche.png")).unwrap();
    let manifest: Manifest = serde_json::from_value(json!({ "b": { "path": "essai/img/b.jpg", "width": 10, "height": 10 } })).unwrap();
    let cover = |src: &str| post(&json!({ "cover": { "kind": "dessin", "elements": [{ "type": "image", "src": src, "x": 10, "y": 10, "w": 40, "h": 20, "zoom": 2, "focus": [10, 90] }] } }).to_string());

    let s = props(&ws, &game, &cover("b"), &manifest, 300).unwrap();
    assert_eq!((&s["look"]["images"]["b"], &s["cover"]["elements"][0]["zoom"]), (&json!("essai/img/b.jpg"), &json!(2.0)));

    // Le fichier déposé est converti à côté des autres visuels ; absent, il ne casse pas la couverture.
    let s = props(&ws, &game, &cover("@medias/affiche.png"), &manifest, 300).unwrap();
    let rel = s["look"]["images"]["@medias/affiche.png"].as_str().unwrap().to_string();
    assert!(rel.ends_with(".jpg") && ws.assets().join(&rel).is_file(), "{rel}");
    let s = props(&ws, &game, &cover("@medias/absente.png"), &manifest, 300).unwrap();
    assert_eq!(s["look"]["images"], json!({}));

    let wrong = |src: &str| crate::engine::validate::validate_post(&game, &cover(src), &Default::default()).iter().any(|e| e.contains("couverture : image inconnue"));
    assert!(!wrong("b") && !wrong("@medias/affiche.png") && !wrong("@logo"));
    assert!(wrong("partie") && wrong("clip"), "une image supprimée, ou un clip");

    let p = cover("@medias/affiche.png");
    assert!(shows(&p, "affiche", "@medias/affiche.png") && shows(&p, "a", "a.png") && !shows(&p, "c", "c.png"));
    let _ = fs::remove_dir_all(&ws.root);
}

/// Le mode d'emploi donné à Iris suit le moteur : ses exemples se lisent, et il nomme tout ce qui existe.
#[test]
fn the_manual_matches_the_engine() {
    use crate::engine::carousel::{anim, element as el};
    use crate::engine::{blueprint::Blueprint, templates};
    let md = include_str!("../../../../config/prompts/videos.md");
    let example = |name: &str| -> serde_json::Value {
        let start = md.find(&format!("```json {name}\n")).unwrap_or_else(|| panic!("pas d'exemple {name}")) + name.len() + 9;
        serde_json::from_str(&md[start..start + md[start..].find("\n```").unwrap()]).unwrap_or_else(|e| panic!("exemple {name} : {e}"))
    };

    // La vidéo : tous les champs de l'exemple existent (rien ne se perd à la lecture), et elle passe la vérification.
    let raw = example("post");
    let post: Post = serde_json::from_value(raw.clone()).unwrap();
    assert_eq!(serde_json::to_value(&post).unwrap()["scenes"][2]["crop"], raw["scenes"][2]["crop"]);
    assert_eq!(post.scenes[1].speed, Some(1.5));
    assert_eq!(post.scenes[3].transition.as_deref(), Some("volet"));
    assert_eq!(templates::transition_of(&post, 3), Some("volet"));
    let mut blocks = post.scenes[2].blocks.clone();
    el::normalize(&mut blocks);
    assert_eq!(blocks.len(), 1);
    // Avec une médiathèque qui a ces visuels, l'app l'accepte telle quelle.
    let mut game = crate::engine::plan::tests::game();
    let zone = serde_json::json!({ "x": 0.5, "y": 0.5, "zoom": 1.0 });
    for (id, clip) in [("salon", false), ("lettre", false), ("clip-bureau", true)] {
        let mut def = serde_json::json!({ "file": "a", "description": "", "zones": { "ensemble": zone, "fenetre": zone } });
        if clip {
            def["video"] = serde_json::json!({ "duration": 12.0, "audio": false, "moments": {} });
        }
        game.images.insert(id.into(), serde_json::from_value(def).unwrap());
    }
    assert_eq!(crate::engine::validate::validate_post(&game, &post, &Default::default()), Vec::<String>::new());

    // Le modèle : ses trois écrans survivent à la remise au propre, à l'identique.
    let styles: ProjectStyles = serde_json::from_value(example("video-styles.json")).unwrap();
    let mut tidied = styles.clone();
    tidy(&mut tidied);
    let (a, b) = (&styles.styles[0], &tidied.styles[0]);
    assert_eq!((&a.id, &a.hook, &a.scene, &a.end), (&b.id, &b.hook, &b.scene, &b.end));
    let role = |s: &Screen, r: &str| s.elements.iter().any(|e| e.role.as_deref() == Some(r));
    assert!(role(&a.hook, "title") && role(&a.scene, "text") && role(&a.end, "title") && role(&a.end, "text"));
    let model: Blueprint = serde_json::from_value(example("models.json")["models"][0].clone()).unwrap();
    assert!(model.is_video() && model.style.as_deref() == Some(a.id.as_str()) && templates::find(model.montage.as_deref().unwrap()).is_some());

    let named = |id: &str| md.contains(&format!("`{id}`"));
    let ids: Vec<&str> = templates::ALL.iter().map(|t| t.id)
        .chain(base().iter().map(|t| t.id.as_str()))
        .chain(SCREENS.iter().map(|(id, _)| *id))
        .chain(VEILS.iter().copied()).chain(FREEDOMS.iter().copied()).chain(COVERS.iter().copied())
        .chain(el::VIDEO_TEXT_BGS.iter().map(|(id, _)| *id)).chain(el::MARKS.iter().map(|(id, _)| *id))
        .chain(el::FRAMES.iter().map(|(id, _)| *id)).chain(el::COLORS.iter().copied())
        .chain(el::SHAPES.iter().map(|s| s.id))
        .chain(anim::EFFECTS.iter().map(|(id, _)| *id)).chain(anim::BY.iter().map(|(id, _)| *id))
        .chain(templates::TRANSITIONS.iter().map(|(id, _, _)| *id))
        .chain(["image", "text", "seconds", "zone", "crop", "position", "blocks", "say", "reveal", "moment", "start", "speed", "sound", "transition"])
        .collect();
    let missing: Vec<&str> = ids.into_iter().filter(|id| !named(id)).collect();
    assert!(missing.is_empty(), "absents de config/prompts/videos.md : {missing:?}");
}
