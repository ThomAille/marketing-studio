//! « Faire une story » à partir d'un contenu : une nouvelle story Instagram, à part, qui reprend le
//! contenu sans appel à Claude. Une vidéo devient un écran vidéo (elle-même, 60 secondes au plus) ; un
//! carrousel donne ses trois premières diapositives et un écran « la suite sur le profil » ; une image
//! reste elle-même ; un post texte donne un écran avec son accroche (et son image s'il en a une).
//! La story part 30 minutes après son contenu quand son heure est fixée et encore à venir, sinon au
//! prochain créneau libre ; elle se retouche ensuite dans l'éditeur des stories, comme les autres (en-tête `from`).

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Duration, Utc};

use super::super::carousel::{self, layouts, model::SlideDesign, story, Design};
use super::super::workspace::Workspace;
use super::super::{config, drafts, locale, pipeline, state, textposts, time};

/// Les diapositives d'un carrousel reprises dans sa story, avant l'écran « la suite sur le profil ».
const CAROUSEL_SCREENS: usize = 3;
/// La story part un peu après son contenu, pour le pousser pendant sa première heure.
const AFTER_MINUTES: i64 = 30;

/// L'écran final d'un carrousel teasé en story : titre et texte, dans la langue du projet.
fn more_on_profile(lang: &str) -> (&'static str, &'static str) {
    match lang {
        "fr" => ("La suite sur le profil", "Le carrousel en entier vient de sortir 👆"),
        "es" => ("Sigue en el perfil", "El carrusel completo ya está publicado 👆"),
        _ => ("More on the profile", "The full carousel is out now 👆"),
    }
}

/// La première ligne d'un texte, sans mise en forme, coupée à un mot près.
fn hook(body: &str) -> String {
    let line = body.lines().map(|l| l.replace("**", "").replace('*', "").trim().to_string()).find(|l| !l.is_empty()).unwrap_or_default();
    if line.chars().count() <= 120 {
        return line;
    }
    let cut: String = line.chars().take(120).collect();
    format!("{}…", cut.rsplit_once(' ').map_or(cut.as_str(), |(a, _)| a).trim_end_matches([',', ';', ':']))
}

/// Un écran fait de textes, dans une mise en page de départ (devenue libre).
fn text_screen(layout: &str, title: &str, text: &str, image: Option<String>, handle: &str) -> SlideDesign {
    let fixed = SlideDesign { layout: layout.into(), title: title.into(), text: text.into(), image, ..Default::default() };
    let mut s = layouts::from_fixed(&fixed, handle);
    s.foot = Some(false);
    s
}

/// Une diapositive reprise dans une story : sans sticker (ni vidéo, propre aux stories).
fn screen(s: &SlideDesign) -> SlideDesign {
    SlideDesign { sticker: None, ..s.clone() }
}

struct Source {
    title: String,
    design: Design,
    at: Option<DateTime<Utc>>,
}

/// Une vidéo du projet (`<unité>/<post>`) : elle devient l'écran de la story.
fn from_video(ws: &Workspace, project: &str, key: &str) -> Result<Source> {
    let (unit, post_id) = key.split_once('/').ok_or_else(|| anyhow!("Vidéo inconnue : {key}"))?;
    if locale::split_unit(unit).0 != project {
        bail!("Cette vidéo n'est pas dans ce projet");
    }
    let ctx = pipeline::load_ctx(ws)?;
    let (_, post) = ctx.find(unit, post_id).ok_or_else(|| anyhow!("Vidéo introuvable dans le calendrier : {key}"))?;
    let at = state::load(ws)?.posts.get(key).and_then(|e| e.slot);
    Ok(Source { title: hook(&post.hook), design: Design { ratio: story::RATIO.into(), slides: vec![story::video_screen(key)], model: None }, at })
}

