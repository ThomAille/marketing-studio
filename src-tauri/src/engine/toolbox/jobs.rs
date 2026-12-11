//! Les travaux longs des outils (musique, voix, clip) tournent dans un processus à part, détaché de
//! la commande qui les lance : une commande de l'assistant est coupée au bout de 10 min, un clip
//! peut en prendre davantage. Chaque travail a sa fiche (data/tmp/studio/<id>.json) ; son processus
//! garde <id>.lock verrouillé tant qu'il vit, ce qui permet de voir s'il a été interrompu.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::engine::models::{music, video, voice as speech};
use crate::engine::oauth::random_hex;
use crate::engine::soundtrack::{self, Track};
use crate::engine::voice::designer;
use crate::engine::workspace::Workspace;

/// Ce qu'un travail fait.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Work {
    /// Un morceau dans le style du projet, rangé parmi ses morceaux (data/music/<projet>/).
    Track { name: String },
    /// Un morceau d'essai, dans un style donné.
    Trial { prompt: String, seconds: u32, bpm: Option<u32> },
    /// Une phrase dite par une voix de l'app (`voice`) ou par une voix décrite (`description`).
    Speech { text: String, voice: Option<String>, description: Option<String> },
    /// Une image animée.
    Clip { image: PathBuf, prompt: String, width: u32, height: u32, seconds: f64, speech: Option<PathBuf> },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Waiting,
    Running,
    Done,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: String,
    pub project: String,
    /// Le fichier fait, en absolu.
    pub out: PathBuf,
    pub work: Work,
    pub state: State,
    #[serde(default)]
    pub error: Option<String>,
    pub created: DateTime<Local>,
    #[serde(default)]
    pub ended: Option<DateTime<Local>>,
}

fn dir(ws: &Workspace) -> PathBuf {
    ws.tmp().join("studio")
}

fn file(ws: &Workspace, id: &str, ext: &str) -> PathBuf {
    dir(ws).join(format!("{id}.{ext}"))
}

