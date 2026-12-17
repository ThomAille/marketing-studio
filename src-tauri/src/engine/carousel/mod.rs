//! Carrousels : un brouillon de post (drafts/<id>.md, `format: carousel`, la légende pour corps) et
//! sa maquette (drafts/<id>.slides.json, voir model.rs). Claude les monte dans la conversation du
//! carrousel (contexte « <projet>/post/<id> »), l'Atelier les retouche à la souris ; le rendu
//! (render.rs) sert à l'aperçu comme aux exports (export.rs).
//!
//! Tout projet peut en faire : c'est la stratégie de contenu qui dit quand un sujet devient un
//! carrousel plutôt qu'une vidéo ou un post texte. Un post image (`format: image`) est un carrousel
//! d'une seule diapositive ; une story Instagram (`format: story`), 1 à 7 écrans en 9:16 (story.rs).

pub mod anim;
pub mod backdrop;
mod detail;
pub mod element;
mod export;
mod fixed;
mod free;
pub mod guide;
pub mod history;
pub mod layouts;
mod lenient;
pub mod model;
pub mod raster;
pub mod render;
pub mod shapes;
pub mod shared;
pub mod story;
pub mod storytelling;
mod video;

pub use detail::{detail, make_free, previews, swatches, Detail, Swatch};
pub use export::{export, for_post, images, phone_images, post_image, story_images, video};
pub use model::{Design, Layout, Problem};

use anyhow::{anyhow, bail, Context, Result};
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
    // Les jumeaux reçoivent la maquette même quand ce fichier-ci était déjà à jour (Claude l'a écrit lui-même).
    put(ws, project, id, &d)?;
    super::twins::spread_design(ws, project, id, &draft.format, &d)?;
    let caption = caption.map(|c| c.trim().to_string()).unwrap_or_else(|| draft.caption.clone());
    let kind = if matches!(draft.format.as_str(), "image" | "story") { draft.format.as_str() } else { "carousel" };
    if caption != draft.body.trim() || draft.format != kind {
        drafts::update(ws, project, id, &[("format", Some(kind.into()))], Some(&caption))?;
    }
    Ok((d, caption))
}

/// Écrit la maquette (déjà normalisée) si elle change ; renvoie vrai si elle a changé. Les images envoyées
/// sur le téléphone (phone.rs) ne sont alors plus les bonnes : elles repartiront.
pub fn put(ws: &Workspace, project: &str, id: &str, design: &Design) -> Result<bool> {
    let path = design_file(ws, project, id);
    let text = serde_json::to_string_pretty(design)? + "\n";
    if fs::read_to_string(&path).ok().as_deref() == Some(text.as_str()) {
        return Ok(false);
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, &text)?;
    fs::rename(&tmp, &path)?;
    if drafts::field(ws, project, id, "phone").is_some() || drafts::field(ws, project, id, "phone_error").is_some() {
        drafts::update_header(ws, project, id, &[("phone", None), ("phone_error", None)])?;
    }
    Ok(true)
}

/// Retouche faite dans l'Atelier.
pub fn save(ws: &Workspace, project: &str, id: &str, design: &Design, caption: Option<&str>, label: Option<String>) -> Result<()> {
    check(ws, project, id)?;
    let (d, caption) = write(ws, project, id, design, caption)?;
    history::push(ws, project, id, "toi", label, &d, &caption)?;
    Ok(())
}

/// Revient à une version : rien ne s'ajoute à la liste tant qu'on n'y change rien.
pub fn restore(ws: &Workspace, project: &str, id: &str, n: u32) -> Result<()> {
    check(ws, project, id)?;
    let v = history::get(ws, project, id, n).ok_or_else(|| anyhow!("Version {n} introuvable"))?;
    // Ce qu'aucune version ne garde encore (une légende changée ailleurs, un fichier écrit hors de l'app) ne se perd pas.
    if let (Ok((now, _)), Ok(draft)) = (load(ws, project, id), drafts::one(ws, project, id)) {
        history::push(ws, project, id, "toi", Some(format!("avant la version {n}")), &now, &draft.caption)?;
    }
    let (d, caption) = write(ws, project, id, &v.design, Some(&v.caption))?;
    if d.ratio != v.design.ratio {
        // D'avant un changement de format : elle prend le cadre d'une story, et l'ancienne garde le sien.
        history::push(ws, project, id, "toi", Some(format!("version {n}, en story")), &d, &caption)?;
        return Ok(());
    }
    history::go(ws, project, id, n, &d, &caption)
}

