//! Changer le format d'un post — post texte, image, carrousel, story — sans le refaire : le texte
//! devient la légende (et inversement), l'image d'un post texte devient la photo de sa diapositive (et
//! inversement), et la conversation avec Claude reste la même (contexte « <projet>/post/<id> »).
//! Passer en post texte met la maquette de côté ; ses versions restent dans l'historique du post.
//!
//! Un post texte peut aussi porter une image (en-tête `image`) : un visuel de la médiathèque, qui part
//! avec lui (LinkedIn la reçoit par son API ; ailleurs, l'utilisateur la joint en publiant).

use anyhow::{bail, Result};

use super::super::carousel::{self, story, Design};
use super::super::workspace::Workspace;
use super::super::{config, drafts};
use super::{text_networks, TEXT_NETWORKS};

/// Les formats entre lesquels un post passe (une vidéo est un autre objet : elle se crée à part).
pub const FORMATS: &[&str] = &["text", "image", "carousel", "story"];

/// Le titre d'un post encore sans sujet, par format : il suit le format.
const NEW_TITLES: &[(&str, &str)] = &[("text", "Nouveau post"), ("image", "Nouvelle image"), ("carousel", "Nouveau carrousel"), ("story", "Nouvelle story")];

fn label(format: &str) -> &'static str {
    match format {
        "text" => "post texte",
        "image" => "post image",
        "story" => "story",
        _ => "carrousel",
    }
}

/// Le réseau qu'un post garde, ou prend, dans son nouveau format.
fn channel_for(ws: &Workspace, project: &str, now: &str, to: &str) -> String {
    match to {
        "story" => "instagram".into(),
        "text" if TEXT_NETWORKS.contains(&now) => now.into(),
        "text" => text_networks(ws, project).swap_remove(0),
        _ if carousel::NETWORKS.contains(&now) => now.into(),
        _ => carousel::networks(ws, project).swap_remove(0),
    }
}

/// Fait passer le post `id` au format `to`. Un post validé repasse en brouillon : il se relit avant de partir.
pub fn change_format(ws: &Workspace, project: &str, id: &str, to: &str) -> Result<()> {
    if !FORMATS.contains(&to) {
        bail!("Format inconnu : {to}");
    }
    if !config::load_studio(ws)?.games.iter().any(|g| g == project) {
        bail!("Projet inconnu : {project}");
    }
    let d = drafts::one(ws, project, id)?;
    if !d.post || !FORMATS.contains(&d.format.as_str()) {
        bail!("Ce brouillon n'est pas un post pour un réseau");
    }
    if d.format == to {
        return Ok(());
    }
    if d.status == "done" {
        bail!("Ce post est déjà publié : son format ne change plus");
    }
    // Dans un autre format, il ne partage plus la maquette de ses autres réseaux : il quitte leur groupe.
    super::super::twins::unlink(ws, project, id)?;
    // La maquette d'avant (lue tant que l'en-tête dit encore son format) et la photo qui passe d'un format à l'autre.
    let before: Option<Design> = (d.format != "text").then(|| carousel::load(ws, project, id).ok().map(|(x, _)| x)).flatten();
    let photo = match d.format.as_str() {
        "text" => d.image.clone(),
        "image" => before.as_ref().and_then(|x| x.slides.first()).and_then(|s| match &s.elements {
            Some(list) => carousel::element::main_image(list).and_then(|e| e.src.clone()),
            None => s.image.clone(),
        }),
        _ => None,
    };
    let channel = channel_for(ws, project, &d.channel, to);
    let mut fields: Vec<(&str, Option<String>)> = vec![("format", Some(to.into())), ("channel", Some(channel.clone()))];
    if NEW_TITLES.iter().any(|(_, t)| *t == d.title) {
        fields.push(("title", NEW_TITLES.iter().find(|(f, _)| *f == to).map(|(_, t)| t.to_string())));
    }
    if d.status == "ready" {
        fields.extend([("status", Some("draft".into())), ("sending", None), ("error", None), ("note", None)]);
    }
    fields.push(("image", if to == "text" { photo.clone() } else { None }));

    if to == "text" {
        // La légende devient le texte (un ancien carrousel en texte gardait ses diapositives dans le corps).
        drafts::update(ws, project, id, &fields, Some(&d.caption))?;
        carousel::shelve(ws, project, id);
        return Ok(());
    }
    drafts::update_header(ws, project, id, &fields)?;
    let tall = to == "story" || channel == "tiktok";
    let design = match before {
        Some(mut x) => {
            if d.format == "story" {
                x.slides.iter_mut().for_each(|s| s.sticker = None);
            }
            if to == "story" {
                x.ratio = story::RATIO.into();
            } else if d.format == "story" && !tall {
                x.ratio = "4:5".into();
            }
            x
        }
        // Depuis un post texte : sa photo devient une diapositive en photo seule (un post image en a toujours une).
        None => Design {
            ratio: if tall { "9:16" } else { "4:5" }.into(),
            slides: if photo.is_some() || to == "image" { vec![carousel::photo_slide(photo)] } else { Vec::new() },
            model: None,
        },
    };
    carousel::save(ws, project, id, &design, None, Some(format!("devenu {}", label(to))))
}

