//! Commentaires posés sur la vidéo dans l'aperçu, à un moment et parfois à un endroit précis ;
//! l'interface les envoie ensemble à Claude.

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use super::super::workspace::Workspace;
use super::{check, load_meta, save_meta};

const NOTE_MAX: usize = 1000;

/// Un commentaire posé sur la vidéo, à un moment et parfois à un endroit précis.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub at: DateTime<Utc>,
    /// Version regardée quand le commentaire a été écrit.
    pub version: u32,
    pub frame: u32,
    /// Endroit visé, relatif à l'image (0–1) ; absent pour un commentaire sur tout le moment.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
    pub text: String,
    /// Envoyé à Claude.
    #[serde(default)]
    pub sent: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewNote {
    pub frame: u32,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub text: String,
}

pub fn add_note(ws: &Workspace, project: &str, id: &str, note: NewNote) -> Result<Vec<Note>> {
    check(ws, project, id)?;
    let text = note.text.trim();
    if text.is_empty() || text.chars().count() > NOTE_MAX {
        bail!("Commentaire vide ou trop long (max {NOTE_MAX} caractères)");
    }
    let mut meta = load_meta(ws, project, id)?;
    let clamp = |v: Option<f64>| v.filter(|v| v.is_finite()).map(|v| v.clamp(0.0, 1.0));
    meta.notes.push(Note {
        id: format!("c{}", Utc::now().timestamp_millis()),
        at: Utc::now(),
        version: meta.versions.last().map_or(0, |v| v.n),
        frame: note.frame,
        x: clamp(note.x),
        y: clamp(note.y),
        text: text.to_string(),
        sent: false,
    });
    meta.notes.sort_by_key(|n| (n.sent, n.frame));
    save_meta(ws, project, id, &meta)?;
    Ok(meta.notes)
}

pub fn remove_note(ws: &Workspace, project: &str, id: &str, note_id: &str) -> Result<Vec<Note>> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    meta.notes.retain(|n| n.id != note_id);
    save_meta(ws, project, id, &meta)?;
    Ok(meta.notes)
}

/// Commentaires partis dans un message à Claude.
pub fn mark_sent(ws: &Workspace, project: &str, id: &str, ids: &[String]) -> Result<Vec<Note>> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    for n in meta.notes.iter_mut().filter(|n| ids.contains(&n.id)) {
        n.sent = true;
    }
    meta.notes.sort_by_key(|n| (n.sent, n.frame));
    save_meta(ws, project, id, &meta)?;
    Ok(meta.notes)
}
