//! Les mises en page des diapositives libres : celles de départ (une par mise en page fixe, en éléments) et
//! celles du projet (config/games/<projet>/layouts.json), que Claude crée à la demande (un style, une image de
//! référence) ou que l'utilisateur enregistre depuis une diapositive. Appliquer une mise en page à une
//! diapositive garde ses contenus par rôle : le titre reste le titre, l'image reste l'image.

use anyhow::{anyhow, bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;

use super::super::workspace::Workspace;
use super::backdrop;
use super::element::{self, Element, IMAGE_ROLES, TEXT_ROLES};
use super::model::{self, Design, SlideDesign};
use super::render::{self, Ctx};

/// Ce que Claude peut faire : composer librement dans la charte, ou s'en tenir aux mises en page du projet.
pub const FREEDOMS: &[&str] = &["libre", "strict"];
pub const MAX_LAYOUTS: usize = 60;

fn is_empty(s: &str) -> bool {
    s.is_empty()
}

/// Une mise en page : une diapositive libre type, avec son nom.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Template {
    pub id: String,
    pub name: String,
    /// « app » (de départ), « claude » ou « toi ».
    pub by: String,
    /// D'où elle vient (« d'après ta référence carnet »).
    #[serde(skip_serializing_if = "is_empty")]
    pub note: String,
    /// Le jour de sa création, « 2026-12-12 ».
    #[serde(skip_serializing_if = "is_empty")]
    pub when: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effect: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub foot: Option<bool>,
    pub elements: Vec<Element>,
}

/// Le fichier des mises en page du projet.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectLayouts {
    pub freedom: String,
    pub layouts: Vec<Template>,
}

impl Default for ProjectLayouts {
    fn default() -> Self {
        ProjectLayouts { freedom: "libre".into(), layouts: Vec::new() }
    }
}

// ------------------------------------------------------------------ de départ

