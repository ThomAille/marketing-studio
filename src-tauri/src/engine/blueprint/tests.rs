use super::*;
use crate::engine::carousel;
use crate::engine::carousel::element::Element;
use crate::engine::drafts;

fn workspace(tag: &str) -> (Workspace, String) {
    let real = Workspace::locate().unwrap();
    let tmp = std::env::temp_dir().join(format!("tm-modeles-{tag}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(tmp.join("config/games")).unwrap();
    fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
    let ws = Workspace::at(&tmp).unwrap();
    let mut form = super::super::editor::blank_form();
    form.name = "Livres".into();
    form.kind = "perso".into();
    form.formats = vec!["carousel".into()];
    form.platforms = vec!["instagram".into()];
    let project = super::super::editor::save(&ws, &form).unwrap();
    (ws, project)
}

fn types(spec: &[(u8, u8)]) -> Vec<SlideType> {
    spec.iter().enumerate().map(|(i, (min, max))| SlideType { id: format!("t{i}"), name: format!("T{i}"), layout: "texte".into(), min: *min, max: *max, was: Vec::new() }).collect()
}

#[test]
fn a_plan_fills_repeating_types_first() {
    let t = types(&[(1, 1), (2, 5), (1, 1)]);
    assert_eq!(plan(&t, 4), [0, 1, 1, 2]);
    assert_eq!(plan(&t, 6), [0, 1, 1, 1, 1, 2]);
    // Plus que le modèle n'en admet : on s'arrête à son maximum.
    assert_eq!(plan(&t, 12), [0, 1, 1, 1, 1, 1, 2]);
    // Trop peu : on retire au milieu, la couverture et la fin restent.
    assert_eq!(plan(&t, 2), [0, 2]);
    assert_eq!(plan(&types(&[(1, 1), (0, 6)]), 3), [0, 1, 1]);
    assert!(plan(&[], 3).is_empty());
}

#[test]
fn base_models_draw_base_layouts() {
    let ids: Vec<&str> = base().iter().map(|b| b.id.as_str()).collect();
    assert!(ids.contains(&"classique") && ids.contains(&"video-liste"));
    for b in base().iter().filter(|b| !b.is_video()) {
        assert!(b.types.iter().all(|t| layouts::base().iter().any(|l| l.id == t.layout)), "{}", b.id);
        assert!(b.start_count() <= limit(&b.format));
    }
    assert_eq!(base().iter().find(|b| b.id == "classique").unwrap().start_count(), 5);
}

#[test]
fn project_models_are_kept_tidy() {
    let (ws, project) = workspace("tidy");
    fs::write(
        file(&ws, &project),
        r#"{"models":[
          {"id":"Énigme","name":" Énigme ","format":"carousel","by":"toi","types":[{"name":"Couverture","layout":"couverture","min":1,"max":1},{"name":"Témoin","layout":"texte","min":7,"max":3},{"name":"Sans page","layout":""}]},
          {"name":"Vidéo","format":"video","montage":"inconnu","types":[{"name":"x","layout":"texte"}]},
          {"name":"Rien","format":"carousel","types":[]},
          {"name":"Image","format":"image","types":[{"name":"Affiche","layout":"plein-cadre","min":1,"max":9}]},
          {"name":"Inconnu","format":"podcast","types":[{"name":"x","layout":"texte"}]},
          "cassé"
        ]}"#,
    )
    .unwrap();
    let p = load(&ws, &project);
    assert_eq!(p.models.iter().map(|b| (b.id.as_str(), b.by.as_str())).collect::<Vec<_>>(), [("enigme", "toi"), ("video", "claude"), ("image", "claude")]);
    let e = &p.models[0];
    assert_eq!(e.types.iter().map(|t| (t.id.as_str(), t.min, t.max)).collect::<Vec<_>>(), [("couverture", 1, 1), ("temoin", 3, 3)]);
    assert_eq!((p.models[1].types.len(), p.models[1].montage.as_deref()), (0, Some("classique")));
    assert_eq!(p.models[2].types[0].max, 1, "un post image n'a qu'une diapositive");
    // Ceux du projet d'abord, puis ceux de départ.
    assert_eq!(all(&ws, &project).len(), 3 + base().len());
    let _ = fs::remove_dir_all(ws.root);
}

