//! Retoucher un modèle de diapositives dans l'éditeur de carrousel : un brouillon caché (en-tête `model: <id>`)
//! montre une diapositive par type, avec ses textes d'exemple ; ses calques s'y retouchent comme ceux d'un
//! contenu. À l'enregistrement, chaque diapositive redevient la mise en page de son type. Une mise en page de
//! départ, ou que dessine aussi un autre modèle, n'est jamais changée : le modèle en reçoit une copie.

use anyhow::{anyhow, bail, Result};
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};
use std::fs;

use super::super::carousel::backdrop;
use super::super::carousel::element::Element;
use super::super::carousel::layouts::{self, Template};
use super::super::carousel::model::{Design, Part, SlideDesign};
use super::super::carousel;
use super::super::drafts;
use super::super::workspace::Workspace;
use super::content::handle;
use super::{all, find, limit, put, today, touched, Blueprint, SlideType};

/// Ce que l'enregistrement d'un modèle a fait : son id, les brouillons remis au goût du modèle, ceux laissés tels quels.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub id: String,
    pub updated: usize,
    pub kept: usize,
}

/// Ce brouillon retouche-t-il un modèle (plutôt qu'il n'est un contenu) ?
pub fn is_edit_draft(ws: &Workspace, project: &str, id: &str) -> bool {
    drafts::field(ws, project, id, "model").is_some()
}

/// Les contenus du projet (brouillons avec une maquette), sans les brouillons d'édition de modèle.
fn contents(ws: &Workspace, project: &str) -> Vec<String> {
    let Ok(entries) = fs::read_dir(ws.game_dir(project).join("drafts")) else {
        return Vec::new();
    };
    let mut out: Vec<String> = entries
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".slides.json")).map(String::from))
        .filter(|id| carousel::exists(ws, project, id) && !is_edit_draft(ws, project, id))
        .collect();
    out.sort();
    out
}

fn edit_drafts(ws: &Workspace, project: &str, model: &str) -> Vec<String> {
    let Ok(entries) = fs::read_dir(ws.game_dir(project).join("drafts")) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.strip_suffix(".md")).map(String::from))
        .filter(|id| drafts::field(ws, project, id, "model").as_deref() == Some(model))
        .collect()
}

/// Ouvre le modèle dans l'éditeur : un brouillon d'édition tout neuf (l'ancien, s'il en restait un, est jeté).
pub fn edit_draft(ws: &Workspace, project: &str, id: &str) -> Result<String> {
    let b = find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    if b.is_video() {
        bail!("Un modèle de vidéo se retouche dans l'Atelier");
    }
    for old in edit_drafts(ws, project, id) {
        close_draft(ws, project, &old)?;
    }
    let channel = carousel::channel_for(ws, project, None, &b.format)?;
    let own = layouts::all(ws, project);
    let slides = b
        .types
        .iter()
        .map(|t| {
            let l = own.iter().find(|l| l.id == t.layout).cloned().unwrap_or_else(|| layouts::base_of(&t.layout).clone());
            SlideDesign {
                layout: l.id.clone(),
                background: l.background.clone(),
                effect: l.effect.clone(),
                foot: l.foot,
                elements: Some(l.elements.clone()),
                part: Some(Part { id: t.id.clone(), name: t.name.clone(), min: t.min, max: t.max }),
                ..Default::default()
            }
        })
        .collect();
    let design = Design { ratio: carousel::ratio_for(&channel, &b.format).into(), slides, model: Some(b.id.clone()) };
    let title = format!("Modèle · {}", b.name);
    carousel::draft_with(ws, project, &b.format, &channel, "modele", &title, &[("model", &b.id)], &design)
}