fn save(ws: &Workspace, job: &Job) -> Result<()> {
    let path = file(ws, &job.id, "json");
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(job)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

pub fn load(ws: &Workspace, id: &str) -> Result<Job> {
    let ok = !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    let path = file(ws, id, "json");
    if !ok || !path.is_file() {
        bail!("Travail inconnu : {id}");
    }
    Ok(serde_json::from_str(&fs::read_to_string(path)?)?)
}

/// Tous les travaux gardés, les plus anciens d'abord.
pub fn all(ws: &Workspace) -> Vec<Job> {
    let mut out: Vec<Job> = fs::read_dir(dir(ws))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .filter_map(|p| serde_json::from_str(&fs::read_to_string(p).ok()?).ok())
        .collect();
    out.sort_by_key(|j: &Job| j.created);
    out
}

/// Les fiches de plus d'une semaine partent, avec leur journal et leurs fichiers de travail.
fn forget_old(ws: &Workspace) {
    for entry in fs::read_dir(dir(ws)).into_iter().flatten().flatten() {
        let age = entry.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
        if age.is_some_and(|a| a.as_secs() > 7 * 86_400) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Un fichier de travail propre au travail (image recadrée…), effacé avec sa fiche.
pub fn scratch(ws: &Workspace, id: &str, name: &str) -> Result<PathBuf> {
    fs::create_dir_all(dir(ws))?;
    Ok(dir(ws).join(format!("{id}-{name}")))
}

pub fn new_id() -> Result<String> {
    Ok(format!("{}-{}", Local::now().format("%Y%m%d-%H%M%S"), random_hex(2)?))
}

/// Enregistre le travail et lance son processus, détaché de la commande (son propre groupe).
pub fn start(ws: &Workspace, id: String, project: &str, out: PathBuf, work: Work) -> Result<Job> {
    fs::create_dir_all(dir(ws))?;
    forget_old(ws);
    let job = Job { id, project: project.into(), out, work, state: State::Waiting, error: None, created: Local::now(), ended: None };
    save(ws, &job)?;
    let exe = std::env::current_exe().context("Chemin de l'app")?;
    let log = fs::File::create(file(ws, &job.id, "log"))?;
    use std::os::unix::process::CommandExt;
    std::process::Command::new(exe)
        .args(["--outil", "--travail", &job.id])
        .env("MARKETING_HOME", &ws.root)
        .current_dir(&ws.root)
        .stdin(std::process::Stdio::null())
        .stdout(log.try_clone()?)
        .stderr(log)
        .process_group(0)
        .spawn()
        .context("Lancement du travail")?;
    Ok(job)
}

/// Le processus d'un travail : le fait, puis note comment ça s'est passé.
pub fn work(ws: &Workspace, id: &str) -> Result<()> {
    let lock = fs::File::create(file(ws, id, "lock"))?;
    lock.lock()?;
    let mut job = load(ws, id)?;
    job.state = State::Running;
    save(ws, &job)?;
    let runtime = tokio::runtime::Runtime::new()?;
    let result = runtime.block_on(run(ws, &job));
    job.state = if result.is_ok() { State::Done } else { State::Failed };
    job.error = result.as_ref().err().map(|e| format!("{e:#}"));
    job.ended = Some(Local::now());
    save(ws, &job)?;
    // Ses fichiers de travail partent ; restent sa fiche, son verrou et son journal.
    for name in fs::read_dir(dir(ws)).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()) {
        let kept = [".json", ".lock", ".log"].iter().any(|e| name == format!("{id}{e}"));
        if !kept && (name.starts_with(&format!("{id}-")) || name.starts_with(&format!("{id}."))) {
            let _ = fs::remove_file(dir(ws).join(name));
        }
    }
    result
}

/// Le fichier se fait dans data/tmp, puis rejoint sa place : un fichier à moitié écrit ne se montre
/// jamais dans la conversation.
async fn run(ws: &Workspace, job: &Job) -> Result<()> {
    let ext = job.out.extension().and_then(|e| e.to_str()).unwrap_or("bin");
    let tmp = file(ws, &job.id, ext);
    match &job.work {
        Work::Track { name } => {
            soundtrack::compose_as(ws, &job.project, name).await?;
            return Ok(());
        }
        Work::Trial { prompt, seconds, bpm } => {
            let req = music::Request { prompt: prompt.clone(), seconds: *seconds, bpm: *bpm, seed: None };
            let metas = music::compose(&req, &tmp).await?;
            let name = job.out.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let track =
                Track { file: name, path: String::new(), prompt: prompt.clone(), seconds: *seconds, bpm: *bpm, created: Local::now().to_rfc3339(), metas };
            place(&tmp, &job.out)?;
            // Sa fiche, pour le ranger ensuite parmi les morceaux du projet (`studio musique --garder`).
            fs::write(job.out.with_extension("json"), serde_json::to_string_pretty(&track)? + "\n")?;
        }
        Work::Speech { text, voice, description } => {
            let mut line = speech::Line { text: text.clone(), out: tmp.clone(), description: description.clone(), ..Default::default() };
            if let Some(id) = voice {
                let (wav, made) = designer::reference(ws, id)?;
                line.ref_wav = Some(wav);
                line.ref_text = Some(made.text);
            }
            speech::speak(&ws.root, &[line]).await?;
            place(&tmp, &job.out)?;
        }
        Work::Clip { image, prompt, width, height, seconds, speech } => {
            let req =
                video::Request { image: image.clone(), prompt: prompt.clone(), width: *width, height: *height, seconds: *seconds, speech: speech.clone() };
            video::animate(&req, &tmp).await?;
            place(&tmp, &job.out)?;
        }
    }
    Ok(())
}

fn place(from: &Path, to: &Path) -> Result<()> {
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent)?;
    }
    if fs::rename(from, to).is_err() {
        fs::copy(from, to).with_context(|| format!("Copie vers {}", to.display()))?;
        let _ = fs::remove_file(from);
    }
    Ok(())
}

/// Le travail en est là. Un travail inachevé dont le processus ne tient plus son verrou a été
/// interrompu (Mac éteint, processus tué) : il est noté en échec.
pub fn check(ws: &Workspace, id: &str) -> Result<Job> {
    let mut job = load(ws, id)?;
    if matches!(job.state, State::Done | State::Failed) {
        return Ok(job);
    }
    let started = (Local::now() - job.created).num_seconds() > 60;
    let lock = fs::OpenOptions::new().create(true).truncate(false).write(true).open(file(ws, id, "lock"))?;
    let alive = match lock.try_lock() {
        Ok(()) => false,
        Err(fs::TryLockError::WouldBlock) => true,
        Err(fs::TryLockError::Error(e)) => return Err(e.into()),
    };
    drop(lock);
    // Le processus vient peut-être d'être lancé et n'a pas encore pris son verrou : on relit.
    let job_now = load(ws, id)?;
    if !alive && (job_now.state == State::Running || started) && !matches!(job_now.state, State::Done | State::Failed) {
        job = job_now;
        job.state = State::Failed;
        job.error = Some(format!("interrompu (voir {})", file(ws, id, "log").display()));
        job.ended = Some(Local::now());
        save(ws, &job)?;
        return Ok(job);
    }
    Ok(job_now)
}