#[test]
fn a_content_takes_a_model_and_keeps_its_words() {
    let (ws, project) = workspace("appliquer");
    let b = find(&ws, &project, "classique").unwrap();
    let empty = Design::default();
    let (d, _) = apply(&ws, &project, &empty, &b, "@livres").unwrap();
    assert_eq!(d.slides.iter().map(|s| s.layout.as_str()).collect::<Vec<_>>(), ["couverture", "texte", "texte", "texte", "fin"]);
    assert_eq!(d.model.as_deref(), Some("classique"));
    assert_eq!(types_of(&d, &b), [Some(0), Some(1), Some(1), Some(1), Some(2)]);
    // Un contenu de deux diapositives en prend trois (un de chaque type), et garde son titre.
    let two = Design { slides: vec![SlideDesign { layout: "texte".into(), title: "Le salon".into(), ..Default::default() }, SlideDesign::default()], ..Default::default() };
    let (d, _) = apply(&ws, &project, &two, &b, "@livres").unwrap();
    assert_eq!(d.slides.len(), 3);
    let title = d.slides[0].elements.as_ref().unwrap().iter().find(|e| e.role.as_deref() == Some("title")).unwrap();
    assert_eq!(title.text, "Le salon");
    // Les textes ne comptent pas comme une retouche ; déplacer un calque, si.
    let cover = layouts::base_of("couverture");
    assert!(touched(&d.slides[0], cover).is_empty());
    let mut moved = d.slides[0].clone();
    moved.elements.as_mut().unwrap()[1].x += 5.0;
    moved.elements.as_mut().unwrap().push(Element { id: "ajout".into(), kind: "shape".into(), ..Default::default() });
    assert_eq!(touched(&moved, cover), ["e2", "ajout"]);
    let _ = fs::remove_dir_all(ws.root);
}

#[test]
fn a_model_is_edited_in_a_hidden_draft() {
    let (ws, project) = workspace("edition");
    // Un brouillon qui suit le modèle de départ « Classique ».
    let content = carousel::create(&ws, &project, Some("instagram"), "carousel").unwrap();
    let b = find(&ws, &project, "classique").unwrap();
    let (d, _) = apply(&ws, &project, &Design::default(), &b, "@livres").unwrap();
    carousel::save(&ws, &project, &content, &d, None, None).unwrap();

    let draft = edit_draft(&ws, &project, "classique").unwrap();
    assert!(drafts::list(&ws).unwrap().iter().all(|d| d.id != draft), "caché de la liste des brouillons");
    let (mut e, _) = carousel::load(&ws, &project, &draft).unwrap();
    assert_eq!(e.slides.iter().map(|s| s.part.as_ref().unwrap().name.as_str()).collect::<Vec<_>>(), ["Couverture", "Idée", "Fin"]);
    // On déplace le titre de l'idée : seule sa mise en page devient une copie, les autres restent celles de départ.
    let title = e.slides[1].elements.as_mut().unwrap().iter_mut().find(|x| x.role.as_deref() == Some("title")).unwrap();
    title.y = 20.0;
    carousel::put(&ws, &project, &draft, &e).unwrap();
    let saved = save_draft(&ws, &project, &draft, true).unwrap();
    assert_eq!((saved.id.as_str(), saved.updated, saved.kept), ("classique", 1, 0));
    let m = find(&ws, &project, "classique").unwrap();
    assert_eq!(m.by, "toi");
    assert_eq!((m.types[0].layout.as_str(), m.types[2].layout.as_str()), ("couverture", "fin"));
    assert_ne!(m.types[1].layout, "texte");
    assert_eq!(m.types[1].was, ["texte"]);
    // Le brouillon a suivi : ses idées dessinent la nouvelle mise en page, rien n'y compte comme retouché.
    let d = carousel::read_design(&ws, &project, &content).unwrap();
    assert_eq!(types_of(&d, &m), [Some(0), Some(1), Some(1), Some(1), Some(2)]);
    let now = layouts::all(&ws, &project);
    let idea = now.iter().find(|l| l.id == m.types[1].layout).unwrap();
    assert!(touched(&d.slides[2], idea).is_empty());
    assert_eq!(used(&ws, &project).get("classique"), Some(&1));

    // Retouchée une deuxième fois, la copie change sur place (elle n'est qu'à ce modèle).
    let draft = edit_draft(&ws, &project, "classique").unwrap();
    let (mut e, _) = carousel::load(&ws, &project, &draft).unwrap();
    e.slides[1].background = Some("vive".into());
    carousel::put(&ws, &project, &draft, &e).unwrap();
    save_draft(&ws, &project, &draft, false).unwrap();
    let again = find(&ws, &project, "classique").unwrap();
    assert_eq!(again.types[1].layout, m.types[1].layout);
    close_draft(&ws, &project, &draft).unwrap();
    assert!(!carousel::exists(&ws, &project, &draft));
    assert!(close_draft(&ws, &project, &content).is_err(), "un contenu ne se ferme pas comme un modèle");

    // Retiré du projet, le modèle de départ revient.
    remove(&ws, &project, "classique").unwrap();
    assert_eq!(find(&ws, &project, "classique").unwrap().by, "app");
    let _ = fs::remove_dir_all(ws.root);
}