/// Ferme l'édition d'un modèle : son brouillon disparaît (rien ne part à la corbeille, c'était un brouillon de travail).
pub fn close_draft(ws: &Workspace, project: &str, draft_id: &str) -> Result<()> {
    if !carousel::valid_id(draft_id) || !is_edit_draft(ws, project, draft_id) {
        bail!("Ce brouillon n'est pas l'édition d'un modèle");
    }
    let dir = ws.game_dir(project).join("drafts");
    let _ = fs::remove_file(dir.join(format!("{draft_id}.md")));
    let _ = fs::remove_file(carousel::design_file(ws, project, draft_id));
    carousel::history::remove(ws, project, draft_id);
    Ok(())
}

/// Les calques d'une mise en page, tels qu'une diapositive les dessine (sans les calques cachés, rien de verrouillé).
fn layer_list(s: &SlideDesign) -> Vec<Element> {
    s.elements.clone().unwrap_or_default().into_iter().filter(|e| !e.hidden).map(|e| Element { locked: false, ..e }).collect()
}

/// Un id libre pour une nouvelle mise en page du projet.
fn free_layout_id(taken: &HashSet<String>, base: &str) -> String {
    let base = backdrop::slug(base);
    let base = if base.is_empty() { "mise-en-page".to_string() } else { base };
    let (mut id, mut k) = (base.clone(), 2);
    while taken.contains(&id) {
        id = format!("{base}-{k}");
        k += 1;
    }
    id
}

/// La diapositive devient (ou remplace) la mise en page `id` du projet ; renvoie son id.
fn write_layout(p: &mut layouts::ProjectLayouts, id: String, name: String, s: &SlideDesign, elements: Vec<Element>) -> String {
    let t = Template {
        id: id.clone(),
        name,
        by: "toi".into(),
        when: today(),
        background: s.background.clone(),
        effect: s.effect.clone(),
        foot: s.foot,
        elements,
        ..Default::default()
    };
    match p.layouts.iter_mut().find(|l| l.id == id) {
        Some(l) => *l = t,
        None => p.layouts.insert(0, t),
    }
    id
}

fn taken_ids(p: &layouts::ProjectLayouts) -> HashSet<String> {
    p.layouts.iter().map(|l| l.id.clone()).chain(layouts::base().iter().map(|l| l.id.clone())).collect()
}

