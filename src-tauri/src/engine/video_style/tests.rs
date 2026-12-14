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
