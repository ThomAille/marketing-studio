//! Installer et retirer un modèle, en tâche de fond et étape par étape : l'outil Python uv (téléchargé
//! s'il manque), le code du modèle (archive GitHub d'une version épinglée), son environnement Python,
//! puis ses poids. La page des Réglages suit la progression ; le journal de chaque installation est
//! dans models/<id>/install.log.

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;

use super::{dir, dir_size, forget_size, hf_repo_dir, home, ModelId, MARKER};

/// Le lecteur de texte de LTX-2.3 (Gemma 3, 4 bits), dans le cache de Hugging Face.
pub const GEMMA: &str = "mlx-community/gemma-3-12b-it-4bit";
/// Les poids de LTX-2.3 en 8 bits : seulement ce que le mode rapide (« distilled ») charge, 30 Go sur 87.
pub const LTX_WEIGHTS: &str = "dgrauet/ltx-2.3-mlx-q8";
pub const LTX_FILES: &[&str] = &[
    "transformer-distilled-1.1.safetensors",
    "connector.safetensors",
    "vae_decoder.safetensors",
    "vae_encoder.safetensors",
    "audio_vae.safetensors",
    "vocoder.safetensors",
    "spatial_upscaler_x2_v1_1.safetensors",
    "config.json",
    "embedded_config.json",
    "quantize_config.json",
    "split_model.json",
    "spatial_upscaler_x1_5_v1_0_config.json",
    "spatial_upscaler_x2_v1_1_config.json",
    "temporal_upscaler_x2_v1_0_config.json",
    "LICENSE",
    "README.md",
];

/// Le code d'un modèle : dépôt GitHub et version épinglée (celle essayée sur un Mac M5).
struct Source {
    owner: &'static str,
    repo: &'static str,
    commit: &'static str,
}

const ACE_STEP: Source = Source { owner: "ace-step", repo: "ACE-Step-1.5", commit: "ca1e85fe9430179831e6bc6be790c332190a3866" };
const LTX: Source = Source { owner: "dgrauet", repo: "ltx-2-mlx", commit: "fb838fbdde30b8f93b6bdf27099528946181c524" };

/// Où en est l'installation d'un modèle.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobView {
    pub running: bool,
    pub step: String,
    pub index: usize,
    pub steps: usize,
    /// Poids déjà sur le disque, pendant leur téléchargement.
    pub done_bytes: Option<u64>,
    pub total_bytes: Option<u64>,
    pub error: Option<String>,
}

#[derive(Default)]
struct Job {
    view: JobView,
    /// Dossiers des poids, mesurés pour la progression.
    watch: Vec<PathBuf>,
}

static JOBS: Mutex<Option<HashMap<ModelId, Job>>> = Mutex::new(None);

fn with_jobs<T>(f: impl FnOnce(&mut HashMap<ModelId, Job>) -> T) -> T {
    let mut guard = JOBS.lock().unwrap_or_else(|e| e.into_inner());
    f(guard.get_or_insert_with(HashMap::new))
}

pub fn job(id: ModelId) -> Option<JobView> {
    let (mut view, watch) = with_jobs(|jobs| jobs.get(&id).map(|j| (j.view.clone(), j.watch.clone())))?;
    if view.running && !watch.is_empty() {
        view.done_bytes = Some(watch.iter().map(|p| dir_size(p)).sum());
        view.total_bytes = Some((id.spec().download_gb * 1e9) as u64);
    }
    Some(view)
}

fn running(id: ModelId) -> bool {
    with_jobs(|jobs| jobs.get(&id).is_some_and(|j| j.view.running))
}

fn step(id: ModelId, index: usize, steps: usize, label: &str, watch: Vec<PathBuf>) {
    with_jobs(|jobs| {
        let job = jobs.entry(id).or_default();
        job.view = JobView { running: true, step: label.into(), index, steps, ..Default::default() };
        job.watch = watch;
    });
}

