//! Carrousels : un brouillon de post (drafts/<id>.md, `format: carousel`, la légende pour corps) et
//! sa maquette (drafts/<id>.slides.json, voir model.rs). Claude les monte dans la conversation du
//! carrousel (contexte « <projet>/post/<id> »), l'Atelier les retouche à la souris ; le rendu
//! (render.rs) sert à l'aperçu comme aux exports (export.rs).
//!
//! Tout projet peut en faire : c'est la stratégie de contenu qui dit quand un sujet devient un
//! carrousel plutôt qu'une vidéo ou un post texte. Un post image (`format: image`) est un carrousel
//! d'une seule diapositive ; une story Instagram (`format: story`), 1 à 7 écrans en 9:16 (story.rs).

pub mod backdrop;
mod export;
pub mod guide;
pub mod history;
pub mod model;
pub mod render;
pub mod story;

pub use export::{export, for_post, images, post_image, story_images};
pub use model::{Design, Layout, Problem};

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;

use super::config;
use super::drafts;
use super::workspace::Workspace;

/// Les sortes de maquette : un carrousel, un post image (une seule diapositive), une story Instagram.
pub const KINDS: &[&str] = &["carousel", "image", "story"];

/// Réseaux où un carrousel se publie, dans l'ordre de préférence pour un nouveau carrousel.
pub const NETWORKS: &[&str] = &["instagram", "linkedin", "tiktok", "facebook", "threads", "x", "bluesky"];

/// Identifiant de brouillon (nom du fichier sans extension).
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 100 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn design_file(ws: &Workspace, project: &str, id: &str) -> PathBuf {
    ws.game_dir(project).join("drafts").join(format!("{id}.slides.json"))
}

/// Conversation du carrousel.
pub fn context(project: &str, id: &str) -> String {
    format!("{project}/post/{id}")
}

/// `<projet>/post/<id>` → (projet, id).
pub fn split_context(context: &str) -> Option<(&str, &str)> {
    let (project, rest) = context.split_once('/')?;
    let id = rest.strip_prefix("post/")?;
    (valid_id(project) && valid_id(id)).then_some((project, id))
}

pub fn exists(ws: &Workspace, project: &str, id: &str) -> bool {
    valid_id(project) && valid_id(id) && ws.game_dir(project).join("drafts").join(format!("{id}.md")).is_file()
}

/// Le réseau du brouillon (en-tête `channel`).
pub fn channel_of(ws: &Workspace, project: &str, id: &str) -> Option<String> {
    drafts::one(ws, project, id).ok().map(|d| d.channel)
}

fn read_json(ws: &Workspace, project: &str, id: &str) -> Result<Option<Design>> {
    let path = design_file(ws, project, id);
    if !path.is_file() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path)?;
    let mut d: Design = serde_json::from_str(&text).with_context(|| format!("Maquette illisible ({})", path.display()))?;
    model::normalize(&mut d);
    Ok(Some(d))
}

/// La maquette du carrousel (normalisée), sans relire le brouillon : `None` si le fichier n'existe pas.
pub fn read_design(ws: &Workspace, project: &str, id: &str) -> Option<Design> {
    read_json(ws, project, id).ok().flatten()
}

/// La maquette, et `true` si elle vient de son fichier (sinon de l'ancien format texte du brouillon).
pub fn load(ws: &Workspace, project: &str, id: &str) -> Result<(Design, bool)> {
    if let Some(d) = read_json(ws, project, id)? {
        return Ok((d, true));
    }
    let draft = drafts::one(ws, project, id)?;
    Ok((model::from_slides(&draft.slides), false))
}

/// Écrit la maquette (normalisée) et, si elle change, la légende. Un ancien carrousel en texte ne
/// garde ensuite que sa légende dans le brouillon.
fn write(ws: &Workspace, project: &str, id: &str, design: &Design, caption: Option<&str>) -> Result<(Design, String)> {
    let draft = drafts::one(ws, project, id)?;
    // Devenu post texte (creation::convert) : une retouche partie avant ne lui redonne pas de diapositives.
    if draft.format == "text" {
        bail!("Ce contenu est devenu un post texte");
    }
    let mut d = design.clone();
    model::normalize(&mut d);
    if draft.format == "story" {
        d.ratio = story::RATIO.into();
    }
    let path = design_file(ws, project, id);
    let text = serde_json::to_string_pretty(&d)? + "\n";
    if fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, &text)?;
        fs::rename(&tmp, &path)?;
    }
    let caption = caption.map(|c| c.trim().to_string()).unwrap_or_else(|| draft.caption.clone());
    let kind = if matches!(draft.format.as_str(), "image" | "story") { draft.format.as_str() } else { "carousel" };
    if caption != draft.body.trim() || draft.format != kind {
        drafts::update(ws, project, id, &[("format", Some(kind.into()))], Some(&caption))?;
    }
    Ok((d, caption))
}

