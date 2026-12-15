//! Ce que la page Identité et l'éditeur montrent des modèles : la galerie (chaque type de diapositive dessiné avec
//! ses textes d'exemple, ses champs), le modèle d'un contenu (le type de chaque diapositive, les calques retouchés),
//! et un contenu tel qu'il serait dans chaque modèle.

use anyhow::Result;
use serde::Serialize;
use std::path::PathBuf;

use super::super::carousel::element::{self, Element, IMAGE_ROLES, TEXT_ROLES};
use super::super::carousel::layouts::{self, Template};
use super::super::carousel::model::{self, Design, SlideDesign};
use super::super::carousel::render::{self, Ctx, Urls};
use super::super::config;
use super::super::templates;
use super::super::video_style;
use super::super::workspace::Workspace;
use super::{all, base, limit, touched, types_of, used, Blueprint, SlideType, LOOSE_LAYOUT, LOOSE_STYLE};

/// Un champ d'un type de diapositive : le calque, ce qu'il attend.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldInfo {
    pub id: String,
    pub role: String,
    pub name: String,
    pub max: Option<u32>,
    pub hint: String,
}

/// Un type de diapositive dans la galerie : dessiné avec ses textes d'exemple.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Screen {
    pub id: String,
    pub name: String,
    pub layout: String,
    pub min: u8,
    pub max: u8,
    pub html: String,
    pub fields: Vec<FieldInfo>,
    /// Les calques fixes (logo, formes, textes sans rôle) : leur nom.
    pub fixed: Vec<String>,
}

/// Un modèle dans la galerie.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tile {
    #[serde(flatten)]
    pub model: Blueprint,
    /// Combien de contenus le suivent.
    pub used: usize,
    /// Il remplace le modèle de départ du même nom (on peut y revenir).
    pub replaces: bool,
    pub width: u32,
    pub height: u32,
    pub screens: Vec<Screen>,
    /// Vidéo : le nom de son style et de son montage.
    pub style_name: Option<String>,
    pub montage_name: Option<String>,
    /// Une mise en page ou un style du projet hors modèle (LOOSE_LAYOUT, LOOSE_STYLE) : adopté à la première retouche.
    pub loose: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gallery {
    pub css: String,
    pub models: Vec<Tile>,
    /// Les formats d'un modèle : (id, nom).
    pub formats: &'static [(&'static str, &'static str)],
    #[serde(skip)]
    pub files: Vec<PathBuf>,
}

fn role_name(role: &str) -> String {
    let label = TEXT_ROLES.iter().chain(IMAGE_ROLES).find(|(r, _)| *r == role).map(|(_, l)| *l).unwrap_or(role);
    let mut c = label.chars();
    c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
}

/// Les champs d'une mise en page, et le nom de ses calques fixes.
pub fn fields(list: &[Element]) -> (Vec<FieldInfo>, Vec<String>) {
    let mut out = Vec::new();
    let mut fixed = Vec::new();
    for e in list.iter().filter(|e| !e.hidden) {
        if e.is_field() {
            let role = e.role.clone().unwrap_or_default();
            let f = e.field.clone().unwrap_or_default();
            out.push(FieldInfo { id: e.id.clone(), name: if f.name.is_empty() { role_name(&role) } else { f.name }, role, max: f.max, hint: f.hint });
        } else {
            fixed.push(element::label(e));
        }
    }
    (out, fixed)
}

/// Une diapositive qui dessine la mise en page telle quelle (ses textes d'exemple).
pub fn sample(l: &Template) -> SlideDesign {
    SlideDesign { layout: l.id.clone(), background: l.background.clone(), effect: l.effect.clone(), foot: l.foot, elements: Some(l.elements.clone()), ..Default::default() }
}

fn ratio(format: &str) -> &'static str {
    if format == "story" {
        "9:16"
    } else {
        "4:5"
    }
}

