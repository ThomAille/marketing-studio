//! Un contenu, une fiche : modifier une vidéo, c'est en faire une nouvelle version, où qu'elle en soit.
//! - dans la file d'attente : la nouvelle version, validée, prend sa place ;
//! - programmée : la programmation s'annule et la nouvelle version prend sa place ;
//! - publiée : ce qui est parti ne change plus ; validée, la nouvelle version part à son tour, sous un
//!   autre id de posts.json (`<id>-v2`, que l'utilisateur ne voit jamais), et le contenu la suit.
//!
//! Jusqu'à la 0.6.1, retoucher une vidéo partie en faisait une copie (`<id>-bis`, `copy_of`), une de plus à
//! chaque clic une fois la première validée. Ces copies rejoignent le contenu d'origine ; celles où rien
//! n'a été fait partent à la corbeille.

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;

use super::super::config::{self, Post};
use super::super::state::{self, State, Status};
use super::super::workspace::Workspace;
use super::super::{approval, chat, music, pipeline, publish, validate};
use super::{
    all_ids, check, check_project, context, exists, load_meta, meta_dir, push_version, read_work, remove, same_content, save_meta, unique_id, valid_id,
    work_or_last, write_work, Meta,
};

/// Les vidéos de l'atelier du projet et leur suivi, sans les exemples des modèles.
pub(super) fn all(ws: &Workspace, project: &str) -> Vec<(String, Meta)> {
    fs::read_dir(meta_dir(ws, project))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| e.path().file_stem().and_then(|s| s.to_str()).map(String::from))
        .filter(|id| valid_id(id))
        .filter_map(|id| load_meta(ws, project, &id).ok().map(|m| (id, m)))
        .filter(|(_, m)| m.model.is_none())
        .collect()
}

/// Le contenu dont `id` est une autre version d'après son nom : `<id>-v2`, ou une copie d'avant (`<id>-bis`, `<id>-bis-2`).
fn named_after(id: &str) -> Option<String> {
    let number = |s: &str| s.parse::<u32>().is_ok();
    let copy = id.rsplit_once("-bis").filter(|(_, rest)| rest.is_empty() || rest.strip_prefix('-').is_some_and(number));
    let version = || id.rsplit_once("-v").filter(|(_, n)| number(n));
    copy.or_else(version).map(|(base, _)| base.to_string()).filter(|b| !b.is_empty())
}

/// Les contenus d'un projet : chaque post de posts.json et chaque vidéo de l'atelier, reliés à leurs autres versions.
pub(super) struct Contents(HashMap<String, String>);

impl Contents {
    pub(super) fn of(posts: &[Post], videos: &[(String, Meta)]) -> Self {
        let mut c = Contents(HashMap::new());
        let known: HashSet<&str> = posts.iter().map(|p| p.id.as_str()).collect();
        for p in posts {
            if let Some(base) = named_after(&p.id).filter(|b| known.contains(b.as_str())) {
                c.join(&p.id, &base);
            }
        }
        for (id, m) in videos {
            let me = Self::video(id);
            let copied = m.copy_of.clone().or_else(|| if m.post_id.is_none() { named_after(id) } else { None });
            for other in m.post_id.iter().chain(&m.sent_as).chain(copied.iter()) {
                c.join(&me, other);
            }
        }
        c
    }

    /// Une vidéo de l'atelier, à ne pas confondre avec le post du même id.
    fn video(id: &str) -> String {
        format!("@{id}")
    }

    fn root(&self, x: &str) -> String {
        let mut at = x;
        while let Some(up) = self.0.get(at) {
            at = up;
        }
        at.to_string()
    }

    fn join(&mut self, a: &str, b: &str) {
        let (a, b) = (self.root(a), self.root(b));
        if a != b {
            self.0.insert(a, b);
        }
    }

    pub(super) fn post(&self, id: &str) -> String {
        self.root(id)
    }

    pub(super) fn atelier(&self, id: &str) -> String {
        self.root(&Self::video(id))
    }
}

fn has_status(st: &State, project: &str, post_id: &str, wanted: Status) -> bool {
    keys(st, project, post_id).iter().any(|k| st.posts[k].status == Some(wanted))
}

/// Les entrées d'un post dans data/state.json : une par langue.
pub(super) fn keys(st: &State, project: &str, post_id: &str) -> Vec<String> {
    let mine = |k: &str| k.split_once('/').is_some_and(|(unit, pid)| pid == post_id && (unit == project || unit.strip_prefix(project).is_some_and(|r| r.starts_with('@'))));
    st.posts.keys().filter(|k| mine(k)).cloned().collect()
}

/// Sortie sur un réseau, dans une langue au moins : cette version ne change plus.
pub(super) fn is_published(st: &State, project: &str, post_id: &str) -> bool {
    has_status(st, project, post_id, Status::Published)
}

/// Quand un post est parti.
pub(super) fn published_at(st: &State, project: &str, post_id: &str) -> Option<DateTime<Utc>> {
    keys(st, project, post_id).iter().filter(|k| st.posts[*k].status == Some(Status::Published)).filter_map(|k| st.posts[k].slot).max()
}