/// Les mises en page de départ, aux couleurs du projet : sans couleur écrite, un texte prend celle que le fond
/// rend lisible, et « hi » la mise en avant ; sans fond écrit, la diapositive prend celui du projet.
const BASE: &str = r##"[
 {"id":"couverture","name":"Couverture","elements":[
   {"type":"image","role":"image","x":0,"y":0,"w":100,"h":100,"veil":0.85},
   {"type":"text","role":"kicker","text":"Surtitre","size":30,"weight":700,"upper":true,"ls":0.08,"color":"hi","x":7.4,"y":57,"w":85},
   {"type":"text","role":"title","text":"Le titre de la diapositive","font":"titre","size":110,"x":7.4,"y":61,"w":85},
   {"type":"text","role":"text","text":"Une ou deux phrases pour développer l'idée.","size":36,"x":7.4,"y":80,"w":85}]},
 {"id":"texte","name":"Titre et texte","elements":[
   {"type":"text","role":"kicker","text":"Surtitre","size":30,"weight":700,"upper":true,"ls":0.08,"color":"hi","x":7.4,"y":30,"w":85},
   {"type":"text","role":"title","text":"Le titre de la diapositive","font":"titre","size":88,"x":7.4,"y":34,"w":85},
   {"type":"text","role":"text","text":"Une ou deux phrases pour développer l'idée.","size":38,"x":7.4,"y":52,"w":85}]},
 {"id":"image-haut","name":"Image en haut","elements":[
   {"type":"image","role":"image","frame":"arrondi","x":7.4,"y":6,"w":85.2,"h":40},
   {"type":"text","role":"kicker","text":"Surtitre","size":30,"weight":700,"upper":true,"ls":0.08,"color":"hi","x":7.4,"y":51,"w":85},
   {"type":"text","role":"title","text":"Le titre de la diapositive","font":"titre","size":76,"x":7.4,"y":55,"w":85},
   {"type":"text","role":"text","text":"Une ou deux phrases pour développer l'idée.","size":36,"x":7.4,"y":70,"w":85}]},
 {"id":"plein-cadre","name":"Image plein cadre","elements":[
   {"type":"image","role":"image","x":0,"y":0,"w":100,"h":100,"veil":0.9},
   {"type":"text","role":"title","text":"Le titre de la diapositive","font":"titre","size":88,"x":7.4,"y":66,"w":85},
   {"type":"text","role":"text","text":"Une ou deux phrases pour développer l'idée.","size":36,"x":7.4,"y":81,"w":85}]},
 {"id":"photo","name":"Photo seule","foot":false,"elements":[
   {"type":"image","role":"image","x":0,"y":0,"w":100,"h":100}]},
 {"id":"chiffre","name":"Chiffre clé","elements":[
   {"type":"text","role":"number","text":"27","font":"titre","size":300,"color":"hi","lh":1,"x":7.4,"y":12,"w":85},
   {"type":"text","role":"title","text":"Ce que le chiffre mesure","font":"titre","size":76,"x":7.4,"y":46,"w":85},
   {"type":"text","role":"text","text":"Une ou deux phrases pour développer l'idée.","size":36,"x":7.4,"y":62,"w":85}]},
 {"id":"citation","name":"Citation","elements":[
   {"type":"shape","shape":"guillemet","color":"hi","x":7.4,"y":14,"w":16,"h":12.8},
   {"type":"text","role":"title","text":"La phrase qui compte, sans guillemets","font":"titre","size":84,"x":7.4,"y":30,"w":85},
   {"type":"text","role":"text","text":"Son auteur","size":32,"weight":600,"upper":true,"ls":0.06,"x":7.4,"y":62,"w":85}]},
 {"id":"liste","name":"Liste","elements":[
   {"type":"text","role":"kicker","text":"Surtitre","size":30,"weight":700,"upper":true,"ls":0.08,"color":"hi","x":7.4,"y":10,"w":85},
   {"type":"text","role":"title","text":"Le titre de la diapositive","font":"titre","size":80,"x":7.4,"y":14,"w":85},
   {"type":"text","role":"text","text":"Premier point\nDeuxième point\nTroisième point","size":40,"list":true,"lh":1.75,"x":7.4,"y":32,"w":85}]},
 {"id":"fin","name":"Appel à l'action","foot":false,"elements":[
   {"type":"image","role":"logo","src":"@logo","fit":"contain","x":25,"y":22,"w":50,"h":12},
   {"type":"text","role":"title","text":"Abonne-toi pour la suite","font":"titre","size":90,"align":"center","x":7.4,"y":44,"w":85},
   {"type":"text","role":"text","text":"Une ou deux phrases pour développer l'idée.","size":36,"align":"center","x":7.4,"y":62,"w":85}]}
]"##;

/// Les mises en page de départ.
pub fn base() -> &'static [Template] {
    static ALL: OnceLock<Vec<Template>> = OnceLock::new();
    ALL.get_or_init(|| {
        let mut all: Vec<Template> = serde_json::from_str(BASE).expect("mises en page de départ");
        for t in &mut all {
            t.by = "app".into();
            element::normalize(&mut t.elements);
        }
        all
    })
}

/// La mise en page de départ qui reprend une mise en page fixe.
pub fn base_of(id: &str) -> &'static Template {
    base().iter().find(|t| t.id == id).unwrap_or(&base()[1])
}

// ------------------------------------------------------------------ appliquer

/// Ce qu'une mise en page montre quand la diapositive n'a rien pour ce rôle : jamais le texte d'un autre contenu.
fn placeholder(role: &str, handle: &str) -> Option<String> {
    Some(match role {
        "title" => "Ton titre".into(),
        "text" => "Ton texte".into(),
        "kicker" => "Surtitre".into(),
        "number" => "1".into(),
        "note" => "Une note à la main".into(),
        "handle" => handle.into(),
        _ => return None,
    })
}