/// La galerie des modèles du projet (les siens, puis ceux de départ).
pub fn gallery(ws: &Workspace, project: &str, asset_base: &str) -> Result<Gallery> {
    let game = config::load_game(ws, project)?;
    let look = render::look(ws, &game, "instagram");
    let image = |r: &str| render::image_file(ws, &game, r);
    let urls = Urls::Asset(asset_base);
    let known = layouts::all(ws, project);
    let counts = used(ws, project);
    let styles = video_style::load(ws, project);
    let mut files: Vec<PathBuf> = [look.title_font.clone(), look.text_font.clone(), look.logo.clone(), look.corner.clone()].into_iter().flatten().collect();
    let mut models = Vec::new();
    for b in all(ws, project) {
        let (width, height) = model::size(ratio(&b.format));
        let ctx = Ctx { look: &look, urls: Urls::Asset(asset_base), image: &image, app: true, story: b.format == "story" };
        let screens = b
            .types
            .iter()
            .map(|t| {
                let l = known.iter().find(|l| l.id == t.layout).cloned().unwrap_or_else(|| layouts::base_of(&t.layout).clone());
                files.extend(element::sources(&l.elements).filter_map(&image));
                let d = Design { ratio: ratio(&b.format).into(), slides: vec![sample(&l)], model: None };
                let (fields, fixed) = fields(&l.elements);
                Screen { id: t.id.clone(), name: t.name.clone(), layout: t.layout.clone(), min: t.min, max: t.max, html: render::slide(&ctx, &d, 0), fields, fixed }
            })
            .collect();
        let style_name = b.style.as_deref().and_then(|s| styles.styles.iter().chain(video_style::base()).find(|v| v.id == s)).map(|v| v.name.clone());
        let montage_name = b.montage.as_deref().and_then(templates::find).map(|t| t.name.to_string());
        let replaces = b.by != "app" && base().iter().any(|x| x.id == b.id);
        models.push(Tile { used: counts.get(&b.id).copied().unwrap_or(0), replaces, width, height, screens, style_name, montage_name, model: b, loose: false });
    }
    // Les mises en page et les styles du projet qu'aucun modèle n'utilise, en modèles d'un type ou d'un style.
    let (taken_layouts, taken_styles): (Vec<String>, Vec<String>) =
        (models.iter().flat_map(|t| t.model.types.iter().map(|x| x.layout.clone())).collect(), models.iter().filter_map(|t| t.model.style.clone()).collect());
    let layout_use = layouts::used(ws, project);
    for l in known.iter().filter(|l| l.by != "app" && !taken_layouts.contains(&l.id)) {
        let (width, height) = model::size("4:5");
        let ctx = Ctx { look: &look, urls: Urls::Asset(asset_base), image: &image, app: true, story: false };
        files.extend(element::sources(&l.elements).filter_map(&image));
        let d = Design { ratio: "4:5".into(), slides: vec![sample(l)], model: None };
        let (fields, fixed) = fields(&l.elements);
        let screen = Screen { id: "diapositive".into(), name: "Diapositive".into(), layout: l.id.clone(), min: 1, max: 1, html: render::slide(&ctx, &d, 0), fields, fixed };
        let types = vec![SlideType { id: "diapositive".into(), name: "Diapositive".into(), layout: l.id.clone(), min: 1, max: 1, was: vec![] }];
        let b = Blueprint { id: format!("{LOOSE_LAYOUT}{}", l.id), name: l.name.clone(), by: l.by.clone(), format: "image".into(), when: l.note.clone(), date: l.when.clone(), types, ..Default::default() };
        let used = layout_use.get(&l.id).copied().unwrap_or(0);
        models.push(Tile { model: b, used, replaces: false, width, height, screens: vec![screen], style_name: None, montage_name: None, loose: true });
    }
    let style_use = video_style::used(ws, project);
    let montage_name = templates::find(templates::DEFAULT).map(|t| t.name.to_string());
    for st in styles.styles.iter().filter(|s| !taken_styles.contains(&s.id)) {
        let (width, height) = model::size("9:16");
        let b = Blueprint {
            id: format!("{LOOSE_STYLE}{}", st.id),
            name: st.name.clone(),
            by: st.by.clone(),
            format: "video".into(),
            when: st.note.clone(),
            date: st.when.clone(),
            style: Some(st.id.clone()),
            montage: Some(templates::DEFAULT.into()),
            ..Default::default()
        };
        let used = style_use.get(&st.id).copied().unwrap_or(0);
        models.push(Tile { model: b, used, replaces: false, width, height, screens: vec![], style_name: Some(st.name.clone()), montage_name: montage_name.clone(), loose: true });
    }
    Ok(Gallery { css: render::css(&look, &urls), models, formats: super::FORMATS, files })
}