/// Enregistre le brouillon d'édition dans son modèle. `drafts_too` : les brouillons qui suivent le modèle prennent
/// aussi ses nouvelles mises en page, sauf sur les diapositives qu'on y a retouchées ; sinon seuls les nouveaux
/// contenus en profitent.
pub fn save_draft(ws: &Workspace, project: &str, draft_id: &str, drafts_too: bool) -> Result<Saved> {
    let model_id = drafts::field(ws, project, draft_id, "model").ok_or_else(|| anyhow!("Ce brouillon n'est pas l'édition d'un modèle"))?;
    let mut b = find(ws, project, &model_id).ok_or_else(|| anyhow!("Le modèle {model_id} n'existe plus"))?;
    let (design, _) = carousel::load(ws, project, draft_id)?;
    if design.slides.is_empty() {
        bail!("Le modèle n'a plus de diapositive");
    }
    let handle = handle(ws, project);
    let before = layouts::all(ws, project);
    let old_types = b.types.clone();
    let old_layout = |t: &SlideType| before.iter().find(|l| l.id == t.layout).cloned();
    // Les mises en page que dessine un autre modèle (ou un modèle de départ) : jamais changées, copiées.
    let shared: HashSet<String> = all(ws, project).iter().filter(|m| m.id != b.id).flat_map(|m| m.types.iter().map(|t| t.layout.clone())).collect();
    let mut p = layouts::load(ws, project);
    let mut types: Vec<SlideType> = Vec::new();
    // Le type que dessine chaque diapositive du brouillon (une diapositive ajoutée sans type en devient un).
    let mut slide_type: Vec<usize> = Vec::new();
    let mut seen: BTreeMap<String, usize> = BTreeMap::new();
    for (n, s) in design.slides.iter().enumerate() {
        let part = s.part.clone().unwrap_or_else(|| Part { name: format!("Diapositive {}", n + 1), min: 1, max: 1, ..Default::default() });
        if let Some(k) = seen.get(&part.id).filter(|_| !part.id.is_empty()) {
            slide_type.push(*k);
            continue;
        }
        seen.insert(part.id.clone(), types.len());
        slide_type.push(types.len());
        let s = layouts::from_fixed(s, &handle);
        let elements = layer_list(&s);
        if elements.is_empty() {
            bail!("La diapositive {} (« {} ») n'a plus de calque", n + 1, part.name);
        }
        let old = old_types.iter().find(|t| t.id == part.id && !part.id.is_empty());
        let name = format!("{} · {}", b.name, part.name);
        let layout = match old.and_then(|t| old_layout(t).map(|l| (t, l))) {
            // Rien n'a changé : le type garde sa mise en page, même de départ.
            Some((t, l)) if l.elements == elements && l.background == s.background && l.effect == s.effect && l.foot == s.foot => t.layout.clone(),
            // À ce seul modèle : retouchée sur place.
            Some((t, _)) if !shared.contains(&t.layout) && p.layouts.iter().any(|l| l.id == t.layout) => write_layout(&mut p, t.layout.clone(), name, &s, elements),
            _ => {
                let id = free_layout_id(&taken_ids(&p), &format!("{}-{}", b.id, part.name));
                write_layout(&mut p, id, name, &s, elements)
            }
        };
        let mut was = old.map(|t| t.was.clone()).unwrap_or_default();
        if let Some(t) = old.filter(|t| t.layout != layout) {
            was.insert(0, t.layout.clone());
        }
        types.push(SlideType { id: part.id.clone(), name: part.name.clone(), layout, min: part.min, max: part.max.max(1), was });
    }
    layouts::store(ws, project, &p)?;
    b.types = types;
    let id = put(ws, project, b.clone())?;
    let b = find(ws, project, &id).ok_or_else(|| anyhow!("Le modèle n'a pas pu s'enregistrer"))?;
    // Le brouillon d'édition suit le modèle enregistré : ses diapositives disent maintenant leurs mises en page.
    let mut edited = design.clone();
    for (s, k) in edited.slides.iter_mut().zip(&slide_type) {
        if let Some(t) = b.types.get(*k) {
            *s = layouts::from_fixed(s, &handle);
            s.layout = t.layout.clone();
            s.part = Some(Part { id: t.id.clone(), name: t.name.clone(), min: t.min, max: t.max });
        }
    }
    edited.model = Some(b.id.clone());
    carousel::put(ws, project, draft_id, &edited)?;
    let (updated, kept) = refresh(ws, project, &b, &old_types, &before, drafts_too, &handle)?;
    Ok(Saved { id: b.id, updated, kept })
}

/// Les brouillons qui suivent le modèle prennent ses nouvelles mises en page (diapositives non retouchées).
fn refresh(ws: &Workspace, project: &str, b: &Blueprint, old_types: &[SlideType], before: &[Template], drafts_too: bool, handle: &str) -> Result<(usize, usize)> {
    let now = layouts::all(ws, project);
    let (mut updated, mut kept) = (0, 0);
    for cid in contents(ws, project) {
        let Some(mut d) = carousel::read_design(ws, project, &cid) else { continue };
        if d.model.as_deref() != Some(b.id.as_str()) {
            continue;
        }
        let status = drafts::field(ws, project, &cid, "status").unwrap_or_else(|| "draft".into());
        if !drafts_too || status != "draft" {
            kept += 1;
            continue;
        }
        let mut changed = false;
        for s in d.slides.iter_mut().filter(|s| s.elements.is_some()) {
            let Some(old_t) = old_types.iter().find(|t| t.draws(&s.layout)) else { continue };
            let Some(new_t) = b.types.iter().find(|t| t.id == old_t.id) else { continue };
            let (Some(old_l), Some(new_l)) = (before.iter().find(|l| l.id == s.layout), now.iter().find(|l| l.id == new_t.layout)) else { continue };
            if s.layout == new_t.layout && old_l == new_l {
                continue;
            }
            if !touched(s, old_l).is_empty() {
                continue;
            }
            *s = layouts::apply(s, new_l, handle).0;
            changed = true;
        }
        if changed {
            carousel::save(ws, project, &cid, &d, None, Some(format!("modèle « {} » mis à jour", b.name)))?;
            updated += 1;
        } else {
            kept += 1;
        }
    }
    Ok((updated, kept))
}

