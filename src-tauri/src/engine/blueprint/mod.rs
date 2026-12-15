//! Les modèles de contenu du projet (config/games/<projet>/models.json) : un carrousel, un post image, une story
//! ou une vidéo tout faits, que l'on remplit. Un modèle de diapositives est une suite de types de diapositive
//! (« Couverture », « Témoin » de 2 à 5 fois, « Verdict ») ; chaque type dessine une mise en page (layouts.json,
//! ou une de départ). Dans une mise en page, un calque qui a un rôle de contenu est un champ (chaque contenu y
//! met son texte, son image) ; les autres sont fixes, les mêmes partout. Un modèle de vidéo est un style
//! (video-styles.json) et un montage (templates.rs).
//!
//! Un contenu dit son modèle (`Design.model`), et chacune de ses diapositives son type par sa mise en page.
//! On retouche un modèle dans l'éditeur de carrousel, sur un brouillon d'édition (edit.rs).

mod content;
mod edit;
mod guide;
mod video;
pub mod view;

pub use content::{adopt, apply_to, create_content, create_model, used};
pub use video::{close_video, edit_video, from_video, save_video, video_models};
pub use guide::guide;
pub use edit::{close_draft, edit_draft, from_design, is_edit_draft, save_draft, save_draft_as, take_slide, Saved};

use anyhow::{anyhow, bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;

use super::carousel::backdrop;
use super::carousel::layouts::{self, Template};
use super::carousel::model::{Design, SlideDesign};
use super::templates;
use super::video_style;
use super::workspace::Workspace;

pub const FORMATS: &[(&str, &str)] = &[("carousel", "Carrousel"), ("image", "Post image"), ("story", "Story"), ("video", "Vidéo")];
pub const MAX_MODELS: usize = 40;
pub const MAX_TYPES: usize = 12;
/// Dans la galerie, une mise en page ou un style vidéo du projet qu'aucun modèle n'utilise : un modèle d'un seul
/// type, ou d'un style, qui le devient vraiment à la première retouche (content.rs › adopt).
pub const LOOSE_LAYOUT: &str = "layout:";
pub const LOOSE_STYLE: &str = "style:";

fn is_empty(s: &str) -> bool {
    s.is_empty()
}

/// Un type de diapositive : son nom, la mise en page qu'il dessine, combien de fois il revient.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SlideType {
    pub id: String,
    pub name: String,
    pub layout: String,
    pub min: u8,
    pub max: u8,
    /// Les mises en page qu'il dessinait avant (un contenu fait avec une ancienne version du modèle garde son type).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub was: Vec<String>,
}

impl SlideType {
    pub fn draws(&self, layout: &str) -> bool {
        self.layout == layout || self.was.iter().any(|w| w == layout)
    }
}

/// Un modèle de contenu.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Blueprint {
    pub id: String,
    pub name: String,
    /// « app » (de départ), « claude » (Iris) ou « toi ».
    pub by: String,
    /// Un des FORMATS.
    pub format: String,
    /// Quand s'en servir, pour l'utilisateur et pour Iris.
    #[serde(skip_serializing_if = "is_empty")]
    pub when: String,
    /// Le pilier de la stratégie qu'il sert, s'il en sert un.
    #[serde(skip_serializing_if = "is_empty")]
    pub pillar: String,
    /// Le jour de sa création, « 2026-12-15 ».
    #[serde(skip_serializing_if = "is_empty")]
    pub date: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub types: Vec<SlideType>,
    /// Vidéo : son style et son montage.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub montage: Option<String>,
}

impl Blueprint {
    pub fn is_video(&self) -> bool {
        self.format == "video"
    }
    /// Le nombre de diapositives d'un nouveau contenu : chaque type à son minimum, trois fois un type qui se répète.
    pub fn start_count(&self) -> usize {
        let n: usize = self.types.iter().map(|t| if t.max > t.min { t.min.max(t.max.min(3)) } else { t.min } as usize).sum();
        n.clamp(1, limit(&self.format))
    }
}