/// L'image d'une diapositive arrive (Codex) : elle s'y place, avec la mise en page qu'il faut. Sur une diapositive
/// libre, elle va dans l'élément `element` (une image ou un décor), sinon dans l'image principale.
pub fn set_image(ws: &Workspace, project: &str, id: &str, index: usize, element: Option<&str>, prompt: &str, reference: &str) -> Result<()> {
    let (mut d, _) = load(ws, project, id)?;
    let gone = || anyhow!("La diapositive {} n'existe plus ; l'image est dans {reference}", index + 1);
    let s = d.slides.get_mut(index).ok_or_else(gone)?;
    if let Some(list) = s.elements.as_mut() {
        let at = match element {
            Some(el) => list.iter().position(|e| e.id == el),
            None => list.iter().position(|e| e.kind == "image" && e.role.as_deref() == Some("image")),
        };
        let e = match at {
            Some(i) => &mut list[i],
            None if element.is_some() => return Err(anyhow!("L'élément a disparu de la diapositive {} ; l'image est dans {reference}", index + 1)),
            None => {
                list.push(element::Element { kind: "image".into(), role: Some("image".into()), x: 10.0, y: 10.0, w: 80.0, h: Some(50.0), ..Default::default() });
                list.last_mut().ok_or_else(gone)?
            }
        };
        e.src = Some(reference.to_string());
        e.prompt = prompt.trim().to_string();
    } else {
        s.image = Some(reference.to_string());
        s.image_prompt = prompt.trim().to_string();
        if !model::layout(&s.layout).blocks.contains(&"image") {
            s.layout = "image-haut".into();
        }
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
    make(ws, project, channel, kind, None)
}

/// Un carrousel d'une diapositive pour composer une mise en page à la main (page Identité) : la mise en page
/// `from`, du projet ou de départ, en éléments avec ses textes d'exemple. Une fois la diapositive enregistrée
/// comme mise en page, le brouillon se supprime ou devient un post.
pub fn layout_draft(ws: &Workspace, project: &str, from: &str) -> Result<String> {
    let t = layouts::all(ws, project).into_iter().find(|t| t.id == from).ok_or_else(|| anyhow!("Mise en page introuvable : {from}"))?;
    make(ws, project, None, "carousel", Some(&t))
}

fn make(ws: &Workspace, project: &str, channel: Option<&str>, kind: &str, layout: Option<&layouts::Template>) -> Result<String> {
    let channel = channel_for(ws, project, channel, kind)?;
    let (base, title) = match kind {
        "image" => ("image", "Nouvelle image"),
        "story" => ("story", "Nouvelle story"),
        _ if layout.is_some() => ("mise-en-page", "Mise en page à composer"),
        _ => ("carrousel", "Nouveau carrousel"),
    };
    // Un post image part avec sa diapositive, en photo seule : il reste à choisir l'image (ou à changer de mise en page).
    let slides = match layout {
        Some(t) => {
            let handle = render::look(ws, &config::load_game(ws, project)?, &channel).handle;
            vec![layouts::apply(&model::SlideDesign { layout: t.id.clone(), ..Default::default() }, t, &handle).0]
        }
        None if kind == "image" => vec![photo_slide(None)],
        None => Vec::new(),
    };
    let design = Design { ratio: ratio_for(&channel, kind).into(), slides, model: None };
    draft_with(ws, project, kind, &channel, base, title, &[], &design)
}

/// Le réseau d'un nouveau contenu : celui demandé s'il est relié, sinon le premier du projet (une story : Instagram).
pub fn channel_for(ws: &Workspace, project: &str, channel: Option<&str>, kind: &str) -> Result<String> {
    if !KINDS.contains(&kind) {
        bail!("Sorte de maquette inconnue : {kind}");
    }
    if !config::load_studio(ws)?.games.iter().any(|g| g == project) {
        bail!("Projet inconnu : {project}");
    }
    let nets = networks(ws, project);
    Ok(match kind {
        "story" => "instagram".to_string(),
        _ => channel.filter(|c| NETWORKS.contains(c)).map(String::from).unwrap_or_else(|| nets[0].clone()),
    })
}

pub fn ratio_for(channel: &str, kind: &str) -> &'static str {
    if channel == "tiktok" || kind == "story" { "9:16" } else { "4:5" }
}

/// Écrit un nouveau brouillon (`<base>-AAAAMMJJ`) avec cette maquette ; `extra` s'ajoute à son en-tête.
#[allow(clippy::too_many_arguments)]
pub fn draft_with(ws: &Workspace, project: &str, kind: &str, channel: &str, base: &str, title: &str, extra: &[(&str, &str)], design: &Design) -> Result<String> {
    let id = drafts::free_id(ws, project, base);
    let mut header = vec![("channel", channel), ("format", kind), ("title", title), ("status", "draft")];
    header.extend_from_slice(extra);
    drafts::create(ws, project, &id, &header, "")?;
    let text = serde_json::to_string_pretty(design)? + "\n";
    fs::write(design_file(ws, project, &id), text)?;
    history::push(ws, project, &id, "toi", Some("création".into()), design, "")?;
    Ok(id)
}

