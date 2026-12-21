//! Les styles vidéo : la mise en page des textes d'une vidéo, faite d'éléments libres comme une diapositive de
//! carrousel (carousel/element.rs), que l'on déplace, agrandit et tourne à la main dans l'Atelier.
//!
//! Un style a trois écrans : l'accroche (la scène 1), les scènes suivantes et l'écran de fin. Le rôle d'un
//! élément dit quel texte de la vidéo il montre :
//! - accroche : `title` = l'accroche du post ;
//! - scènes : `text` = le texte de la scène, `number` = son numéro ;
//! - fin : `title` = le titre de fin, `text` = ses lignes, `logo` = le logo du projet ;
//! - partout : `handle` = le compte ; un texte sans rôle (ou surtitre, note) garde le sien.
//!
//! Les styles du projet sont dans config/games/<projet>/video-styles.json, avec celui des nouvelles vidéos et la
//! couverture des Reels par défaut. Une vidéo prend un style (posts.json › `style`) et garde ses propres
//! retouches (`layout`) : un écran entier, pour toutes ses scènes ou pour une seule (`only`). Sans style ni style
//! par défaut, elle garde son modèle de montage (templates.rs), comme avant.
//!
//! La couverture du Reel (posts.json › `cover`) : une image de la vidéo, ou une couverture dessinée faite
//! d'éléments (l'image de la scène 1 et l'accroche par défaut). Elle est rendue avec la vidéo
//! (renders/<unité>/<id>.cover.jpg), envoyée avec le Reel, ou mise dans Photos à côté de la vidéo.

use anyhow::{anyhow, bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;

use super::assets::{self, Manifest};
use super::carousel::backdrop;
use super::carousel::element::{self, Element};
use super::config::{Game, Post};
use super::workspace::Workspace;

/// Les écrans d'un style : (id, nom).
pub const SCREENS: &[(&str, &str)] = &[("hook", "Accroche"), ("scene", "Scènes"), ("end", "Écran de fin")];
/// Ce que Claude peut faire : composer un style à la demande, ou s'en tenir aux styles du projet.
pub const FREEDOMS: &[&str] = &["libre", "strict"];
/// Couvertures des Reels : une image de la vidéo, ou une couverture dessinée.
pub const COVERS: &[&str] = &["image", "dessin"];
/// Voiles d'un écran : ils assombrissent le haut ou le bas de l'image pour qu'un texte s'y lise.
pub const VEILS: &[&str] = &["haut", "bas"];
pub const MAX_STYLES: usize = 40;
/// Le « style » d'une vidéo qui garde son modèle de montage, même quand le projet a un style par défaut.
pub const MODEL: &str = "modele";
const FPS: f64 = 30.0;

fn is_empty(s: &str) -> bool {
    s.is_empty()
}

/// Un écran de vidéo : son fond et ses éléments.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Screen {
    /// Absent : l'image de la scène (l'écran de fin : son image de fond, sinon le fond sombre) ; sinon une couleur
    /// de la charte (`papier`, `sombre`…) ou #rrggbb.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background: Option<String>,
    /// Un des VEILS.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub veil: Option<String>,
    pub elements: Vec<Element>,
}

/// Un style vidéo, avec son nom.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct VideoStyle {
    pub id: String,
    pub name: String,
    /// « app » (de départ), « claude » ou « toi ».
    pub by: String,
    #[serde(skip_serializing_if = "is_empty")]
    pub note: String,
    #[serde(skip_serializing_if = "is_empty")]
    pub when: String,
    pub hook: Screen,
    pub scene: Screen,
    pub end: Screen,
}

/// Le fichier des styles vidéo du projet.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ProjectStyles {
    pub freedom: String,
    /// Le style des vidéos qui n'en choisissent pas ; absent : leur modèle.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default: Option<String>,
    /// La couverture des Reels qui n'en choisissent pas : un des COVERS.
    pub cover: String,
    /// La couverture dessinée du projet ; vide : celle de départ.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub cover_design: Vec<Element>,
    pub styles: Vec<VideoStyle>,
}