/// Le modèle d'un contenu, tel que l'éditeur le montre.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Following {
    #[serde(flatten)]
    pub model: Blueprint,
    /// Le type de chaque diapositive (son indice dans `types`) ; aucun : ajoutée à la main.
    pub slide_types: Vec<Option<usize>>,
    /// Les calques retouchés de chaque diapositive, par rapport à la mise en page de son type.
    pub touched: Vec<Vec<String>>,
    /// Les champs de chaque type.
    pub fields: Vec<Vec<FieldInfo>>,
}

/// Un modèle que ce contenu peut prendre.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    pub id: String,
    pub name: String,
    pub by: String,
    pub when: String,
    pub types: Vec<String>,
}

/// Le modèle de ce contenu, s'il en suit un, et ceux qu'il pourrait prendre (ceux de son format).
pub fn following(ws: &Workspace, project: &str, design: &Design, format: &str) -> (Option<Following>, Vec<Choice>) {
    let models = all(ws, project);
    let choices = models
        .iter()
        .filter(|b| b.format == format)
        .map(|b| Choice { id: b.id.clone(), name: b.name.clone(), by: b.by.clone(), when: b.when.clone(), types: b.types.iter().map(|t| t.name.clone()).collect() })
        .collect();
    let Some(b) = design.model.as_deref().and_then(|id| models.iter().find(|b| b.id == id)).cloned() else {
        return (None, choices);
    };
    let known = layouts::all(ws, project);
    let slide_types = types_of(design, &b);
    let touched = design
        .slides
        .iter()
        .zip(&slide_types)
        .map(|(s, t)| match t.and_then(|t| known.iter().find(|l| l.id == s.layout || l.id == b.types[t].layout)) {
            Some(l) => touched(s, l),
            None => Vec::new(),
        })
        .collect();
    let fields = b.types.iter().map(|t| known.iter().find(|l| l.id == t.layout).map(|l| self::fields(&l.elements).0).unwrap_or_default()).collect();
    (Some(Following { model: b, slide_types, touched, fields }), choices)
}

/// Le contenu dans chaque modèle de son format : ses premières diapositives, pour choisir.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trial {
    pub id: String,
    pub slides: Vec<String>,
    pub count: usize,
    pub dropped: Vec<String>,
}

pub fn trials(ws: &Workspace, project: &str, design: &Design, format: &str, channel: &str, asset_base: &str) -> Result<(Vec<Trial>, Vec<PathBuf>)> {
    let game = config::load_game(ws, project)?;
    let look = render::look(ws, &game, channel);
    let image = |r: &str| render::image_file(ws, &game, r);
    let ctx = Ctx { look: &look, urls: Urls::Asset(asset_base), image: &image, app: true, story: format == "story" };
    let mut files = Vec::new();
    let mut out = Vec::new();
    for b in all(ws, project).into_iter().filter(|b| b.format == format) {
        let (d, dropped) = super::apply(ws, project, design, &b, &look.handle)?;
        files.extend(d.slides.iter().filter_map(|s| s.elements.as_deref()).flat_map(element::sources).filter_map(&image));
        let n = d.slides.len().min(limit(format)).min(3);
        out.push(Trial { id: b.id.clone(), slides: (0..n).map(|i| render::slide(&ctx, &d, i)).collect(), count: d.slides.len(), dropped });
    }
    Ok((out, files))
}