#[test]
fn a_content_becomes_a_model() {
    let (ws, project) = workspace("depuis");
    let id = carousel::create(&ws, &project, Some("instagram"), "carousel").unwrap();
    let fixed = |layout: &str, title: &str| SlideDesign { layout: layout.into(), title: title.into(), ..Default::default() };
    let d = Design { slides: vec![fixed("couverture", "Trois témoins"), fixed("texte", "Le cuisinier"), fixed("texte", "La reine"), fixed("fin", "À demain")], ..Default::default() };
    carousel::save(&ws, &project, &id, &d, None, None).unwrap();
    let m = from_design(&ws, &project, "Énigme", "carousel", &d, "Une énigme en trois temps", None, Some(&id)).unwrap();
    assert_eq!(m, "enigme");
    let b = find(&ws, &project, "enigme").unwrap();
    assert_eq!(b.types.iter().map(|t| (t.name.as_str(), t.min, t.max)).collect::<Vec<_>>(), [("Couverture", 1, 1), ("Titre et texte", 1, 6), ("Appel à l'action", 1, 1)]);
    assert!(b.types.iter().all(|t| layouts::load(&ws, &project).layouts.iter().any(|l| l.id == t.layout)), "des copies au modèle");
    let after = carousel::read_design(&ws, &project, &id).unwrap();
    assert_eq!(after.model.as_deref(), Some("enigme"));
    assert_eq!(types_of(&after, &b), [Some(0), Some(1), Some(1), Some(2)]);
    // Une copie, puis ses réglages.
    let copy = duplicate(&ws, &project, "enigme", "").unwrap();
    settings(&ws, &project, &copy, &Settings { name: Some("Énigme courte".into()), pillar: Some("Énigme".into()), ..Default::default() }).unwrap();
    let c = find(&ws, &project, &copy).unwrap();
    assert_eq!((c.name.as_str(), c.pillar.as_str(), c.types.len()), ("Énigme courte", "Énigme", 3));
    assert!(settings(&ws, &project, &copy, &Settings { name: Some(" ".into()), ..Default::default() }).is_err());
    assert!(from_design(&ws, &project, "Vidéo", "video", &d, "", None, None).is_err());
    let _ = fs::remove_dir_all(ws.root);
}