impl Default for ProjectStyles {
    fn default() -> Self {
        ProjectStyles { freedom: "libre".into(), default: None, cover: "image".into(), cover_design: Vec::new(), styles: Vec::new() }
    }
}

/// Les retouches d'une vidéo (posts.json › `layout`) : les écrans qu'elle a changés, et ceux d'une seule scène.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct PostLayout {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hook: Option<Screen>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scene: Option<Screen>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end: Option<Screen>,
    /// Une scène (son rang, à partir de 0) qui a sa propre mise en page.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub only: BTreeMap<String, Screen>,
}

impl PostLayout {
    pub fn is_empty(&self) -> bool {
        self.hook.is_none() && self.scene.is_none() && self.end.is_none() && self.only.is_empty()
    }
}

/// La couverture d'un Reel (posts.json › `cover`).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Cover {
    /// Un des COVERS.
    pub kind: String,
    /// Une image de la vidéo : son moment, en secondes.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at: Option<f64>,
    /// Une couverture dessinée retouchée pour cette vidéo ; absente : celle du projet.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elements: Option<Vec<Element>>,
}

fn tidy_screen(s: &mut Screen) {
    element::normalize(&mut s.elements);
    s.background = s.background.as_deref().and_then(|b| {
        let b = b.trim().to_lowercase();
        if b.is_empty() || b == "image" {
            None
        } else {
            element::color(&b).filter(|c| c != "hi")
        }
    });
    s.veil = s.veil.as_deref().map(|v| v.trim().to_lowercase()).filter(|v| VEILS.contains(&v.as_str()));
}

fn tidy_style(t: &mut VideoStyle) {
    for s in [&mut t.hook, &mut t.scene, &mut t.end] {
        tidy_screen(s);
    }
}

mod base;
pub use base::{base, base_cover, base_of_template};

// ------------------------------------------------------------------ ceux du projet

pub fn file(ws: &Workspace, project: &str) -> PathBuf {
    ws.game_dir(project).join("video-styles.json")
}

fn tidy(p: &mut ProjectStyles) {
    if !FREEDOMS.contains(&p.freedom.as_str()) {
        p.freedom = "libre".into();
    }
    if !COVERS.contains(&p.cover.as_str()) {
        p.cover = "image".into();
    }
    element::normalize(&mut p.cover_design);
    let mut seen: HashSet<String> = base().iter().map(|t| t.id.clone()).collect();
    let mut out = Vec::new();
    for (n, mut t) in std::mem::take(&mut p.styles).into_iter().enumerate() {
        tidy_style(&mut t);
        if out.len() >= MAX_STYLES || (t.hook.elements.is_empty() && t.scene.elements.is_empty() && t.end.elements.is_empty()) {
            continue;
        }
        t.name = t.name.trim().chars().take(60).collect();
        if t.name.is_empty() {
            t.name = format!("Style {}", n + 1);
        }
        let slug = Some(backdrop::slug(&t.id)).filter(|s| !s.is_empty()).unwrap_or_else(|| backdrop::slug(&t.name));
        let slug = if slug.is_empty() { format!("style-{}", n + 1) } else { slug };
        let (mut id, mut k) = (slug.clone(), 2);
        while seen.contains(&id) {
            id = format!("{slug}-{k}");
            k += 1;
        }
        seen.insert(id.clone());
        t.id = id;
        if t.by != "toi" {
            t.by = "claude".into();
        }
        t.note = t.note.trim().chars().take(160).collect();
        t.when = t.when.trim().chars().take(20).collect();
        out.push(t);
    }
    p.styles = out;
    let known = |id: &str| p.styles.iter().any(|t| t.id == id) || base().iter().any(|t| t.id == id);
    p.default = p.default.take().map(|d| d.trim().to_string()).filter(|d| known(d));
}

