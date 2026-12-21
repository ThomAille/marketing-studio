//! La copie en fond : projet après projet, vérifier la place, préparer et envoyer les fichiers, créer le projet, puis
//! ses contenus. La page « Passer en ligne » lit où elle en est (`current`) toutes les secondes.

use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};

use super::bundle::{self, Medium, Project};
use super::client::{self, Extra, Skipped};
use super::films::{self, DeskFilm};
use crate::engine::journal::Logger;
use crate::engine::workspace::Workspace;

/// Fichiers envoyés en même temps.
const PARALLEL: usize = 4;
/// Contenus par envoi (le site en prend 500 au plus).
const CONTENTS_PER_CALL: usize = 200;
/// Vidéos par envoi (100 au plus).
const FILMS_PER_CALL: usize = 25;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wanted {
    pub id: String,
    /// Écraser le projet du même nom déjà en ligne.
    #[serde(default)]
    pub replace: bool,
    /// Garder le projet déjà en ligne, et n'y ajouter que les contenus qu'il n'a pas.
    #[serde(default)]
    pub complete: bool,
    /// « Reprendre des vidéos » : seulement celles-ci, qui redeviennent en ligne celles de ce Mac ; rien d'autre ne part.
    #[serde(default)]
    pub again: Vec<String>,
}

/// Où en est un projet. `step` : waiting, preparing, sending, creating, contents, done, failed.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    pub id: String,
    pub name: String,
    pub step: &'static str,
    pub done: usize,
    pub total: usize,
    pub media: usize,
    pub fonts: usize,
    pub contents: usize,
    pub videos: usize,
    /// Ce qui n'est pas parti, et pourquoi (visuels, contenus).
    pub skipped: Vec<Skipped>,
    /// Ce qui reste sur ce Mac par nature (réponses aux commentaires, brouillons Reddit…).
    pub stays: Vec<String>,
    pub error: Option<String>,
    /// Le refus vient d'une limite de l'offre : la page propose de voir les offres.
    pub upgrade: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub running: bool,
    pub runs: Vec<Run>,
    /// La clé a expiré pendant la copie : relier à nouveau.
    pub expired: bool,
}

fn slot() -> &'static Mutex<Option<Job>> {
    static JOB: OnceLock<Mutex<Option<Job>>> = OnceLock::new();
    JOB.get_or_init(Default::default)
}

pub fn current() -> Option<Job> {
    slot().lock().unwrap().clone()
}

pub fn running() -> bool {
    slot().lock().unwrap().as_ref().is_some_and(|j| j.running)
}

/// Oublie le bilan de la dernière copie (la page le referme).
pub fn clear() {
    let mut j = slot().lock().unwrap();
    if !j.as_ref().is_some_and(|j| j.running) {
        *j = None;
    }
}

fn update(i: usize, f: impl FnOnce(&mut Run)) {
    if let Some(run) = slot().lock().unwrap().as_mut().and_then(|j| j.runs.get_mut(i)) {
        f(run);
    }
}

/// Lance la copie de `wanted` en fond ; refuse s'il y en a déjà une.
pub fn start(ws: &Workspace, wanted: Vec<Wanted>) -> Result<()> {
    let (account, key) = super::linked(ws).ok_or_else(|| anyhow!("Relie d’abord ton compte Iris by Nakiros."))?;
    if wanted.is_empty() {
        anyhow::bail!("Choisis au moins un projet à copier.");
    }
    {
        let mut j = slot().lock().unwrap();
        if j.as_ref().is_some_and(|j| j.running) {
            anyhow::bail!("Une copie est déjà en cours.");
        }
        let runs = wanted
            .iter()
            .map(|w| Run {
                id: w.id.clone(),
                name: crate::engine::config::load_game(ws, &w.id).map(|g| g.name).unwrap_or_else(|_| w.id.clone()),
                step: "waiting",
                done: 0,
                total: 0,
                media: 0,
                fonts: 0,
                contents: 0,
                videos: 0,
                skipped: Vec::new(),
                stays: Vec::new(),
                error: None,
                upgrade: false,
            })
            .collect();
        *j = Some(Job { running: true, runs, expired: false });
    }
    let ws = ws.clone();
    tauri::async_runtime::spawn(async move {
        for (i, w) in wanted.iter().enumerate() {
            let result = copy(&ws, &account.url, &key, w, i).await;
            if let Err(e) = result {
                let refusal = client::refused(&e);
                let expired = refusal.is_some_and(|r| r.status == 401);
                let upgrade = refusal.is_some_and(|r| r.status == 402);
                Logger::new(&ws).error(format!("Passer en ligne, {} : {e:#}", w.id));
                update(i, |r| {
                    r.step = "failed";
                    r.error = Some(format!("{e:#}"));
                    r.upgrade = upgrade;
                });
                if expired {
                    // Plus de clé : les projets suivants ne partiraient pas non plus.
                    let _ = super::forget(&ws);
                    let mut j = slot().lock().unwrap();
                    if let Some(job) = j.as_mut() {
                        job.expired = true;
                        for r in job.runs.iter_mut().filter(|r| r.step == "waiting") {
                            r.step = "failed";
                            r.error = Some("Pas copié : le lien a expiré avant.".into());
                        }
                    }
                    break;
                }
            }
        }
        if let Some(job) = slot().lock().unwrap().as_mut() {
            job.running = false;
        }
    });
    Ok(())
}

