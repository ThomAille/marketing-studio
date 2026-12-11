//! La musique d'un projet : son style (config/games/<id>/soundtrack.json) et les morceaux composés
//! d'après lui par ACE-Step (data/music/<id>/, un MP3 et sa fiche JSON par morceau). Les vidéos du
//! projet piochent dans ses morceaux ; sans morceau, dans ceux déposés dans data/music/.

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::models::music::{self, Request, MAX_SECONDS, MIN_SECONDS};
use super::oauth::random_hex;
use super::workspace::Workspace;

/// Le style de musique du projet, décrit en anglais (ACE-Step le suit mieux).
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Style {
    #[serde(default)]
    pub prompt: String,
    /// Tempo voulu ; absent : ACE-Step le choisit.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bpm: Option<u32>,
    /// Durée des morceaux : celle des vidéos les plus longues suffit (elles ne bouclent pas).
    #[serde(default = "default_seconds")]
    pub seconds: u32,
}

fn default_seconds() -> u32 {
    60
}

pub const PROMPT_MAX: usize = 500;

/// Un morceau du projet.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    /// Nom du fichier, dans data/music/<projet>/.
    #[serde(default)]
    pub file: String,
    #[serde(default)]
    pub path: String,
    pub prompt: String,
    pub seconds: u32,
    #[serde(default)]
    pub bpm: Option<u32>,
    pub created: String,
    /// Ce qu'ACE-Step a choisi (tempo, tonalité…).
    #[serde(default)]
    pub metas: serde_json::Value,
}

fn check_project(ws: &Workspace, project: &str) -> Result<()> {
    let ok = !project.is_empty() && project.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !ok || !ws.game_dir(project).join("game.json").is_file() {
        bail!("Projet inconnu : {project}");
    }
    Ok(())
}

fn style_file(ws: &Workspace, project: &str) -> PathBuf {
    ws.game_dir(project).join("soundtrack.json")
}

pub fn dir(ws: &Workspace, project: &str) -> PathBuf {
    ws.music().join(project)
}

pub fn style(ws: &Workspace, project: &str) -> Style {
    fs::read_to_string(style_file(ws, project))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or(Style { seconds: default_seconds(), ..Default::default() })
}

pub fn save_style(ws: &Workspace, project: &str, style: &Style) -> Result<Style> {
    check_project(ws, project)?;
    let mut s = style.clone();
    s.prompt = s.prompt.trim().to_string();
    if s.prompt.chars().count() > PROMPT_MAX {
        bail!("Description trop longue : {PROMPT_MAX} caractères au plus");
    }
    s.seconds = s.seconds.clamp(MIN_SECONDS, MAX_SECONDS);
    s.bpm = s.bpm.filter(|b| (30..=300).contains(b));
    let path = style_file(ws, project);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&s)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(s)
}

/// Les morceaux du projet, les plus récents d'abord.
pub fn tracks(ws: &Workspace, project: &str) -> Vec<Track> {
    let d = dir(ws, project);
    let mut out: Vec<Track> = fs::read_dir(&d)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "mp3"))
        .filter_map(|mp3| {
            let mut t: Track = serde_json::from_str(&fs::read_to_string(mp3.with_extension("json")).ok()?).ok()?;
            t.file = mp3.file_name()?.to_string_lossy().into_owned();
            t.path = mp3.to_string_lossy().into_owned();
            Some(t)
        })
        .collect();
    out.sort_by(|a, b| b.created.cmp(&a.created));
    out
}

/// Les fichiers des morceaux du projet, pour les vidéos (ordre stable).
pub fn files(ws: &Workspace, project: &str) -> Vec<PathBuf> {
    let mut f: Vec<PathBuf> = tracks(ws, project).into_iter().map(|t| PathBuf::from(t.path)).collect();
    f.sort();
    f
}

