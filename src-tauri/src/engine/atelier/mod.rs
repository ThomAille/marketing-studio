//! Atelier : les vidéos en création d'un projet, travaillées avec Claude dans la conversation de
//! chaque vidéo (contexte de chat « <projet>/<id> »).
//! - Fichier de travail : config/games/<projet>/atelier/<id>.json, un post au format de posts.json,
//!   que Claude écrit et que l'interface modifie (textes, visuels, ordre des scènes).
//! - Suivi : data/atelier/<projet>/<id>.json, les versions successives et les commentaires calés sur
//!   un moment (et un endroit) de la vidéo.
//!
//! « Ajouter au calendrier » copie le post dans posts.json ; l'aperçu se joue dans l'app sans rendu.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use super::config::{self, Post};
use super::workspace::Workspace;

mod content;
mod model;
mod moment;
mod notes;
mod view;
mod withdraw;
pub use content::{open_post, to_calendar, Talk};
pub use moment::{is_validated, release, set_moment, unvalidate};
pub use model::{create_for_model, discard_model_draft, draft_of_model, model_of};
pub use notes::{add_note, mark_sent, remove_note, NewNote, Note};
pub use withdraw::withdraw;
pub use view::{detail, list, loose, CalendarPost, Detail, Listing, Preview, Summary, VersionInfo};

const MAX_VERSIONS: usize = 60;
pub const FPS: u32 = 30;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub n: u32,
    pub at: DateTime<Utc>,
    /// « claude », « toi » ou « calendrier ».
    pub by: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub post: Value,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Meta {
    #[serde(default)]
    created_at: Option<DateTime<Utc>>,
    #[serde(default)]
    updated_at: Option<DateTime<Utc>>,
    /// Post de posts.json lié à cette vidéo (ouvert depuis le calendrier, ou déjà ajouté).
    #[serde(default)]
    post_id: Option<String>,
    /// Les posts de posts.json sous lesquels ce contenu est déjà sorti (content.rs).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    sent_as: Vec<String>,
    /// Jusqu'à la 0.6.1 : le post déjà parti dont cette vidéo était la copie.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    copy_of: Option<String>,
    /// L'empreinte du post quand l'éditeur et posts.json disaient la même chose : elle dit qui a changé depuis.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    calendar: Option<String>,
    #[serde(default)]
    validated_at: Option<DateTime<Utc>>,
    #[serde(default)]
    versions: Vec<Version>,
    /// La version où l'on est revenu ; absente : la dernière.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    current: Option<u32>,
    #[serde(default)]
    notes: Vec<Note>,
    /// Le moment souhaité, choisi avant de valider (moment.rs) ; validée, il passe dans data/state.json.
    #[serde(default, deserialize_with = "super::moment::lenient", skip_serializing_if = "Option::is_none")]
    when: Option<super::moment::When>,
    /// Le modèle de vidéo dont c'est l'exemple caché (model.rs) : hors des contenus, jamais au calendrier.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    model: Option<String>,
}

impl Meta {
    /// La version qu'on a sous les yeux.
    fn shown(&self) -> Option<&Version> {
        self.current.and_then(|n| self.versions.iter().find(|v| v.n == n)).or(self.versions.last())
    }

    fn go(&mut self, n: u32) {
        self.current = Some(n).filter(|n| self.versions.last().is_some_and(|v| v.n != *n));
    }