/// Les contenus d'une diapositive par rôle : ses éléments, ou les blocs d'une mise en page fixe.
fn contents(s: &SlideDesign) -> Vec<Element> {
    if let Some(list) = &s.elements {
        return list.clone();
    }
    let text = |role: &str, t: &str| Element { kind: "text".into(), role: Some(role.into()), text: t.trim().to_string(), ..Default::default() };
    let mut out: Vec<Element> = [("kicker", &s.kicker), ("title", &s.title), ("text", &s.text), ("number", &s.number)].iter().map(|(r, t)| text(r, t)).collect();
    if s.image.is_some() || !s.image_prompt.is_empty() {
        out.push(Element { kind: "image".into(), role: Some("image".into()), src: s.image.clone(), prompt: s.image_prompt.clone(), focus: s.focus, zoom: s.zoom, ..Default::default() });
    }
    out
}

fn role_label(r: &str) -> String {
    TEXT_ROLES.iter().chain(IMAGE_ROLES).find(|(id, _)| *id == r).map(|(_, l)| l.to_string()).unwrap_or_else(|| r.to_string())
}

/// La diapositive dans cette mise en page, et les contenus qui n'y trouvent pas de place (leur rôle, en français).
pub fn apply(s: &SlideDesign, t: &Template, handle: &str) -> (SlideDesign, Vec<String>) {
    let all = contents(s);
    let mut by: BTreeMap<&str, &Element> = BTreeMap::new();
    for e in &all {
        let has = if e.kind == "text" { !e.text.trim().is_empty() } else { e.src.is_some() || !e.prompt.is_empty() };
        if let (Some(r), true, false) = (e.role.as_deref(), has, e.hidden) {
            by.entry(r).or_insert(e);
        }
    }
    let plain = |t: &str| t.replace("**", "").trim().chars().count() as f32;
    let mut used = HashSet::new();
    let elements = t
        .elements
        .iter()
        .map(|te| {
            let mut ne = te.clone();
            let role = te.role.as_deref().unwrap_or("");
            match by.get(role).filter(|from| from.kind == te.kind) {
                Some(from) => {
                    used.insert(role.to_string());
                    // Son apparition le suit, sauf si la mise en page en prévoit une.
                    ne.anim = te.anim.clone().or_else(|| from.anim.clone());
                    if te.kind == "text" {
                        ne.text = from.text.clone();
                        // Un texte plus long que celui de la mise en page se resserre pour tenir à sa place.
                        let (a, b) = (plain(&te.text), plain(&from.text));
                        if a > 0.0 && b > a * 1.15 && !te.list {
                            let size = te.size.unwrap_or_else(|| element::default_size(te.role.as_deref()));
                            ne.size = Some((size * (a / b).sqrt().max(0.6)).round());
                        }
                    } else {
                        (ne.src, ne.prompt, ne.focus, ne.zoom) = (from.src.clone(), from.prompt.clone(), from.focus, from.zoom);
                    }
                }
                None if te.kind == "text" => {
                    if let Some(p) = placeholder(role, handle) {
                        ne.text = p;
                    }
                }
                None if te.kind == "image" && role == "image" => {
                    (ne.src, ne.prompt, ne.focus, ne.zoom) = (None, String::new(), None, None);
                }
                None => {}
            }
            ne
        })
        .collect();
    let dropped = by.keys().filter(|r| !used.contains(**r)).map(|r| role_label(r)).collect();
    // Sa photo de fond reste avec son cadrage (celui d'une mise en page fixe est parti avec son image).
    let framed = t.background.is_none() && s.elements.is_some();
    let mut out = SlideDesign {
        layout: t.id.clone(),
        background: t.background.clone().or_else(|| s.background.clone()),
        focus: s.focus.filter(|_| framed),
        zoom: s.zoom.filter(|_| framed),
        effect: if t.background.is_some() { t.effect.clone() } else { s.effect.clone() },
        veil: s.veil,
        foot: t.foot,
        elements: Some(elements),
        sticker: s.sticker.clone(),
        ..Default::default()
    };
    out.edits.extend(s.edits.get("sticker").map(|e| ("sticker".to_string(), e.clone())));
    (out, dropped)
}

