//! Composer un morceau avec ACE-Step 1.5. Son serveur (acestep-api) est lancé le temps d'un travail,
//! sur un port libre de 127.0.0.1, puis arrêté : il rend ses 10 à 16 Go de mémoire.

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::process::Stdio;
use std::time::{Duration, Instant};

use super::{dir, installed, missing, setup, ModelId, RUNNING};

/// Le planificateur qui écrit la structure du morceau : le 4B, le meilleur ; le 1.7B s'il manque.
pub const LM: &str = "acestep-5Hz-lm-4B";
const LM_SMALL: &str = "acestep-5Hz-lm-1.7B";
pub const MIN_SECONDS: u32 = 10;
pub const MAX_SECONDS: u32 = 600;

/// Un morceau à composer : un style décrit (en anglais, mieux suivi), sa durée, son tempo.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub prompt: String,
    pub seconds: u32,
    #[serde(default)]
    pub bpm: Option<u32>,
    #[serde(default)]
    pub seed: Option<i64>,
}

/// Ce qu'ACE-Step a choisi pour le morceau (tempo, tonalité…), tel qu'il le renvoie.
pub type Metas = Value;

fn body(req: &Request) -> Value {
    let mut b = json!({
        "prompt": req.prompt.trim(),
        "lyrics": "[Instrumental]",
        "vocal_language": "unknown",
        "audio_duration": req.seconds.clamp(MIN_SECONDS, MAX_SECONDS),
        "thinking": true,
        "batch_size": 1,
        "audio_format": "mp3",
    });
    if let Some(bpm) = req.bpm.filter(|b| (30..=300).contains(b)) {
        b["bpm"] = json!(bpm);
    }
    match req.seed {
        Some(seed) => {
            b["seed"] = json!(seed);
            b["use_random_seed"] = json!(false);
        }
        None => b["use_random_seed"] = json!(true),
    }
    b
}

/// Le serveur cherche ses poids dans <code>/checkpoints, quoi que dise ACESTEP_CHECKPOINTS_DIR : un
/// lien y mène au dossier des poids, rangé à côté du code (une mise à jour du code ne le touche pas).
/// Un dossier fait là par le serveur (téléchargement en double) est remplacé par le lien.
pub fn link_checkpoints(home: &Path) -> Result<std::path::PathBuf> {
    let checkpoints = home.join("checkpoints");
    let link = home.join("code/checkpoints");
    fs::create_dir_all(&checkpoints)?;
    let linked = fs::symlink_metadata(&link).is_ok_and(|m| m.file_type().is_symlink());
    if !linked {
        if link.is_dir() {
            fs::remove_dir_all(&link)?;
        }
        std::os::unix::fs::symlink("../checkpoints", &link).context("Lien vers les poids d’ACE-Step")?;
    }
    Ok(checkpoints)
}

fn free_port() -> Result<u16> {
    Ok(std::net::TcpListener::bind("127.0.0.1:0")?.local_addr()?.port())
}

/// Compose un morceau dans `out` (MP3) ; renvoie ce qu'ACE-Step en dit.
pub async fn compose(req: &Request, out: &Path) -> Result<Metas> {
    if req.prompt.trim().is_empty() {
        bail!("Décris le style du morceau, par exemple : playful medieval mystery, lute and pizzicato strings");
    }
    if !installed(ModelId::Music) {
        bail!(missing(ModelId::Music));
    }
    let home = dir(ModelId::Music);
    let code = home.join("code");
    let checkpoints = link_checkpoints(&home)?;
    let lm = if checkpoints.join(LM).is_dir() { LM } else { LM_SMALL };
    let server = code.join(".venv/bin/acestep-api");
    let _turn = RUNNING.lock().await;
    let port = free_port()?;
    let log = home.join("server.log");
    let file = fs::File::create(&log)?;
    let mut cmd = tokio::process::Command::new(&server);
    cmd.args(["--host", "127.0.0.1", "--port", &port.to_string()])
        .current_dir(&code)
        .stdin(Stdio::null())
        .stdout(file.try_clone()?)
        .stderr(file)
        .kill_on_drop(true)
        .env("ACESTEP_CHECKPOINTS_DIR", &checkpoints)
        .env("ACESTEP_LM_MODEL_PATH", lm)
        .env("ACESTEP_LM_BACKEND", if cfg!(target_arch = "aarch64") { "mlx" } else { "pt" })
        .env("ACESTEP_INIT_LLM", "auto")
        .env("ACESTEP_DOWNLOAD_SOURCE", "huggingface");
    setup::python_env(&mut cmd, &server);
    let mut child = cmd.spawn().with_context(|| format!("Lancement de {}", server.display()))?;
    let base = format!("http://127.0.0.1:{port}");
    let result = async {
        wait_ready(&base, &mut child, &log).await?;
        run_task(&base, req, out, &log).await
    }
    .await;
    let _ = child.kill().await;
    result
}