/// Les styles du projet ; un style illisible est laissé de côté, pas tout le fichier.
pub fn load(ws: &Workspace, project: &str) -> ProjectStyles {
    let mut p = ProjectStyles::default();
    let Some(v) = fs::read_to_string(file(ws, project)).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else {
        return p;
    };
    let word = |k: &str| v.get(k).and_then(Value::as_str).map(|s| s.trim().to_lowercase());
    if let Some(f) = word("freedom") {
        p.freedom = f;
    }
    if let Some(c) = word("cover") {
        p.cover = c;
    }
    p.default = v.get("default").and_then(Value::as_str).map(String::from);
    p.cover_design = v.get("coverDesign").cloned().and_then(|c| serde_json::from_value(c).ok()).unwrap_or_default();
    let list = v.get("styles").and_then(Value::as_array).cloned().unwrap_or_default();
    p.styles = list.into_iter().filter_map(|t| serde_json::from_value(t).ok()).collect();
    tidy(&mut p);
    p
}

pub fn store(ws: &Workspace, project: &str, p: &ProjectStyles) -> Result<()> {
    let mut p = p.clone();
    tidy(&mut p);
    let path = file(ws, project);
    // Un fichier que Claude aurait cassé n'est pas perdu : il reste à côté.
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

/// Un style par son id : du projet, sinon de départ.
pub fn find(p: &ProjectStyles, id: &str) -> Option<VideoStyle> {
    p.styles.iter().find(|t| t.id == id).or_else(|| base().iter().find(|t| t.id == id)).cloned()
}

/// Les écrans d'une vidéo : ses retouches, sinon ceux de son style.
fn screens_of(post: &Post, style: &VideoStyle) -> VideoStyle {
    let mut out = style.clone();
    if let Some(l) = &post.layout {
        for (mine, theirs) in [(&l.hook, &mut out.hook), (&l.scene, &mut out.scene), (&l.end, &mut out.end)] {
            if let Some(s) = mine {
                *theirs = s.clone();
            }
        }
    }
    out
}

/// Enregistre les écrans d'une vidéo comme style du projet (`into` : remplace ce style-là) ; renvoie son id.
pub fn save_from(ws: &Workspace, project: &str, post: &Post, name: &str, into: Option<&str>) -> Result<String> {
    let mut p = load(ws, project);
    let from = post.style.clone().or_else(|| p.default.clone()).and_then(|id| find(&p, &id)).unwrap_or_else(|| base_of_template(post.template.as_deref()).clone());
    let mut screens = screens_of(post, &from);
    for s in [&mut screens.hook, &mut screens.scene, &mut screens.end] {
        s.elements.retain(|e| !e.hidden);
        for e in &mut s.elements {
            e.locked = false;
        }
    }
    let when = chrono::Local::now().format("%Y-%m-%d").to_string();
    if let Some(id) = into {
        let t = p.styles.iter_mut().find(|t| t.id == id).ok_or_else(|| anyhow!("Ce style n'est pas un style du projet : enregistre-le sous un nouveau nom"))?;
        (t.hook, t.scene, t.end, t.when) = (screens.hook, screens.scene, screens.end, when);
        store(ws, project, &p)?;
        return Ok(id.to_string());
    }
    let name = name.trim();
    if name.is_empty() {
        bail!("Donne un nom au style");
    }
    p.styles.insert(0, VideoStyle { id: String::new(), name: name.into(), by: "toi".into(), note: String::new(), when, hook: screens.hook, scene: screens.scene, end: screens.end });
    store(ws, project, &p)?;
    Ok(load(ws, project).styles.first().map(|t| t.id.clone()).unwrap_or_default())
}

pub fn rename(ws: &Workspace, project: &str, id: &str, name: &str) -> Result<()> {
    let mut p = load(ws, project);
    let t = p.styles.iter_mut().find(|t| t.id == id).ok_or_else(|| anyhow!("Style introuvable : {id}"))?;
    let name = name.trim();
    if name.is_empty() {
        bail!("Donne un nom au style");
    }
    t.name = name.into();
    store(ws, project, &p)
}

pub fn remove(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    let mut p = load(ws, project);
    let before = p.styles.len();
    p.styles.retain(|t| t.id != id);
    if p.styles.len() == before {
        bail!("Style introuvable : {id}");
    }
    store(ws, project, &p)
}

/// Le réglage du projet : `default` (style des nouvelles vidéos, vide : leur modèle), `freedom`, `cover`.
pub fn set(ws: &Workspace, project: &str, key: &str, value: &str) -> Result<()> {
    let mut p = load(ws, project);
    match key {
        "default" => {
            p.default = Some(value.trim().to_string()).filter(|v| !v.is_empty());
            if let Some(id) = &p.default {
                if find(&p, id).is_none() {
                    bail!("Style introuvable : {id}");
                }
            }
        }
        "freedom" if FREEDOMS.contains(&value) => p.freedom = value.into(),
        "cover" if COVERS.contains(&value) => p.cover = value.into(),
        _ => bail!("Réglage inconnu : {key} = {value}"),
    }
    store(ws, project, &p)
}

/// La couverture dessinée du projet (vide : celle de départ).
pub fn set_cover_design(ws: &Workspace, project: &str, list: Vec<Element>) -> Result<()> {
    let mut p = load(ws, project);
    p.cover_design = list;
    store(ws, project, &p)
}

/// Combien de vidéos du projet (calendrier et Atelier) prennent chaque style, en le nommant ou par défaut.
pub fn used(ws: &Workspace, project: &str) -> BTreeMap<String, usize> {
    let p = load(ws, project);
    let mut out = BTreeMap::new();
    let mut posts = super::config::load_posts(ws, project).unwrap_or_default();
    for entry in fs::read_dir(ws.game_dir(project).join("atelier")).into_iter().flatten().flatten() {
        if let Some(post) = fs::read_to_string(entry.path()).ok().and_then(|t| serde_json::from_str::<Post>(&t).ok()) {
            if !posts.iter().any(|x| x.id == post.id) {
                posts.push(post);
            }
        }
    }
    for post in posts {
        if let Some(id) = post.style.clone().or_else(|| p.default.clone()).filter(|id| id != MODEL) {
            *out.entry(id).or_insert(0) += 1;
        }
    }
    out
}

/// Les images que cette vidéo pose elle-même sur ses écrans, ses scènes ou sa couverture (logo compris).
fn pictures(post: &Post) -> impl Iterator<Item = &str> {
    let layout = post.layout.iter().flat_map(|l| [&l.hook, &l.scene, &l.end].into_iter().flatten().chain(l.only.values())).flat_map(|s| &s.elements);
    let blocks = post.scenes.iter().flat_map(|s| &s.blocks);
    layout.chain(blocks).chain(cover_elements(post)).filter_map(|e| e.src.as_deref())
}

fn cover_elements(post: &Post) -> impl Iterator<Item = &Element> {
    post.cover.iter().filter(|c| c.kind == "dessin").flat_map(|c| c.elements.iter().flatten())
}

/// Cette vidéo montre ce visuel de la médiathèque, désigné par son id ou par son fichier : dans une scène, ou posé dessus.
pub fn shows(post: &Post, id: &str, file: &str) -> bool {
    post.scenes.iter().any(|s| s.image == id) || pictures(post).any(|src| src == id || src == file)
}

/// Les images de la couverture dessinée que la médiathèque n'a pas (supprimées, ou mal nommées) ; un clip n'en est pas une.
pub fn cover_unknown<'a>(game: &Game, post: &'a Post) -> Vec<&'a str> {
    let known = |src: &str| src == "@logo" || src.starts_with(super::config::GENERATED) || src.starts_with(super::config::IMPORTED) || game.images.get(src).is_some_and(|d| d.video.is_none());
    cover_elements(post).filter(|e| !e.hidden).filter_map(|e| e.src.as_deref()).filter(|src| !known(src)).collect()
}