/// Une diapositive libre « photo seule », avec cette image (un visuel de la médiathèque) s'il y en a une.
pub fn photo_slide(image: Option<String>) -> model::SlideDesign {
    let t = layouts::base_of("photo");
    let mut elements = t.elements.clone();
    if let Some(e) = elements.iter_mut().find(|e| e.role.as_deref() == Some("image")) {
        e.src = image;
    }
    model::SlideDesign { layout: t.id.clone(), foot: t.foot, elements: Some(elements), ..Default::default() }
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
        if super::twins::others(ws, project, id).iter().any(|t| t.channel == c) {
            bail!("Ce post part déjà sur {} : ouvre son brouillon", super::publish::label(c));
        }
        fields.push(("channel", Some(c.to_string())));
    }
    if let Some(s) = slot {
        let tz = super::time::parse_tz(&config::load_studio(ws)?.timezone)?;
        let t = if s.trim().is_empty() { None } else { Some(super::textposts::parse_slot(tz, s).ok_or_else(|| anyhow!("Heure invalide : {s}"))?) };
        fields.push(("slot", t.map(|t| t.with_timezone(&tz).format("%Y-%m-%dT%H:%M").to_string())));
    }
    drafts::update(ws, project, id, &fields, None)?;
    // Le titre et l'heure valent pour tous les réseaux du post.
    fields.retain(|(k, _)| *k != "channel");
    super::twins::spread(ws, project, id, &fields)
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
        Err(e) => Some(match history::shown(ws, project, id) {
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
    if let (true, Ok(to)) = (path.is_file(), drafts::trash_file(ws, &format!("{project}-{id}.slides.json"))) {
        let _ = fs::rename(&path, to);
    }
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
        set_image(&ws, &project, &id, 1, None, "un bureau", "@generated/x.png").unwrap();
        let s = &read_design(&ws, &project, &id).unwrap().slides[1];
        assert_eq!((s.layout.as_str(), s.image.as_deref()), ("image-haut", Some("@generated/x.png")));
        // Revenir à une version n'en ajoute pas : on s'y place.
        let seen = |id: &str| {
            let d = detail(&ws, &project, id, "asset://localhost/").unwrap();
            (d.versions.iter().map(|v| v.n).collect::<Vec<_>>(), d.current, d.design)
        };
        let (all, last, newest) = seen(&id);
        assert_eq!(last, all.last().copied());
        let back = all[all.len() - 2];
        restore(&ws, &project, &id, back).unwrap();
        let (now, at, older) = seen(&id);
        assert_eq!((&now, at, older.slides[1].layout.as_str()), (&all, Some(back), "texte"));
        // Ni repartir vers la plus récente, ni réenregistrer la même chose, ni annuler (⌘Z) ce retour.
        restore(&ws, &project, &id, all[all.len() - 1]).unwrap();
        save(&ws, &project, &id, &newest, None, None).unwrap();
        assert_eq!(seen(&id), (all.clone(), last, newest.clone()));
        save(&ws, &project, &id, &older, None, None).unwrap();
        assert_eq!(seen(&id), (all.clone(), Some(back), older.clone()));
        // Une retouche faite de là est une nouvelle version, à la fin ; les autres restent telles quelles.
        let mut design = older.clone();
        design.slides[0].title = "Une autre accroche".into();
        save(&ws, &project, &id, &design, None, None).unwrap();
        let (now, at, _) = seen(&id);
        assert_eq!((now.len(), at), (all.len() + 1, now.last().copied()));
        assert_eq!(history::get(&ws, &project, &id, all[all.len() - 1]).unwrap().design, newest);
        restore(&ws, &project, &id, back).unwrap();
        assert!(restore(&ws, &project, &id, 999).is_err());
        // Ce qu'aucune version ne garde encore est mis de côté avant de partir.
        drafts::update(&ws, &project, &id, &[], Some("Une légende écrite ailleurs")).unwrap();
        restore(&ws, &project, &id, all[0]).unwrap();
        assert!(history::list(&ws, &project, &id).iter().any(|v| history::get(&ws, &project, &id, v.n).unwrap().caption == "Une légende écrite ailleurs"));
        assert_eq!(seen(&id).1, Some(all[0]));
        restore(&ws, &project, &id, back).unwrap();

        settings(&ws, &project, &id, Some("Carrousel · bilan"), Some("instagram"), Some("2026-12-20T12:00")).unwrap();
        let listed = drafts::list(&ws).unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert_eq!((listed.title.as_str(), listed.channel.as_str(), listed.local_time.as_deref()), ("Carrousel · bilan", "instagram", Some("12:00")));
        assert!(settings(&ws, &project, &id, None, Some("youtube"), None).is_err());

        // Composer une mise en page à la main : une diapositive libre, avec les textes d'exemple de celle de départ.
        let id = layout_draft(&ws, &project, "citation").unwrap();
        assert!(id.starts_with("mise-en-page-"));
        let d = read_design(&ws, &project, &id).unwrap();
        assert_eq!((d.slides.len(), d.slides[0].layout.as_str()), (1, "citation"));
        assert!(d.slides[0].elements.as_ref().is_some_and(|l| !l.is_empty()));
        let listed = drafts::list(&ws).unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert_eq!(listed.title, "Mise en page à composer");
        assert!(layout_draft(&ws, &project, "inconnue").is_err());
        let _ = fs::remove_dir_all(&tmp);
    }
}
