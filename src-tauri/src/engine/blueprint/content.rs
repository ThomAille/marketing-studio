//! Les contenus et les modèles qu'on crée : un contenu dans un modèle, un contenu qui en prend un autre, un modèle
//! neuf (ouvert dans l'éditeur, ou réglé dans la galerie pour une vidéo), et combien de contenus suivent chacun.

use anyhow::{anyhow, bail, Result};
use std::collections::{BTreeMap, HashSet};
use std::fs;

use super::super::carousel::{backdrop, layouts};
use super::super::video_style;
use super::super::workspace::Workspace;
use super::{all, apply, duplicate, edit, edit_draft, find, load, put, store, templates, Blueprint, SlideType, LOOSE_LAYOUT, LOOSE_STYLE};

/// Le compte du projet, tel que les mises en page l'écrivent.
pub(super) fn handle(ws: &Workspace, project: &str) -> String {
    super::super::config::load_game(ws, project).map(|g| super::super::carousel::render::look(ws, &g, "instagram").handle).unwrap_or_default()
}

/// Un nouveau contenu dans ce modèle (ses diapositives aux textes à écrire) ; renvoie l'id du brouillon.
pub fn create_content(ws: &Workspace, project: &str, id: &str, channel: Option<&str>) -> Result<String> {
    let b = find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    if b.is_video() {
        bail!("Une vidéo se crée dans l'Atelier");
    }
    let draft = super::super::carousel::create(ws, project, channel, &b.format)?;
    let (d, _) = super::super::carousel::load(ws, project, &draft)?;
    let (d, _) = apply(ws, project, &d, &b, &handle(ws, project))?;
    super::super::carousel::save(ws, project, &draft, &d, None, Some(format!("modèle « {} »", b.name)))?;
    Ok(draft)
}

/// Le contenu prend ce modèle ; renvoie ce qui n'a pas trouvé de place.
pub fn apply_to(ws: &Workspace, project: &str, content: &str, id: &str) -> Result<Vec<String>> {
    let b = find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    let format = super::super::drafts::one(ws, project, content)?.format;
    if b.format != format {
        bail!("Ce modèle est fait pour un autre format");
    }
    let (d, _) = super::super::carousel::load(ws, project, content)?;
    let (d, dropped) = apply(ws, project, &d, &b, &handle(ws, project))?;
    super::super::carousel::save(ws, project, content, &d, None, Some(format!("modèle « {} »", b.name)))?;
    Ok(dropped)
}

/// Un nouveau modèle, copie d'un autre (par défaut, celui de départ de son format), ouvert dans l'éditeur ; renvoie
/// l'id de son brouillon d'édition.
pub fn create_model(ws: &Workspace, project: &str, format: &str, name: &str, from: Option<&str>) -> Result<String> {
    let from = match from {
        Some(f) => f.to_string(),
        None => match format {
            "image" => "affiche",
            "story" => "recit-story",
            "carousel" => "classique",
            "video" => return create_video_model(ws, project, name),
            _ => bail!("Format de modèle inconnu : {format}"),
        }
        .to_string(),
    };
    let name = if name.trim().is_empty() { "Nouveau modèle" } else { name.trim() };
    let id = duplicate(ws, project, &from, name)?;
    let mut p = load(ws, project);
    if let Some(b) = p.models.iter_mut().find(|b| b.id == id) {
        b.when.clear();
        b.pillar.clear();
    }
    store(ws, project, &p)?;
    edit_draft(ws, project, &id)
}

/// Un modèle de vidéo neuf, copié du montage par défaut dans son style de départ ; renvoie son id (il se règle
/// dans la galerie : style et montage).
fn create_video_model(ws: &Workspace, project: &str, name: &str) -> Result<String> {
    let name = if name.trim().is_empty() { "Nouvelle vidéo" } else { name.trim() };
    let id = duplicate(ws, project, &format!("video-{}", templates::DEFAULT), name)?;
    let mut p = load(ws, project);
    if let Some(b) = p.models.iter_mut().find(|b| b.id == id) {
        b.when.clear();
        b.pillar.clear();
    }
    store(ws, project, &p)?;
    Ok(id)
}

/// Un id libre pour un nouveau modèle nommé `name` (jamais celui d'un modèle de départ, qu'il remplacerait).
pub(super) fn fresh_id(ws: &Workspace, project: &str, name: &str) -> String {
    let ids: HashSet<String> = all(ws, project).into_iter().map(|b| b.id).collect();
    let base = Some(backdrop::slug(name)).filter(|s| !s.is_empty()).unwrap_or_else(|| "modele".into());
    let (mut id, mut k) = (base.clone(), 2);
    while ids.contains(&id) {
        id = format!("{base}-{k}");
        k += 1;
    }
    id
}

/// Une mise en page ou un style vidéo du projet qu'aucun modèle n'utilise (« layout:<id> », « style:<id> » dans la
/// galerie) devient un modèle du projet : un post image d'un seul type, ou une vidéo dans ce style. Renvoie son id ;
/// l'id d'un modèle revient tel quel.
pub fn adopt(ws: &Workspace, project: &str, id: &str) -> Result<String> {
    let fresh = |name: &str| fresh_id(ws, project, name);
    if let Some(l) = id.strip_prefix(LOOSE_LAYOUT) {
        let t = layouts::all(ws, project).into_iter().find(|x| x.id == l && x.by != "app").ok_or_else(|| anyhow!("Mise en page introuvable : {l}"))?;
        let types = vec![SlideType { id: "diapositive".into(), name: "Diapositive".into(), layout: t.id.clone(), min: 1, max: 1, was: vec![] }];
        let b = Blueprint { id: fresh(&t.name), name: t.name, by: t.by, format: "image".into(), when: t.note, types, ..Default::default() };
        return put(ws, project, b);
    }
    if let Some(s) = id.strip_prefix(LOOSE_STYLE) {
        let st = video_style::load(ws, project).styles.into_iter().find(|x| x.id == s).ok_or_else(|| anyhow!("Style vidéo introuvable : {s}"))?;
        let b = Blueprint {
            id: fresh(&st.name),
            name: st.name,
            by: st.by,
            format: "video".into(),
            when: st.note,
            style: Some(st.id),
            montage: Some(templates::DEFAULT.into()),
            ..Default::default()
        };
        return put(ws, project, b);
    }
    find(ws, project, id).map(|b| b.id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))
}

/// Combien de contenus du projet suivent chaque modèle.
pub fn used(ws: &Workspace, project: &str) -> BTreeMap<String, usize> {
    let mut out = BTreeMap::new();
    let Ok(entries) = fs::read_dir(ws.game_dir(project).join("drafts")) else {
        return out;
    };
    for path in entries.flatten().map(|e| e.path()) {
        let Some(id) = path.file_name().and_then(|n| n.to_str()).and_then(|n| n.strip_suffix(".slides.json")) else {
            continue;
        };
        if edit::is_edit_draft(ws, project, id) {
            continue;
        }
        if let Some(m) = super::super::carousel::read_design(ws, project, id).and_then(|d| d.model) {
            *out.entry(m).or_insert(0) += 1;
        }
    }
    out
}