/// Le nombre de diapositives qu'un format admet.
pub fn limit(format: &str) -> usize {
    match format {
        "image" => 1,
        "story" => super::carousel::story::MAX_SCREENS,
        _ => super::carousel::model::MAX_SLIDES,
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ProjectModels {
    pub models: Vec<Blueprint>,
}

// ------------------------------------------------------------------ de départ

const BASE: &str = r##"[
 {"id":"classique","name":"Classique","format":"carousel","when":"Une idée par diapositive : la couverture accroche, la fin invite à suivre le compte.",
  "types":[{"id":"couverture","name":"Couverture","layout":"couverture","min":1,"max":1},{"id":"idee","name":"Idée","layout":"texte","min":1,"max":8},{"id":"fin","name":"Fin","layout":"fin","min":1,"max":1}]},
 {"id":"en-images","name":"En images","format":"carousel","when":"Une image et sa légende par diapositive : des captures, des étapes, des coulisses.",
  "types":[{"id":"couverture","name":"Couverture","layout":"couverture","min":1,"max":1},{"id":"image","name":"Image","layout":"image-haut","min":1,"max":8},{"id":"fin","name":"Fin","layout":"fin","min":1,"max":1}]},
 {"id":"chiffres","name":"Les chiffres","format":"carousel","when":"Un chiffre clé par diapositive, avec ce qu'il mesure.",
  "types":[{"id":"couverture","name":"Couverture","layout":"couverture","min":1,"max":1},{"id":"chiffre","name":"Chiffre","layout":"chiffre","min":1,"max":6},{"id":"fin","name":"Fin","layout":"fin","min":1,"max":1}]},
 {"id":"liste","name":"Liste","format":"carousel","when":"Un titre et ses points : des astuces, des raisons, un top.",
  "types":[{"id":"couverture","name":"Couverture","layout":"couverture","min":1,"max":1},{"id":"liste","name":"Liste","layout":"liste","min":1,"max":4},{"id":"fin","name":"Fin","layout":"fin","min":1,"max":1}]},
 {"id":"affiche","name":"Affiche","format":"image","when":"Une annonce en une image : une photo plein cadre, un titre court.",
  "types":[{"id":"affiche","name":"Affiche","layout":"plein-cadre","min":1,"max":1}]},
 {"id":"photo","name":"Photo seule","format":"image","when":"Une belle image, sans texte dessus : la légende dit le reste.",
  "types":[{"id":"photo","name":"Photo","layout":"photo","min":1,"max":1}]},
 {"id":"citation","name":"Citation","format":"image","when":"Une phrase forte en grand, et son auteur.",
  "types":[{"id":"citation","name":"Citation","layout":"citation","min":1,"max":1}]},
 {"id":"recit-story","name":"Récit","format":"story","when":"Une accroche sur une image, puis un écran par idée.",
  "types":[{"id":"accroche","name":"Accroche","layout":"plein-cadre","min":1,"max":1},{"id":"ecran","name":"Écran","layout":"texte","min":0,"max":6}]}
]"##;

/// Les modèles de départ : quelques carrousels, posts image et stories sur les mises en page de départ, et un
/// modèle de vidéo par montage, dans son style de départ.
pub fn base() -> &'static [Blueprint] {
    static ALL: OnceLock<Vec<Blueprint>> = OnceLock::new();
    ALL.get_or_init(|| {
        let mut all: Vec<Blueprint> = serde_json::from_str(BASE).expect("modèles de départ");
        for t in templates::ALL {
            all.push(Blueprint {
                id: format!("video-{}", t.id),
                name: t.name.into(),
                format: "video".into(),
                when: t.summary.into(),
                style: Some(video_style::base_of_template(Some(t.id)).id.clone()),
                montage: Some(t.id.into()),
                ..Default::default()
            });
        }
        for b in &mut all {
            b.by = "app".into();
        }
        all
    })
}

// ------------------------------------------------------------------ ceux du projet

pub fn file(ws: &Workspace, project: &str) -> PathBuf {
    ws.game_dir(project).join("models.json")
}

fn clip(s: &str, n: usize) -> String {
    s.trim().chars().take(n).collect()
}