/// Le dossier de travail de la copie d'un projet, vidé à la fin quoi qu'il arrive.
struct Scratch(PathBuf);

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

async fn copy(ws: &Workspace, base: &str, key: &str, w: &Wanted, i: usize) -> Result<()> {
    update(i, |r| r.step = "preparing");
    let project = {
        let (ws, id) = (ws.clone(), w.id.clone());
        tauri::async_runtime::spawn_blocking(move || bundle::read(&ws, &id)).await??
    };
    update(i, |r| {
        r.name = project.name.clone();
        r.stays = project.stays.clone();
        r.total = if w.complete || !w.again.is_empty() { 0 } else { project.media.len() + project.fonts.len() };
    });
    if !w.again.is_empty() {
        update(i, |r| r.step = "contents");
        let list: Vec<DeskFilm> = project.films.iter().filter(|f| w.again.contains(&f.id)).cloned().collect();
        send_films(base, key, &project.id, &list, true, i).await?;
        update(i, |r| r.step = "done");
        return Ok(());
    }
    // « Ajouter ce qui manque » : le projet, ses visuels et ce qui a été fait en ligne restent tels quels.
    if !w.complete {
        create(ws, base, key, &project, w.replace, i).await?;
    }

    update(i, |r| r.step = "contents");
    let mut added = 0;
    for part in project.contents.chunks(CONTENTS_PER_CALL) {
        let out = client::import_contents(base, key, &project.id, part).await?;
        added += out.added.len();
        update(i, |r| {
            r.contents = added;
            r.skipped.extend(out.skipped.into_iter().filter(|s| s.reason != "déjà là"));
        });
    }
    let list = if w.complete { films::onto_old_pictures(&project.films) } else { project.films.clone() };
    let sent = send_films(base, key, &project.id, &list, false, i).await?;
    if let Some(note) = films::to_reread(&list, &sent).filter(|_| w.complete) {
        update(i, |r| r.stays.push(note));
    }
    update(i, |r| r.step = "done");
    Ok(())
}

/// Le projet lui-même : ses fichiers, puis sa création en ligne.
async fn create(ws: &Workspace, base: &str, key: &str, project: &Project, replace: bool, i: usize) -> Result<()> {
    // Avant le moindre envoi : la place dans l'offre, et un projet du même nom.
    client::check(base, key, &project.id, project.media.len(), replace).await?;

    let scratch = Scratch(ws.tmp().join(format!("en-ligne-{}-{}", project.id, std::process::id())));
    std::fs::create_dir_all(&scratch.0)?;
    update(i, |r| r.step = "sending");
    let paths = send_media(base, key, project, &scratch.0, i).await?;
    let mut fonts = Vec::new();
    for (name, file) in &project.fonts {
        let mime = bundle::mime_of(file).filter(|m| m.starts_with("font/")).unwrap_or("font/ttf");
        match client::upload(base, key, file, mime, Extra::default()).await {
            Ok(path) => fonts.push((name.clone(), path)),
            Err(e) if client::refused(&e).is_some_and(|r| r.status == 400 || r.status == 413) => {
                update(i, |r| r.skipped.push(Skipped { id: name.clone(), reason: format!("{e:#}") }));
            }
            Err(e) => return Err(e),
        }
        update(i, |r| r.done += 1);
    }

    update(i, |r| r.step = "creating");
    client::import_project(base, key, &bundle::payload(project, &paths, &fonts, replace)).await?;
    update(i, |r| {
        r.media = paths.iter().flatten().count();
        r.fonts = fonts.len();
    });
    Ok(())
}

