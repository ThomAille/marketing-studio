//! Ce que l'Atelier montre d'un carrousel (ou d'un post image, ou d'une story) : sa maquette, le HTML de chaque
//! diapositive, ce qui bloque encore, et tout ce que l'éditeur propose (mises en page, fonds, formes, couleurs) ;
//! puis les aperçus des mises en page sur la diapositive affichée.

use anyhow::{anyhow, Result};
use serde::Serialize;
use std::path::PathBuf;

use super::super::config;
use super::super::drafts;
use super::super::workspace::Workspace;
use super::{anim, backdrop, check, context, element, history, layouts, load, model, networks, render, story, Design, Layout, Problem};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detail {
    pub game_id: String,
    pub id: String,
    pub title: String,
    pub channel: String,
    pub status: String,
    /// « carousel », ou « image » : un post d'une seule diapositive.
    pub format: String,
    /// Story : le contenu dont elle vient (`video:<unité>/<post>` ou un brouillon), tel qu'il se partage sur Instagram.
    pub from: Option<String>,
    pub slot: Option<String>,
    pub local_date: Option<String>,
    pub local_time: Option<String>,
    pub planned: bool,
    /// Son moment (moment.rs) : « stock » ou « maintenant », le prochain créneau libre, et s'il est programmé
    /// par l'utilisateur dans l'app du réseau.
    pub when: Option<String>,
    pub free: Option<String>,
    pub outside: bool,
    pub auto: bool,
    pub caption: String,
    pub design: Design,
    pub width: u32,
    pub height: u32,
    /// Feuille de style des diapositives (polices et couleurs du projet).
    pub css: String,
    /// HTML de chaque diapositive, pour l'aperçu.
    pub slides: Vec<String>,
    /// Fichier de l'image de chaque diapositive, s'il existe (vignettes de l'Atelier).
    pub pictures: Vec<Option<String>>,
    pub problems: Vec<Problem>,
    pub layouts: &'static [Layout],
    /// Les mises en page des diapositives libres : celles du projet, puis celles de départ.
    pub templates: Vec<layouts::Template>,
    /// Ce que Claude peut faire : « libre » (composer dans la charte) ou « strict » (s'en tenir aux mises en page du projet).
    pub freedom: String,
    pub shapes: &'static [element::Shape],
    pub frames: &'static [(&'static str, &'static str)],
    pub text_bgs: &'static [(&'static str, &'static str)],
    pub text_roles: &'static [(&'static str, &'static str)],
    pub image_roles: &'static [(&'static str, &'static str)],
    /// Les apparitions d'un élément (anim.rs) : effets et morceaux, (id, nom) ; et la durée de la vidéo de
    /// chaque diapositive animée (`None` : elle reste une image).
    pub anim_effects: &'static [(&'static str, &'static str)],
    pub anim_by: &'static [(&'static str, &'static str)],
    pub durations: Vec<Option<f32>>,
    /// Le compte du projet, tel que le pied de page l'écrit.
    pub handle: String,
    /// Le morceau à ajouter dans Instagram ou TikTok au moment de publier, s'il y en a un (story : celui
    /// du premier écran).
    pub music: Option<crate::engine::music::Pick>,
    /// Story : les morceaux des écrans suivants (écran 2, 3… → morceau).
    pub music_screens: std::collections::BTreeMap<u32, crate::engine::music::Pick>,
    /// Les stickers qu'un écran de story peut prévoir : (id, nom).
    pub sticker_kinds: &'static [(&'static str, &'static str)],
    /// Les couleurs du projet : fonds (clair, sombre, vive, accent) et couleurs de texte (encre, papier, vive, accent, blanc).
    pub backgrounds: Vec<[String; 2]>,
    /// Les fonds du projet (page Identité), avec leur vignette ; et celui des diapositives qui n'en choisissent pas.
    pub backdrops: Vec<Swatch>,
    pub default_backdrop: Option<String>,
    /// Les effets d'un fond de couleur : (id, nom).
    pub effects: &'static [(&'static str, &'static str)],
    pub colors: Vec<[String; 2]>,
    pub networks: Vec<String>,
    /// Le même post sur d'autres réseaux (twins.rs) ; où ses images sont allées sur le téléphone (phone.rs).
    pub twins: Vec<crate::engine::twins::Twin>,
    pub phone: Option<String>,
    pub phone_error: Option<String>,
    pub versions: Vec<history::Info>,
    /// La version qu'on a sous les yeux.
    pub current: Option<u32>,
    /// Le modèle que suit le contenu (blueprint) : le type de chaque diapositive, les calques retouchés ; et ceux
    /// qu'il pourrait prendre.
    pub model: Option<crate::engine::blueprint::view::Following>,
    pub models: Vec<crate::engine::blueprint::view::Choice>,
    /// Brouillon d'édition d'un modèle : l'id du modèle retouché.
    pub editing: Option<String>,
    pub context: String,
    /// La maquette écrite ne se lit pas : l'aperçu montre la dernière version gardée.
    pub error: Option<String>,
    /// Fichiers que l'aperçu doit pouvoir lire (polices, images hors des dossiers de l'app).
    #[serde(skip)]
    pub files: Vec<PathBuf>,
}