/// Nom d'un nouveau morceau : sa date, puis de quoi ne pas en écraser un autre.
pub fn new_name() -> Result<String> {
    Ok(format!("{}-{}", chrono::Local::now().format("%Y%m%d-%H%M%S"), random_hex(2)?))
}

/// Compose un morceau dans le style du projet (2 à 3 min pour 60 s sur un Mac M5).
pub async fn compose(ws: &Workspace, project: &str) -> Result<Track> {
    compose_as(ws, project, &new_name()?).await
}

/// Compose un morceau du projet dans data/music/<projet>/<name>.mp3.
pub async fn compose_as(ws: &Workspace, project: &str, name: &str) -> Result<Track> {
    check_project(ws, project)?;
    let style = style(ws, project);
    if style.prompt.is_empty() {
        bail!("Décris d’abord le style de musique du projet");
    }
    let req = Request { prompt: style.prompt.clone(), seconds: style.seconds, bpm: style.bpm, seed: None };
    let d = dir(ws, project);
    fs::create_dir_all(&d)?;
    let now = chrono::Local::now();
    let mp3 = d.join(format!("{name}.mp3"));
    let metas = music::compose(&req, &mp3).await?;
    let track = Track {
        file: format!("{name}.mp3"),
        path: mp3.to_string_lossy().into_owned(),
        prompt: req.prompt,
        seconds: req.seconds,
        bpm: req.bpm,
        created: now.to_rfc3339(),
        metas,
    };
    fs::write(mp3.with_extension("json"), serde_json::to_string_pretty(&track)? + "\n").context("Fiche du morceau")?;
    Ok(track)
}

/// Retire un morceau du projet (les vidéos déjà rendues le gardent).
pub fn remove(ws: &Workspace, project: &str, file: &str) -> Result<()> {
    check_project(ws, project)?;
    let ok = file.ends_with(".mp3") && !file.contains('/') && !file.starts_with('.');
    let mp3 = dir(ws, project).join(file);
    if !ok || !mp3.is_file() {
        bail!("Morceau introuvable : {file}");
    }
    fs::remove_file(&mp3)?;
    let _ = fs::remove_file(mp3.with_extension("json"));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_keeps_its_style_and_its_tracks() {
        let root = std::env::temp_dir().join(format!("soundtrack-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let ws = Workspace { root: root.clone() };
        fs::create_dir_all(ws.game_dir("p")).unwrap();
        fs::write(ws.game_dir("p").join("game.json"), "{}").unwrap();
        assert_eq!(style(&ws, "p").seconds, 60);
        let saved = save_style(&ws, "p", &Style { prompt: "  playful lute  ".into(), bpm: Some(5), seconds: 2000 }).unwrap();
        assert_eq!((saved.prompt.as_str(), saved.bpm, saved.seconds), ("playful lute", None, MAX_SECONDS));
        assert_eq!(style(&ws, "p"), saved);
        assert!(save_style(&ws, "../x", &saved).is_err());

        let d = dir(&ws, "p");
        fs::create_dir_all(&d).unwrap();
        for (name, created) in [("a", "2026-12-08T10:00:00+01:00"), ("b", "2026-12-08T11:00:00+01:00")] {
            fs::write(d.join(format!("{name}.mp3")), b"ID3").unwrap();
            let t = serde_json::json!({ "prompt": "x", "seconds": 60, "created": created });
            fs::write(d.join(format!("{name}.json")), t.to_string()).unwrap();
        }
        fs::write(d.join("orphelin.mp3"), b"ID3").unwrap();
        let list = tracks(&ws, "p");
        assert_eq!(list.iter().map(|t| t.file.as_str()).collect::<Vec<_>>(), ["b.mp3", "a.mp3"]);
        assert!(remove(&ws, "p", "../p/a.mp3").is_err());
        remove(&ws, "p", "a.mp3").unwrap();
        assert_eq!(files(&ws, "p").len(), 1);
        let _ = fs::remove_dir_all(root);
    }
}