// ------------------------------------------------------------------ pour le rendu

/// Le compte que montre le rôle `handle`.
pub fn handle_of(game: &Game) -> String {
    game.brand
        .handle
        .as_deref()
        .map(str::trim)
        .filter(|h| !h.is_empty())
        .map(String::from)
        .unwrap_or_else(|| super::carousel::render::handle(game, "instagram"))
}

/// Les écrans d'une vidéo : son style (le sien, sinon celui du projet) avec ses retouches, et les scènes qui ont les leurs.
/// None : elle garde son modèle de montage. Ce que le rendu reçoit, et ce qui part en ligne.
pub fn screens(p: &ProjectStyles, post: &Post) -> Option<(VideoStyle, BTreeMap<String, Screen>)> {
    // « modele » : la vidéo garde son modèle, même quand le projet a un style par défaut.
    let chosen = post.style.clone().or_else(|| p.default.clone()).filter(|id| id != MODEL);
    let layout = post.layout.as_ref().filter(|l| !l.is_empty());
    if chosen.is_none() && layout.is_none() {
        return None;
    }
    let style = chosen.and_then(|id| find(p, &id)).unwrap_or_else(|| base_of_template(post.template.as_deref()).clone());
    let only = layout
        .map(|l| l.only.iter().filter(|(k, _)| k.parse::<usize>().is_ok_and(|i| i > 0 && i < post.scenes.len())).map(|(k, v)| (k.clone(), v.clone())).collect())
        .unwrap_or_default();
    Some((screens_of(post, &style), only))
}