/// Retouche faite dans l'Atelier.
pub fn save(ws: &Workspace, project: &str, id: &str, design: &Design, caption: Option<&str>, label: Option<String>) -> Result<()> {
    check(ws, project, id)?;
    let (d, caption) = write(ws, project, id, design, caption)?;
    history::push(ws, project, id, "toi", label, &d, &caption)?;
    Ok(())
}

/// Revient à une version (qui devient la dernière).
pub fn restore(ws: &Workspace, project: &str, id: &str, n: u32) -> Result<()> {
    check(ws, project, id)?;
    let v = history::get(ws, project, id, n).ok_or_else(|| anyhow!("Version {n} introuvable"))?;
    let (d, caption) = write(ws, project, id, &v.design, Some(&v.caption))?;
    history::push(ws, project, id, "toi", Some(format!("retour à la version {n}")), &d, &caption)?;
    Ok(())
}

/// L'image d'une diapositive arrive (Codex) : elle s'y place, avec la mise en page qu'il faut.
pub fn set_image(ws: &Workspace, project: &str, id: &str, index: usize, prompt: &str, reference: &str) -> Result<()> {
    let (mut d, _) = load(ws, project, id)?;
    let s = d.slides.get_mut(index).ok_or_else(|| anyhow!("La diapositive {} n'existe plus ; l'image est dans {reference}", index + 1))?;
    s.image = Some(reference.to_string());
    s.image_prompt = prompt.trim().to_string();
    if !model::layout(&s.layout).blocks.contains(&"image") {
        s.layout = "image-haut".into();
    }
    let (d, caption) = write(ws, project, id, &d, None)?;
    history::push(ws, project, id, "codex", Some(format!("image de la diapositive {}", index + 1)), &d, &caption)?;
    Ok(())
}

fn check(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    if !config::load_studio(ws)?.games.iter().any(|g| g == project) {
        bail!("Projet inconnu : {project}");
    }
    if !exists(ws, project, id) {
        bail!("Carrousel introuvable : {project}/{id}");
    }
    Ok(())
}

/// Réseaux du projet où un carrousel peut partir (le réseau du brouillon en premier s'il en est).
pub fn networks(ws: &Workspace, project: &str) -> Vec<String> {
    let Ok(game) = config::load_game(ws, project) else {
        return Vec::new();
    };
    let studio = config::load_studio(ws).map(|s| s.platforms).unwrap_or_default();
    let mine = game.platforms.clone().unwrap_or(studio);
    let found: Vec<String> = NETWORKS.iter().filter(|n| mine.iter().any(|m| m == *n)).map(|n| n.to_string()).collect();
    if found.is_empty() {
        vec!["instagram".into(), "linkedin".into()]
    } else {
        found
    }
}

/// Nouveau carrousel vide (ou post image, `kind` = "image", ou story Instagram, `kind` = "story"), que
/// Claude montera ; renvoie l'id du brouillon.
pub fn create(ws: &Workspace, project: &str, channel: Option<&str>, kind: &str) -> Result<String> {
    if !KINDS.contains(&kind) {
        bail!("Sorte de maquette inconnue : {kind}");
    }
    if !config::load_studio(ws)?.games.iter().any(|g| g == project) {
        bail!("Projet inconnu : {project}");
    }
    let nets = networks(ws, project);
    let channel = match kind {
        "story" => "instagram".to_string(),
        _ => channel.filter(|c| NETWORKS.contains(c)).map(String::from).unwrap_or_else(|| nets[0].clone()),
    };
    let image = kind == "image";
    let (base, title) = match kind {
        "image" => ("image", "Nouvelle image"),
        "story" => ("story", "Nouvelle story"),
        _ => ("carrousel", "Nouveau carrousel"),
    };
    let id = drafts::free_id(ws, project, base);
    let header = [("channel", channel.as_str()), ("format", kind), ("title", title), ("status", "draft")];
    drafts::create(ws, project, &id, &header, "")?;
    let ratio = if channel == "tiktok" || kind == "story" { "9:16" } else { "4:5" };
    // Un post image part avec sa diapositive, en photo seule : il reste à choisir l'image (ou à changer de mise en page).
    let slides = if image { vec![model::SlideDesign { layout: "photo".into(), ..Default::default() }] } else { Vec::new() };
    let design = Design { ratio: ratio.into(), slides };
    let text = serde_json::to_string_pretty(&design)? + "\n";
    fs::write(design_file(ws, project, &id), text)?;
    history::push(ws, project, &id, "toi", Some("création".into()), &design, "")?;
    Ok(id)
}

