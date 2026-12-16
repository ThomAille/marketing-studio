use super::*;
use crate::engine::atelier::{self, detail, list, restore, save_post, Listing};
use crate::engine::chat::{save_store, Author, ChatStore, Item};
use crate::engine::editor;
use crate::engine::state::Direct;
use chrono::Duration;
use std::path::PathBuf;

/// Un projet d'essai, avec la vidéo « duel » dans sa file d'attente et un créneau par jour.
pub fn project(name: &str) -> (PathBuf, Workspace, String) {
    let real = Workspace::locate().unwrap();
    let tmp = std::env::temp_dir().join(format!("tm-atelier-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(tmp.join("config/games")).unwrap();
    fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
    let ws = Workspace::at(&tmp).unwrap();
    let mut form = editor::blank_form();
    form.name = "Essai".into();
    form.kind = "perso".into();
    form.formats = vec!["video".into()];
    form.platforms = vec!["instagram".into()];
    let project = editor::save(&ws, &form).unwrap();
    let dir = ws.game_dir(&project);
    let mut game: Value = serde_json::from_str(&fs::read_to_string(dir.join("game.json")).unwrap()).unwrap();
    game["slots"] = serde_json::json!([{ "days": [1, 2, 3, 4, 5, 6, 7], "time": "18:00" }]);
    let image = |f: &str| serde_json::json!({ "file": f, "description": "Un visuel", "zones": { "ensemble": { "x": 0.5, "y": 0.5, "zoom": 1.0 } } });
    game["images"] = serde_json::json!({ "a": image("a.png"), "b": image("b.png") });
    fs::write(dir.join("game.json"), game.to_string()).unwrap();
    let post = serde_json::json!([{ "id": "duel", "pillar": "defi", "hook": "Un *duel*", "scenes": [{ "image": "a" }, { "image": "b", "text": "Qui gagne ?" }],
        "caption": "Première légende", "hashtags": [], "youtubeTitle": "Un duel" }]);
    fs::write(dir.join("posts.json"), post.to_string()).unwrap();
    (tmp, ws, project)
}

fn mark_as(ws: &Workspace, project: &str, id: &str, status: Status, days: i64) {
    state::update_post(ws, &state::key(project, id), |e| {
        e.status = Some(status);
        e.slot = Some(Utc::now() + Duration::days(days));
    })
    .unwrap();
}

pub fn sent(ws: &Workspace, project: &str, id: &str) {
    mark_as(ws, project, id, Status::Published, 0);
}

/// Une retouche faite dans l'éditeur.
pub fn edit(ws: &Workspace, project: &str, id: &str, caption: &str) {
    let mut post = read_work(ws, project, id).unwrap().unwrap();
    post["caption"] = Value::String(caption.into());
    save_post(ws, project, id, post, None).unwrap();
}

pub async fn validate(ws: &Workspace, project: &str, id: &str) -> String {
    to_calendar(ws, project, id, true).await.unwrap()
}

/// Les fiches de Contenus : (colonne, légende).
fn cards(l: &Listing) -> Vec<(String, String)> {
    let drafts = l.drafts.iter().filter(|d| d.shown).map(|d| ("en cours".to_string(), d.caption.clone()));
    drafts.chain(l.calendar.iter().filter(|c| c.shown).map(|c| (c.status.clone(), c.caption.clone()))).collect()
}

fn card(status: &str, caption: &str) -> Vec<(String, String)> {
    vec![(status.to_string(), caption.to_string())]
}

/// « On modifie un contenu, c'est une nouvelle version » : une seule fiche, du début à la fin.
#[tokio::test]
async fn editing_a_published_video_makes_a_new_version_of_the_same_content() {
    let (tmp, ws, project) = project("versions");
    sent(&ws, &project, "duel");
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("published", "Première légende"));

    // Ouvrir, dix fois : rien ne se crée.
    for _ in 0..10 {
        assert_eq!(open_post(&ws, &project, "duel").unwrap(), "duel");
    }
    let l = list(&ws, &project).unwrap();
    assert_eq!((l.drafts.len(), l.calendar.len()), (1, 1));
    assert_eq!(cards(&l), card("published", "Première légende"));
    assert!(to_calendar(&ws, &project, "duel", true).await.unwrap_err().to_string().contains("déjà publiée"));

    // Modifier : le contenu passe à valider, en version 2.
    edit(&ws, &project, "duel", "Nouvelle légende");
    let l = list(&ws, &project).unwrap();
    assert_eq!(cards(&l), card("en cours", "Nouvelle légende"));
    assert!(l.drafts[0].published.is_some() && l.drafts[0].versions == 2);
    assert_eq!(open_post(&ws, &project, "duel").unwrap(), "duel");

    // Valider : elle part à son tour, et c'est toujours la même fiche.
    assert_eq!(validate(&ws, &project, "duel").await, "duel-v2");
    let l = list(&ws, &project).unwrap();
    assert_eq!(cards(&l), card("planned", "Nouvelle légende"));
    let v2 = l.calendar.iter().find(|c| c.id == "duel-v2").unwrap();
    assert!(v2.planned.is_some() && v2.published.is_some(), "elle dit quand elle part, et qu'elle est déjà sortie");
    for id in ["duel", "duel-v2"] {
        assert_eq!(open_post(&ws, &project, id).unwrap(), "duel", "le même contenu, à sa dernière version");
    }
    let d = detail(&ws, &project, "duel").unwrap();
    assert!(d.in_sync && d.slot.is_some());
    assert_eq!((d.status.as_deref(), d.published_post.as_deref()), (Some("planned"), Some("duel")));
    assert_eq!(d.versions.iter().map(|v| v.state).collect::<Vec<_>>(), [Some("published"), Some("validated")]);

    // Ce qui est sorti n'a pas bougé.
    let saved = config::load_posts(&ws, &project).unwrap();
    assert_eq!(saved.iter().find(|p| p.id == "duel").unwrap().caption, "Première légende");

    // Sortie à son tour, revenir à la toute première version en fait une troisième.
    mark_as(&ws, &project, "duel-v2", Status::Published, 1);
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("published", "Nouvelle légende"));
    restore(&ws, &project, "duel", 1).unwrap();
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("en cours", "Première légende"));
    assert_eq!(validate(&ws, &project, "duel").await, "duel-v3");
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("planned", "Première légende"));
    assert_eq!(open_post(&ws, &project, "duel").unwrap(), "duel");
    let _ = fs::remove_dir_all(&tmp);
}