/// Ses vidéos, avec leur date ; rend celles qui sont arrivées (ou reprises, `again`). Une offre qui ne les comprend pas
/// n'arrête rien : le reste est copié, et c'est dit. Ce qu'une vidéo ne retrouve pas en ligne se dit aussi.
async fn send_films(base: &str, key: &str, project: &str, films: &[DeskFilm], again: bool, i: usize) -> Result<Vec<String>> {
    let mut added = Vec::new();
    for part in films.chunks(FILMS_PER_CALL) {
        let out = match client::import_films(base, key, project, part, again).await {
            Ok(out) => out,
            Err(e) => {
                let status = client::refused(&e).map(|r| r.status);
                let left = bundle::count(films.len() - added.len(), "vidéo", "vidéos");
                let why = match status {
                    Some(402) => format!("{e:#}"),
                    Some(404) => "la version en ligne ne les prend pas encore".into(),
                    _ => return Err(e),
                };
                update(i, |r| {
                    r.stays.push(format!("{left} : {why}"));
                    r.upgrade = status == Some(402);
                });
                return Ok(added);
            }
        };
        added.extend(out.added);
        added.extend(out.updated);
        let notes = films::told(part, &out.notes);
        update(i, |r| {
            r.videos = added.len();
            r.skipped.extend(out.skipped.into_iter().filter(|s| s.reason != "déjà là"));
            r.stays.extend(notes);
        });
    }
    Ok(added)
}

/// Prépare et envoie les visuels, `PARALLEL` à la fois. Un visuel que le site ne prend pas est passé (et dit) ;
/// une limite de l'offre, une clé expirée ou une panne arrêtent le projet.
async fn send_media(base: &str, key: &str, project: &Project, tmp: &std::path::Path, i: usize) -> Result<Vec<Option<String>>> {
    let gate = Arc::new(tokio::sync::Semaphore::new(PARALLEL));
    let mut tasks = tokio::task::JoinSet::new();
    for (n, m) in project.media.iter().cloned().enumerate() {
        let (gate, base, key, tmp) = (gate.clone(), base.to_string(), key.to_string(), tmp.to_path_buf());
        tasks.spawn(async move {
            let _permit = gate.acquire_owned().await;
            (n, m.key.clone(), one(&base, &key, m, &tmp, n).await)
        });
    }
    let mut paths = vec![None; project.media.len()];
    while let Some(joined) = tasks.join_next().await {
        let (n, name, result) = joined?;
        match result {
            Ok(path) => paths[n] = Some(path),
            Err(Skip(reason)) => update(i, |r| r.skipped.push(Skipped { id: name, reason })),
            Err(Stop(e)) => {
                tasks.abort_all();
                return Err(e);
            }
        }
        update(i, |r| r.done += 1);
    }
    Ok(paths)
}

enum Failure {
    /// Ce visuel ne part pas ; les autres continuent.
    Skip(String),
    Stop(anyhow::Error),
}
use Failure::{Skip, Stop};

async fn one(base: &str, key: &str, m: Medium, tmp: &std::path::Path, n: usize) -> Result<String, Failure> {
    let dir = tmp.to_path_buf();
    let prepared = tauri::async_runtime::spawn_blocking(move || bundle::prepare(&m, &dir, n))
        .await
        .map_err(|e| Stop(anyhow!("{e}")))?
        .map_err(|e| Skip(format!("{e:#}")))?;
    let extra = Extra { thumb: prepared.thumb.as_deref(), size: prepared.size, average: prepared.average.as_deref() };
    // Une coupure passagère : deux autres essais avant d'arrêter.
    let mut tries = 0;
    loop {
        match client::upload(base, key, &prepared.file, prepared.mime, extra).await {
            Ok(path) => return Ok(path),
            Err(e) => match client::refused(&e).map(|r| r.status) {
                Some(400 | 413) => return Err(Skip(format!("{e:#}"))),
                Some(_) => return Err(Stop(e)),
                None if tries < 2 => {
                    tries += 1;
                    tokio::time::sleep(std::time::Duration::from_secs(3 * tries)).await;
                }
                None => return Err(Stop(e)),
            },
        }
    }
}

#[cfg(test)]
#[path = "job_tests.rs"]
mod tests;