/// Une diapositive en mise en page fixe devient libre, dans la mise en page de départ qui lui correspond.
pub fn from_fixed(s: &SlideDesign, handle: &str) -> SlideDesign {
    if s.elements.is_some() {
        return s.clone();
    }
    let t = base_of(&s.layout);
    let (mut out, _) = apply(s, t, handle);
    if s.background.as_deref() == Some("image") {
        out.background = None;
    }
    // Sur une couverture, l'image est facultative : sans image, pas de cadre vide.
    if s.layout == "couverture" && s.image.is_none() && s.image_prompt.is_empty() {
        if let Some(list) = out.elements.as_mut() {
            list.retain(|e| !(e.kind == "image" && e.role.as_deref() == Some("image") && e.src.is_none()));
        }
    }
    out
}

// ------------------------------------------------------------------ celles du projet

pub fn file(ws: &Workspace, project: &str) -> PathBuf {
    ws.game_dir(project).join("layouts.json")
}

fn tidy(p: &mut ProjectLayouts) {
    if !FREEDOMS.contains(&p.freedom.as_str()) {
        p.freedom = "libre".into();
    }
    let mut seen: HashSet<String> = base().iter().map(|t| t.id.clone()).collect();
    let mut out = Vec::new();
    for (n, mut t) in std::mem::take(&mut p.layouts).into_iter().enumerate() {
        element::normalize(&mut t.elements);
        if t.elements.is_empty() || out.len() >= MAX_LAYOUTS {
            continue;
        }
        t.name = t.name.trim().chars().take(60).collect();
        if t.name.is_empty() {
            t.name = format!("Mise en page {}", n + 1);
        }
        let base = Some(backdrop::slug(&t.id)).filter(|s| !s.is_empty()).unwrap_or_else(|| backdrop::slug(&t.name));
        let base = if base.is_empty() { format!("mise-en-page-{}", n + 1) } else { base };
        let (mut id, mut k) = (base.clone(), 2);
        while seen.contains(&id) {
            id = format!("{base}-{k}");
            k += 1;
        }
        seen.insert(id.clone());
        t.id = id;
        if t.by != "toi" {
            t.by = "claude".into();
        }
        t.note = t.note.trim().chars().take(160).collect();
        t.when = t.when.trim().chars().take(20).collect();
        t.background = t.background.as_deref().and_then(model::background);
        t.effect = t.effect.take().map(|e| e.trim().to_lowercase()).filter(|e| backdrop::effect_ok(e));
        t.foot = t.foot.filter(|f| !f);
        out.push(t);
    }
    p.layouts = out;
}

/// Les mises en page du projet ; une mise en page illisible est laissée de côté, pas tout le fichier.
pub fn load(ws: &Workspace, project: &str) -> ProjectLayouts {
    let mut p = ProjectLayouts::default();
    let Some(v) = fs::read_to_string(file(ws, project)).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) else {
        return p;
    };
    if let Some(f) = v.get("freedom").and_then(Value::as_str) {
        p.freedom = f.trim().to_lowercase();
    }
    let list = v.get("layouts").and_then(Value::as_array).cloned().unwrap_or_default();
    p.layouts = list.into_iter().filter_map(|t| serde_json::from_value(t).ok()).collect();
    tidy(&mut p);
    p
}