fn tidy(p: &mut ProjectModels) {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (n, mut b) in std::mem::take(&mut p.models).into_iter().enumerate() {
        if out.len() >= MAX_MODELS {
            break;
        }
        b.format = b.format.trim().to_lowercase();
        if !FORMATS.iter().any(|(f, _)| *f == b.format) {
            continue;
        }
        b.name = clip(&b.name, 60);
        if b.name.is_empty() {
            b.name = format!("Modèle {}", n + 1);
        }
        // Un modèle du projet peut reprendre l'id d'un modèle de départ : il le remplace.
        let base = Some(backdrop::slug(&b.id)).filter(|s| !s.is_empty()).unwrap_or_else(|| backdrop::slug(&b.name));
        let base = if base.is_empty() { format!("modele-{}", n + 1) } else { base };
        let (mut id, mut k) = (base.clone(), 2);
        while seen.contains(&id) {
            id = format!("{base}-{k}");
            k += 1;
        }
        seen.insert(id.clone());
        b.id = id;
        if b.by != "toi" {
            b.by = "claude".into();
        }
        b.when = clip(&b.when, 240);
        b.pillar = clip(&b.pillar, 60);
        b.date = clip(&b.date, 20);
        if b.is_video() {
            b.types.clear();
            b.montage = b.montage.filter(|m| templates::find(m).is_some()).or_else(|| Some(templates::DEFAULT.into()));
            b.style = b.style.map(|s| backdrop::slug(&s)).filter(|s| !s.is_empty());
        } else {
            (b.style, b.montage) = (None, None);
            tidy_types(&mut b.types, limit(&b.format));
            if b.types.is_empty() {
                continue;
            }
        }
        out.push(b);
    }
    p.models = out;
}

fn tidy_types(types: &mut Vec<SlideType>, limit: usize) {
    let mut seen = HashSet::new();
    types.retain(|t| !t.layout.trim().is_empty());
    types.truncate(MAX_TYPES);
    for (n, t) in types.iter_mut().enumerate() {
        t.name = clip(&t.name, 40);
        if t.name.is_empty() {
            t.name = format!("Diapositive {}", n + 1);
        }
        let base = Some(backdrop::slug(&t.id)).filter(|s| !s.is_empty()).unwrap_or_else(|| backdrop::slug(&t.name));
        let base = if base.is_empty() { format!("type-{}", n + 1) } else { base };
        let (mut id, mut k) = (base.clone(), 2);
        while seen.contains(&id) {
            id = format!("{base}-{k}");
            k += 1;
        }
        seen.insert(id.clone());
        t.id = id;
        t.layout = clip(&t.layout, 80);
        let layout = t.layout.clone();
        t.was.retain(|w| !w.trim().is_empty() && *w != layout);
        t.was.dedup();
        t.was.truncate(8);
        let cap = limit.min(u8::MAX as usize) as u8;
        t.max = t.max.clamp(1, cap);
        t.min = t.min.min(t.max);
    }
}

/// Les modèles du projet ; un modèle illisible est laissé de côté, pas tout le fichier.
pub fn load(ws: &Workspace, project: &str) -> ProjectModels {
    let mut p = ProjectModels::default();
    let Some(v) = fs::read_to_string(file(ws, project)).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else {
        return p;
    };
    let list = v.get("models").and_then(Value::as_array).cloned().unwrap_or_default();
    p.models = list.into_iter().filter_map(|b| serde_json::from_value(b).ok()).collect();
    tidy(&mut p);
    p
}

pub fn store(ws: &Workspace, project: &str, p: &ProjectModels) -> Result<()> {
    let mut p = p.clone();
    tidy(&mut p);
    let path = file(ws, project);
    if let Ok(t) = fs::read_to_string(&path) {
        if serde_json::from_str::<Value>(&t).is_err() {
            let _ = fs::write(path.with_extension("json.illisible"), t);
        }
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&p)? + "\n")?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// Les modèles du projet, puis ceux de départ qu'aucun modèle du projet ne remplace.
pub fn all(ws: &Workspace, project: &str) -> Vec<Blueprint> {
    let own = load(ws, project).models;
    let ids: HashSet<String> = own.iter().map(|b| b.id.clone()).collect();
    own.into_iter().chain(base().iter().filter(|b| !ids.contains(&b.id)).cloned()).collect()
}

pub fn find(ws: &Workspace, project: &str, id: &str) -> Option<Blueprint> {
    all(ws, project).into_iter().find(|b| b.id == id)
}

