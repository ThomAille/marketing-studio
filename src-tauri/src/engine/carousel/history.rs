//! Les versions successives d'un carrousel (data/carousels/<projet>/<id>.json) : chaque retouche
//! de l'Atelier, chaque réponse de Claude, chaque image dessinée par Codex. Revenir à l'une d'elles n'en
//! ajoute pas : on s'y place (`current`), et la suivante naît de la retouche d'après.

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::super::workspace::Workspace;
use super::model::Design;

const MAX_VERSIONS: usize = 80;
/// Les retouches à la souris qui se suivent de près ne font qu'une version.
const MERGE_SECONDS: i64 = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub n: u32,
    pub at: DateTime<Utc>,
    /// « toi », « claude » ou « codex ».
    pub by: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub design: Design,
    #[serde(default)]
    pub caption: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub n: u32,
    pub at: DateTime<Utc>,
    pub by: String,
    pub label: Option<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Meta {
    #[serde(default)]
    versions: Vec<Version>,
    /// La version où l'on est revenu ; absente : la dernière.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    current: Option<u32>,
}

impl Meta {
    /// La version qu'on a sous les yeux.
    fn shown(&self) -> Option<&Version> {
        self.current.and_then(|n| self.versions.iter().find(|v| v.n == n)).or(self.versions.last())
    }

    fn go(&mut self, n: u32) {
        self.current = Some(n).filter(|n| self.versions.last().is_some_and(|v| v.n != *n));
    }

    /// Jusqu'à la 0.7.0, revenir à une version la recopiait à la fin (« retour à la version 3 ») : ces copies s'enlèvent.
    fn tidy(&mut self) {
        let copy_of = |v: &Version, all: &[Version]| {
            let n: u32 = v.label.as_deref()?.strip_prefix("retour à la version ")?.parse().ok()?;
            all.iter().find(|o| o.n == n && o.n < v.n && o.design == v.design && o.caption == v.caption).map(|o| o.n)
        };
        // Les plus récentes d'abord : la copie d'une copie mène à l'originale.
        for i in (0..self.versions.len()).rev() {
            let Some(n) = copy_of(&self.versions[i], &self.versions) else { continue };
            let here = self.shown().is_some_and(|v| v.n == self.versions[i].n);
            self.versions.remove(i);
            if here {
                self.go(n);
            }
        }
    }
}

fn file(ws: &Workspace, project: &str, id: &str) -> PathBuf {
    ws.data().join("carousels").join(project).join(format!("{id}.json"))
}

fn load(ws: &Workspace, project: &str, id: &str) -> Meta {
    let mut meta: Meta = fs::read_to_string(file(ws, project, id)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    meta.tidy();
    meta
}

fn save(ws: &Workspace, project: &str, id: &str, meta: &Meta) -> Result<()> {
    let path = file(ws, project, id);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string(meta)?)?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// Garde cette version si elle diffère de celle qu'on a sous les yeux ; `false` sinon. Si une autre version dit
/// déjà la même chose (⌘Z), on s'y place au lieu de la refaire.
pub fn push(ws: &Workspace, project: &str, id: &str, by: &str, label: Option<String>, design: &Design, caption: &str) -> Result<bool> {
    let mut meta = load(ws, project, id);
    let now = Utc::now();
    let same = |v: &Version| v.design == *design && v.caption == caption;
    if meta.shown().is_some_and(same) {
        return Ok(false);
    }
    if let Some(n) = meta.versions.iter().rev().find(|v| same(v)).map(|v| v.n) {
        meta.go(n);
        save(ws, project, id, &meta)?;
        return Ok(true);
    }
    // Depuis une version d'avant, une retouche ne se fond pas dans la dernière : elle l'effacerait.
    let back = meta.current.take().is_some();
    if let Some(last) = meta.versions.last_mut() {
        if !back && by == "toi" && last.by == "toi" && label.is_none() && last.label.is_none() && now - last.at < Duration::seconds(MERGE_SECONDS) {
            last.design = design.clone();
            last.caption = caption.to_string();
            last.at = now;
            save(ws, project, id, &meta)?;
            return Ok(true);
        }
    }
    let n = meta.versions.last().map_or(1, |v| v.n + 1);
    meta.versions.push(Version { n, at: now, by: by.into(), label, design: design.clone(), caption: caption.to_string() });
    if meta.versions.len() > MAX_VERSIONS {
        let extra = meta.versions.len() - MAX_VERSIONS;
        meta.versions.drain(..extra);
    }
    save(ws, project, id, &meta)?;
    Ok(true)
}

pub fn list(ws: &Workspace, project: &str, id: &str) -> Vec<Info> {
    load(ws, project, id).versions.into_iter().map(|v| Info { n: v.n, at: v.at, by: v.by, label: v.label }).collect()
}

pub fn get(ws: &Workspace, project: &str, id: &str, n: u32) -> Option<Version> {
    load(ws, project, id).versions.into_iter().find(|v| v.n == n)
}

/// La version qu'on a sous les yeux : la dernière, ou celle où l'on est revenu.
pub fn shown(ws: &Workspace, project: &str, id: &str) -> Option<Version> {
    load(ws, project, id).shown().cloned()
}

/// On est revenu à la version `n` ; `design`, `caption` : ce qu'elle dit, remis au propre par cette version de l'app.
pub fn go(ws: &Workspace, project: &str, id: &str, n: u32, design: &Design, caption: &str) -> Result<()> {
    let mut meta = load(ws, project, id);
    if let Some(v) = meta.versions.iter_mut().find(|v| v.n == n) {
        v.design = design.clone();
        v.caption = caption.to_string();
        meta.go(n);
    }
    save(ws, project, id, &meta)
}

/// Le carrousel quitte l'Atelier : ses versions partent avec lui à la corbeille.
pub fn remove(ws: &Workspace, project: &str, id: &str) {
    let path = file(ws, project, id);
    if let (true, Ok(to)) = (path.is_file(), super::super::drafts::trash_file(ws, &format!("{project}-{id}.versions.json"))) {
        let _ = fs::rename(&path, to);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn version(n: u32, label: Option<&str>, caption: &str) -> Version {
        Version { n, at: Utc::now(), by: "toi".into(), label: label.map(String::from), design: Design::default(), caption: caption.into() }
    }

    /// Les copies qu'ajoutait un retour en arrière s'enlèvent, et l'on reste sur la version qu'elles copiaient.
    #[test]
    fn copies_made_by_going_back_are_removed() {
        let mut meta = Meta {
            versions: vec![
                version(1, Some("création"), "a"),
                version(2, None, "b"),
                version(3, Some("retour à la version 1"), "a"),
                version(4, Some("retour à la version 3"), "a"),
            ],
            current: None,
        };
        meta.tidy();
        assert_eq!((meta.versions.iter().map(|v| v.n).collect::<Vec<_>>(), meta.shown().map(|v| v.n)), (vec![1, 2], Some(1)));
        // Une copie qui ne dit plus la même chose est une vraie version : elle reste.
        meta.versions.push(version(5, Some("retour à la version 2"), "c"));
        meta.current = None;
        meta.tidy();
        assert_eq!((meta.versions.len(), meta.shown().map(|v| v.n)), (3, Some(5)));
    }
}