/// Titre, réseau ou heure du carrousel (l'heure : locale du studio ; vide = prochain créneau libre).
pub fn settings(ws: &Workspace, project: &str, id: &str, title: Option<&str>, channel: Option<&str>, slot: Option<&str>) -> Result<()> {
    check(ws, project, id)?;
    let mut fields: Vec<(&str, Option<String>)> = Vec::new();
    if let Some(t) = title.map(str::trim).filter(|t| !t.is_empty()) {
        fields.push(("title", Some(t.to_string())));
    }
    if let Some(c) = channel {
        if !NETWORKS.contains(&c) {
            bail!("Réseau inconnu pour un carrousel : {c}");
        }
        if c != "instagram" && drafts::one(ws, project, id)?.format == "story" {
            bail!("Une story se publie sur Instagram");
        }
        fields.push(("channel", Some(c.to_string())));
    }
    if let Some(s) = slot {
        let tz = super::time::parse_tz(&config::load_studio(ws)?.timezone)?;
        let t = if s.trim().is_empty() { None } else { Some(super::textposts::parse_slot(tz, s).ok_or_else(|| anyhow!("Heure invalide : {s}"))?) };
        fields.push(("slot", t.map(|t| t.with_timezone(&tz).format("%Y-%m-%dT%H:%M").to_string())));
    }
    drafts::update(ws, project, id, &fields, None)
}

/// Après une réponse de Claude dans la conversation du carrousel : la maquette écrite est remise
/// au propre et gardée comme version, ou la précédente revient si elle ne se lit pas.
pub fn after_turn(ws: &Workspace, context: &str) -> Option<String> {
    let (project, id) = split_context(context)?;
    if !design_file(ws, project, id).is_file() || !exists(ws, project, id) {
        return None;
    }
    match read_json(ws, project, id) {
        Ok(Some(d)) => {
            let (d, caption) = write(ws, project, id, &d, None).ok()?;
            let _ = history::push(ws, project, id, "claude", None, &d, &caption);
            None
        }
        Ok(None) => None,
        Err(e) => Some(match history::last(ws, project, id) {
            Some(v) => {
                let _ = write(ws, project, id, &v.design, Some(&v.caption));
                format!("La maquette écrite ne se lisait pas ({e:#}) : le carrousel est revenu à la version {}.", v.n)
            }
            None => format!("La maquette écrite ne se lit pas ({e:#})."),
        }),
    }
}

/// Le carrousel quitte l'Atelier (le brouillon part à la corbeille avec drafts::remove).
pub fn remove(ws: &Workspace, project: &str, id: &str) {
    shelve(ws, project, id);
    history::remove(ws, project, id);
}

/// La maquette part à la corbeille, ses versions restent (le brouillon devient un post texte).
pub fn shelve(ws: &Workspace, project: &str, id: &str) {
    let path = design_file(ws, project, id);
    if path.is_file() {
        let trash = ws.data().join("trash");
        let _ = fs::create_dir_all(&trash);
        let _ = fs::rename(&path, trash.join(format!("{project}-{id}.slides.json")));
    }
}