#[test]
fn a_new_content_starts_from_a_model() {
    let (ws, project) = workspace("utiliser");
    let id = create_content(&ws, &project, "chiffres", Some("instagram")).unwrap();
    let d = carousel::read_design(&ws, &project, &id).unwrap();
    assert_eq!((d.model.as_deref(), d.slides.len()), (Some("chiffres"), 5));
    assert!(create_content(&ws, &project, "video-liste", None).is_err(), "une vidéo se crée dans l'Atelier");
    // Un post image ne prend pas un modèle de carrousel ; un modèle d'image, si.
    let image = carousel::create(&ws, &project, Some("instagram"), "image").unwrap();
    assert!(apply_to(&ws, &project, &image, "classique").is_err());
    apply_to(&ws, &project, &image, "citation").unwrap();
    assert_eq!(carousel::read_design(&ws, &project, &image).unwrap().slides[0].layout, "citation");
    // Un nouveau modèle part d'une copie de celui de départ, ouvert dans un brouillon d'édition.
    let draft = create_model(&ws, &project, "story", "Coulisses", None).unwrap();
    assert_eq!(drafts::field(&ws, &project, &draft, "model").as_deref(), Some("coulisses"));
    let m = find(&ws, &project, "coulisses").unwrap();
    assert_eq!((m.format.as_str(), m.types.len(), m.when.as_str()), ("story", 2, ""));
    // Un modèle de vidéo n'a pas d'éditeur : il part du montage classique et se règle (style, montage) sans brouillon.
    let video = create_model(&ws, &project, "video", "Énigme du soir", None).unwrap();
    let v = find(&ws, &project, &video).unwrap();
    assert_eq!((v.format.as_str(), v.montage.as_deref(), v.by.as_str()), ("video", Some("classique"), "toi"));
    settings(&ws, &project, &video, &Settings { montage: Some("liste".into()), ..Default::default() }).unwrap();
    assert_eq!(find(&ws, &project, &video).unwrap().montage.as_deref(), Some("liste"));
    assert!(settings(&ws, &project, &video, &Settings { montage: Some("inconnu".into()), ..Default::default() }).is_err());
    assert!(settings(&ws, &project, "coulisses", &Settings { montage: Some("liste".into()), ..Default::default() }).is_err(), "un carrousel n'a pas de montage");
    assert!(create_model(&ws, &project, "affiche", "Non", None).is_err(), "format inconnu");
    let _ = fs::remove_dir_all(ws.root);
}

#[test]
fn a_retouched_slide_goes_into_its_model() {
    let (ws, project) = workspace("prendre");
    let id = create_content(&ws, &project, "classique", Some("instagram")).unwrap();
    let mut d = carousel::read_design(&ws, &project, &id).unwrap();
    // La deuxième idée est retouchée : son titre descend.
    d.slides[2].elements.as_mut().unwrap().iter_mut().find(|e| e.role.as_deref() == Some("title")).unwrap().y = 60.0;
    carousel::save(&ws, &project, &id, &d, None, None).unwrap();
    let b = find(&ws, &project, "classique").unwrap();
    assert!(!view::following(&ws, &project, &d, "carousel").0.unwrap().touched[2].is_empty());
    let saved = take_slide(&ws, &project, &id, 2, Some("idee"), "", true).unwrap();
    assert_eq!(saved.updated, 1, "les autres idées du brouillon suivent");
    let after = carousel::read_design(&ws, &project, &id).unwrap();
    let f = view::following(&ws, &project, &after, "carousel").0.unwrap();
    assert!(f.touched.iter().all(|t| t.is_empty()), "{:?}", f.touched);
    assert_ne!(find(&ws, &project, "classique").unwrap().types[1].layout, b.types[1].layout);
    // Une diapositive libre ajoutée à la main devient un type, placé après celui d'avant.
    let mut d = after.clone();
    d.slides.insert(1, SlideDesign { layout: "citation".into(), elements: Some(layouts::base_of("citation").elements.clone()), ..Default::default() });
    carousel::save(&ws, &project, &id, &d, None, None).unwrap();
    take_slide(&ws, &project, &id, 1, None, "Citation", false).unwrap();
    let m = find(&ws, &project, "classique").unwrap();
    assert_eq!(m.types.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(), ["Couverture", "Citation", "Idée", "Fin"]);
    let d = carousel::read_design(&ws, &project, &id).unwrap();
    assert_eq!(types_of(&d, &m)[1], Some(1));
    let _ = fs::remove_dir_all(ws.root);
}