/// Les dossiers où arrivent les poids d'un modèle.
fn weights(id: ModelId) -> Vec<PathBuf> {
    match id {
        ModelId::Voice => vec![hf_repo_dir(super::voice::REPO)],
        ModelId::Music => vec![dir(id).join("checkpoints")],
        ModelId::Video => vec![dir(id).join("weights"), hf_repo_dir(GEMMA)],
    }
}

/// Lance l'installation en tâche de fond ; `app_root` : le dossier de l'app (scripts/models).
pub fn start(id: ModelId, app_root: PathBuf) -> Result<()> {
    let spec = id.spec();
    if running(id) {
        bail!("{} s’installe déjà", spec.name);
    }
    if spec.apple_silicon && !cfg!(target_arch = "aarch64") {
        bail!("{} ne tourne que sur un Mac à puce Apple (M1 ou plus récent)", spec.name);
    }
    let needed = (spec.disk_gb * 1e9) as u64;
    let have = super::size_of(id);
    if let Some(free) = super::free_bytes(&home()) {
        if free + have < needed {
            bail!("Pas assez de place : {} demande {:.0} Go, il reste {:.0} Go sur le disque", spec.name, spec.disk_gb, free as f64 / 1e9);
        }
    }
    step(id, 0, 0, "Préparation", vec![]);
    tokio::spawn(async move {
        let result = install(id, &app_root).await;
        forget_size(id);
        with_jobs(|jobs| {
            let job = jobs.entry(id).or_default();
            job.view.running = false;
            job.watch.clear();
            job.view.error = result.err().map(|e| format!("{e:#}"));
        });
    });
    Ok(())
}

async fn install(id: ModelId, app_root: &Path) -> Result<()> {
    let d = dir(id);
    fs::create_dir_all(&d).with_context(|| format!("Création de {}", d.display()))?;
    let _ = fs::remove_file(d.join(MARKER));
    let log = d.join("install.log");
    let n = match id {
        ModelId::Voice => 3,
        _ => 5,
    };
    step(id, 1, n, "Outil Python (uv)", vec![]);
    let uv = ensure_uv(&log).await?;
    let w = weights(id);
    match id {
        ModelId::Voice => {
            step(id, 2, n, "Environnement Python (VoxCPM2)", vec![]);
            let project = app_root.join("scripts/models/voice/pyproject.toml");
            fs::copy(&project, d.join("pyproject.toml")).with_context(|| format!("Copie de {}", project.display()))?;
            run(&uv, &["sync"], &d, &log, "Installation de l’environnement Python").await?;
            step(id, 3, n, "Poids du modèle (5 Go)", w);
            run(&uv, &["run", "hf", "download", super::voice::REPO], &d, &log, "Téléchargement de VoxCPM2").await?;
        }
        ModelId::Music => {
            let code = d.join("code");
            step(id, 2, n, "Code d’ACE-Step", vec![]);
            fetch_source(&ACE_STEP, &code, &log).await?;
            super::music::link_checkpoints(&d)?;
            step(id, 3, n, "Environnement Python", vec![]);
            run(&uv, &["sync"], &code, &log, "Installation de l’environnement Python").await?;
            let ck = d.join("checkpoints");
            let ck = ck.to_string_lossy().into_owned();
            step(id, 4, n, "Poids : modèle principal (10 Go)", w.clone());
            run(&uv, &["run", "acestep-download", "--dir", &ck], &code, &log, "Téléchargement d’ACE-Step").await?;
            step(id, 5, n, "Poids : planificateur 4B (8 Go)", w);
            run(&uv, &["run", "acestep-download", "--dir", &ck, "--model", super::music::LM, "--skip-main"], &code, &log, "Téléchargement du planificateur")
                .await?;
        }
        ModelId::Video => {
            let code = d.join("code");
            step(id, 2, n, "Code de ltx-2-mlx", vec![]);
            fetch_source(&LTX, &code, &log).await?;
            step(id, 3, n, "Environnement Python", vec![]);
            run(&uv, &["sync"], &code, &log, "Installation de l’environnement Python").await?;
            step(id, 4, n, "Poids de LTX-2.3 (30 Go)", w.clone());
            let target = d.join("weights").to_string_lossy().into_owned();
            let mut args = vec!["run", "hf", "download", LTX_WEIGHTS];
            args.extend_from_slice(LTX_FILES);
            args.extend_from_slice(&["--local-dir", &target]);
            run(&uv, &args, &code, &log, "Téléchargement de LTX-2.3").await?;
            step(id, 5, n, "Lecteur de texte Gemma 3 (8 Go)", w);
            run(&uv, &["run", "hf", "download", GEMMA], &code, &log, "Téléchargement de Gemma").await?;
        }
    }
    fs::write(d.join(MARKER), id.spec().version).context("Marque d’installation")?;
    Ok(())
}