/// Un modèle fait d'un contenu : chaque suite de diapositives de même mise en page devient un type, sa première
/// diapositive sa mise en page (une copie, à ce modèle). `into` : met à jour ce modèle au lieu d'en créer un.
/// `content` : ce contenu suit ensuite le modèle. Renvoie l'id du modèle.
pub fn from_design(ws: &Workspace, project: &str, name: &str, format: &str, design: &Design, when: &str, into: Option<&str>, content: Option<&str>) -> Result<String> {
    if !carousel::KINDS.contains(&format) {
        bail!("Un modèle de vidéo se fait depuis une vidéo de l'Atelier");
    }
    let mut b = match into {
        Some(id) => find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?,
        None => {
            if name.trim().is_empty() {
                bail!("Donne un nom au modèle");
            }
            Blueprint { name: name.trim().into(), by: "toi".into(), format: format.into(), when: when.trim().into(), date: today(), ..Default::default() }
        }
    };
    if design.slides.is_empty() {
        bail!("Ce contenu n'a pas encore de diapositive");
    }
    let handle = handle(ws, project);
    let known = layouts::all(ws, project);
    let mut runs: Vec<(usize, usize)> = Vec::new();
    for (i, s) in design.slides.iter().enumerate() {
        match runs.last_mut() {
            Some((start, len)) if design.slides[*start].layout == s.layout => *len += 1,
            _ => runs.push((i, 1)),
        }
    }
    let mut p = layouts::load(ws, project);
    let mut types = Vec::new();
    let mut ids: BTreeMap<usize, String> = BTreeMap::new();
    let cap = limit(format) as u8;
    for (k, (start, len)) in runs.iter().enumerate() {
        let s = layouts::from_fixed(&design.slides[*start], &handle);
        let elements = layer_list(&s);
        if elements.is_empty() {
            continue;
        }
        let type_name = known.iter().find(|l| l.id == s.layout).map(|l| l.name.clone()).filter(|n| !n.is_empty()).unwrap_or_else(|| format!("Diapositive {}", k + 1));
        let id = free_layout_id(&taken_ids(&p), &format!("{}-{}", b.name, type_name));
        let layout = write_layout(&mut p, id, format!("{} · {}", b.name, type_name), &s, elements);
        for i in *start..start + len {
            ids.insert(i, layout.clone());
        }
        let max = if *len > 1 { (*len as u8).max(6).min(cap) } else { 1 };
        types.push(SlideType { id: backdrop::slug(&type_name), name: type_name, layout, min: 1, max, was: Vec::new() });
    }
    if types.is_empty() {
        bail!("Ce contenu n'a pas de diapositive à reprendre");
    }
    layouts::store(ws, project, &p)?;
    b.types = types;
    let id = put(ws, project, b)?;
    if let Some(cid) = content.filter(|c| carousel::exists(ws, project, c)) {
        let mut d = design.clone();
        for (i, s) in d.slides.iter_mut().enumerate() {
            if let Some(l) = ids.get(&i) {
                *s = layouts::from_fixed(s, &handle);
                s.layout = l.clone();
            }
        }
        d.model = Some(id.clone());
        let name = find(ws, project, &id).map(|b| b.name).unwrap_or_default();
        carousel::save(ws, project, cid, &d, None, Some(format!("devenu le modèle « {name} »")))?;
    }
    Ok(id)
}

