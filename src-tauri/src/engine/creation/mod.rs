//! « Créer un contenu » : la conversation de création d'un projet (contexte « <projet>/creer/contenu »),
//! où OpenClaudia aide à choisir quoi publier et sous quelle forme — vidéo, carrousel, image ou post
//! texte — d'après la stratégie de contenu (son mélange de formats par réseau) et la réserve d'idées.
//!
//! Le choix fait (une fiche de Claude, une idée de la réserve ou un format), le contenu est créé et la
//! conversation le suit : elle devient celle du contenu, dans son éditeur, et celle de création
//! repart de zéro pour le suivant.

pub mod convert;
pub mod guide;
pub mod story;

use anyhow::{bail, Result};
use serde::Serialize;

use super::workspace::Workspace;
use super::{atelier, carousel, chat, config, drafts, strategy};

/// Ce qu'on peut créer.
pub const KINDS: &[&str] = &["video", "carousel", "image", "story", "text"];
/// Réseaux où part un post texte, dans l'ordre de préférence.
pub const TEXT_NETWORKS: &[&str] = &["linkedin", "x", "threads", "bluesky", "facebook"];

const SUFFIX: &str = "/creer/contenu";

/// La conversation de création du projet.
pub fn context(project: &str) -> String {
    format!("{project}{SUFFIX}")
}