/// Retire un modèle : son dossier et ses dépôts du cache de Hugging Face.
pub fn uninstall(id: ModelId) -> Result<()> {
    if running(id) {
        bail!("{} est en cours d’installation", id.spec().name);
    }
    let _idle = super::RUNNING.try_lock().map_err(|_| anyhow!("Un modèle travaille en ce moment : réessaie quand il aura fini"))?;
    let d = dir(id);
    if d.exists() {
        fs::remove_dir_all(&d).with_context(|| format!("Suppression de {}", d.display()))?;
    }
    for repo in super::hf_repos(id) {
        let r = hf_repo_dir(repo);
        if r.exists() {
            fs::remove_dir_all(&r).with_context(|| format!("Suppression de {}", r.display()))?;
        }
    }
    with_jobs(|jobs| jobs.remove(&id));
    forget_size(id);
    Ok(())
}

/// uv déjà sur le Mac, ou celui que l'app a installé dans son dossier de modèles.
pub fn uv() -> Option<PathBuf> {
    let home_dir = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    let from_env = std::env::var_os("UV_BINARY").map(PathBuf::from);
    let in_path = std::env::var_os("PATH").into_iter().flat_map(|p| std::env::split_paths(&p).collect::<Vec<_>>()).map(|d| d.join("uv"));
    from_env
        .into_iter()
        .chain(in_path)
        .chain([
            home_dir.join(".local/bin/uv"),
            home_dir.join(".cargo/bin/uv"),
            "/opt/homebrew/bin/uv".into(),
            "/usr/local/bin/uv".into(),
            home().join("bin/uv"),
        ])
        .find(|p| p.is_file())
}

async fn ensure_uv(log: &Path) -> Result<PathBuf> {
    if let Some(uv) = uv() {
        return Ok(uv);
    }
    let arch = if cfg!(target_arch = "aarch64") { "aarch64" } else { "x86_64" };
    let name = format!("uv-{arch}-apple-darwin");
    let bin = home().join("bin");
    let tmp = bin.join("uv-download");
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp)?;
    let archive = tmp.join("uv.tar.gz");
    download(&format!("https://github.com/astral-sh/uv/releases/latest/download/{name}.tar.gz"), &archive).await?;
    untar(&archive, &tmp, log).await?;
    let target = bin.join("uv");
    fs::rename(tmp.join(&name).join("uv"), &target).context("Installation de uv")?;
    let _ = fs::remove_dir_all(&tmp);
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(&target, fs::Permissions::from_mode(0o755))?;
    Ok(target)
}

async fn download(url: &str, to: &Path) -> Result<()> {
    let res = reqwest::get(url).await.with_context(|| format!("Téléchargement de {url}"))?;
    if !res.status().is_success() {
        bail!("Téléchargement de {url} : {}", res.status());
    }
    let bytes = res.bytes().await.with_context(|| format!("Téléchargement de {url}"))?;
    fs::write(to, &bytes)?;
    Ok(())
}