    /// Jusqu'à la 0.7.0, revenir à une version la recopiait à la fin (« Retour à la version 3 ») : ces copies s'enlèvent.
    fn tidy(&mut self) {
        let copy_of = |v: &Version, all: &[Version]| {
            let n: u32 = v.label.as_deref()?.strip_prefix("Retour à la version ")?.parse().ok()?;
            all.iter().find(|o| o.n == n && o.n < v.n && same_content(&o.post, &v.post)).map(|o| o.n)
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

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn work_file(ws: &Workspace, project: &str, id: &str) -> PathBuf {
    ws.game_dir(project).join("atelier").join(format!("{id}.json"))
}

fn meta_dir(ws: &Workspace, project: &str) -> PathBuf {
    ws.data().join("atelier").join(project)
}

fn meta_file(ws: &Workspace, project: &str, id: &str) -> PathBuf {
    meta_dir(ws, project).join(format!("{id}.json"))
}

/// Contexte de conversation de la vidéo.
pub fn context(project: &str, id: &str) -> String {
    format!("{project}/{id}")
}

/// `<projet>/<id>` → (projet, id) quand c'est la conversation d'une vidéo de l'atelier.
pub fn split_context(context: &str) -> Option<(&str, &str)> {
    context.split_once('/').filter(|(p, id)| valid_id(p) && valid_id(id))
}

pub fn exists(ws: &Workspace, project: &str, id: &str) -> bool {
    valid_id(project) && valid_id(id) && meta_file(ws, project, id).is_file()
}

/// Post de posts.json auquel la vidéo est liée.
pub fn linked_post(ws: &Workspace, project: &str, id: &str) -> Option<String> {
    load_meta(ws, project, id).ok()?.post_id
}

fn check_project(ws: &Workspace, project: &str) -> Result<()> {
    if valid_id(project) && config::load_studio(ws)?.games.iter().any(|g| g == project) {
        Ok(())
    } else {
        bail!("Projet inconnu : {project}")
    }
}

fn check(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    check_project(ws, project)?;
    if !exists(ws, project, id) {
        bail!("Vidéo introuvable dans l'atelier : {id}");
    }
    Ok(())
}

fn write_atomic(path: &PathBuf, text: &str) -> Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

fn load_meta(ws: &Workspace, project: &str, id: &str) -> Result<Meta> {
    let path = meta_file(ws, project, id);
    let text = fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()))?;
    let mut meta: Meta = serde_json::from_str(&text).with_context(|| format!("Suivi illisible : {}", path.display()))?;
    meta.tidy();
    Ok(meta)
}

fn save_meta(ws: &Workspace, project: &str, id: &str, meta: &Meta) -> Result<()> {
    write_atomic(&meta_file(ws, project, id), &(serde_json::to_string_pretty(meta)? + "\n"))
}

/// Le post en cours d'une vidéo, au format de posts.json (voix off, rendu).
pub fn work_post(ws: &Workspace, project: &str, id: &str) -> Result<Post> {
    check(ws, project, id)?;
    let value = work_or_last(ws, project, id, &load_meta(ws, project, id)?)?.ok_or_else(|| anyhow!("Pas encore de vidéo : Iris ne l'a pas écrite"))?;
    serde_json::from_value(value).map_err(|e| anyhow!("Le post n'a pas le format de posts.json : {e}"))
}

/// Le fichier de travail (None tant que Claude ne l'a pas écrit).
fn read_work(ws: &Workspace, project: &str, id: &str) -> Result<Option<Value>> {
    let path = work_file(ws, project, id);
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path)?;
    let value: Value = serde_json::from_str(&text).with_context(|| format!("JSON invalide dans {}", path.display()))?;
    if !value.is_object() {
        bail!("{} : un seul post (objet JSON) attendu", path.display());
    }
    Ok(Some(value))
}

/// Le fichier de travail ; s'il a disparu (effacé hors de l'app) alors que le suivi a des versions, celle
/// où l'on était le remet : une vidéo ne se vide jamais, elle se retire (`remove`).
fn work_or_last(ws: &Workspace, project: &str, id: &str, meta: &Meta) -> Result<Option<Value>> {
    let found = read_work(ws, project, id)?;
    match (&found, meta.shown()) {
        (None, Some(v)) => {
            write_work(ws, project, id, &v.post)?;
            Ok(Some(v.post.clone()))
        }
        _ => Ok(found),
    }
}

