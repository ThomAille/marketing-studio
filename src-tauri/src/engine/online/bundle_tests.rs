use super::*;
use crate::engine::config::{Card, ImageDef, Rect};

/// Un dossier de travail jetable avec un projet vide (« Boutique »).
fn workspace(name: &str) -> (Workspace, String) {
    let real = Workspace::locate().unwrap();
    let tmp = std::env::temp_dir().join(format!("tm-online-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(tmp.join("config/games")).unwrap();
    fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
    let ws = Workspace::at(&tmp).unwrap();
    let mut form = crate::engine::editor::blank_form();
    form.name = "Boutique".into();
    form.kind = "perso".into();
    let project = crate::engine::editor::save(&ws, &form).unwrap();
    (ws, project)
}

fn png(path: &Path, w: u32, h: u32) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    image::RgbImage::from_fn(w, h, |x, _| image::Rgb([if x < w / 2 { 200 } else { 40 }, 120, 60])).save(path).unwrap();
}

fn draft(ws: &Workspace, p: &str, id: &str, header: &str, body: &str) {
    let dir = ws.game_dir(p).join("drafts");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join(format!("{id}.md")), format!("---\n{header}\n---\n\n{body}\n")).unwrap();
}

#[test]
fn reads_everything_that_leaves_and_says_what_stays() {
    let (ws, p) = workspace("read");
    let imports = config::imports_dir(&ws, &p);
    png(&imports.join("vase.png"), 1200, 900);
    png(&imports.join("Bouquet d'été.png"), 1000, 1000);
    let mut media = config::load_media(&ws, &p);
    media.images.insert("vase".into(), ImageDef { file: "@medias/vase.png".into(), description: "Un vase bleu".into(), ..Default::default() });
    media.images.insert("perdu".into(), ImageDef { file: "@medias/perdu.png".into(), description: "Plus là".into(), ..Default::default() });
    media.folders.push(LibraryFolder { id: "ete".into(), name: "Été".into(), ..Default::default() });
    media.cards.insert("vase".into(), Card { folder: Some("ete".into()), tags: vec!["Bleu".into()], description: Some("Le vase de l'entrée".into()) });
    media.cards.insert("@medias/Bouquet d'été.png".into(), Card { tags: vec!["Fleurs".into()], ..Default::default() });
    config::save_media(&ws, &p, &media).unwrap();

    draft(&ws, &p, "bonjour", "channel: linkedin\ntitle: Bonjour\nstatus: draft", "Bonjour à tous");
    fs::write(ws.game_dir(&p).join("drafts/bonjour.slides.json"), r#"{"slides":[]}"#).unwrap();
    draft(&ws, &p, "merci", "channel: comment\nnetwork: instagram", "Merci !");
    draft(&ws, &p, "fil", "channel: reddit\ntitle: Un fil", "Texte");
    draft(&ws, &p, "edition", "channel: instagram\nmodel: annonce", "");
    fs::write(ws.game_dir(&p).join("posts.json"), r#"[{"id":"v1","pillar":"p","hook":"h","scenes":[],"caption":"c","youtubeTitle":"t"}]"#).unwrap();

    let project = read(&ws, &p).unwrap();
    assert_eq!(project.name, "Boutique");
    let keys: Vec<&str> = project.media.iter().map(|m| m.key.as_str()).collect();
    assert_eq!(keys, ["vase", "bouquet-d-ete"]);
    let vase = &project.media[0];
    assert_eq!((vase.description.as_str(), vase.folder.as_deref(), vase.tags.as_slice(), vase.edited), ("Le vase de l'entrée", Some("ete"), &["Bleu".to_string()][..], true));
    // Le fichier pas encore décrit part avec sa fiche.
    let bouquet = &project.media[1];
    assert_eq!((bouquet.file.as_str(), bouquet.tags.as_slice(), bouquet.size), ("@medias/Bouquet d'été.png", &["Fleurs".to_string()][..], Some((1000, 1000))));
    assert_eq!(project.folders.len(), 1);

    assert_eq!(project.contents.len(), 1);
    let post = &project.contents[0];
    assert_eq!((post.id.as_str(), post.header["channel"].as_str(), post.body.as_str()), ("bonjour", "linkedin", "Bonjour à tous"));
    assert!(post.design.is_some());
    assert_eq!(project.films.iter().map(|f| f.id.as_str()).collect::<Vec<_>>(), ["v1"]);
    assert_eq!(
        project.stays,
        [
            "1 visuel dont le fichier n’est plus sur ce Mac",
            "1 brouillon Reddit, Discord ou d’article",
            "1 réponse aux commentaires",
        ]
    );
    let _ = fs::remove_dir_all(&ws.root);
}

#[test]
fn reduces_big_photos_and_keeps_small_ones() {
    let tmp = std::env::temp_dir().join(format!("tm-online-prepare-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    let medium = |file: &Path| Medium {
        key: "k".into(),
        file: "k.png".into(),
        source: file.to_path_buf(),
        poster: None,
        clip: false,
        size: None,
        description: String::new(),
        zones: BTreeMap::new(),
        hidden: Vec::new(),
        kind: None,
        usable: true,
        video: None,
        folder: None,
        tags: Vec::new(),
        edited: false,
    };
    let big = tmp.join("grand.png");
    png(&big, 3000, 1500);
    let out = prepare(&medium(&big), &tmp, 1).unwrap();
    assert_eq!((out.mime, out.size), ("image/jpeg", Some((2400, 1200))));
    assert_eq!(image::image_dimensions(&out.file).unwrap(), (2400, 1200));
    assert_eq!(image::image_dimensions(out.thumb.as_ref().unwrap()).unwrap(), (480, 240));
    assert!(out.average.as_deref().is_some_and(|a| a.starts_with('#') && a.len() == 7));

    let small = tmp.join("petit.png");
    png(&small, 800, 600);
    let out = prepare(&medium(&small), &tmp, 2).unwrap();
    assert_eq!((out.file.as_path(), out.mime, out.size), (small.as_path(), "image/png", Some((800, 600))));

    let odd = tmp.join("son.wav");
    fs::write(&odd, b"RIFF").unwrap();
    assert!(prepare(&medium(&odd), &tmp, 3).unwrap_err().to_string().contains("format que la version en ligne ne lit pas"));
    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn payload_leaves_out_what_did_not_leave() {
    let (ws, p) = workspace("payload");
    png(&config::imports_dir(&ws, &p).join("a.png"), 900, 900);
    png(&config::imports_dir(&ws, &p).join("b.png"), 900, 900);
    png(&config::imports_dir(&ws, &p).join("solution.png"), 900, 900);
    let mut media = config::load_media(&ws, &p);
    let spoilers = vec![Rect { x: 0.5, y: 0.25, w: 0.5, h: 0.125 }];
    media.images.insert("solution".into(), ImageDef { file: "@medias/solution.png".into(), spoilers, ..Default::default() });
    config::save_media(&ws, &p, &media).unwrap();
    let project = read(&ws, &p).unwrap();
    let body = payload(&project, &[Some("upload:1".into()), Some("upload:3".into()), None], &[("fonts/Titre.ttf".into(), "upload:2".into())], true);
    assert_eq!(body["slug"], p.as_str());
    assert_eq!(body["media"].as_array().unwrap().len(), 2);
    // Les visuels décrits d'abord : celui qui donne une réponse part avec ce qu'il cache, l'autre sans rien.
    assert_eq!((&body["media"][0]["ref"], &body["media"][0]["path"]), (&"solution".into(), &"upload:1".into()));
    assert_eq!(body["media"][0]["hidden"], serde_json::json!([{ "x": 0.5, "y": 0.25, "w": 0.5, "h": 0.125 }]));
    assert_eq!((&body["media"][1]["ref"], &body["media"][1]["hidden"]), (&"a".into(), &serde_json::json!([])));
    assert_eq!(body["fonts"][0]["name"], "fonts/Titre.ttf");
    assert_eq!(body["replace"], true);
    let _ = fs::remove_dir_all(&ws.root);
}

#[test]
fn reads_drafts_like_the_app_writes_them() {
    let (header, body) = parse_draft("---\nchannel: instagram\ntitle: Un titre : avec deux-points\n---\n\n  Le texte\n\n");
    assert_eq!(header["title"], "Un titre : avec deux-points");
    assert_eq!(body, "Le texte");
    assert_eq!(parse_draft("Sans en-tête").1, "Sans en-tête");
}