/// Un post (son brouillon) : texte, image ou carrousel.
fn from_post(ws: &Workspace, project: &str, id: &str, tz: chrono_tz::Tz) -> Result<Source> {
    let d = drafts::one(ws, project, id)?;
    if !d.post {
        bail!("Ce brouillon n'est pas un post pour un réseau");
    }
    let game = config::load_game(ws, project)?;
    let handle = carousel::render::look(ws, &game, "instagram").handle;
    let slides = match d.format.as_str() {
        "story" => bail!("C'est déjà une story"),
        "text" => vec![text_screen("couverture", &hook(&d.body), "", d.image.clone(), &handle)],
        "image" => carousel::load(ws, project, id)?.0.slides.iter().take(1).map(screen).collect(),
        "carousel" => {
            let all = carousel::load(ws, project, id)?.0.slides;
            let mut out: Vec<SlideDesign> = all.iter().take(CAROUSEL_SCREENS).map(screen).collect();
            if all.len() > CAROUSEL_SCREENS {
                let (title, text) = more_on_profile(&game.language);
                out.push(text_screen("fin", title, text, None, &handle));
            }
            out
        }
        other => bail!("Pas de story à partir d'un {other}"),
    };
    if slides.is_empty() {
        bail!("Ce post n'a pas encore d'image à reprendre");
    }
    // Seulement une heure fixée : une heure calculée bouge, et la story partirait avant son post.
    let at = drafts::field(ws, project, id, "slot").and_then(|s| textposts::parse_slot(tz, &s));
    // Un post encore sans titre (« Nouveau post »…) prend sa première ligne.
    let placeholder = d.title.trim().is_empty() || d.title.starts_with("Nouveau ") || d.title.starts_with("Nouvelle ");
    let title = if placeholder { hook(if d.format == "text" { &d.body } else { &d.caption }) } else { d.title.clone() };
    Ok(Source { title, design: Design { ratio: story::RATIO.into(), slides, model: None }, at })
}