/// `<projet>/creer/contenu` → le projet.
pub fn split_context(context: &str) -> Option<&str> {
    context.strip_suffix(SUFFIX).filter(|p| carousel::valid_id(p))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Created {
    pub kind: String,
    pub id: String,
    /// La conversation du contenu (celle de création y est passée si `moved`).
    pub context: String,
    pub moved: bool,
}

/// Crée le contenu et lui passe la conversation de création.
/// `channel` : le réseau (carrousel, image, post texte ; une story va sur Instagram) ; `title` : le sujet en quelques mots ;
/// `idea` : l'idée de la réserve qu'il reprend (elle passe « retenue »).
pub fn create(ws: &Workspace, project: &str, kind: &str, channel: Option<&str>, title: Option<&str>, idea: Option<&str>) -> Result<Created> {
    if !config::load_studio(ws)?.games.iter().any(|g| g == project) {
        bail!("Projet inconnu : {project}");
    }
    let title = title.map(|t| t.split_whitespace().collect::<Vec<_>>().join(" ")).filter(|t| !t.is_empty());
    // Le format se voit déjà dans l'app : un titre « Carrousel · sujet » ne garde que le sujet.
    let named = |prefix: &str| title.as_deref().map(|t| t.strip_prefix(prefix).and_then(|r| r.trim_start().strip_prefix('·')).map_or(t, str::trim).to_string());
    let (id, context) = match kind {
        "video" => {
            let id = atelier::create(ws, project)?;
            let context = atelier::context(project, &id);
            (id, context)
        }
        "carousel" | "image" | "story" => {
            let id = carousel::create(ws, project, channel, kind)?;
            let prefix = match kind {
                "image" => "Image",
                "story" => "Story",
                _ => "Carrousel",
            };
            if let Some(t) = named(prefix) {
                carousel::settings(ws, project, &id, Some(&t), None, None)?;
            }
            let context = carousel::context(project, &id);
            (id, context)
        }
        "text" => {
            let id = text_post(ws, project, channel, named("Post").as_deref())?;
            let context = carousel::context(project, &id);
            (id, context)
        }
        _ => bail!("Format inconnu : {kind}"),
    };
    if let Some(idea) = idea.filter(|i| !i.is_empty()) {
        let _ = strategy::set_status(ws, project, "ideas", idea, "retenue");
    }
    let moved = chat::adopt(ws, &self::context(project), &context)?;
    Ok(Created { kind: kind.into(), id, context, moved })
}

/// Réseaux du projet où part un post texte (LinkedIn d'abord) ; LinkedIn s'il n'en a aucun.
pub fn text_networks(ws: &Workspace, project: &str) -> Vec<String> {
    let mine = match (config::load_studio(ws), config::load_game(ws, project)) {
        (Ok(s), Ok(g)) => config::auto_platforms(&s, &g),
        _ => Vec::new(),
    };
    let found: Vec<String> = TEXT_NETWORKS.iter().filter(|n| mine.iter().any(|m| m == *n)).map(|n| n.to_string()).collect();
    if found.is_empty() {
        vec!["linkedin".into()]
    } else {
        found
    }
}

/// Nouveau post texte vide, que Claude écrira ; renvoie l'id du brouillon.
fn text_post(ws: &Workspace, project: &str, channel: Option<&str>, title: Option<&str>) -> Result<String> {
    let nets = text_networks(ws, project);
    let channel = channel.filter(|c| TEXT_NETWORKS.contains(c)).map(String::from).unwrap_or_else(|| nets[0].clone());
    let id = drafts::free_id(ws, project, "post");
    let header = [("channel", channel.as_str()), ("format", "text"), ("title", title.unwrap_or("Nouveau post")), ("status", "draft")];
    drafts::create(ws, project, &id, &header, "")?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn contexts_are_told_apart() {
        assert_eq!(split_context(&context("qatlr")), Some("qatlr"));
        assert_eq!(split_context("qatlr/creer"), None);
        assert_eq!(split_context("../x/creer/contenu"), None);
        assert_eq!(carousel::split_context(&context("qatlr")), None);
        assert_eq!(atelier::split_context(&context("qatlr")), None);
        assert_eq!(chat::project_of(&context("qatlr")), "qatlr");
    }

    #[test]
    fn creates_each_kind_and_hands_the_conversation_over() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-creation-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["instagram".into(), "linkedin".into()];
        let project = super::super::editor::save(&ws, &form).unwrap();
        assert!(create(&ws, &project, "podcast", None, None, None).is_err());
        assert!(create(&ws, "inconnu", "text", None, None, None).is_err());

        // La conversation de création a choisi un post texte : elle passe au post, et repart de zéro.
        let here = context(&project);
        chat::check_context(&ws, &here).unwrap();
        let file = chat::store_file(&ws, &here);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, r#"{"sessionId":"s1","items":[{"kind":"text","author":"human","text":"Quoi publier ?","at":"2026-12-07T10:00:00Z"}]}"#).unwrap();
        let made = create(&ws, &project, "text", None, Some("Mon  sujet"), None).unwrap();
        assert!(made.moved && made.id.starts_with("post-"));
        let d = drafts::one(&ws, &project, &made.id).unwrap();
        assert_eq!((d.channel.as_str(), d.format.as_str(), d.title.as_str()), ("linkedin", "text", "Mon sujet"));
        assert_eq!(chat::load_store(&ws, &made.context).items.len(), 1);
        assert!(chat::load_store(&ws, &here).items.is_empty());
        chat::check_context(&ws, &made.context).unwrap();

        // Un post image : une diapositive en photo seule ; il ne part pas tout seul.
        let made = create(&ws, &project, "image", Some("instagram"), Some("Image · Le décor"), None).unwrap();
        assert!(!made.moved);
        let d = drafts::list(&ws).unwrap().into_iter().find(|x| x.id == made.id).unwrap();
        assert_eq!((d.format.as_str(), d.title.as_str(), d.auto), ("image", "Le décor", false));
        let design = carousel::read_design(&ws, &project, &made.id).unwrap();
        assert_eq!((design.slides.len(), design.slides[0].layout.as_str()), (1, "photo"));
        let shown = carousel::detail(&ws, &project, &made.id, "asset://localhost/").unwrap();
        assert_eq!(shown.format, "image");
        assert!(shown.problems.iter().any(|p| p.text.contains("image à choisir")), "{:?}", shown.problems);
        assert!(shown.slides[0].contains("cs free") && shown.slides[0].contains("wanted"), "la photo à choisir se voit dans l'Atelier");
        // Avec sa photo : l'image seule, sans voile ni texte.
        let medias = ws.game_dir(&project).join("medias");
        fs::create_dir_all(&medias).unwrap();
        fs::write(medias.join("x.png"), b"png").unwrap();
        let mut design = shown.design.clone();
        design.slides[0].elements.as_mut().unwrap()[0].src = Some("@medias/x.png".into());
        design.slides.push(design.slides[0].clone());
        carousel::save(&ws, &project, &made.id, &design, Some("Légende"), None).unwrap();
        let shown = carousel::detail(&ws, &project, &made.id, "asset://localhost/").unwrap();
        let photo = &shown.slides[0];
        assert!(photo.contains("x.png") && !photo.contains("veil") && !photo.contains("el-text") && !photo.contains("<footer"), "{photo}");
        assert!(shown.problems.iter().any(|p| p.text.contains("qu'une diapositive")));
        assert_eq!(drafts::one(&ws, &project, &made.id).unwrap().format, "image", "une retouche garde le format image");

        // Un carrousel et une vidéo.
        let made = create(&ws, &project, "carousel", None, None, None).unwrap();
        assert_eq!(drafts::one(&ws, &project, &made.id).unwrap().format, "carousel");
        let made = create(&ws, &project, "video", None, None, None).unwrap();
        assert!(atelier::exists(&ws, &project, &made.id));
        let _ = fs::remove_dir_all(&tmp);
    }
}