/// Pas encore sortie, la nouvelle version prend la place de l'ancienne, programmée ou non : une seule part.
#[tokio::test]
async fn a_new_version_replaces_the_one_that_has_not_left() {
    let (tmp, ws, project) = project("replace");
    let id = open_post(&ws, &project, "duel").unwrap();
    edit(&ws, &project, &id, "Deuxième");
    let l = list(&ws, &project).unwrap();
    assert_eq!(cards(&l), card("en cours", "Deuxième"));
    assert!(l.drafts[0].leaving.is_some(), "la version d'avant partirait encore");
    assert_eq!(validate(&ws, &project, &id).await, "duel");

    mark_as(&ws, &project, "duel", Status::Scheduled, 2);
    state::update_post(&ws, &state::key(&project, "duel"), |e| {
        e.direct.insert("instagram".into(), Direct::new(state::DirectState::Waiting, "moi", None));
    })
    .unwrap();
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("scheduled", "Deuxième"));
    assert_eq!(open_post(&ws, &project, "duel").unwrap(), id, "programmée, elle s'ouvre comme les autres");
    edit(&ws, &project, &id, "Troisième");
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("en cours", "Troisième"));
    assert_eq!(validate(&ws, &project, &id).await, "duel");
    let entry = &state::load(&ws).unwrap().posts[&state::key(&project, "duel")];
    assert!(entry.status.is_none() && entry.slot.is_none() && entry.direct.is_empty(), "la programmation d'avant est annulée");
    let posts = config::load_posts(&ws, &project).unwrap();
    assert_eq!(posts.iter().map(|p| p.caption.as_str()).collect::<Vec<_>>(), ["Troisième"]);
    let _ = fs::remove_dir_all(&tmp);
}

