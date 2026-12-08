//! Essais réels, lancés à la main (ils téléchargent des Go et font tourner les modèles) :
//!   MODEL=voice cargo test --lib live_models_install -- --ignored --nocapture
//!   cargo test --lib live_music_compose -- --ignored --nocapture
//!   cargo test --lib live_voice_speak -- --ignored --nocapture
//! Les fichiers produits vont dans le dossier temporaire.

use super::*;
use std::time::{Duration, Instant};

fn app_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

fn out_dir() -> PathBuf {
    let d = std::env::temp_dir().join("models-live");
    fs::create_dir_all(&d).unwrap();
    d
}

#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn live_models_install() {
    let id: ModelId = serde_json::from_value(serde_json::json!(std::env::var("MODEL").unwrap_or_else(|_| "voice".into()))).unwrap();
    let start = Instant::now();
    setup::start(id, app_root()).unwrap();
    let mut last = String::new();
    loop {
        tokio::time::sleep(Duration::from_secs(5)).await;
        let job = setup::job(id).unwrap();
        let line = format!("{}/{} {} {:?}/{:?}", job.index, job.steps, job.step, job.done_bytes.map(|b| b / 1_000_000), job.total_bytes.map(|b| b / 1_000_000));
        if line != last {
            eprintln!("[{:>4} s] {line}", start.elapsed().as_secs());
            last = line;
        }
        if !job.running {
            assert!(job.error.is_none(), "{}", job.error.unwrap());
            break;
        }
    }
    forget_size(id);
    eprintln!("INSTALLÉ en {} s · {} Mo", start.elapsed().as_secs(), size_of(id) / 1_000_000);
    assert!(installed(id));
}

#[tokio::test]
#[ignore]
async fn live_voice_speak() {
    let d = out_dir();
    let take = d.join("decrite.wav");
    let line = voice::Line {
        text: "Bonjour ! Je serai la voix de tes prochaines vidéos.".into(),
        out: take.clone(),
        description: Some("A middle-aged woman, low and warm voice, calm storyteller".into()),
        seed: Some(7),
        ..Default::default()
    };
    let start = Instant::now();
    voice::speak(&app_root(), &[line]).await.unwrap();
    let copy = voice::Line {
        text: "Des suspects, des indices, et un seul menteur.".into(),
        out: d.join("copiee.wav"),
        ref_wav: Some(take.clone()),
        ref_text: Some("Bonjour ! Je serai la voix de tes prochaines vidéos.".into()),
        ..Default::default()
    };
    voice::speak(&app_root(), &[copy]).await.unwrap();
    eprintln!("VOIX en {} s : {}", start.elapsed().as_secs(), d.display());
}

#[tokio::test]
#[ignore]
async fn live_music_compose() {
    let out = out_dir().join("morceau.mp3");
    let req = music::Request {
        prompt: "playful medieval mystery, lute and pizzicato strings, light percussion, curious and witty".into(),
        seconds: 20,
        bpm: Some(96),
        seed: None,
    };
    let start = Instant::now();
    let metas = music::compose(&req, &out).await.unwrap();
    eprintln!("MORCEAU en {} s : {} ({} Ko) {metas}", start.elapsed().as_secs(), out.display(), fs::metadata(&out).unwrap().len() / 1000);
}