/// Un fond du projet dans l'éditeur : sa vignette (une diapositive vide dessinée par le moteur).
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Swatch {
    pub id: String,
    pub name: String,
    pub image: bool,
    pub html: String,
}

/// Les vignettes des fonds du projet.
pub fn swatches(look: &render::Look, urls: &render::Urls, image: &dyn Fn(&str) -> Option<PathBuf>) -> Vec<Swatch> {
    look.backdrops
        .iter()
        .map(|b| {
            let file = b.image.as_deref().and_then(image);
            Swatch { id: b.id.clone(), name: b.name.clone(), image: file.is_some(), html: backdrop::thumb(look, urls, b, file) }
        })
        .collect()
}

/// Tout ce que l'Atelier montre d'un carrousel. `asset_base` : le préfixe des fichiers dans l'app.
pub fn detail(ws: &Workspace, project: &str, id: &str, asset_base: &str) -> Result<Detail> {
    check(ws, project, id)?;
    // Un brouillon d'édition de modèle n'est pas dans la liste des brouillons : il se lit tel quel.
    let draft = match drafts::list(ws)?.into_iter().find(|d| d.game_id == project && d.id == id) {
        Some(d) => d,
        None => drafts::one(ws, project, id).map_err(|_| anyhow!("Carrousel introuvable : {project}/{id}"))?,
    };
    let game = config::load_game(ws, project)?;
    let (design, error) = match load(ws, project, id) {
        Ok((d, _)) => (d, None),
        Err(e) => (history::shown(ws, project, id).map(|v| v.design).unwrap_or_default(), Some(format!("{e:#}"))),
    };
    if error.is_none() {
        // Ce que Claude (ou un éditeur) a écrit depuis la dernière version.
        let _ = history::push(ws, project, id, "claude", None, &design, &draft.caption);
    }
    let look = render::look(ws, &game, &draft.channel);
    let mut files: Vec<PathBuf> = [look.title_font.clone(), look.text_font.clone(), look.logo.clone(), look.corner.clone()].into_iter().flatten().collect();
    let image = |r: &str| render::image_file(ws, &game, r);
    files.extend(design.slides.iter().filter_map(|s| s.image.as_deref()).filter_map(image));
    files.extend(design.slides.iter().filter_map(|s| s.elements.as_deref()).flat_map(element::sources).filter_map(image));
    files.extend(backdrop::files(&look, &design, &image));
    let ctx = render::Ctx { look: &look, urls: render::Urls::Asset(asset_base), image: &image, app: true, story: draft.format == "story" };
    let slides = (0..design.slides.len()).map(|i| render::slide(&ctx, &design, i)).collect();
    let picture = |s: &model::SlideDesign| match &s.elements {
        Some(list) => element::main_image(list).and_then(|e| e.src.clone()),
        None => s.image.clone(),
    };
    let pictures = design.slides.iter().map(|s| picture(s).and_then(|r| image(&r)).map(|p| p.to_string_lossy().into_owned())).collect();
    let own = layouts::load(ws, project);
    let (width, height) = model::size(&design.ratio);
    let mut nets = networks(ws, project);
    if !nets.contains(&draft.channel) {
        nets.insert(0, draft.channel.clone());
    }
    let durations = design.slides.iter().map(|s| s.elements.as_deref().and_then(anim::timeline).map(|t| t.total)).collect();
    let (following, models) = crate::engine::blueprint::view::following(ws, project, &design, &draft.format);
    Ok(Detail {
        game_id: project.into(),
        id: id.into(),
        title: draft.title,
        channel: draft.channel,
        status: draft.status,
        format: draft.format.clone(),
        slot: draft.slot,
        from: drafts::field(ws, project, id, "from").and_then(|f| super::shared::on_instagram(ws, project, &f)),
        local_date: draft.local_date,
        local_time: draft.local_time,
        planned: draft.planned,
        when: draft.when,
        free: draft.free,
        outside: draft.outside,
        auto: draft.auto,
        caption: draft.caption,
        problems: problems(&design, &draft.format),
        css: render::css(&look, &ctx.urls),
        backdrops: swatches(&look, &ctx.urls, &image),
        default_backdrop: look.default_backdrop.clone(),
        effects: backdrop::EFFECTS,
        slides,
        pictures,
        width,
        height,
        design,
        layouts: model::LAYOUTS,
        templates: own.layouts.iter().cloned().chain(layouts::base().iter().cloned()).collect(),
        freedom: own.freedom,
        shapes: element::SHAPES,
        frames: element::FRAMES,
        text_bgs: element::TEXT_BGS,
        text_roles: element::TEXT_ROLES,
        image_roles: element::IMAGE_ROLES,
        anim_effects: anim::EFFECTS,
        anim_by: anim::BY,
        durations,
        handle: look.handle.clone(),
        music: draft.music,
        music_screens: draft.music_screens,
        sticker_kinds: story::KINDS,
        backgrounds: [("clair", &look.paper), ("sombre", &look.shade), ("vive", &look.vive), ("accent", &look.accent)]
            .iter()
            .map(|(n, c)| [n.to_string(), c.to_string()])
            .collect(),
        colors: [("encre", &look.ink), ("papier", &look.paper), ("vive", &look.vive), ("accent", &look.accent), ("blanc", &"#ffffff".to_string())]
            .iter()
            .map(|(n, c)| [n.to_string(), c.to_string()])
            .collect(),
        networks: nets,
        twins: draft.twins,
        phone: draft.phone,
        phone_error: draft.phone_error,
        versions: history::list(ws, project, id),
        current: history::shown(ws, project, id).map(|v| v.n),
        model: following,
        models,
        editing: draft.model,
        context: context(project, id),
        error,
        files,
    })
}

