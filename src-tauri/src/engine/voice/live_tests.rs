//! Essai réel, lancé à la main : `cargo test --lib live_voice -- --ignored --nocapture`.
//! Il faut VoiceStudio sur le Mac. Les phrases vont dans data/assets/_voice/ (le cache normal) ;
//! la vidéo est rendue dans le dossier temporaire, sans toucher à l'état de l'app.

use super::*;
use crate::engine::{assets, pipeline, render};

#[tokio::test]
#[ignore]
async fn live_voice_render() {
    let ws = Workspace::locate().unwrap();
    let ctx = pipeline::load_ctx(&ws).unwrap();
    let (game, posts) = ctx.unit("qui-a-tue-le-roi").expect("projet QATLR");
    let mut game = game.clone();
    // VOICE_PRESET=ff_siwis (moteur VOICE_ENGINE, mlx-audio par défaut) pour essayer une voix d'un moteur.
    game.voice = Some(match std::env::var("VOICE_PRESET") {
        Ok(p) => VoiceDef { engine: Some(std::env::var("VOICE_ENGINE").unwrap_or_else(|_| "mlx-audio".into())), name: p.clone(), preset: Some(p), ..Default::default() },
        Err(_) => VoiceDef { profile: Some("demo0001".into()), name: "Demo Voice".into(), ..Default::default() },
    });
    let mut post = posts.iter().find(|p| p.scenes.len() >= 3 && game.images.get(&p.scenes[1].image).is_some_and(|d| d.video.is_none())).expect("un post de 3 scènes").clone();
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
    for s in scenes.iter().filter(|s| s["voice"].is_object()) {
        assert!(s["frames"].as_u64().unwrap() >= s["voice"]["frames"].as_u64().unwrap() + (LEAD_FRAMES + TAIL_FRAMES) as u64 || s["frames"].as_u64().unwrap() >= 300);
    }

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
    assert!(said.contains(r#""ok":true"#), "{}", String::from_utf8_lossy(&run.stderr));
    eprintln!("VIDÉO {}", out.display());
}

/// Les voix que VoiceStudio propose en français, avec leur licence.
#[tokio::test]
#[ignore]
async fn live_voice_catalog() {
    let ws = Workspace::locate().unwrap();
    let cat = studio::catalog("fr", &designer::made(&ws)).await.unwrap();
    let json = serde_json::to_string_pretty(&cat).unwrap();
    if let Ok(path) = std::env::var("DUMP") {
        fs::write(path, &json).unwrap();
    }
    eprintln!("{json}");
    assert!(cat.status.running && !cat.voices.is_empty());
}

/// Le parcours de création d'une voix décrite : essai, voix gardée (copiée dans VoiceStudio), une
/// phrase dite par elle ; la voix d'essai est ensuite supprimée de VoiceStudio.
#[tokio::test]
#[ignore]
async fn live_voice_design() {
    let ws = Workspace::locate().unwrap();
    let cat = studio::catalog("fr", &designer::made(&ws)).await.unwrap();
    let d = cat.designer.expect("un moteur qui crée des voix");
    eprintln!("MOTEUR {} libre={} licence={:?} commercial={:?}", d.engine, d.freeform, d.licence, d.commercial);
    assert!(d.freeform, "VoxCPM2 attendu");
    let take = designer::try_voice(&ws, &d.engine, "fr", "A middle-aged woman, low and warm voice, calm storyteller").await.unwrap();
    eprintln!("ESSAI {} ({:.1} s)", take.path, wav_seconds(Path::new(&take.path)).unwrap_or(0.0));
    let voice = designer::keep(&ws, &d.engine, "fr", "Essai Marketing Studio", "A middle-aged woman, low and warm voice", &take).await.unwrap();
    eprintln!("VOIX {voice:?}");
    let wav = studio::speak(&voice, "fr", "Des suspects, des indices… et un seul menteur.").await.unwrap();
    eprintln!("PHRASE {:.1} s", wav_seconds_of(&wav, wav.len()).unwrap_or(0.0));
    let listed = studio::catalog("fr", &designer::made(&ws)).await.unwrap();
    let row = listed.voices.iter().find(|c| c.voice.profile == voice.profile).expect("la voix gardée est listée");
    eprintln!("LISTÉE engine={} voice.engine={:?} licence={:?} desc={:?}", row.engine, row.voice.engine, row.licence, row.description);
    assert_eq!(row.voice.engine.as_deref(), Some(d.engine.as_str()));
    let id = voice.profile.unwrap();
    let out = std::process::Command::new("/Applications/VoiceStudio.app/Contents/Resources/cli/voicestudio").args(["--json", "voices", "delete", &id, "--yes"]).output().unwrap();
    eprintln!("SUPPRIMÉE {}", String::from_utf8_lossy(&out.stdout).trim());
    let mut all = designer::made(&ws);
    all.remove(&id);
    fs::write(ws.data().join("voices.json"), serde_json::to_string_pretty(&all).unwrap() + "\n").unwrap();
}