/// Attend la fin des travaux, au plus `budget` ; renvoie leur état.
pub fn wait(ws: &Workspace, ids: &[String], budget: Duration) -> Result<Vec<Job>> {
    let start = std::time::Instant::now();
    loop {
        let jobs: Vec<Job> = ids.iter().map(|id| check(ws, id)).collect::<Result<_>>()?;
        let done = jobs.iter().all(|j| matches!(j.state, State::Done | State::Failed));
        if done || start.elapsed() >= budget {
            return Ok(jobs);
        }
        std::thread::sleep(Duration::from_secs(2).min(budget.saturating_sub(start.elapsed())).max(Duration::from_millis(100)));
    }
}

/// Le travail qui fait ce fichier (chemin relatif au dossier de travail, absolu, ou id du travail).
pub fn find(ws: &Workspace, what: &str) -> Result<Job> {
    if let Ok(job) = load(ws, what) {
        return Ok(job);
    }
    let path = Path::new(what);
    let abs = if path.is_absolute() { path.to_path_buf() } else { ws.root.join(path) };
    all(ws).into_iter().rev().find(|j| j.out == abs).ok_or_else(|| anyhow!("Aucun travail ne fait {what}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ws() -> Workspace {
        let root = std::env::temp_dir().join(format!("studio-jobs-{}-{}", std::process::id(), random_hex(3).unwrap()));
        fs::create_dir_all(&root).unwrap();
        Workspace { root }
    }

    fn job(ws: &Workspace, state: State, age_s: i64) -> Job {
        let j = Job {
            id: new_id().unwrap(),
            project: "p".into(),
            out: ws.root.join("config/games/p/generated/essais/voix.wav"),
            work: Work::Speech { text: "Bonjour".into(), voice: None, description: Some("calm".into()) },
            state,
            error: None,
            created: Local::now() - chrono::Duration::seconds(age_s),
            ended: None,
        };
        fs::create_dir_all(dir(ws)).unwrap();
        save(ws, &j).unwrap();
        j
    }

    #[test]
    fn a_job_without_its_process_is_interrupted() {
        let ws = ws();
        // Lancé il y a un instant : son processus n'a peut-être pas encore pris son verrou.
        let fresh = job(&ws, State::Waiting, 0);
        assert_eq!(check(&ws, &fresh.id).unwrap().state, State::Waiting);
        // En cours, verrou libre : interrompu.
        let dead = job(&ws, State::Running, 5);
        let seen = check(&ws, &dead.id).unwrap();
        assert_eq!(seen.state, State::Failed);
        assert!(seen.error.unwrap().starts_with("interrompu"));
        // En cours, verrou tenu : il travaille.
        let alive = job(&ws, State::Running, 300);
        let lock = fs::File::create(file(&ws, &alive.id, "lock")).unwrap();
        lock.lock().unwrap();
        assert_eq!(check(&ws, &alive.id).unwrap().state, State::Running);
        drop(lock);
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn waiting_gives_up_after_the_budget_and_finds_jobs_by_their_file() {
        let ws = ws();
        let j = job(&ws, State::Running, 300);
        let lock = fs::File::create(file(&ws, &j.id, "lock")).unwrap();
        lock.lock().unwrap();
        let t = std::time::Instant::now();
        let jobs = wait(&ws, std::slice::from_ref(&j.id), Duration::from_millis(300)).unwrap();
        assert!(t.elapsed() < Duration::from_secs(2));
        assert_eq!(jobs[0].state, State::Running);
        assert_eq!(find(&ws, "config/games/p/generated/essais/voix.wav").unwrap().id, j.id);
        assert_eq!(find(&ws, &j.id).unwrap().id, j.id);
        assert!(find(&ws, "../etc/passwd").is_err());
        assert!(load(&ws, "../x").is_err());
        drop(lock);
        let _ = fs::remove_dir_all(&ws.root);
    }
}
