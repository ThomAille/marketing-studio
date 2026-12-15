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
use super::state::{self, Status};
use super::workspace::Workspace;
use super::{approval, pipeline, validate};

mod model;
mod notes;
mod view;
pub use model::{create_for_model, discard_model_draft, draft_of_model, model_of};
pub use notes::{add_note, mark_sent, remove_note, NewNote, Note};
pub use view::{detail, list, CalendarPost, Detail, Listing, Preview, Summary, VersionInfo};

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
    /// Post de posts.json déjà parti dont cette vidéo est la copie à retoucher.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    copy_of: Option<String>,
    #[serde(default)]
    validated_at: Option<DateTime<Utc>>,
    #[serde(default)]
    versions: Vec<Version>,
    #[serde(default)]
    notes: Vec<Note>,
    /// Le modèle de vidéo dont c'est l'exemple caché (model.rs) : hors des contenus, jamais au calendrier.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    model: Option<String>,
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
    serde_json::from_str(&text).with_context(|| format!("Suivi illisible : {}", path.display()))
}

fn save_meta(ws: &Workspace, project: &str, id: &str, meta: &Meta) -> Result<()> {
    write_atomic(&meta_file(ws, project, id), &(serde_json::to_string_pretty(meta)? + "\n"))
}

/// Le post en cours d'une vidéo, au format de posts.json (voix off, rendu).
pub fn work_post(ws: &Workspace, project: &str, id: &str) -> Result<Post> {
    check(ws, project, id)?;
    let value = read_work(ws, project, id)?.ok_or_else(|| anyhow!("Pas encore de vidéo : Iris ne l'a pas écrite"))?;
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

fn write_work(ws: &Workspace, project: &str, id: &str, post: &Value) -> Result<()> {
    write_atomic(&work_file(ws, project, id), &(serde_json::to_string_pretty(post)? + "\n"))
}

/// La vidéo est déjà partie sur un réseau (programmée ou publiée), dans une langue au moins.
fn is_sent(st: &state::State, project: &str, post_id: &str) -> bool {
    st.posts.iter().any(|(k, e)| {
        let (unit, pid) = k.split_once('/').unwrap_or_default();
        pid == post_id
            && (unit == project || unit.strip_prefix(project).is_some_and(|r| r.starts_with('@')))
            && matches!(e.status, Some(Status::Scheduled | Status::Published))
    })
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

fn push_version(meta: &mut Meta, by: &str, label: Option<String>, post: Value) -> bool {
    if meta.versions.last().is_some_and(|v| v.post == post) {
        return false;
    }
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

/// Ouvre un post du calendrier dans l'atelier (ou sa copie, pour une vidéo déjà partie).
pub fn open_post(ws: &Workspace, project: &str, post_id: &str, duplicate: bool) -> Result<String> {
    check_project(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let post = posts.iter().find(|p| p.id == post_id).ok_or_else(|| anyhow!("Post introuvable : {post_id}"))?;
    let listing = list(ws, project)?;
    let st = state::load(ws)?;
    let now = Utc::now();
    let mut value = serde_json::to_value(post)?;
    let mut meta = Meta { created_at: Some(now), updated_at: Some(now), ..Meta::default() };
    let id = if duplicate {
        // Une copie de cette vidéo est déjà ouverte : on la rouvre plutôt que d'en faire une de plus.
        if let Some(id) = open_copy(ws, project, post_id) {
            return Ok(id);
        }
        let used = all_ids(ws, project);
        let id = unique_id(&used, &format!("{post_id}-bis"));
        value["id"] = Value::String(id.clone());
        if let Some(obj) = value.as_object_mut() {
            obj.remove("translations");
        }
        push_version(&mut meta, "calendrier", Some(format!("Copie de « {} »", post.hook)), value.clone());
        meta.copy_of = Some(post_id.to_string());
        id
    } else {
        if let Some(open) = listing.drafts.iter().find(|d| d.post_id.as_deref() == Some(post_id)) {
            return Ok(open.id.clone());
        }
        if is_sent(&st, project, post_id) {
            bail!("Cette vidéo est déjà programmée ou publiée : fais-en une copie pour la retravailler.");
        }
        let id = if exists(ws, project, post_id) { unique_id(&all_ids(ws, project), post_id) } else { post_id.to_string() };
        meta.post_id = Some(post_id.to_string());
        meta.validated_at = Some(now);
        push_version(&mut meta, "calendrier", Some("Version du calendrier".into()), value.clone());
        id
    };
    write_work(ws, project, &id, &value)?;
    save_meta(ws, project, &id, &meta)?;
    Ok(id)
}

/// La copie à retoucher d'une vidéo déjà partie (la plus récemment modifiée), tant qu'elle n'a pas
/// été ajoutée au calendrier. Les copies faites avant que l'app note leur original (`<id>-bis`,
/// `<id>-bis-2`…) comptent aussi ; celles qui n'ont jamais été touchées, en double, partent à la corbeille.
fn open_copy(ws: &Workspace, project: &str, post_id: &str) -> Option<String> {
    let base = format!("{post_id}-bis");
    let legacy = |id: &str| id == base || id.strip_prefix(&base).and_then(|r| r.strip_prefix('-')).is_some_and(|n| n.parse::<u32>().is_ok());
    let mut copies: Vec<(Option<DateTime<Utc>>, String, bool)> = Vec::new();
    for entry in fs::read_dir(meta_dir(ws, project)).into_iter().flatten().flatten() {
        let Some(id) = entry.path().file_stem().and_then(|s| s.to_str()).map(String::from).filter(|id| valid_id(id)) else {
            continue;
        };
        let Ok(meta) = load_meta(ws, project, &id) else {
            continue;
        };
        let mine = match &meta.copy_of {
            Some(of) => of == post_id,
            None => legacy(&id),
        };
        if mine && meta.post_id.is_none() {
            let untouched = meta.versions.len() <= 1 && meta.notes.is_empty() && !super::chat::store_file(ws, &context(project, &id)).exists();
            copies.push((meta.updated_at, id, untouched));
        }
    }
    copies.sort();
    let (_, keep, _) = copies.pop()?;
    for (_, id, untouched) in copies {
        if untouched {
            let _ = remove(ws, project, &id);
        }
    }
    Some(keep)
}

/// Une autre conversation sur la même vidéo du calendrier : celle de la vidéo d'origine (déjà
/// partie, elle ne se rouvre plus d'un clic) ou d'une de ses copies.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Talk {
    /// Vidéo de l'atelier qui la porte.
    pub id: String,
    pub origin: bool,
    pub messages: usize,
    pub updated: Option<DateTime<Utc>>,
}

/// Le post du calendrier dont parle une vidéo de l'atelier : celui qu'elle copie, sinon le sien.
/// Les copies d'avant `copy_of` (`<post>-bis`, `<post>-bis-2`…) se reconnaissent à leur nom.
fn family(id: &str, meta: &Meta) -> Option<String> {
    let legacy = || {
        let (base, rest) = id.rsplit_once("-bis").filter(|(b, _)| !b.is_empty())?;
        (rest.is_empty() || rest.strip_prefix('-').is_some_and(|n| n.parse::<u32>().is_ok())).then(|| base.to_string())
    };
    meta.copy_of.clone().or_else(|| if meta.post_id.is_none() { legacy() } else { None }).or_else(|| meta.post_id.clone())
}

/// Les conversations commencées sur la même vidéo du calendrier, ailleurs que dans `id` : une copie
/// s'ouvre avec une conversation vide, celle d'avant reste là, à un clic.
pub(crate) fn talks(ws: &Workspace, project: &str, id: &str) -> Vec<Talk> {
    let Some(of) = load_meta(ws, project, id).ok().and_then(|m| family(id, &m)) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in fs::read_dir(meta_dir(ws, project)).into_iter().flatten().flatten() {
        let Some(other) = entry.path().file_stem().and_then(|s| s.to_str()).map(String::from).filter(|o| valid_id(o) && o != id) else {
            continue;
        };
        let Ok(meta) = load_meta(ws, project, &other) else { continue };
        if family(&other, &meta).as_deref() != Some(of.as_str()) || !super::chat::store_file(ws, &context(project, &other)).exists() {
            continue;
        }
        let store = super::chat::load_store(ws, &context(project, &other));
        let messages = store.items.iter().filter(|i| matches!(i, super::chat::Item::Text { .. })).count();
        if messages > 0 {
            out.push(Talk { origin: meta.copy_of.is_none() && meta.post_id.as_deref() == Some(of.as_str()), id: other, messages, updated: meta.updated_at });
        }
    }
    out.sort_by(|a, b| b.updated.cmp(&a.updated));
    out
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

pub fn restore(ws: &Workspace, project: &str, id: &str, n: u32) -> Result<()> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    let post = meta.versions.iter().find(|v| v.n == n).map(|v| v.post.clone()).ok_or_else(|| anyhow!("Version {n} introuvable"))?;
    write_work(ws, project, id, &post)?;
    push_version(&mut meta, "toi", Some(format!("Retour à la version {n}")), post);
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
    let message = match meta.versions.last() {
        Some(v) => {
            let _ = write_work(ws, project, id, &v.post);
            format!("La vidéo écrite n'avait pas le format d'un post ({problem}) : elle est revenue à la version {}.", v.n)
        }
        None => format!("La vidéo écrite n'avait pas le format d'un post ({problem})."),
    };
    Some(message)
}

/// Copie la vidéo dans posts.json. `next` : elle passe avant les posts pas encore programmés.
/// Renvoie l'id du post.
pub fn to_calendar(ws: &Workspace, project: &str, id: &str, next: bool) -> Result<String> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    if meta.model.is_some() {
        bail!("C'est la vidéo d'exemple d'un modèle : elle ne part pas au calendrier");
    }
    let value = read_work(ws, project, id)?.ok_or_else(|| anyhow!("La vidéo n'est pas encore écrite"))?;
    let mut post: Post = serde_json::from_value(value).context("Le post n'a pas le format de posts.json")?;
    let st = state::load(ws)?;
    if let Some(pid) = &meta.post_id {
        post.id = pid.clone();
        if is_sent(&st, project, pid) {
            bail!("Cette vidéo est déjà programmée ou publiée : fais-en une copie pour la retravailler.");
        }
    }
    let game = config::load_game(ws, project)?;
    let mut posts = config::load_posts(ws, project)?;
    let existing = posts.iter().position(|p| p.id == post.id);
    if existing.is_some() && meta.post_id.as_deref() != Some(post.id.as_str()) {
        bail!("Le calendrier a déjà un post « {} » : demande un autre id à Iris.", post.id);
    }
    let known: HashSet<String> = posts.iter().filter(|p| p.id != post.id).map(|p| p.id.clone()).collect();
    let errors = validate::validate_post(&game, &post, &known);
    if !errors.is_empty() {
        bail!("{}", errors.join(" · "));
    }
    let before = posts.clone();
    let loaded_before = pipeline::load_ctx(ws).is_ok();
    match existing {
        Some(i) => posts[i] = post.clone(),
        None => {
            let at = if next {
                posts.iter().position(|p| st.posts.get(&state::key(project, &p.id)).is_none_or(|e| e.status.is_none())).unwrap_or(posts.len())
            } else {
                posts.len()
            };
            posts.insert(at, post.clone());
        }
    }
    config::save_posts(ws, project, &posts)?;
    if loaded_before {
        if let Err(e) = pipeline::load_ctx(ws) {
            config::save_posts(ws, project, &before)?;
            bail!("La configuration ne se chargeait plus, rien n'a changé ({e:#})");
        }
    }
    // Valider dans l'éditeur, c'est l'accord de l'utilisateur sur la vidéo telle qu'elle est.
    if approval::needed(&game) {
        approval::approve(ws, project, &post)?;
    }
    meta.post_id = Some(post.id.clone());
    meta.validated_at = Some(Utc::now());
    save_meta(ws, project, id, &meta)?;
    Ok(post.id)
}

/// Retire la vidéo de l'atelier (le calendrier garde ce qui y a été ajouté). Tout part dans data/trash.
pub fn remove(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    check(ws, project, id)?;
    let trash = ws.data().join("trash").join(format!("atelier-{project}-{id}-{}", Utc::now().format("%Y%m%d%H%M%S")));
    fs::create_dir_all(&trash)?;
    let chat = super::chat::store_file(ws, &context(project, id));
    for (path, name) in [(work_file(ws, project, id), "video.json"), (meta_file(ws, project, id), "suivi.json"), (chat, "conversation.json")] {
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

    /// Une vidéo déjà partie s'ouvre toujours dans la même copie ; les anciennes copies jamais touchées
    /// (`-bis`, `-bis-2`… d'avant `copy_of`) se réduisent à une seule.
    #[test]
    fn a_sent_video_reopens_its_copy() {
        use crate::engine::editor;
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-atelier-copy-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["video".into()];
        form.platforms = vec!["instagram".into()];
        let project = editor::save(&ws, &form).unwrap();
        let post = serde_json::json!([{ "id": "duel", "pillar": "jeu", "hook": "Un *duel*", "scenes": [{ "image": "a" }, { "image": "b", "text": "Qui gagne ?" }],
            "caption": "c", "hashtags": [], "youtubeTitle": "t" }]);
        fs::write(ws.game_dir(&project).join("posts.json"), post.to_string()).unwrap();
        state::update_post(&ws, &state::key(&project, "duel"), |e| e.status = Some(Status::Scheduled)).unwrap();

        assert!(open_post(&ws, &project, "duel", false).is_err(), "une vidéo partie ne s'ouvre qu'en copie");
        let first = open_post(&ws, &project, "duel", true).unwrap();
        assert_eq!(first, "duel-bis");
        assert_eq!(open_post(&ws, &project, "duel", true).unwrap(), first);

        // Copies faites par la 0.5.0 : sans `copy_of`, une par clic.
        let mut meta = load_meta(&ws, &project, &first).unwrap();
        meta.copy_of = None;
        for id in ["duel-bis", "duel-bis-2", "duel-bis-3"] {
            save_meta(&ws, &project, id, &meta).unwrap();
            write_work(&ws, &project, id, &meta.versions[0].post).unwrap();
        }
        let kept = open_post(&ws, &project, "duel", true).unwrap();
        let left: Vec<String> = fs::read_dir(meta_dir(&ws, &project)).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        assert_eq!(left, vec![format!("{kept}.json")], "les doublons jamais touchés partent à la corbeille");

        // Ajoutée au calendrier, la copie devient une vidéo à part : la suivante est une nouvelle copie.
        let mut meta = load_meta(&ws, &project, &kept).unwrap();
        meta.post_id = Some(kept.clone());
        save_meta(&ws, &project, &kept, &meta).unwrap();
        assert_ne!(open_post(&ws, &project, "duel", true).unwrap(), kept);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn copies_belong_to_the_video_they_copy() {
        let meta =
            |post_id: Option<&str>, copy_of: Option<&str>| Meta { post_id: post_id.map(String::from), copy_of: copy_of.map(String::from), ..Meta::default() };
        assert_eq!(family("duel", &meta(Some("duel"), None)).as_deref(), Some("duel"), "la vidéo d'origine");
        assert_eq!(family("duel-bis", &meta(None, Some("duel"))).as_deref(), Some("duel"));
        assert_eq!(family("duel-bis-3", &meta(None, None)).as_deref(), Some("duel"), "copie faite par la 0.5.0");
        assert_eq!(family("duel-bis", &meta(Some("duel-bis"), Some("duel"))).as_deref(), Some("duel"), "copie ajoutée au calendrier");
        assert_eq!(family("nouvelle-video", &meta(None, None)), None);
        assert_eq!(family("bisou", &meta(None, None)), None);
    }

    /// La copie d'une vidéo partie s'ouvre avec une conversation vide : celle de la vidéo d'origine reste à un clic.
    #[test]
    fn a_copy_shows_the_conversation_of_the_original() {
        use crate::engine::chat::{save_store, Author, ChatStore, Item};
        use crate::engine::editor;
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-atelier-talks-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["video".into()];
        form.platforms = vec!["instagram".into()];
        let project = editor::save(&ws, &form).unwrap();
        let post = serde_json::json!([{ "id": "duel", "pillar": "jeu", "hook": "Un *duel*", "scenes": [{ "image": "a" }, { "image": "b", "text": "Qui gagne ?" }],
            "caption": "c", "hashtags": [], "youtubeTitle": "t" }]);
        fs::write(ws.game_dir(&project).join("posts.json"), post.to_string()).unwrap();
        let original = open_post(&ws, &project, "duel", false).unwrap();
        let said = |text: &str| Item::Text { author: Author::Human, text: text.into(), at: Utc::now(), skill: None, files: vec![] };
        let mut store = ChatStore::default();
        store.items = vec![said("Souligne le mot élèves")];
        save_store(&ws, &context(&project, &original), &store).unwrap();
        state::update_post(&ws, &state::key(&project, "duel"), |e| e.status = Some(Status::Scheduled)).unwrap();

        let copy = open_post(&ws, &project, "duel", true).unwrap();
        let found = talks(&ws, &project, &copy);
        assert_eq!(found.iter().map(|t| (t.id.as_str(), t.origin, t.messages)).collect::<Vec<_>>(), vec![(original.as_str(), true, 1)]);
        assert!(talks(&ws, &project, &original).is_empty(), "la copie n'a encore rien dit");
        let _ = fs::remove_dir_all(&tmp);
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
