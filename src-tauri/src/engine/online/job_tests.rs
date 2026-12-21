//! De bout en bout, contre le Worker local d'Iris by Nakiros (`pnpm dev` dans son dépôt) :
//!   IRIS_ONLINE_URL=http://127.0.0.1:8787 cargo test --lib online::job -- --ignored
//! Un compte jetable est créé, relié, rempli, puis supprimé.

use super::*;
use crate::engine::config::{self, ImageDef, Rect};
use serde_json::{json, Value};
use std::fs;
use std::time::Duration;

fn workspace() -> (Workspace, String) {
    let real = Workspace::locate().unwrap();
    let tmp = std::env::temp_dir().join(format!("tm-online-job-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(tmp.join("config/games")).unwrap();
    fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
    let ws = Workspace::at(&tmp).unwrap();
    let mut form = crate::engine::editor::blank_form();
    form.name = "Atelier de Lou".into();
    form.kind = "perso".into();
    let project = crate::engine::editor::save(&ws, &form).unwrap();
    let imports = config::imports_dir(&ws, &project);
    fs::create_dir_all(&imports).unwrap();
    image::RgbImage::from_fn(3000, 2000, |x, y| image::Rgb([(x % 255) as u8, (y % 255) as u8, 90])).save(imports.join("vitrine.png")).unwrap();
    image::RgbImage::from_fn(900, 900, |_, _| image::Rgb([30, 90, 160])).save(imports.join("bol.png")).unwrap();
    let mut media = config::load_media(&ws, &project);
    let spoilers = vec![Rect { x: 0.5, y: 0.25, w: 0.5, h: 0.125 }];
    media.images.insert("vitrine".into(), ImageDef { file: "@medias/vitrine.png".into(), description: "La vitrine".into(), spoilers, ..Default::default() });
    config::save_media(&ws, &project, &media).unwrap();
    let drafts = ws.game_dir(&project).join("drafts");
    fs::create_dir_all(&drafts).unwrap();
    fs::write(drafts.join("bonjour.md"), "---\nchannel: linkedin\ntitle: Bonjour\nstatus: draft\n---\n\nBonjour à tous\n").unwrap();
    fs::write(drafts.join("fil.md"), "---\nchannel: reddit\ntitle: Un fil\n---\n\nTexte\n").unwrap();
    fs::write(ws.game_dir(&project).join("posts.json"), r#"[{"id":"visite","pillar":"p","hook":"La visite","scenes":[{"image":"vitrine"}],"caption":"Venez","youtubeTitle":"La visite"}]"#).unwrap();
    (ws, project)
}

async fn wait_for(what: &str, mut done: impl FnMut() -> bool) {
    for _ in 0..120 {
        if done() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    panic!("{what} : trop long");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "demande le Worker local d'Iris by Nakiros (IRIS_ONLINE_URL)"]
async fn copies_a_project_into_a_new_account() {
    let url = std::env::var("IRIS_ONLINE_URL").expect("IRIS_ONLINE_URL");
    let (ws, p) = workspace();
    let http = reqwest::Client::new();
    let email = format!("essai-relier-{}@exemple.fr", std::process::id());
    let password = "mot-de-passe-solide";
    let res = http.post(format!("{url}/api/auth/sign-up/email")).header("origin", &url).json(&json!({ "email": email, "password": password, "name": "Essai" })).send().await.unwrap();
    assert!(res.status().is_success(), "inscription : {}", res.text().await.unwrap());
    let cookie = res.headers().get_all("set-cookie").iter().filter_map(|v| v.to_str().ok()?.split(';').next().map(String::from)).collect::<Vec<_>>().join("; ");
    let call = |path: &str, body: Value| http.post(format!("{url}{path}")).header("origin", &url).header("cookie", &cookie).json(&body).send();

    // Relier : le code, « Autoriser » comme le ferait la page /relier, puis la clé.
    let linking = super::super::start_link(&ws).await.unwrap();
    assert!(linking.url.contains(&format!("/relier?code={}", linking.code)));
    assert!(call("/api/desk/approve", json!({ "code": linking.code, "allow": true })).await.unwrap().status().is_success());
    wait_for("le lien", || super::super::linked(&ws).is_some()).await;
    assert_eq!(super::super::linked(&ws).unwrap().0.email, email);

    // Copier.
    start(&ws, vec![Wanted { id: p.clone(), replace: false, complete: false, again: Vec::new() }]).unwrap();
    wait_for("la copie", || !running()).await;
    let run = current().unwrap().runs.remove(0);
    assert_eq!(run.step, "done", "{run:?}");
    assert_eq!((run.media, run.contents, run.skipped.len()), (2, 1, 0), "{run:?}");
    // Un compte neuf est en Gratuit : sa vidéo ne part pas, c'est dit, et le reste est copié.
    assert_eq!(run.stays[0], "1 brouillon Reddit, Discord ou d’article");
    assert!(run.stays[1].starts_with("1 vidéo : Les vidéos") && run.stays[1].contains("offre Pro"), "{run:?}");
    assert!(run.upgrade && run.videos == 0);

    // En ligne : le projet, ses deux visuels (la vitrine réduite à 2400 px), son post.
    let projects: Value = call("/api/projects", json!({})).await.unwrap().json().await.unwrap();
    let online = projects.as_array().unwrap().iter().find(|x| x["id"] == p.as_str()).expect("projet en ligne");
    assert_eq!(online["media"].as_array().unwrap().len(), 2);
    let vitrine = online["media"].as_array().unwrap().iter().find(|m| m["id"] == "vitrine").unwrap();
    assert_eq!((vitrine["width"].as_u64(), vitrine["description"].as_str()), (Some(2400), Some("La vitrine")));
    assert_eq!(vitrine["hidden"], json!([{ "x": 0.5, "y": 0.25, "w": 0.5, "h": 0.125 }]));

    // Une seconde fois sans remplacer : refusé avant le moindre envoi.
    clear();
    start(&ws, vec![Wanted { id: p.clone(), replace: false, complete: false, again: Vec::new() }]).unwrap();
    wait_for("le refus", || !running()).await;
    let again = current().unwrap().runs.remove(0);
    assert_eq!(again.step, "failed");
    assert!(again.error.as_deref().unwrap_or("").contains("déjà en ligne"), "{again:?}");

    // « Ajouter ce qui manque » : le projet en ligne reste, un nouveau brouillon le rejoint.
    clear();
    fs::write(ws.game_dir(&p).join("drafts/bonsoir.md"), "---\nchannel: linkedin\ntitle: Bonsoir\nstatus: draft\n---\n\nBonsoir\n").unwrap();
    start(&ws, vec![Wanted { id: p.clone(), replace: false, complete: true, again: Vec::new() }]).unwrap();
    wait_for("l’ajout", || !running()).await;
    let more = current().unwrap().runs.remove(0);
    assert_eq!((more.step, more.media, more.contents, more.skipped.len()), ("done", 0, 1, 0), "{more:?}");

    // « Reprendre des vidéos » : seulement celles-ci ; en Gratuit, elles ne partent pas, c'est dit, et rien d'autre ne bouge.
    clear();
    start(&ws, vec![Wanted { id: p.clone(), replace: false, complete: false, again: vec!["visite".into()] }]).unwrap();
    wait_for("la reprise", || !running()).await;
    let redo = current().unwrap().runs.remove(0);
    assert_eq!((redo.step, redo.media, redo.contents, redo.videos), ("done", 0, 0, 0), "{redo:?}");
    assert!(redo.upgrade && redo.stays.iter().any(|s| s.starts_with("1 vidéo : ") && s.contains("offre Pro")), "{redo:?}");

    // Délier, puis supprimer le compte jetable.
    super::super::unlink(&ws).await.unwrap();
    assert!(super::super::linked(&ws).is_none());
    let gone = call("/api/auth/delete-user", json!({ "password": password })).await.unwrap();
    assert!(gone.status().is_success(), "suppression : {}", gone.text().await.unwrap());
    let _ = fs::remove_dir_all(&ws.root);
}