/// Ce qui bloque encore : la maquette ; pour un post image, une seule diapositive ; pour une story, ses écrans et ses stickers.
fn problems(design: &Design, format: &str) -> Vec<Problem> {
    let mut out = model::problems(design);
    if format == "image" && design.slides.len() > 1 {
        out.push(Problem { slide: None, text: format!("Un post image n'a qu'une diapositive (il y en a {}) : garde la bonne, ou passe-le en carrousel", design.slides.len()) });
    }
    if format == "story" {
        for p in out.iter_mut() {
            p.text = p.text.replace("Pas encore de diapositive", "Pas encore d'écran").replace("Diapositive ", "Écran ");
        }
        out.extend(story::problems(design));
    }
    out
}


/// Chaque mise en page appliquée à la diapositive `index` de `design` (la maquette telle que l'éditeur la tient),
/// avec les fichiers que ses aperçus montrent.
pub fn previews(ws: &Workspace, project: &str, id: &str, design: &Design, index: usize, asset_base: &str) -> Result<(Vec<layouts::Preview>, Vec<PathBuf>)> {
    check(ws, project, id)?;
    let game = config::load_game(ws, project)?;
    let draft = drafts::one(ws, project, id)?;
    let look = render::look(ws, &game, &draft.channel);
    let image = |r: &str| render::image_file(ws, &game, r);
    let ctx = render::Ctx { look: &look, urls: render::Urls::Asset(asset_base), image: &image, app: true, story: draft.format == "story" };
    let mut d = design.clone();
    model::normalize(&mut d);
    let all = layouts::all(ws, project);
    let files = all.iter().flat_map(|t| element::sources(&t.elements)).filter_map(image).collect();
    Ok((layouts::previews(&ctx, &d, index, &all), files))
}

/// Les diapositives en mise en page fixe deviennent libres (toutes, ou celle de rang `index`).
pub fn make_free(ws: &Workspace, project: &str, id: &str, design: &Design, index: Option<usize>) -> Result<Design> {
    check(ws, project, id)?;
    let game = config::load_game(ws, project)?;
    let draft = drafts::one(ws, project, id)?;
    let handle = render::look(ws, &game, &draft.channel).handle;
    let mut d = design.clone();
    model::normalize(&mut d);
    if index.is_some_and(|i| i >= d.slides.len()) {
        return Err(anyhow!("Diapositive introuvable"));
    }
    for (i, s) in d.slides.iter_mut().enumerate() {
        if index.is_none_or(|n| n == i) {
            *s = layouts::from_fixed(s, &handle);
        }
    }
    model::normalize(&mut d);
    Ok(d)
}