pub fn store(ws: &Workspace, project: &str, p: &ProjectLayouts) -> Result<()> {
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

/// Les mises en page que l'éditeur propose : celles du projet, puis celles de départ.
pub fn all(ws: &Workspace, project: &str) -> Vec<Template> {
    load(ws, project).layouts.into_iter().chain(base().iter().cloned()).collect()
}

/// Enregistre une diapositive libre comme mise en page du projet ; renvoie son id.
pub fn save_slide(ws: &Workspace, project: &str, name: &str, s: &SlideDesign) -> Result<String> {
    let list = s.elements.clone().filter(|l| !l.is_empty()).ok_or_else(|| anyhow!("Cette diapositive n'a pas encore d'éléments"))?;
    let name = name.trim();
    if name.is_empty() {
        bail!("Donne un nom à la mise en page");
    }
    let mut p = load(ws, project);
    let elements = list.into_iter().filter(|e| !e.hidden).map(|e| Element { locked: false, ..e }).collect();
    p.layouts.insert(
        0,
        Template {
            name: name.into(),
            by: "toi".into(),
            when: chrono::Local::now().format("%Y-%m-%d").to_string(),
            background: s.background.clone(),
            effect: s.effect.clone(),
            foot: s.foot,
            elements,
            ..Default::default()
        },
    );
    store(ws, project, &p)?;
    Ok(load(ws, project).layouts.first().map(|t| t.id.clone()).unwrap_or_default())
}

pub fn rename(ws: &Workspace, project: &str, id: &str, name: &str) -> Result<()> {
    let mut p = load(ws, project);
    let t = p.layouts.iter_mut().find(|t| t.id == id).ok_or_else(|| anyhow!("Mise en page introuvable : {id}"))?;
    let name = name.trim();
    if name.is_empty() {
        bail!("Donne un nom à la mise en page");
    }
    t.name = name.into();
    store(ws, project, &p)
}

pub fn remove(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    let mut p = load(ws, project);
    let before = p.layouts.len();
    p.layouts.retain(|t| t.id != id);
    if p.layouts.len() == before {
        bail!("Mise en page introuvable : {id}");
    }
    store(ws, project, &p)
}

pub fn set_freedom(ws: &Workspace, project: &str, freedom: &str) -> Result<()> {
    if !FREEDOMS.contains(&freedom) {
        bail!("Réglage inconnu : {freedom}");
    }
    let mut p = load(ws, project);
    p.freedom = freedom.into();
    store(ws, project, &p)
}

/// Combien de contenus du projet ont une diapositive dans chaque mise en page.
pub fn used(ws: &Workspace, project: &str) -> BTreeMap<String, usize> {
    let mut out = BTreeMap::new();
    let Ok(entries) = fs::read_dir(ws.game_dir(project).join("drafts")) else {
        return out;
    };
    for path in entries.flatten().map(|e| e.path()) {
        let Some(id) = path.file_name().and_then(|n| n.to_str()).and_then(|n| n.strip_suffix(".slides.json")) else {
            continue;
        };
        let Some(d) = super::read_design(ws, project, id) else {
            continue;
        };
        let ids: HashSet<&str> = d.slides.iter().filter(|s| s.elements.is_some()).map(|s| s.layout.as_str()).collect();
        for id in ids {
            *out.entry(id.to_string()).or_insert(0) += 1;
        }
    }
    out
}

// ------------------------------------------------------------------ aperçus

/// Une mise en page appliquée à la diapositive affichée : son aperçu, la diapositive obtenue, ce qui n'y tient pas.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub id: String,
    pub html: String,
    pub slide: SlideDesign,
    pub dropped: Vec<String>,
}