/// Le modèle de départ que ce modèle du projet remplace, s'il en remplace un.
pub fn replaces(id: &str) -> Option<&'static Blueprint> {
    base().iter().find(|b| b.id == id)
}

fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

/// Écrit ce modèle dans le projet (un modèle de départ y devient le tien) ; renvoie son id.
pub fn put(ws: &Workspace, project: &str, mut b: Blueprint) -> Result<String> {
    let mut p = load(ws, project);
    if b.by == "app" {
        b.by = "toi".into();
    }
    if b.date.is_empty() {
        b.date = today();
    }
    match p.models.iter_mut().find(|m| m.id == b.id && !b.id.is_empty()) {
        Some(m) => *m = b.clone(),
        None => p.models.insert(0, b.clone()),
    }
    store(ws, project, &p)?;
    let key = if b.id.is_empty() { backdrop::slug(&b.name) } else { b.id.clone() };
    Ok(load(ws, project).models.iter().find(|m| m.id == key || m.name == b.name).map(|m| m.id.clone()).unwrap_or(key))
}

/// Ce qu'on règle d'un modèle sans l'ouvrir : son nom, quand s'en servir, son pilier ; d'une vidéo, son style et
/// son montage. Un champ absent ne change pas.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub name: Option<String>,
    pub when: Option<String>,
    pub pillar: Option<String>,
    pub style: Option<String>,
    pub montage: Option<String>,
}

pub fn settings(ws: &Workspace, project: &str, id: &str, s: &Settings) -> Result<()> {
    let mut b = find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    let (name, when, pillar) = (s.name.as_deref(), s.when.as_deref(), s.pillar.as_deref());
    if s.style.is_some() || s.montage.is_some() {
        if !b.is_video() {
            bail!("Seul un modèle de vidéo a un style et un montage");
        }
        if let Some(m) = &s.montage {
            templates::find(m).ok_or_else(|| anyhow!("Montage inconnu : {m}"))?;
            b.montage = Some(m.clone());
        }
        if let Some(st) = &s.style {
            let known = video_style::catalog(ws, project).styles.iter().any(|x| x.id == *st);
            if !known {
                bail!("Style vidéo inconnu : {st}");
            }
            b.style = Some(st.clone());
        }
    }
    if let Some(n) = name {
        if n.trim().is_empty() {
            bail!("Donne un nom au modèle");
        }
        b.name = n.trim().into();
    }
    if let Some(w) = when {
        b.when = w.trim().into();
    }
    if let Some(p) = pillar {
        b.pillar = p.trim().into();
    }
    put(ws, project, b).map(|_| ())
}

/// Retire un modèle du projet ; un modèle de départ qu'il remplaçait revient. Ses contenus gardent leurs diapositives.
pub fn remove(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    let mut p = load(ws, project);
    let before = p.models.len();
    p.models.retain(|b| b.id != id);
    if p.models.len() == before {
        bail!("Ce modèle n'est pas dans le projet : {id}");
    }
    store(ws, project, &p)
}

/// Une copie du modèle, à retoucher sans changer l'original ; renvoie son id.
pub fn duplicate(ws: &Workspace, project: &str, id: &str, name: &str) -> Result<String> {
    let b = find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    let name = if name.trim().is_empty() { format!("{} (copie)", b.name) } else { name.trim().to_string() };
    let ids: HashSet<String> = all(ws, project).into_iter().map(|b| b.id).collect();
    let base = backdrop::slug(&name);
    let (mut new_id, mut k) = (base.clone(), 2);
    while ids.contains(&new_id) {
        new_id = format!("{base}-{k}");
        k += 1;
    }
    put(ws, project, Blueprint { id: new_id, name, by: "toi".into(), date: today(), ..b })
}

// ------------------------------------------------------------------ appliquer

