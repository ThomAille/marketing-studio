//! Faire parler VoxCPM2 : scripts/models/voice/speak.py, lancé avec l'environnement Python installé
//! dans models/voice/. Le modèle est chargé une fois pour toutes les phrases d'un travail.

use anyhow::{bail, Context, Result};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use super::{dir, installed, missing, setup, ModelId, RUNNING};

pub const REPO: &str = "openbmb/VoxCPM2";

/// Une phrase à dire : avec une voix décrite (`description`) ou avec la voix gardée (`ref_wav`, et
/// `ref_text` : ce qu'elle y dit).
#[derive(Debug, Clone, Default, Serialize)]
pub struct Line {
    pub text: String,
    pub out: PathBuf,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ref_wav: Option<PathBuf>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ref_text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<u64>,
}

/// Réglages de VoxCPM2 : ceux de sa démo, essayés sur le Mac.
const STEPS: u32 = 10;
const CFG: f64 = 2.0;

/// Dit les phrases, chacune dans son fichier WAV ; `app_root` : le dossier de l'app (scripts/).
pub async fn speak(app_root: &Path, lines: &[Line]) -> Result<()> {
    if lines.is_empty() {
        return Ok(());
    }
    if !installed(ModelId::Voice) {
        bail!(missing(ModelId::Voice));
    }
    let script = app_root.join("scripts/models/voice/speak.py");
    if !script.is_file() {
        bail!("Script de la voix absent : {}", script.display());
    }
    let home = dir(ModelId::Voice);
    let python = home.join(".venv/bin/python");
    for line in lines {
        if let Some(parent) = line.out.parent() {
            fs::create_dir_all(parent)?;
        }
    }
    let _turn = RUNNING.lock().await;
    let job = home.join("job.json");
    fs::write(&job, serde_json::to_vec(&serde_json::json!({ "steps": STEPS, "cfg": CFG, "lines": lines }))?)?;
    let log = home.join("speak.log");
    let file = fs::File::create(&log)?;
    let mut cmd = tokio::process::Command::new(&python);
    cmd.arg(&script).arg(&job).current_dir(&home).stdin(Stdio::null()).stdout(Stdio::null()).stderr(file).kill_on_drop(true);
    setup::python_env(&mut cmd, &python);
    // Les poids sont déjà là : pas d'appel à Hugging Face à chaque phrase.
    cmd.env("HF_HUB_OFFLINE", "1");
    let mut child = cmd.spawn().with_context(|| format!("Lancement de {}", python.display()))?;
    let limit = Duration::from_secs(120 + 90 * lines.len() as u64);
    let status = match tokio::time::timeout(limit, child.wait()).await {
        Ok(s) => s?,
        Err(_) => {
            let _ = child.kill().await;
            bail!("La voix n’a pas fini à temps ({} s) : {}", limit.as_secs(), setup::log_tail(&log));
        }
    };
    if !status.success() {
        bail!("La voix a échoué : {}", setup::log_tail(&log));
    }
    if let Some(absent) = lines.iter().find(|l| !l.out.is_file()) {
        bail!("La voix n’a pas écrit {}", absent.out.display());
    }
    Ok(())
}