/// Sa couverture : la sienne, sinon celle du projet ; dessinée, avec ses éléments.
pub fn cover_of(p: &ProjectStyles, post: &Post) -> Option<Cover> {
    let mut c = post
        .cover
        .clone()
        .or_else(|| (p.cover == "dessin").then(|| Cover { kind: "dessin".into(), ..Default::default() }))
        .filter(|c| COVERS.contains(&c.kind.as_str()))?;
    if c.kind == "dessin" {
        let mut list = c.elements.take().unwrap_or_else(|| if p.cover_design.is_empty() { base_cover().to_vec() } else { p.cover_design.clone() });
        element::normalize(&mut list);
        c.elements = Some(list);
    }
    Some(c)
}

/// Les couleurs, tailles, compte et images que les éléments désignent par leur nom.
fn look(ws: &Workspace, game: &Game, manifest: &Manifest, screens: &[&[Element]]) -> Value {
    let b = &game.brand;
    let handle = handle_of(game);
    let mut images = BTreeMap::new();
    let mut shapes = BTreeMap::new();
    for e in screens.iter().flat_map(|l| l.iter()) {
        if let Some(id) = e.shape.as_deref() {
            let s = element::shape(id);
            shapes.insert(s.id, json!({ "svg": s.svg, "stretch": s.stretch }));
        }
        let Some(src) = e.src.as_deref() else { continue };
        let id = if src == "@logo" { game.end_card.icon.as_deref() } else { Some(src) };
        if let Some(path) = id.and_then(|id| manifest.get(id).map(|entry| entry.path.clone()).or_else(|| assets::sync_file(ws, game, id))) {
            images.insert(src.to_string(), path);
        }
    }
    json!({
        "colors": {
            "encre": b.ink, "papier": b.parchment, "vive": b.gold, "accent": b.accent,
            "sombre": b.shade.clone().unwrap_or_else(|| b.ink.clone()), "blanc": "#ffffff",
        },
        "titleScale": b.title_scale.unwrap_or(1.0),
        "textScale": b.text_scale.unwrap_or(1.0),
        "handle": handle,
        "images": images,
        "shapes": shapes,
    })
}