fn write_work(ws: &Workspace, project: &str, id: &str, post: &Value) -> Result<()> {
    write_atomic(&work_file(ws, project, id), &(serde_json::to_string_pretty(post)? + "\n"))
}

fn all_ids(ws: &Workspace, project: &str) -> HashSet<String> {
    let mut ids: HashSet<String> = config::load_posts(ws, project).unwrap_or_default().into_iter().map(|p| p.id).collect();
    for entry in fs::read_dir(meta_dir(ws, project)).into_iter().flatten().flatten() {
        if let Some(stem) = entry.path().file_stem().and_then(|s| s.to_str()) {
            ids.insert(stem.to_string());
        }
    }
    ids
}

fn unique_id(used: &HashSet<String>, base: &str) -> String {
    (1..).map(|n| if n == 1 && base != "nouvelle-video" { base.to_string() } else { format!("{base}-{n}") }).find(|id| !used.contains(id)).unwrap_or_default()
}

/// La même vidéo, à l'id du post et aux traductions près.
fn same_content(a: &Value, b: &Value) -> bool {
    let bare = |v: &Value| {
        let mut v = v.clone();
        if let Some(o) = v.as_object_mut() {
            o.remove("id");
            o.remove("translations");
        }
        v
    };
    bare(a) == bare(b)
}

/// Garde cette version si elle diffère de celle qu'on a sous les yeux. Si une autre version dit déjà la même
/// chose (⌘Z), on s'y place au lieu de la refaire.
fn push_version(meta: &mut Meta, by: &str, label: Option<String>, post: Value) -> bool {
    if meta.shown().is_some_and(|v| same_content(&v.post, &post)) {
        return false;
    }
    if let Some(n) = meta.versions.iter().rev().find(|v| same_content(&v.post, &post)).map(|v| v.n) {
        meta.go(n);
        meta.updated_at = Some(Utc::now());
        return true;
    }
    meta.current = None;
    let n = meta.versions.last().map_or(1, |v| v.n + 1);
    meta.versions.push(Version { n, at: Utc::now(), by: by.into(), label, post });
    if meta.versions.len() > MAX_VERSIONS {
        let extra = meta.versions.len() - MAX_VERSIONS;
        meta.versions.drain(..extra);
    }
    meta.updated_at = Some(Utc::now());
    true
}

// ---------------------------------------------------------------- création

/// Nouvelle vidéo vide : Claude l'écrira depuis la conversation.
pub fn create(ws: &Workspace, project: &str) -> Result<String> {
    check_project(ws, project)?;
    let id = unique_id(&all_ids(ws, project), "nouvelle-video");
    let now = Utc::now();
    save_meta(ws, project, &id, &Meta { created_at: Some(now), updated_at: Some(now), ..Meta::default() })?;
    Ok(id)
}

// ---------------------------------------------------------------- modifications

/// Modification faite dans l'interface (textes, visuels, ordre des scènes).
pub fn save_post(ws: &Workspace, project: &str, id: &str, mut post: Value, label: Option<String>) -> Result<()> {
    check(ws, project, id)?;
    if !post.is_object() {
        bail!("Un post (objet JSON) est attendu");
    }
    let mut meta = load_meta(ws, project, id)?;
    if let Some(pid) = &meta.post_id {
        post["id"] = Value::String(pid.clone());
    }
    write_work(ws, project, id, &post)?;
    push_version(&mut meta, "toi", label, post);
    save_meta(ws, project, id, &meta)
}

/// Revient à une version : rien ne s'ajoute à la liste tant qu'on n'y change rien.
pub fn restore(ws: &Workspace, project: &str, id: &str, n: u32) -> Result<()> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    let mut post = meta.versions.iter().find(|v| v.n == n).map(|v| v.post.clone()).ok_or_else(|| anyhow!("Version {n} introuvable"))?;
    if let Some(pid) = &meta.post_id {
        post["id"] = Value::String(pid.clone());
    }
    // Ce qu'aucune version ne garde encore (un fichier écrit hors de l'app) ne se perd pas.
    if let Ok(Some(work)) = read_work(ws, project, id) {
        push_version(&mut meta, "toi", Some(format!("Avant la version {n}")), work);
    }
    write_work(ws, project, id, &post)?;
    meta.go(n);
    meta.updated_at = Some(Utc::now());
    save_meta(ws, project, id, &meta)
}

