//! Essai réel, lancé à la main : `cargo test --lib live_voice -- --ignored --nocapture`.
//! Il faut le modèle de voix installé (Réglages › Modèles IA). Les phrases vont dans
//! data/assets/_voice/ (le cache normal) ; la vidéo est rendue dans le dossier temporaire, et la voix
//! d'essai est supprimée à la fin.

use super::*;
use crate::engine::{assets, pipeline, render};

#[tokio::test]
#[ignore]
async fn live_voice_render() {
    let ws = Workspace::locate().unwrap();
    let take = designer::try_voice(&ws, "fr", "A middle-aged woman, low and warm voice, calm storyteller").await.unwrap();
    eprintln!("ESSAI {} ({:.1} s)", take.path, wav_seconds(Path::new(&take.path)).unwrap_or(0.0));
    let voice = designer::keep(&ws, "fr", "Essai Marketing Studio", "A middle-aged woman, low and warm voice", &take).unwrap();

    let ctx = pipeline::load_ctx(&ws).unwrap();
    let (game, posts) = ctx.unit("qui-a-tue-le-roi").expect("projet QATLR");
    let mut game = game.clone();
    game.voice = Some(voice.clone());
    let mut post = posts
        .iter()
        .find(|p| p.scenes.len() >= 3 && game.images.get(&p.scenes[1].image).is_some_and(|d| d.video.is_none()))
        .expect("un post de 3 scènes")
        .clone();
    post.template = Some("recit".into());
    post.scenes[2].say = Some("Et toi, tu aurais trouvé le coupable ?".into());
    eprintln!("POST {} : {:?}", post.id, lines(&post));

    let manifest = assets::sync_game(&ws, &game).unwrap();
    let made = prepare(&ws, &game, &post).await.unwrap();
    eprintln!("PHRASES GÉNÉRÉES {made}");
    assert_eq!(prepare(&ws, &game, &post).await.unwrap(), 0, "le cache resert les phrases");

    let job = render::build_job(&ws, &game, &post, &manifest).unwrap();
    let scenes = job.props["scenes"].as_array().unwrap();
    for (i, s) in scenes.iter().enumerate() {
        eprintln!("SCÈNE {i} frames={} voice={}", s["frames"], s["voice"]);
    }
    assert!(scenes.iter().filter(|s| s["voice"].is_object()).count() >= 2);

    let tmp = std::env::temp_dir().join(format!("voice-live-{}", std::process::id()));
    fs::create_dir_all(&tmp).unwrap();
    let out = tmp.join("voix.mp4");
    let jobs = serde_json::json!({ "publicDir": ws.assets(), "jobs": [{ "id": "essai", "props": job.props, "out": out, "poster": tmp.join("voix.jpg") }] });
    fs::write(tmp.join("jobs.json"), serde_json::to_vec(&jobs).unwrap()).unwrap();
    let run = std::process::Command::new(crate::engine::bins::node().unwrap())
        .arg(ws.root.join("scripts/render-video.mjs"))
        .arg(tmp.join("jobs.json"))
        .current_dir(&ws.root)
        .env("PATH", crate::engine::bins::tool_path())
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&run.stdout);
    eprintln!("{}", said.lines().filter(|l| l.starts_with("RESULT")).collect::<Vec<_>>().join("\n"));
    designer::remove(&ws, &voice.id).unwrap();
    assert!(said.contains(r#""ok":true"#), "{}", String::from_utf8_lossy(&run.stderr));
    eprintln!("VIDÉO {}", out.display());
}