/// Une copie faite par une version d'avant et jamais retouchée : rien à y perdre, rien à montrer.
pub(super) fn blank_copy(ws: &Workspace, project: &str, id: &str, meta: &Meta) -> bool {
    meta.post_id.is_none()
        && (meta.copy_of.is_some() || named_after(id).is_some())
        && meta.versions.len() == 1
        && meta.notes.is_empty()
        && !chat::store_file(ws, &context(project, id)).exists()
        && read_work(ws, project, id).is_ok_and(|w| w.is_none_or(|w| same_content(&w, &meta.versions[0].post)))
}

/// Ouvre dans l'atelier le contenu d'un post du calendrier, à sa dernière version. Rien n'est copié : un
/// post jamais ouvert y entre tel qu'il est.
pub fn open_post(ws: &Workspace, project: &str, post_id: &str) -> Result<String> {
    check_project(ws, project)?;
    let posts = config::load_posts(ws, project)?;
    let post = posts.iter().find(|p| p.id == post_id).ok_or_else(|| anyhow!("Post introuvable : {post_id}"))?;
    let st = state::load(ws)?;
    let videos = all(ws, project);
    let contents = Contents::of(&posts, &videos);
    let out = published_at(&st, project, post_id);
    let mut found: Vec<(Option<DateTime<Utc>>, &String)> = Vec::new();
    for (id, m) in videos.iter().filter(|(id, _)| contents.atelier(id) == contents.post(post_id)) {
        if blank_copy(ws, project, id, m) {
            let _ = remove(ws, project, id);
        } else if m.post_id.as_deref() == Some(post_id) {
            found.push((m.updated_at, id));
        } else if is_published(&st, project, post_id) {
            // Publié : sa version suivante, en cours, validée ou partie après lui.
            let later = m.post_id.as_deref().is_none_or(|pid| !is_published(&st, project, pid) || published_at(&st, project, pid) > out);
            found.extend(later.then_some((m.updated_at, id)));
        }
    }
    if let Some((_, id)) = found.into_iter().max() {
        return Ok(id.clone());
    }
    let now = Utc::now();
    let value = serde_json::to_value(post)?;
    let id = if exists(ws, project, post_id) { unique_id(&all_ids(ws, project), post_id) } else { post_id.to_string() };
    let mut meta = Meta { created_at: Some(now), post_id: Some(post_id.into()), validated_at: Some(now), calendar: Some(approval::mark(post)), ..Meta::default() };
    push_version(&mut meta, "calendrier", Some("Version du calendrier".into()), value.clone());
    write_work(ws, project, &id, &value)?;
    save_meta(ws, project, &id, &meta)?;
    Ok(id)
}

/// Le fichier de travail et le post du calendrier disent la même chose (les traductions suivent toutes seules).
pub(super) fn same_post(work: &Value, saved: &Post) -> bool {
    mark_of(work, &saved.id).is_some_and(|m| m == approval::mark(saved))
}

fn mark_of(work: &Value, post_id: &str) -> Option<String> {
    let mut post: Post = serde_json::from_value(work.clone()).ok()?;
    post.id = post_id.into();
    Some(approval::mark(&post))
}

/// Le post a changé dans posts.json sans passer par l'éditeur (Iris, depuis Discuter), et rien n'attend ici :
/// c'est une nouvelle version. Si l'éditeur a aussi une version pas encore validée, c'est elle qui reste.
pub(super) fn follow(ws: &Workspace, project: &str, id: &str, meta: &mut Meta, posts: &[Post]) -> Result<()> {
    let Some(saved) = meta.post_id.as_ref().and_then(|pid| posts.iter().find(|p| &p.id == pid)) else { return Ok(()) };
    let now = approval::mark(saved);
    if meta.calendar.as_ref() == Some(&now) {
        return Ok(());
    }
    let Some(work) = work_or_last(ws, project, id, meta)? else { return Ok(()) };
    if !same_post(&work, saved) {
        let waiting = match &meta.calendar {
            Some(before) => mark_of(&work, &saved.id).as_ref() != Some(before),
            None => !meta.shown().is_some_and(|v| v.by == "calendrier" && same_content(&v.post, &work)),
        };
        if waiting {
            return Ok(());
        }
        let value = serde_json::to_value(saved)?;
        write_work(ws, project, id, &value)?;
        push_version(meta, "calendrier", Some("Changée dans la file d'attente".into()), value);
    }
    meta.calendar = Some(now);
    save_meta(ws, project, id, meta)
}