/// Fin d'un tour de Claude dans la conversation d'une vidéo : garde la nouvelle version, ou
/// remet la précédente si le fichier n'est plus un post. Renvoie le message à montrer.
pub fn after_turn(ws: &Workspace, context: &str) -> Option<String> {
    let (project, id) = split_context(context)?;
    if !exists(ws, project, id) {
        return None;
    }
    let mut meta = load_meta(ws, project, id).ok()?;
    let problem = match read_work(ws, project, id) {
        Ok(None) => return None,
        Ok(Some(mut value)) => match serde_json::from_value::<Post>(value.clone()) {
            Ok(_) => {
                if let Some(pid) = meta.post_id.clone().filter(|pid| value["id"].as_str() != Some(pid)) {
                    value["id"] = Value::String(pid);
                    let _ = write_work(ws, project, id, &value);
                }
                if push_version(&mut meta, "claude", None, value) {
                    let _ = save_meta(ws, project, id, &meta);
                }
                return None;
            }
            Err(e) => e.to_string(),
        },
        Err(e) => format!("{e:#}"),
    };
    let message = match meta.shown() {
        Some(v) => {
            let _ = write_work(ws, project, id, &v.post);
            format!("La vidéo écrite n'avait pas le format d'un post ({problem}) : elle est revenue à la version {}.", v.n)
        }
        None => format!("La vidéo écrite n'avait pas le format d'un post ({problem})."),
    };
    Some(message)
}

/// Retire la vidéo de l'atelier (le calendrier garde ce qui y a été ajouté). Tout part dans data/trash.
pub fn remove(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    check(ws, project, id)?;
    let trash = ws.data().join("trash").join(format!("atelier-{project}-{id}-{}", Utc::now().format("%Y%m%d%H%M%S")));
    fs::create_dir_all(&trash)?;
    let chat = super::chat::store_file(ws, &context(project, id));
    // Le suivi d'abord : sans lui, la vidéo n'existe plus, et rien ne remet son fichier pendant le retrait.
    for (path, name) in [(meta_file(ws, project, id), "suivi.json"), (work_file(ws, project, id), "video.json"), (chat, "conversation.json")] {
        if path.exists() {
            fs::rename(&path, trash.join(name)).with_context(|| format!("Déplacement de {}", path.display()))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contexts() {
        assert_eq!(split_context("odyssea/nouvelle-video-2"), Some(("odyssea", "nouvelle-video-2")));
        assert_eq!(split_context("odyssea"), None);
        assert_eq!(split_context("odyssea/../x"), None);
        assert_eq!(split_context("a/b/c"), None);
    }

    #[test]
    fn ids() {
        let used: HashSet<String> = ["nouvelle-video-1", "duel-bis"].iter().map(|s| s.to_string()).collect();
        assert_eq!(unique_id(&used, "nouvelle-video"), "nouvelle-video-2");
        assert_eq!(unique_id(&used, "duel-bis"), "duel-bis-2");
        assert_eq!(unique_id(&used, "autre"), "autre");
    }

    #[test]
    fn versions_skip_duplicates() {
        let mut meta = Meta::default();
        assert!(push_version(&mut meta, "claude", None, serde_json::json!({"hook": "a"})));
        assert!(!push_version(&mut meta, "toi", None, serde_json::json!({"hook": "a"})));
        assert!(push_version(&mut meta, "toi", None, serde_json::json!({"hook": "b"})));
        assert_eq!(meta.versions.iter().map(|v| v.n).collect::<Vec<_>>(), vec![1, 2]);
    }
}