// ------------------------------------------------------------------ l'Atelier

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
    pub slot: Option<String>,
    pub local_date: Option<String>,
    pub local_time: Option<String>,
    pub planned: bool,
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
    pub versions: Vec<history::Info>,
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
    let draft = drafts::list(ws)?.into_iter().find(|d| d.game_id == project && d.id == id).ok_or_else(|| anyhow!("Carrousel introuvable : {project}/{id}"))?;
    let game = config::load_game(ws, project)?;
    let (design, error) = match load(ws, project, id) {
        Ok((d, _)) => (d, None),
        Err(e) => (history::last(ws, project, id).map(|v| v.design).unwrap_or_default(), Some(format!("{e:#}"))),
    };
    if error.is_none() {
        // Ce que Claude (ou un éditeur) a écrit depuis la dernière version.
        let _ = history::push(ws, project, id, "claude", None, &design, &draft.caption);
    }
    let look = render::look(ws, &game, &draft.channel);
    let mut files: Vec<PathBuf> = [look.title_font.clone(), look.text_font.clone(), look.logo.clone(), look.corner.clone()].into_iter().flatten().collect();
    let image = |r: &str| render::image_file(ws, &game, r);
    files.extend(design.slides.iter().filter_map(|s| s.image.as_deref()).filter_map(image));
    files.extend(backdrop::files(&look, &design, &image));
    let ctx = render::Ctx { look: &look, urls: render::Urls::Asset(asset_base), image: &image, app: true, story: draft.format == "story" };
    let slides = (0..design.slides.len()).map(|i| render::slide(&ctx, &design, i)).collect();
    let pictures = design.slides.iter().map(|s| s.image.as_deref().and_then(image).map(|p| p.to_string_lossy().into_owned())).collect();
    let (width, height) = model::size(&design.ratio);
    let mut nets = networks(ws, project);
    if !nets.contains(&draft.channel) {
        nets.insert(0, draft.channel.clone());
    }
    Ok(Detail {
        game_id: project.into(),
        id: id.into(),
        title: draft.title,
        channel: draft.channel,
        status: draft.status,
        format: draft.format.clone(),
        slot: draft.slot,
        local_date: draft.local_date,
        local_time: draft.local_time,
        planned: draft.planned,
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
        versions: history::list(ws, project, id),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contexts() {
        assert_eq!(split_context(&context("qui-a-tue-le-roi", "carrousel-20261207")), Some(("qui-a-tue-le-roi", "carrousel-20261207")));
        assert_eq!(split_context("qui-a-tue-le-roi/carrousel"), None, "une vidéo de l'atelier n'est pas un carrousel");
        assert_eq!(split_context("a/post/../x"), None);
        assert_eq!(split_context("studio"), None);
    }

    #[test]
    fn create_retouch_restore_and_codex() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-carousel-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["linkedin".into()];
        let project = super::super::editor::save(&ws, &form).unwrap();

        let id = create(&ws, &project, None, "carousel").unwrap();
        assert!(id.starts_with("carrousel-"));
        let d = detail(&ws, &project, &id, "asset://localhost/").unwrap();
        assert_eq!((d.channel.as_str(), d.design.ratio.as_str(), d.slides.len(), d.status.as_str()), ("linkedin", "4:5", 0, "draft"));

        // Claude écrit la maquette avec ses propres mots ; l'app la remet au propre.
        fs::write(
            design_file(&ws, &project, &id),
            r#"{"slides":[{"layout":"cover","title":"Accroche"},{"layout":"texte","title":"Point","text":"Deux phrases."}]}"#,
        )
        .unwrap();
        assert_eq!(after_turn(&ws, &context(&project, &id)), None);
        let d = detail(&ws, &project, &id, "asset://localhost/").unwrap();
        assert_eq!(d.design.slides[0].layout, "couverture");
        assert_eq!(d.slides.len(), 2);
        assert!(d.css.contains(".cs.l-couverture"));
        assert_eq!(d.versions.last().map(|v| v.by.as_str()), Some("claude"));

        // L'Atelier retouche : un titre déplacé, la légende.
        let mut design = d.design.clone();
        design.slides[1].edits.insert("title".into(), model::BlockEdit { x: Some(10.0), y: Some(30.0), w: Some(70.0), ..Default::default() });
        save(&ws, &project, &id, &design, Some("La légende ↓"), None).unwrap();
        let d = detail(&ws, &project, &id, "asset://localhost/").unwrap();
        assert_eq!(d.caption, "La légende ↓");
        assert!(d.slides[1].contains("left:10%;top:30%;width:70%;"));
        let listed = drafts::list(&ws).unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert_eq!((listed.slides.len(), listed.slides[0].title.as_str()), (2, "Accroche"));

        // Une maquette illisible revient à la dernière version.
        fs::write(design_file(&ws, &project, &id), "{ cassé").unwrap();
        assert!(after_turn(&ws, &context(&project, &id)).unwrap().contains("revenu à la version"));
        assert_eq!(read_design(&ws, &project, &id).unwrap().slides.len(), 2);

        // Codex place une image : la diapositive « texte » passe en « image en haut ».
        set_image(&ws, &project, &id, 1, "un bureau", "@generated/x.png").unwrap();
        let s = &read_design(&ws, &project, &id).unwrap().slides[1];
        assert_eq!((s.layout.as_str(), s.image.as_deref()), ("image-haut", Some("@generated/x.png")));
        let before = history::list(&ws, &project, &id).len();
        restore(&ws, &project, &id, history::list(&ws, &project, &id)[before - 2].n).unwrap();
        assert_eq!(read_design(&ws, &project, &id).unwrap().slides[1].layout, "texte");

        settings(&ws, &project, &id, Some("Carrousel · bilan"), Some("instagram"), Some("2026-12-20T12:00")).unwrap();
        let listed = drafts::list(&ws).unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert_eq!((listed.title.as_str(), listed.channel.as_str(), listed.local_time.as_deref()), ("Carrousel · bilan", "instagram", Some("12:00")));
        assert!(settings(&ws, &project, &id, None, Some("youtube"), None).is_err());
        let _ = fs::remove_dir_all(&tmp);
    }
}