/// Chaque mise en page appliquée à la diapositive `index` de la maquette, dessinée à sa place dans le carrousel.
pub fn previews(ctx: &Ctx, design: &Design, index: usize, templates: &[Template]) -> Vec<Preview> {
    let Some(s) = design.slides.get(index) else {
        return Vec::new();
    };
    templates
        .iter()
        .map(|t| {
            let (slide, dropped) = apply(s, t, &ctx.look.handle);
            let mut d = design.clone();
            d.slides[index] = slide.clone();
            Preview { id: t.id.clone(), html: render::slide(ctx, &d, index), slide, dropped }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layouts_keep_contents_by_role() {
        assert_eq!(base().len(), model::LAYOUTS.len(), "une mise en page de départ par mise en page fixe");
        assert!(model::LAYOUTS.iter().all(|l| base().iter().any(|t| t.id == l.id)));
        let fixed = SlideDesign { layout: "texte".into(), kicker: "Raison 2".into(), title: "Des animaux qu'on a **envie de câliner**, vraiment très envie".into(), number: "9".into(), ..Default::default() };
        let (s, dropped) = apply(&fixed, base_of("image-haut"), "@histoire");
        let list = s.elements.as_ref().unwrap();
        assert_eq!(s.layout, "image-haut");
        let title = list.iter().find(|e| e.role.as_deref() == Some("title")).unwrap();
        assert!(title.text.contains("câliner") && title.size.unwrap() < 76.0, "un titre plus long se resserre");
        assert_eq!(list.iter().find(|e| e.role.as_deref() == Some("text")).unwrap().text, "Ton texte", "jamais le texte d'un autre contenu");
        assert_eq!(list.iter().find(|e| e.kind == "image").unwrap().src, None);
        assert_eq!(dropped, ["chiffre"]);
        // Une couverture sans image devient libre sans cadre vide ; le logo de la fin vient du projet.
        let cover = from_fixed(&SlideDesign { layout: "couverture".into(), title: "Accroche".into(), background: Some("vive".into()), ..Default::default() }, "@h");
        assert!(cover.elements.as_ref().unwrap().iter().all(|e| e.kind == "text"));
        assert_eq!((cover.background.as_deref(), cover.foot), (Some("vive"), None));
        let end = from_fixed(&SlideDesign { layout: "fin".into(), title: "Abonne-toi".into(), ..Default::default() }, "@h");
        assert_eq!((end.foot, end.elements.as_ref().unwrap()[0].src.as_deref()), (Some(false), Some("@logo")));
    }

    #[test]
    fn project_layouts_are_kept_tidy() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-layouts-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games/essai/drafts")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        fs::write(
            file(&ws, "essai"),
            r#"{"freedom":"STRICT","layouts":[
              {"id":"Carnet Couv","name":" Carnet de Noël ","elements":[{"type":"text","role":"title","text":"Titre","x":5,"y":5,"w":90}]},
              {"id":"couverture","name":"Doublon de départ","by":"toi","elements":[{"type":"shape","shape":"star"}]},
              {"name":"Vide","elements":[]},
              "cassée"
            ]}"#,
        )
        .unwrap();
        let p = load(&ws, "essai");
        assert_eq!(p.freedom, "strict");
        assert_eq!(p.layouts.iter().map(|t| (t.id.as_str(), t.by.as_str())).collect::<Vec<_>>(), [("carnet-couv", "claude"), ("couverture-2", "toi")]);
        assert_eq!(p.layouts[0].name, "Carnet de Noël");
        let s = SlideDesign { layout: "libre".into(), elements: Some(p.layouts[0].elements.clone()), background: Some("fond:kraft".into()), ..Default::default() };
        let id = save_slide(&ws, "essai", "Ma page", &s).unwrap();
        assert_eq!(id, "ma-page");
        assert!(save_slide(&ws, "essai", "Sans rien", &SlideDesign::default()).is_err());
        rename(&ws, "essai", "ma-page", "Ma jolie page").unwrap();
        set_freedom(&ws, "essai", "libre").unwrap();
        remove(&ws, "essai", "couverture-2").unwrap();
        let p = load(&ws, "essai");
        assert_eq!((p.freedom.as_str(), p.layouts[0].name.as_str(), p.layouts[0].background.as_deref(), p.layouts.len()), ("libre", "Ma jolie page", Some("fond:kraft"), 2));
        assert_eq!(all(&ws, "essai").len(), 2 + base().len());
        assert!(remove(&ws, "essai", "absente").is_err());
        let _ = fs::remove_dir_all(&tmp);
    }
}