/// Ce que la vidéo d'un post ajoute aux props du rendu : `style` (ses écrans, s'il a un style ou des retouches),
/// `cover` (sa couverture, si elle en a une), et `look` (ce que leurs éléments, et les blocs de texte des scènes,
/// désignent par leur nom). Rien pour une vidéo sans style, ni couverture, ni bloc : ses props, donc son empreinte,
/// ne changent pas.
pub fn props(ws: &Workspace, game: &Game, post: &Post, manifest: &Manifest, total_frames: u32) -> Option<Value> {
    let p = load(ws, &game.id);
    let mut out = serde_json::Map::new();
    let mut lists: Vec<Vec<Element>> = Vec::new();
    if let Some((screens, only)) = screens(&p, post) {
        lists.extend([&screens.hook, &screens.scene, &screens.end].iter().map(|s| s.elements.clone()));
        lists.extend(only.values().map(|s| s.elements.clone()));
        out.insert("style".into(), json!({ "hook": screens.hook, "scene": screens.scene, "end": screens.end, "only": only }));
    }
    if let Some(c) = cover_of(&p, post) {
        if c.kind == "image" {
            let frame = ((c.at.unwrap_or(0.0).max(0.0) * FPS).round() as u32).min(total_frames.saturating_sub(1));
            out.insert("cover".into(), json!({ "kind": "image", "frame": frame }));
        } else {
            let list = c.elements.unwrap_or_default();
            lists.push(list.clone());
            out.insert("cover".into(), json!({ "kind": "dessin", "elements": list }));
        }
    }
    // Les blocs de texte d'une scène se dessinent avec les mêmes noms (couleurs, tailles, images), style ou pas.
    let blocks: Vec<Vec<Element>> = post.scenes.iter().filter(|s| !s.blocks.is_empty()).map(|s| s.blocks.clone()).collect();
    if out.is_empty() && blocks.is_empty() {
        return None;
    }
    for mut list in blocks {
        element::normalize(&mut list);
        lists.push(list);
    }
    let refs: Vec<&[Element]> = lists.iter().map(Vec::as_slice).collect();
    out.insert("look".into(), look(ws, game, manifest, &refs));
    Some(Value::Object(out))
}

/// Ce que l'éditeur de l'Atelier propose : les styles du projet, puis ceux de départ, et les réglages.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub freedom: String,
    pub default: Option<String>,
    pub cover: String,
    pub cover_design: Vec<Element>,
    pub styles: Vec<VideoStyle>,
    pub used: BTreeMap<String, usize>,
    /// Les couleurs de la charte : (nom, #rrggbb).
    pub colors: Vec<(String, String)>,
    /// Les formes qu'on ajoute : (id, nom).
    pub shapes: Vec<(String, String)>,
    /// Ce que les éléments de ces styles désignent par leur nom (pour les dessiner en miniature).
    pub look: Value,
}

pub fn catalog(ws: &Workspace, project: &str) -> Catalog {
    let p = load(ws, project);
    let cover_design = if p.cover_design.is_empty() { base_cover().to_vec() } else { p.cover_design.clone() };
    let game = super::config::load_game(ws, project).ok().map(|g| g.for_video());
    let all: Vec<VideoStyle> = p.styles.iter().cloned().chain(base().iter().cloned()).collect();
    let mut lists: Vec<&[Element]> = all.iter().flat_map(|t| [t.hook.elements.as_slice(), t.scene.elements.as_slice(), t.end.elements.as_slice()]).collect();
    lists.push(&cover_design);
    let look = game.as_ref().map(|g| look(ws, g, &assets::read_manifest(ws, &g.unit()), &lists)).unwrap_or(Value::Null);
    let colors = game
        .as_ref()
        .map(|g| {
            let b = &g.brand;
            let shade = b.shade.clone().unwrap_or_else(|| b.ink.clone());
            [("encre", &b.ink), ("papier", &b.parchment), ("vive", &b.gold), ("accent", &b.accent), ("sombre", &shade)].iter().map(|(n, c)| (n.to_string(), c.to_string())).chain([("blanc".to_string(), "#ffffff".to_string())]).collect()
        })
        .unwrap_or_default();
    Catalog {
        used: used(ws, project),
        freedom: p.freedom,
        default: p.default,
        cover: p.cover,
        cover_design,
        styles: all,
        colors,
        look,
        shapes: element::SHAPES.iter().map(|s| (s.id.to_string(), s.label.to_string())).collect(),
    }
}

mod guide;
pub use guide::{brief, guide};

#[cfg(test)]
mod tests;