/// Fait une story à partir d'un contenu (`video:<unité>/<post>` ou l'identifiant d'un post) ; renvoie son identifiant.
/// Claude la raconte ensuite si l'utilisateur l'a demandé (carousel/storytelling.rs), en partant de cette copie.
pub fn story_from(ws: &Workspace, project: &str, source: &str) -> Result<String> {
    let studio = config::load_studio(ws)?;
    if !studio.games.iter().any(|g| g == project) {
        bail!("Projet inconnu : {project}");
    }
    let tz = time::parse_tz(&studio.timezone)?;
    let src = match source.strip_prefix("video:") {
        Some(key) => from_video(ws, project, key)?,
        None => from_post(ws, project, source, tz)?,
    };
    let slot = src
        .at
        .map(|t| t + Duration::minutes(AFTER_MINUTES))
        .filter(|t| *t > Utc::now() + Duration::minutes(5))
        .map(|t| t.with_timezone(&tz).format("%Y-%m-%dT%H:%M").to_string());
    let mut extra = vec![("from", source)];
    if let Some(s) = &slot {
        extra.push(("slot", s.as_str()));
    }
    let title = if src.title.is_empty() { "Story".to_string() } else { format!("Story · {}", src.title) };
    carousel::draft_with(ws, project, "story", "instagram", "story", &title, &extra, &src.design)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn project(tag: &str) -> (Workspace, String, std::path::PathBuf) {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-story-from-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::super::editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into(), "carousel".into()];
        form.platforms = vec!["instagram".into(), "linkedin".into()];
        let p = super::super::super::editor::save(&ws, &form).unwrap();
        (ws, p, tmp)
    }

    fn slide(title: &str) -> SlideDesign {
        layouts::from_fixed(&SlideDesign { layout: "couverture".into(), title: title.into(), ..Default::default() }, "@essai")
    }

    fn texts(s: &SlideDesign) -> Vec<String> {
        s.elements.iter().flatten().filter(|e| e.kind == "text").map(|e| e.text.clone()).collect()
    }

    #[test]
    fn a_text_post_gives_one_screen_with_its_hook_after_its_slot() {
        let (ws, p, tmp) = project("text");
        let made = super::super::create(&ws, &p, "text", Some("linkedin"), None, None).unwrap();
        let at = (Utc::now() + Duration::days(1)).with_timezone(&chrono_tz::Europe::Paris);
        drafts::update(&ws, &p, &made.id, &[("slot", Some(at.format("%Y-%m-%dT%H:%M").to_string()))], Some("**Trois** leçons de 30 jours\n\nLe reste du texte.")).unwrap();
        let id = story_from(&ws, &p, &made.id).unwrap();
        let d = drafts::one(&ws, &p, &id).unwrap();
        assert_eq!((d.format.as_str(), d.channel.as_str()), ("story", "instagram"));
        assert_eq!(d.title, "Story · Trois leçons de 30 jours");
        assert_eq!(drafts::field(&ws, &p, &id, "from").as_deref(), Some(made.id.as_str()));
        let expected = (at + Duration::minutes(AFTER_MINUTES)).format("%Y-%m-%dT%H:%M").to_string();
        assert_eq!(drafts::field(&ws, &p, &id, "slot"), Some(expected), "la story suit son post de 30 minutes");
        let (design, _) = carousel::load(&ws, &p, &id).unwrap();
        assert_eq!((design.ratio.as_str(), design.slides.len()), ("9:16", 1));
        assert!(texts(&design.slides[0]).iter().any(|t| t == "Trois leçons de 30 jours"));
        assert_eq!(drafts::one(&ws, &p, &made.id).unwrap().format, "text", "le post d'origine ne change pas");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn a_carousel_gives_three_slides_and_a_last_screen() {
        let (ws, p, tmp) = project("carousel");
        let made = super::super::create(&ws, &p, "carousel", Some("instagram"), Some("Cinq erreurs"), None).unwrap();
        let design = Design { ratio: "4:5".into(), slides: (1..=5).map(|i| slide(&format!("Erreur {i}"))).collect(), model: None };
        carousel::save(&ws, &p, &made.id, &design, Some("Légende"), None).unwrap();
        let id = story_from(&ws, &p, &made.id).unwrap();
        let (story, _) = carousel::load(&ws, &p, &id).unwrap();
        assert_eq!(story.slides.len(), CAROUSEL_SCREENS + 1);
        assert!(texts(&story.slides[0]).contains(&"Erreur 1".to_string()));
        assert!(texts(&story.slides[3]).contains(&"La suite sur le profil".to_string()), "{:?}", texts(&story.slides[3]));
        assert_eq!(drafts::field(&ws, &p, &id, "slot"), None, "sans heure, la story prend le prochain créneau libre");
        assert!(story_from(&ws, &p, &id).is_err(), "pas de story à partir d'une story");
        let _ = fs::remove_dir_all(&tmp);
    }

    /// Racontée (méthode ANA), la story montre le post en partage : sa vraie couverture, et les consignes pour Claude.
    #[test]
    fn a_told_story_shows_the_post_it_shares() {
        use crate::engine::carousel::{guide, shared};
        let (ws, p, tmp) = project("partage");
        let made = super::super::create(&ws, &p, "carousel", Some("instagram"), Some("Cinq erreurs"), None).unwrap();
        let design = Design { ratio: "4:5".into(), slides: vec![slide("Cinq erreurs"), slide("La première")], model: None };
        carousel::save(&ws, &p, &made.id, &design, Some("Légende"), None).unwrap();
        let id = story_from(&ws, &p, &made.id).unwrap();

        let game = config::load_game(&ws, &p).unwrap();
        let cover = shared::cover(&ws, &game, &shared::picture(&made.id)).expect("la couverture se dessine");
        assert_eq!(image::image_dimensions(&cover).unwrap(), (1080, 1350));
        assert_eq!(shared::cover(&ws, &game, &shared::picture(&made.id)).as_ref(), Some(&cover), "gardée tant que le post ne change pas");
        carousel::save(&ws, &p, &made.id, &Design { slides: vec![slide("Six erreurs")], ..design }, None, None).unwrap();
        assert_ne!(shared::cover(&ws, &game, &shared::picture(&made.id)), Some(cover.clone()));
        assert!(!cover.exists(), "l'ancienne est partie");
        assert!(shared::cover(&ws, &game, "@post/absent").is_none() && shared::cover(&ws, &game, "@post/../x").is_none());

        let (mut told, _) = carousel::load(&ws, &p, &id).unwrap();
        told.slides[1].sticker = Some(story::Sticker { kind: "partage".into(), post: made.id.clone(), text: "Six erreurs".into(), ..Default::default() });
        carousel::save(&ws, &p, &id, &told, None, None).unwrap();
        let d = carousel::detail(&ws, &p, &id, "asset://localhost/").unwrap();
        assert!(d.slides[1].contains("b-sticker k-publication") && d.slides[1].contains("partages"), "{}", d.slides[1]);
        assert_eq!(d.from.as_deref(), Some(made.id.as_str()));
        assert_eq!(drafts::one(&ws, &p, &id).unwrap().stickers, ["Écran 2 : post partagé « Six erreurs » : ouvre-le dans Instagram, avion › Ajouter à ta story, puis cet écran en photo, derrière lui"]);

        let rules = guide::rules(&ws, &p, &id);
        assert!(rules.contains("ACCROCHE") && rules.contains(&format!("drafts/{}.slides.json", made.id)) && rules.contains(&format!("@post/{}", made.id)));
        let text = super::super::create(&ws, &p, "text", Some("linkedin"), None, None).unwrap();
        let copy = crate::engine::copywriting::RULE;
        assert!(!rules.contains(copy), "une story a sa méthode");
        assert!(guide::rules(&ws, &p, &made.id).contains(copy) && super::super::guide::text(&ws, &p, &text.id).contains(copy));
        assert!(shared::on_instagram(&ws, &p, &text.id).is_none(), "un post LinkedIn ne se partage pas sur Instagram");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn a_video_screen_shows_its_poster_and_exports_its_file() {
        let (ws, p, tmp) = project("video");
        fs::create_dir_all(ws.data().join("renders")).unwrap();
        fs::write(ws.data().join("renders/v.mp4"), b"mp4").unwrap();
        fs::write(ws.data().join("renders/v.png"), b"png").unwrap();
        let st = serde_json::json!({ "posts": { "jeu/enigme": { "slot": "2026-12-20T17:00:00Z",
            "render": { "video": "renders/v.mp4", "poster": "renders/v.png", "hash": "h", "at": "2026-12-15T10:00:00Z" } } } });
        fs::write(ws.data().join("state.json"), st.to_string()).unwrap();
        let s = story::video_screen("jeu/enigme");
        assert_eq!(s.video.as_deref(), Some("jeu/enigme"));
        let src = s.elements.iter().flatten().find_map(|e| e.src.clone()).unwrap();
        assert!(story::video_media(&ws, &src).is_some_and(|f| f.ends_with("v.png")), "l'affiche pour les aperçus");
        assert!(story::video_file(&ws, "jeu/enigme").is_some_and(|f| f.ends_with("v.mp4")));
        assert!(story::video_file(&ws, "jeu/absente").is_none());
        let design = Design { ratio: "9:16".into(), slides: vec![s], model: None };
        let id = carousel::draft_with(&ws, &p, "story", "instagram", "story", "Story · Énigme", &[], &design).unwrap();
        let d = carousel::detail(&ws, &p, &id, "asset://localhost/").unwrap();
        assert!(d.slides[0].contains(r#"<video class="story-video""#) && d.slides[0].contains("v.mp4"), "la vidéo joue dans l'aperçu");
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn hooks_are_cut_at_a_word() {
        assert_eq!(hook("\n  **Gras** et *fin*  \nsuite"), "Gras et fin");
        let long = "mot ".repeat(50);
        let h = hook(&long);
        assert!(h.ends_with('…') && h.chars().count() <= 121, "{h}");
    }
}