/// Le type de chaque diapositive d'un contenu de `n` diapositives : chaque type à son minimum, dans l'ordre ; les
/// diapositives en plus vont aux types qui se répètent ; s'il en manque, on retire du milieu (la couverture et la
/// fin restent).
pub fn plan(types: &[SlideType], n: usize) -> Vec<usize> {
    if types.is_empty() || n == 0 {
        return Vec::new();
    }
    let mut count: Vec<usize> = types.iter().map(|t| t.min as usize).collect();
    let mut total: usize = count.iter().sum();
    // Trop peu : on ajoute aux types qui se répètent, en commençant par le premier qui a de la place.
    'grow: while total < n {
        for (i, t) in types.iter().enumerate() {
            if count[i] < t.max as usize && t.max > t.min.max(1) {
                count[i] += 1;
                total += 1;
                continue 'grow;
            }
        }
        // Plus de place dans les types qui se répètent : le premier type qui en a encore.
        match types.iter().enumerate().find(|(i, t)| count[*i] < t.max as usize) {
            Some((i, _)) => {
                count[i] += 1;
                total += 1;
            }
            None => break,
        }
    }
    let mut out: Vec<usize> = count.iter().enumerate().flat_map(|(i, c)| std::iter::repeat_n(i, *c)).collect();
    // Trop : on retire au milieu.
    while out.len() > n {
        let mid = out.len() / 2;
        out.remove(mid);
    }
    out
}

/// La mise en page qu'un type dessine (du projet ou de départ).
pub fn layout_of(ws: &Workspace, project: &str, t: &SlideType) -> Option<Template> {
    layouts::all(ws, project).into_iter().find(|l| l.id == t.layout)
}

/// Le contenu dans ce modèle : ses diapositives gardent leurs textes et leurs images, chacune dans la mise en page
/// de son type. Un contenu vide part avec le nombre de diapositives du modèle. Renvoie aussi ce qui n'a pas trouvé
/// de place.
pub fn apply(ws: &Workspace, project: &str, design: &Design, b: &Blueprint, handle: &str) -> Result<(Design, Vec<String>)> {
    if b.is_video() {
        bail!("Un modèle de vidéo s'applique dans l'Atelier");
    }
    let all = layouts::all(ws, project);
    let pick = |t: &SlideType| all.iter().find(|l| l.id == t.layout).cloned().unwrap_or_else(|| layouts::base_of(&t.layout).clone());
    let floor: usize = b.types.iter().map(|t| t.min as usize).sum();
    let n = if design.slides.is_empty() { b.start_count() } else { design.slides.len().max(floor).min(limit(&b.format)) };
    let mut out = Design { ratio: design.ratio.clone(), slides: Vec::new(), model: Some(b.id.clone()) };
    let mut dropped = Vec::new();
    for (i, ti) in plan(&b.types, n).into_iter().enumerate() {
        let from = design.slides.get(i).cloned().unwrap_or_default();
        let (s, lost) = layouts::apply(&from, &pick(&b.types[ti]), handle);
        dropped.extend(lost);
        out.slides.push(s);
    }
    dropped.sort();
    dropped.dedup();
    Ok((out, dropped))
}

/// Le type de chaque diapositive d'un contenu (son indice dans le modèle) ; aucun : ajoutée à la main.
pub fn types_of(design: &Design, b: &Blueprint) -> Vec<Option<usize>> {
    design.slides.iter().map(|s| b.types.iter().position(|t| t.layout == s.layout).or_else(|| b.types.iter().position(|t| t.draws(&s.layout)))).collect()
}

/// Les calques d'une diapositive retouchés dans le contenu par rapport à sa mise en page : déplacés, recolorés,
/// ajoutés ou retirés (les textes et images que le contenu y met ne comptent pas).
pub fn touched(s: &SlideDesign, t: &Template) -> Vec<String> {
    let Some(list) = &s.elements else {
        return Vec::new();
    };
    let bare = |e: &super::carousel::element::Element| super::carousel::element::Element {
        text: String::new(),
        src: None,
        prompt: String::new(),
        focus: None,
        size: None,
        anim: None,
        field: None,
        ..e.clone()
    };
    let mut out: Vec<String> = list
        .iter()
        .filter(|e| match t.elements.iter().find(|te| te.id == e.id) {
            Some(te) => bare(e) != bare(te) || (!e.is_field() && e.text != te.text),
            None => true,
        })
        .map(|e| e.id.clone())
        .collect();
    out.extend(t.elements.iter().filter(|te| !list.iter().any(|e| e.id == te.id)).map(|te| te.id.clone()));
    out
}

#[cfg(test)]
mod tests;