/// Le 16 décembre 2026, sur la 0.6.1 : une copie retouchée et validée, des copies vierges à chaque clic.
#[tokio::test]
async fn the_copies_of_before_join_their_content() {
    let (tmp, ws, project) = project("old");
    sent(&ws, &project, "duel");
    let original = serde_json::to_value(&config::load_posts(&ws, &project).unwrap()[0]).unwrap();
    let copy = |id: &str, copy_of: Option<&str>| {
        let mut value = original.clone();
        value["id"] = Value::String(id.into());
        let mut meta = Meta { copy_of: copy_of.map(String::from), ..Meta::default() };
        push_version(&mut meta, "calendrier", Some("Copie".into()), value.clone());
        write_work(&ws, &project, id, &value).unwrap();
        save_meta(&ws, &project, id, &meta).unwrap();
    };
    copy("duel-bis", Some("duel"));
    edit(&ws, &project, "duel-bis", "Sa légende");
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("en cours", "Sa légende"));
    assert_eq!(validate(&ws, &project, "duel-bis").await, "duel-bis");
    copy("duel-bis-2", Some("duel"));
    copy("duel-bis-3", None);

    let l = list(&ws, &project).unwrap();
    assert_eq!(cards(&l), card("planned", "Sa légende"), "une seule fiche : sa version");
    assert!(l.calendar.iter().find(|c| c.id == "duel-bis").unwrap().published.is_some());
    assert_eq!(open_post(&ws, &project, "duel").unwrap(), "duel-bis", "la vidéo publiée s'ouvre à sa dernière version");
    let mut left: Vec<String> = all(&ws, &project).into_iter().map(|(id, _)| id).collect();
    left.sort();
    assert_eq!(left, ["duel-bis"], "les copies vierges sont à la corbeille");

    // Deux copies travaillées : on n'en cache aucune.
    copy("duel-bis-2", Some("duel"));
    edit(&ws, &project, "duel-bis-2", "Une autre");
    assert_eq!(cards(&list(&ws, &project).unwrap()).len(), 2);
    let _ = fs::remove_dir_all(&tmp);
}

/// Iris change la vidéo dans posts.json, depuis Discuter : l'éditeur suit. Il ne perd jamais une retouche en cours.
#[tokio::test]
async fn a_change_made_in_the_reserve_is_a_new_version_too() {
    let (tmp, ws, project) = project("follow");
    let id = open_post(&ws, &project, "duel").unwrap();
    let reserve = |caption: &str| {
        let mut posts = config::load_posts(&ws, &project).unwrap();
        posts[0].caption = caption.into();
        config::save_posts(&ws, &project, &posts).unwrap();
    };
    reserve("Par Iris");
    let l = list(&ws, &project).unwrap();
    assert_eq!(cards(&l), card("planned", "Par Iris"));
    assert_eq!(l.drafts[0].versions, 2);
    assert_eq!(detail(&ws, &project, &id).unwrap().post.unwrap()["caption"], "Par Iris");

    edit(&ws, &project, &id, "À la main");
    reserve("Encore Iris");
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("en cours", "À la main"), "la retouche en cours reste");
    let _ = fs::remove_dir_all(&tmp);
}

/// Un fichier de travail effacé hors de l'app revient à sa dernière version ; une vidéo retirée, non.
#[tokio::test]
async fn a_lost_file_comes_back_from_its_last_version() {
    let (tmp, ws, project) = project("lost");
    let id = open_post(&ws, &project, "duel").unwrap();
    edit(&ws, &project, &id, "Nouvelle légende");
    let file = atelier::work_file(&ws, &project, &id);
    fs::remove_file(&file).unwrap();
    assert_eq!(cards(&list(&ws, &project).unwrap()), card("en cours", "Nouvelle légende"));
    fs::remove_file(&file).unwrap();
    assert_eq!(detail(&ws, &project, &id).unwrap().post.unwrap()["caption"], "Nouvelle légende");
    fs::remove_file(&file).unwrap();
    validate(&ws, &project, &id).await;
    assert_eq!(config::load_posts(&ws, &project).unwrap()[0].caption, "Nouvelle légende");

    remove(&ws, &project, &id).unwrap();
    assert!(list(&ws, &project).unwrap().drafts.is_empty() && !file.exists());
    // Une vidéo jamais écrite reste vide.
    let empty = atelier::create(&ws, &project).unwrap();
    assert!(list(&ws, &project).unwrap().drafts[0].hook.is_none() && !atelier::work_file(&ws, &project, &empty).exists());
    let _ = fs::remove_dir_all(&tmp);
}