/// Valide la version en cours : elle entre dans posts.json, à la place de la précédente si celle-ci n'est
/// pas sortie (une programmation s'annule d'abord), à sa suite sinon. `next` : elle passe avant les posts
/// pas encore programmés. Renvoie l'id du post.
pub async fn to_calendar(ws: &Workspace, project: &str, id: &str, next: bool) -> Result<String> {
    check(ws, project, id)?;
    let mut meta = load_meta(ws, project, id)?;
    if meta.model.is_some() {
        bail!("C'est la vidéo d'exemple d'un modèle : elle ne part pas au calendrier");
    }
    let mut value = work_or_last(ws, project, id, &meta)?.ok_or_else(|| anyhow!("La vidéo n'est pas encore écrite"))?;
    let mut post: Post = serde_json::from_value(value.clone()).context("Le post n'a pas le format de posts.json")?;
    let st = state::load(ws)?;
    let game = config::load_game(ws, project)?;
    let mut posts = config::load_posts(ws, project)?;
    let out = meta.post_id.clone().filter(|pid| is_published(&st, project, pid));
    if let Some(pid) = &out {
        if posts.iter().find(|p| &p.id == pid).is_some_and(|p| same_post(&value, p)) {
            bail!("Cette version est déjà publiée : change-la pour en faire une nouvelle.");
        }
        post.id = next_id(&all_ids(ws, project), pid);
        post.translations.clear();
    } else if let Some(pid) = &meta.post_id {
        post.id = pid.clone();
    }
    let replaces = out.is_none() && meta.post_id.is_some();
    let existing = posts.iter().position(|p| p.id == post.id);
    if existing.is_some() && !replaces {
        bail!("Le calendrier a déjà un post « {} » : demande un autre id à Iris.", post.id);
    }
    let known: HashSet<String> = posts.iter().filter(|p| p.id != post.id).map(|p| p.id.clone()).collect();
    let errors = validate::validate_post(&game, &post, &known);
    if !errors.is_empty() {
        bail!("{}", errors.join(" · "));
    }
    if replaces {
        unschedule(ws, project, &post.id).await?;
    }
    let before = posts.clone();
    let loaded_before = pipeline::load_ctx(ws).is_ok();
    match existing {
        Some(i) => posts[i] = post.clone(),
        None => {
            let first = |p: &Post| st.posts.get(&state::key(project, &p.id)).is_none_or(|e| e.status.is_none());
            let at = if next { posts.iter().position(first).unwrap_or(posts.len()) } else { posts.len() };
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
    if let Some(pid) = out {
        // Le morceau choisi pour ce contenu suit la nouvelle version.
        let unit = game.unit();
        if let Some(pick) = music::load(ws).picks.remove(&state::key(&unit, &pid)) {
            music::set_pick(ws, &state::key(&unit, &post.id), Some(pick))?;
        }
        meta.sent_as.push(pid);
    }
    if value["id"].as_str() != Some(post.id.as_str()) {
        value["id"] = Value::String(post.id.clone());
        write_work(ws, project, id, &value)?;
    }
    meta.post_id = Some(post.id.clone());
    meta.calendar = Some(approval::mark(&post));
    meta.validated_at = Some(Utc::now());
    save_meta(ws, project, id, &meta)?;
    Ok(post.id)
}

/// Annule ce qui est programmé pour ce post, dans toutes ses langues : il redevient à programmer.
pub(super) async fn unschedule(ws: &Workspace, project: &str, post_id: &str) -> Result<()> {
    let st = state::load(ws)?;
    for k in keys(&st, project, post_id) {
        let entry = &st.posts[&k];
        if entry.status != Some(Status::Scheduled) {
            continue;
        }
        publish::cancel(ws, entry).await.context("La version d'avant est programmée et n'a pas pu être annulée : rien n'a changé")?;
        state::update_post(ws, &k, |e| {
            e.status = None;
            e.slot = None;
            e.platforms.clear();
            e.direct.clear();
            e.results.clear();
        })?;
    }
    Ok(())
}

/// L'id de posts.json de la version suivante : `<id>-v2`, `<id>-v3`…
fn next_id(used: &HashSet<String>, post_id: &str) -> String {
    let mut base = post_id.to_string();
    while let Some(b) = named_after(&base) {
        base = b;
    }
    (2..).map(|n| format!("{base}-v{n}")).find(|id| !used.contains(id)).unwrap_or_default()
}

/// Une conversation sur le même contenu, tenue dans une copie d'avant.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Talk {
    /// Vidéo de l'atelier qui la porte.
    pub id: String,
    pub origin: bool,
    pub messages: usize,
    pub updated: Option<DateTime<Utc>>,
}

/// Les conversations commencées sur le même contenu, ailleurs que dans `id` : celles d'avant restent à un clic.
pub(super) fn talks(ws: &Workspace, project: &str, id: &str, posts: &[Post]) -> Vec<Talk> {
    let videos = all(ws, project);
    let contents = Contents::of(posts, &videos);
    let of = contents.atelier(id);
    let mut out = Vec::new();
    for (other, meta) in &videos {
        if other == id || contents.atelier(other) != of || !chat::store_file(ws, &context(project, other)).exists() {
            continue;
        }
        let store = chat::load_store(ws, &context(project, other));
        let messages = store.items.iter().filter(|i| matches!(i, chat::Item::Text { .. })).count();
        if messages > 0 {
            out.push(Talk { origin: meta.copy_of.is_none() && meta.post_id.is_some(), id: other.clone(), messages, updated: meta.updated_at });
        }
    }
    out.sort_by(|a, b| b.updated.cmp(&a.updated));
    out
}

#[cfg(test)]
#[path = "content_tests.rs"]
pub(super) mod tests;