/// La diapositive `index` d'un contenu entre dans son modèle : elle devient la mise en page de son type (`part`),
/// ou un nouveau type nommé `name`, placé après le type de la diapositive d'avant. Elle suit ensuite ce type sans
/// retouche. `drafts_too` comme save_draft.
pub fn take_slide(ws: &Workspace, project: &str, content: &str, index: usize, part: Option<&str>, name: &str, drafts_too: bool) -> Result<Saved> {
    let (design, _) = carousel::load(ws, project, content)?;
    let model = design.model.clone().ok_or_else(|| anyhow!("Ce contenu ne suit pas de modèle"))?;
    let b = find(ws, project, &model).ok_or_else(|| anyhow!("Le modèle {model} n'existe plus"))?;
    let slide = design.slides.get(index).cloned().ok_or_else(|| anyhow!("Diapositive introuvable"))?;
    let handle = handle(ws, project);
    let slide = SlideDesign { part: None, sticker: None, ..layouts::from_fixed(&slide, &handle) };
    // Le type de la diapositive d'avant : le nouveau type se place après lui.
    let after = index.checked_sub(1).and_then(|i| super::types_of(&design, &b).get(i).copied().flatten()).map(|t| b.types[t].id.clone());
    let draft = edit_draft(ws, project, &model)?;
    let saved = (|| {
        let (mut d, _) = carousel::load(ws, project, &draft)?;
        match part {
            Some(p) => {
                let x = d.slides.iter_mut().find(|x| x.part.as_ref().is_some_and(|q| q.id == p)).ok_or_else(|| anyhow!("Ce type n'est plus dans le modèle"))?;
                *x = SlideDesign { part: x.part.clone(), ..slide.clone() };
            }
            None => {
                let name = if name.trim().is_empty() { "Nouveau type" } else { name.trim() };
                let at = after.as_deref().and_then(|a| d.slides.iter().position(|x| x.part.as_ref().is_some_and(|q| q.id == a))).map(|i| i + 1).unwrap_or(d.slides.len());
                d.slides.insert(at, SlideDesign { part: Some(Part { name: name.into(), min: 1, max: 1, ..Default::default() }), ..slide.clone() });
            }
        }
        carousel::put(ws, project, &draft, &d)?;
        save_draft(ws, project, &draft, drafts_too)
    })();
    let _ = close_draft(ws, project, &draft);
    let saved = saved?;
    // La diapositive dessine maintenant la mise en page de son type.
    let b = find(ws, project, &saved.id).ok_or_else(|| anyhow!("Le modèle n'a pas pu s'enregistrer"))?;
    let t = match part {
        Some(p) => b.types.iter().find(|t| t.id == p),
        None => {
            let known: HashSet<&str> = super::types_of(&design, &b).into_iter().flatten().map(|t| b.types[t].id.as_str()).collect();
            b.types.iter().rev().find(|t| !known.contains(t.id.as_str())).or(b.types.last())
        }
    };
    if let Some(t) = t {
        let (mut d, _) = carousel::load(ws, project, content)?;
        if let Some(s) = d.slides.get_mut(index) {
            *s = layouts::from_fixed(s, &handle);
            s.layout = t.layout.clone();
            carousel::save(ws, project, content, &d, None, Some(format!("diapositive {} mise dans le modèle", index + 1)))?;
        }
    }
    Ok(saved)
}

/// Enregistre le brouillon d'édition dans un nouveau modèle (une copie nommée `name`) : l'original ne change pas,
/// et le brouillon retouche ensuite la copie.
pub fn save_draft_as(ws: &Workspace, project: &str, draft_id: &str, name: &str) -> Result<Saved> {
    let model_id = drafts::field(ws, project, draft_id, "model").ok_or_else(|| anyhow!("Ce brouillon n'est pas l'édition d'un modèle"))?;
    let copy = super::duplicate(ws, project, &model_id, name)?;
    drafts::update_header(ws, project, draft_id, &[("model", Some(copy.clone())), ("title", Some(format!("Modèle · {}", find(ws, project, &copy).map(|b| b.name).unwrap_or_default())))])?;
    save_draft(ws, project, draft_id, false)
}