async fn wait_ready(base: &str, child: &mut tokio::process::Child, log: &Path) -> Result<()> {
    let http = reqwest::Client::new();
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(600) {
        if let Some(status) = child.try_wait()? {
            bail!("Le serveur d’ACE-Step s’est arrêté ({status}) : {}", setup::log_tail(log));
        }
        if http.get(format!("{base}/health")).timeout(Duration::from_secs(5)).send().await.is_ok_and(|r| r.status().is_success()) {
            return Ok(());
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    bail!("Le serveur d’ACE-Step n’a pas démarré en 10 min : {}", setup::log_tail(log))
}

async fn run_task(base: &str, req: &Request, out: &Path, log: &Path) -> Result<Metas> {
    let http = reqwest::Client::new();
    let res: Value = http.post(format!("{base}/release_task")).json(&body(req)).send().await?.error_for_status()?.json().await?;
    let task = res["data"]["task_id"].as_str().ok_or_else(|| anyhow!("ACE-Step n’a pas pris le morceau : {res}"))?.to_string();
    // Un morceau de 30 s prend 2 à 3 min sur un M5 ; on laisse large, ACE-Step abandonne lui-même à 1 h.
    let limit = Duration::from_secs((600 + 20 * req.seconds as u64).min(3600));
    let start = Instant::now();
    let item = loop {
        if start.elapsed() > limit {
            bail!("Le morceau n’a pas fini en {} min", limit.as_secs() / 60);
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
        let r: Value = http.post(format!("{base}/query_result")).json(&json!({ "task_id_list": [task] })).send().await?.error_for_status()?.json().await?;
        let item = r["data"][0].clone();
        match item["status"].as_i64() {
            Some(1) => break item,
            Some(2) => bail!("ACE-Step a échoué : {} {}", item["error"].as_str().unwrap_or(""), setup::log_tail(log)),
            _ => {}
        }
    };
    let (file, metas) = parse_result(&item)?;
    let bytes = http.get(format!("{base}{file}")).send().await?.error_for_status()?.bytes().await?;
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent)?;
    }
    let part = out.with_extension("part");
    fs::write(&part, &bytes)?;
    fs::rename(&part, out)?;
    Ok(metas)
}

/// `result` est une chaîne JSON : [{"file": "/v1/audio?path=…", "metas": {…}}].
fn parse_result(item: &Value) -> Result<(String, Metas)> {
    let text = item["result"].as_str().ok_or_else(|| anyhow!("Réponse d’ACE-Step sans résultat"))?;
    let list: Value = serde_json::from_str(text).context("Résultat d’ACE-Step illisible")?;
    let first = &list[0];
    let file = first["file"].as_str().filter(|f| f.starts_with('/')).ok_or_else(|| anyhow!("ACE-Step n’a pas rendu de fichier"))?;
    Ok((file.to_string(), first["metas"].clone()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_for_an_instrumental_of_the_right_length() {
        let b = body(&Request { prompt: " lute ".into(), seconds: 5000, bpm: Some(96), seed: None });
        assert_eq!(b["prompt"], "lute");
        assert_eq!(b["lyrics"], "[Instrumental]");
        assert_eq!(b["audio_duration"], MAX_SECONDS);
        assert_eq!(b["bpm"], 96);
        assert_eq!(b["use_random_seed"], true);
        let b = body(&Request { prompt: "x".into(), seconds: 3, bpm: Some(1000), seed: Some(7) });
        assert_eq!(b["audio_duration"], MIN_SECONDS);
        assert!(b.get("bpm").is_none());
        assert_eq!((b["seed"].as_i64(), b["use_random_seed"].as_bool()), (Some(7), Some(false)));
    }

    #[test]
    fn the_code_finds_the_weights_through_a_link() {
        let home = std::env::temp_dir().join(format!("music-link-{}", std::process::id()));
        let _ = fs::remove_dir_all(&home);
        fs::create_dir_all(home.join("code/checkpoints/vae")).unwrap();
        fs::create_dir_all(home.join("checkpoints/acestep-v15-turbo")).unwrap();
        link_checkpoints(&home).unwrap();
        assert!(home.join("code/checkpoints/acestep-v15-turbo").is_dir());
        assert!(!home.join("checkpoints/vae").exists());
        link_checkpoints(&home).unwrap();
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn reads_the_file_of_a_finished_task() {
        let item = json!({ "status": 1, "result": r#"[{"file": "/v1/audio?path=%2Ftmp%2Fa.mp3", "metas": {"bpm": 96}}]"# });
        let (file, metas) = parse_result(&item).unwrap();
        assert_eq!(file, "/v1/audio?path=%2Ftmp%2Fa.mp3");
        assert_eq!(metas["bpm"], 96);
        assert!(parse_result(&json!({ "result": r#"[{"file": "http://ailleurs/x"}]"# })).is_err());
    }
}