async fn untar(archive: &Path, into: &Path, log: &Path) -> Result<()> {
    let tar = Path::new("/usr/bin/tar");
    let (a, i) = (archive.to_string_lossy(), into.to_string_lossy());
    run(tar, &["-xzf", &a, "-C", &i], into, log, "Décompression").await
}

/// Le code du modèle, à sa version épinglée, dans `code` (remplacé s'il existe).
async fn fetch_source(src: &Source, code: &Path, log: &Path) -> Result<()> {
    let parent = code.parent().ok_or_else(|| anyhow!("Dossier du modèle"))?;
    let tmp = parent.join("code-download");
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp)?;
    let archive = tmp.join("code.tar.gz");
    download(&format!("https://codeload.github.com/{}/{}/tar.gz/{}", src.owner, src.repo, src.commit), &archive).await?;
    untar(&archive, &tmp, log).await?;
    let top = fs::read_dir(&tmp)?.flatten().map(|e| e.path()).find(|p| p.is_dir()).ok_or_else(|| anyhow!("Archive de {} vide", src.repo))?;
    // L'environnement déjà installé est gardé : uv le remet à jour au lieu de tout retélécharger.
    let venv = code.join(".venv");
    if venv.is_dir() {
        fs::rename(&venv, top.join(".venv"))?;
    }
    if code.exists() {
        fs::remove_dir_all(code)?;
    }
    fs::rename(&top, code)?;
    let _ = fs::remove_dir_all(&tmp);
    Ok(())
}

/// Environnement des commandes Python : le PATH de l'app et uv, sans l'environnement virtuel d'un
/// terminal qui aurait lancé l'app.
pub fn python_env(cmd: &mut tokio::process::Command, uv: &Path) {
    let mut path = super::super::bins::tool_path();
    if let Some(d) = uv.parent() {
        path = format!("{}:{path}", d.display());
    }
    cmd.env("PATH", path).env("HF_HUB_DISABLE_TELEMETRY", "1").env("TOKENIZERS_PARALLELISM", "false").env_remove("VIRTUAL_ENV").env_remove("PYTHONPATH");
}

/// Lance une commande d'installation ; sa sortie va dans le journal, sa fin d'erreur dans le message.
async fn run(program: &Path, args: &[&str], cwd: &Path, log: &Path, what: &str) -> Result<()> {
    let file = fs::OpenOptions::new().create(true).append(true).open(log)?;
    let mut cmd = tokio::process::Command::new(program);
    cmd.args(args).current_dir(cwd).stdin(Stdio::null()).stdout(file.try_clone()?).stderr(file).kill_on_drop(true);
    python_env(&mut cmd, program);
    let status = cmd.status().await.with_context(|| format!("Lancement de {}", program.display()))?;
    if !status.success() {
        bail!("{what} a échoué : {}", log_tail(log));
    }
    Ok(())
}

/// Les dernières lignes utiles d'un journal (les barres de progression réécrivent leur ligne avec \r).
pub fn log_tail(log: &Path) -> String {
    let text = fs::read(log).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
    let lines: Vec<&str> = text.lines().filter_map(|l| l.rsplit('\r').find(|p| !p.trim().is_empty())).map(str::trim).filter(|l| !l.is_empty()).collect();
    lines[lines.len().saturating_sub(4)..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_log_tail_keeps_the_last_state_of_progress_bars() {
        let f = std::env::temp_dir().join(format!("models-log-{}", std::process::id()));
        fs::write(&f, "début\nbarre 10%\rbarre 50%\rbarre 100%\n\nErreur : plus de place\n").unwrap();
        assert_eq!(log_tail(&f), "début\nbarre 100%\nErreur : plus de place");
        let _ = fs::remove_file(f);
    }

    #[test]
    fn ltx_downloads_only_what_the_fast_mode_loads() {
        assert!(LTX_FILES.contains(&"transformer-distilled-1.1.safetensors"));
        assert!(!LTX_FILES.iter().any(|f| f.contains("transformer-dev")));
    }
}