#[test]
fn a_video_model_is_edited_on_a_sample_video() {
    use crate::engine::atelier;
    let (ws, project) = workspace("video");
    // Sans image, pas de vidéo d'exemple.
    assert!(edit_video(&ws, &project, "video-classique").unwrap_err().to_string().contains("médiathèque"));
    // La vidéo d'exemple du modèle de départ « Classique », la scène retouchée (fond papier) et un autre montage.
    let mut post = serde_json::json!({
        "id": "exemple", "pillar": "exemple", "template": "classique", "style": "classique", "hook": "Accroche",
        "scenes": [{ "image": "a" }, { "image": "b", "text": "Texte" }], "caption": "", "hashtags": [], "youtubeTitle": "",
    });
    let draft = atelier::create_for_model(&ws, &project, "video-classique", post.clone()).unwrap();
    assert_eq!(atelier::draft_of_model(&ws, &project, "video-classique").as_deref(), Some(draft.as_str()));
    assert!(atelier::list(&ws, &project).unwrap().drafts.is_empty(), "l'exemple n'est pas un contenu");
    let mut scene = video_style::base_of_template(Some("classique")).scene.clone();
    scene.background = Some("papier".into());
    post["layout"] = serde_json::json!({ "scene": scene });
    post["template"] = "liste".into();
    atelier::save_post(&ws, &project, &draft, post, None).unwrap();
    let id = save_video(&ws, &project, &draft, &Settings { when: Some("Le soir".into()), ..Default::default() }).unwrap();
    // Le style de départ ne change pas : le modèle, devenu celui du projet, en a une copie à son nom.
    let m = find(&ws, &project, &id).unwrap();
    assert_eq!((m.by.as_str(), m.montage.as_deref(), m.when.as_str()), ("toi", Some("liste"), "Le soir"));
    let st = video_style::find(&video_style::load(&ws, &project), m.style.as_deref().unwrap()).unwrap();
    assert_eq!((st.by.as_str(), st.name.as_str(), st.scene.background.as_deref()), ("toi", "Classique", Some("papier")));
    assert!(atelier::model_of(&ws, &project, &draft).is_none(), "l'exemple s'efface");
    // Retouché de nouveau, le style du projet, à ce modèle seul, se met à jour sur place.
    let again = atelier::create_for_model(&ws, &project, &id, serde_json::json!({
        "id": "exemple", "pillar": "exemple", "style": st.id, "hook": "A", "scenes": [{ "image": "a" }, { "image": "b" }], "caption": "", "hashtags": [], "youtubeTitle": "",
        "layout": { "hook": { "background": "sombre", "elements": [] } },
    })).unwrap();
    save_video(&ws, &project, &again, &Settings::default()).unwrap();
    assert_eq!(find(&ws, &project, &id).unwrap().style, Some(st.id.clone()));
    assert_eq!(video_style::load(&ws, &project).styles.len(), 1);
    // Un style du projet qu'aucun modèle n'utilise est dans la galerie, et devient un modèle à la première retouche.
    let mut p = video_style::load(&ws, &project);
    p.styles.push(video_style::VideoStyle { name: "Carnet".into(), by: "toi".into(), ..st.clone() });
    p.styles.last_mut().unwrap().id = String::new();
    video_style::store(&ws, &project, &p).unwrap();
    let loose = video_style::load(&ws, &project).styles.iter().find(|s| s.name == "Carnet").unwrap().id.clone();
    let g = view::gallery(&ws, &project, "").unwrap();
    assert!(g.models.iter().any(|t| t.loose && t.model.id == format!("{LOOSE_STYLE}{loose}")));
    let adopted = adopt(&ws, &project, &format!("{LOOSE_STYLE}{loose}")).unwrap();
    assert_eq!(find(&ws, &project, &adopted).unwrap().style.as_deref(), Some(loose.as_str()));
    assert!(!view::gallery(&ws, &project, "").unwrap().models.iter().any(|t| t.loose));
    // Une vidéo réussie devient un modèle : ses écrans dans un nouveau style, son montage.
    let video = atelier::create(&ws, &project).unwrap();
    atelier::save_post(&ws, &project, &video, serde_json::json!({
        "id": "v", "pillar": "p", "template": "recit", "style": "recit", "hook": "A", "scenes": [{ "image": "a" }, { "image": "b" }], "caption": "", "hashtags": [], "youtubeTitle": "",
        "layout": { "end": { "background": "papier", "elements": [] } },
    }), None).unwrap();
    let m = from_video(&ws, &project, &video, "Veillée", None).unwrap();
    assert_eq!((m.name.as_str(), m.montage.as_deref(), m.by.as_str()), ("Veillée", Some("recit"), "toi"));
    assert!(video_models(&ws, &project).iter().any(|b| b.id == m.id && b.style == m.style));
    let _ = fs::remove_dir_all(ws.root);
}