/// L'image d'un post texte : un visuel de la médiathèque (son id, `@medias/…` ou `@generated/…`), ou `None` pour la retirer.
pub fn set_image(ws: &Workspace, project: &str, id: &str, image: Option<&str>) -> Result<()> {
    let d = drafts::one(ws, project, id)?;
    if d.format != "text" {
        bail!("L'image d'un {} se choisit sur sa diapositive", label(&d.format));
    }
    if d.status == "done" {
        bail!("Ce post est déjà publié");
    }
    let image = image.map(str::trim).filter(|i| !i.is_empty());
    if let Some(r) = image {
        let game = config::load_game(ws, project)?;
        if carousel::render::image_file(ws, &game, r).is_none() {
            bail!("Image introuvable dans la médiathèque : {r}");
        }
    }
    // La même image sur tous les réseaux du post ; elle n'est plus celle envoyée sur le téléphone.
    let fields = [("image", image.map(String::from)), ("phone", None), ("phone_error", None)];
    drafts::update_header(ws, project, id, &fields)?;
    super::super::twins::spread(ws, project, id, &fields)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn project(tag: &str) -> (Workspace, String, std::path::PathBuf) {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-convert-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::super::editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["instagram".into(), "linkedin".into()];
        let p = super::super::super::editor::save(&ws, &form).unwrap();
        let medias = ws.game_dir(&p).join("medias");
        fs::create_dir_all(&medias).unwrap();
        fs::write(medias.join("x.png"), b"png").unwrap();
        (ws, p, tmp)
    }

    fn text_post(ws: &Workspace, p: &str, body: &str) -> String {
        let made = super::super::create(ws, p, "text", None, None, None).unwrap();
        drafts::update(ws, p, &made.id, &[], Some(body)).unwrap();
        made.id
    }

    #[test]
    fn a_text_post_takes_an_image_from_the_media_library() {
        let (ws, p, tmp) = project("image");
        let id = text_post(&ws, &p, "Mon texte");
        assert!(set_image(&ws, &p, &id, Some("@medias/absent.png")).is_err(), "une image qui n'existe pas est refusée");
        set_image(&ws, &p, &id, Some("@medias/x.png")).unwrap();
        let d = drafts::list(&ws).unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert_eq!(d.image.as_deref(), Some("@medias/x.png"));
        assert!(d.image_src.as_deref().is_some_and(|s| s.ends_with("x.png")));
        assert_eq!(d.body, "Mon texte", "le texte ne bouge pas");
        set_image(&ws, &p, &id, None).unwrap();
        assert_eq!(drafts::one(&ws, &p, &id).unwrap().image, None);
        let image = super::super::create(&ws, &p, "image", None, None, None).unwrap();
        assert!(set_image(&ws, &p, &image.id, Some("@medias/x.png")).is_err(), "un post image a sa diapositive");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn a_post_changes_format_and_keeps_its_text_and_photo() {
        let (ws, p, tmp) = project("format");
        let id = text_post(&ws, &p, "Mon texte");
        set_image(&ws, &p, &id, Some("@medias/x.png")).unwrap();
        textposts_ready(&ws, &p, &id);
        assert!(change_format(&ws, &p, &id, "video").is_err());

        // Post texte avec photo → post image : la photo seule sur sa diapositive, le texte en légende, à relire.
        change_format(&ws, &p, &id, "image").unwrap();
        let d = drafts::one(&ws, &p, &id).unwrap();
        assert_eq!((d.format.as_str(), d.channel.as_str(), d.title.as_str(), d.status.as_str()), ("image", "linkedin", "Nouvelle image", "draft"));
        assert_eq!((d.caption.as_str(), d.image.as_deref()), ("Mon texte", None));
        let design = carousel::read_design(&ws, &p, &id).unwrap();
        assert_eq!((design.ratio.as_str(), design.slides.len(), design.slides[0].layout.as_str()), ("4:5", 1, "photo"));
        assert_eq!(design.slides[0].elements.as_ref().and_then(|l| l[0].src.as_deref()), Some("@medias/x.png"), "une diapositive libre");

        // … puis carrousel (la maquette reste), puis story (Instagram, 9:16).
        change_format(&ws, &p, &id, "carousel").unwrap();
        assert_eq!(carousel::read_design(&ws, &p, &id).unwrap().slides.len(), 1);
        change_format(&ws, &p, &id, "story").unwrap();
        let d = drafts::one(&ws, &p, &id).unwrap();
        assert_eq!((d.format.as_str(), d.channel.as_str()), ("story", "instagram"));
        assert_eq!(carousel::read_design(&ws, &p, &id).unwrap().ratio, "9:16");

        // Retour au post image, puis au post texte : la photo revient en image du post, la maquette part (ses versions restent).
        change_format(&ws, &p, &id, "image").unwrap();
        assert_eq!(carousel::read_design(&ws, &p, &id).unwrap().ratio, "4:5");
        change_format(&ws, &p, &id, "text").unwrap();
        let d = drafts::one(&ws, &p, &id).unwrap();
        assert_eq!((d.format.as_str(), d.channel.as_str(), d.body.as_str()), ("text", "linkedin", "Mon texte"), "Instagram ne prend pas de post texte");
        assert_eq!(d.image.as_deref(), Some("@medias/x.png"));
        assert!(!carousel::design_file(&ws, &p, &id).exists());
        assert_eq!(carousel::history::list(&ws, &p, &id).len(), 2, "la photo en 4:5 et en 9:16, une fois chacune");
        // Une retouche de carrousel partie avant ne lui redonne pas de diapositives.
        assert!(carousel::save(&ws, &p, &id, &Design::default(), None, None).is_err());
        assert_eq!(drafts::one(&ws, &p, &id).unwrap().format, "text");

        // Sans photo, un carrousel part vide (Claude le monte) ; un post publié ne change plus.
        let other = text_post(&ws, &p, "Autre");
        change_format(&ws, &p, &other, "carousel").unwrap();
        assert!(carousel::read_design(&ws, &p, &other).unwrap().slides.is_empty());
        change_format(&ws, &p, &other, "carousel").unwrap();
        drafts::update_header(&ws, &p, &other, &[("status", Some("done".into()))]).unwrap();
        assert!(change_format(&ws, &p, &other, "text").is_err());
        let _ = fs::remove_dir_all(&tmp);
    }

    fn textposts_ready(ws: &Workspace, p: &str, id: &str) {
        drafts::update_header(ws, p, id, &[("status", Some("ready".into())), ("slot", Some("2030-01-01T12:00".into())), ("note", Some("x".into()))]).unwrap();
    }
}