/// Choisir une version y mène sans en ajouter ; la suivante naît de la retouche d'après.
#[test]
fn going_back_to_a_version_adds_nothing() {
    let (tmp, ws, project) = project("back");
    let id = open_post(&ws, &project, "duel").unwrap();
    edit(&ws, &project, &id, "Deux");
    edit(&ws, &project, &id, "Trois");
    let seen = || {
        let d = detail(&ws, &project, &id).unwrap();
        (d.versions.iter().map(|v| v.n).collect::<Vec<_>>(), d.current, d.post.unwrap()["caption"].as_str().unwrap().to_string())
    };
    assert_eq!(seen(), (vec![1, 2, 3], Some(3), "Trois".into()));
    atelier::restore(&ws, &project, &id, 2).unwrap();
    assert_eq!(seen(), (vec![1, 2, 3], Some(2), "Deux".into()));
    // Un fichier perdu revient à la version où l'on était, pas à la plus récente.
    fs::remove_file(atelier::work_file(&ws, &project, &id)).unwrap();
    assert_eq!(seen(), (vec![1, 2, 3], Some(2), "Deux".into()));
    // ⌘Z retrouve la version qui dit la même chose.
    edit(&ws, &project, &id, "Trois");
    assert_eq!(seen(), (vec![1, 2, 3], Some(3), "Trois".into()));
    atelier::restore(&ws, &project, &id, 2).unwrap();
    edit(&ws, &project, &id, "Quatre");
    assert_eq!(seen(), (vec![1, 2, 3, 4], Some(4), "Quatre".into()));
    assert!(atelier::restore(&ws, &project, &id, 9).is_err());
    let _ = fs::remove_dir_all(&tmp);
}

/// Les copies qu'ajoutait un retour en arrière jusqu'à la 0.7.0 s'enlèvent.
#[test]
fn copies_made_by_going_back_are_removed() {
    let version = |n: u32, label: Option<&str>, hook: &str| atelier::Version { n, at: Utc::now(), by: "toi".into(), label: label.map(String::from), post: serde_json::json!({ "hook": hook }) };
    let mut meta = Meta { versions: vec![version(1, None, "a"), version(2, None, "b"), version(3, Some("Retour à la version 1"), "a")], ..Meta::default() };
    meta.tidy();
    assert_eq!((meta.versions.len(), meta.shown().map(|v| v.n)), (2, Some(1)));
}

#[test]
fn versions_are_told_by_their_name() {
    for (id, of) in [("duel-bis", Some("duel")), ("duel-bis-3", Some("duel")), ("duel-v2", Some("duel")), ("bisou", None), ("nouvelle-video-1", None), ("avent-vin", None)] {
        assert_eq!(named_after(id).as_deref(), of, "{id}");
    }
    let used: HashSet<String> = ["duel", "duel-bis", "duel-v2"].iter().map(|s| s.to_string()).collect();
    assert_eq!(next_id(&used, "duel-bis"), "duel-v3");
}

/// Les conversations tenues dans les copies d'avant restent à un clic.
#[test]
fn a_content_keeps_the_conversations_of_its_old_copies() {
    let (tmp, ws, project) = project("talks");
    let original = open_post(&ws, &project, "duel").unwrap();
    let posts = config::load_posts(&ws, &project).unwrap();
    let mut meta = Meta { copy_of: Some("duel".into()), ..Meta::default() };
    push_version(&mut meta, "toi", None, serde_json::to_value(&posts[0]).unwrap());
    save_meta(&ws, &project, "duel-bis", &meta).unwrap();
    let mut store = ChatStore::default();
    store.items = vec![Item::Text { author: Author::Human, text: "Souligne le mot du milieu".into(), at: Utc::now(), skill: None, files: vec![] }];
    save_store(&ws, &context(&project, &original), &store).unwrap();
    let found = talks(&ws, &project, "duel-bis", &posts);
    assert_eq!(found.iter().map(|t| (t.id.as_str(), t.origin, t.messages)).collect::<Vec<_>>(), vec![(original.as_str(), true, 1)]);
    assert!(talks(&ws, &project, &original, &posts).is_empty());
    let _ = fs::remove_dir_all(&tmp);
}
