//! Stories Instagram : un brouillon `format: story`, de 1 à 7 écrans en 9:16 montés dans l'éditeur
//! des carrousels. Instagram ne pose pas de sticker (sondage, question…) par son API : un écran qui
//! en prévoit un est publié à la main depuis le téléphone, et l'app dit lequel et quoi y mettre.
//! Une story sans sticker part toute seule à son heure (Instagram relié, projet actif).
//!
//! Le sticker n'est jamais dans l'image : l'Atelier le montre en pointillés, à sa place, pour que
//! le texte de l'écran lui laisse la place.

use serde::{Deserialize, Serialize};

use std::path::PathBuf;

use super::model::{BlockEdit, Design, Problem, SlideDesign};
use super::render::esc;
use crate::engine::state::{self, RenderInfo};
use crate::engine::workspace::Workspace;

pub const MAX_SCREENS: usize = 7;
pub const RATIO: &str = "9:16";
/// Une vidéo du projet dans un écran : son affiche (`@video/<unité>/<post>`) et son fichier (`@video.mp4/…`),
/// tels que `render::image_file` les trouve.
pub const POSTER: &str = "@video/";
pub const CLIP: &str = "@video.mp4/";
/// Instagram coupe une story vidéo à 60 secondes : l'écran ne garde que celles-là.
pub const VIDEO_MAX_SECS: u32 = 60;

fn render_of(ws: &Workspace, key: &str) -> Option<RenderInfo> {
    state::load(ws).ok()?.posts.get(key)?.render.clone()
}

/// L'affiche ou le fichier d'une vidéo montée du projet, désignés par `POSTER` ou `CLIP`.
pub fn video_media(ws: &Workspace, reference: &str) -> Option<PathBuf> {
    let (key, clip) = match reference.strip_prefix(CLIP) {
        Some(k) => (k, true),
        None => (reference.strip_prefix(POSTER)?, false),
    };
    let r = render_of(ws, key)?;
    let rel = if clip { r.video } else { r.cover.unwrap_or(r.poster) };
    ws.data().join(rel).canonicalize().ok().filter(|p| p.is_file())
}

/// Le fichier de la vidéo montée d'un post (`<unité>/<post>`), s'il existe.
pub fn video_file(ws: &Workspace, key: &str) -> Option<PathBuf> {
    video_media(ws, &format!("{CLIP}{key}"))
}

/// Un écran fait d'une vidéo du projet : son affiche plein cadre, la vidéo à l'export.
pub fn video_screen(key: &str) -> SlideDesign {
    let mut s = super::photo_slide(Some(format!("{POSTER}{key}")));
    s.video = Some(key.to_string());
    s.foot = Some(false);
    s
}

/// Dans l'Atelier, la vidéo d'un écran vidéo joue par-dessus son affiche (l'export la prend telle quelle).
pub fn video_tag(ctx: &super::render::Ctx, s: &SlideDesign) -> String {
    match (ctx.app, &s.video) {
        (true, Some(key)) => (ctx.image)(&format!("{CLIP}{key}"))
            .map(|f| format!(r#"<video class="story-video" src="{}" muted autoplay loop playsinline></video>"#, esc(&ctx.urls.of(&f))))
            .unwrap_or_default(),
        _ => String::new(),
    }
}

/// Les stickers qu'un écran peut prévoir : (id, nom).
pub const KINDS: &[(&str, &str)] = &[
    ("publication", "Post partagé"),
    ("sondage", "Sondage"),
    ("quiz", "Quiz"),
    ("question", "Question"),
    ("curseur", "Curseur emoji"),
    ("compte-a-rebours", "Compte à rebours"),
    ("lien", "Lien"),
    ("mention", "Mention"),
];

/// Un sticker à poser dans Instagram, sur un écran.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Sticker {
    /// Un des KINDS.
    pub kind: String,
    /// La question (sondage, quiz, question, curseur), le titre du compte à rebours ou du post partagé,
    /// le texte du lien, ou le @compte de la mention.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub text: String,
    /// Les réponses d'un sondage ou d'un quiz (2 à 4).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub options: Vec<String>,
    /// La bonne réponse d'un quiz (0 = la première).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answer: Option<usize>,
    /// L'adresse d'un lien.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub url: String,
    /// Le post partagé : un brouillon du projet, ou `video:<unité>/<post>` (shared.rs).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub post: String,
    /// L'emoji du curseur.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub emoji: String,
    /// La fin du compte à rebours (« 2026-12-24 18:00 », ou en mots).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub date: String,
}

/// Noms que Claude pourrait employer.
fn alias(kind: &str) -> Option<&'static str> {
    Some(match kind.trim().to_lowercase().as_str() {
        "publication" | "post" | "partage" | "share" | "post-partage" | "post partagé" => "publication",
        "sondage" | "poll" | "vote" => "sondage",
        "quiz" => "quiz",
        "question" | "questions" | "ask" | "boite-a-questions" | "boîte à questions" => "question",
        "curseur" | "slider" | "emoji" | "emoji-slider" | "curseur-emoji" => "curseur",
        "compte-a-rebours" | "compte à rebours" | "countdown" | "decompte" | "décompte" => "compte-a-rebours",
        "lien" | "link" | "url" => "lien",
        "mention" | "tag" => "mention",
        _ => return None,
    })
}

pub fn label(kind: &str) -> &'static str {
    KINDS.iter().find(|(k, _)| *k == kind).map(|(_, l)| *l).unwrap_or("Sticker")
}

/// Remet le sticker dans les clous ; un sticker d'une sorte inconnue est retiré.
pub fn normalize(sticker: &mut Option<Sticker>) {
    let Some(s) = sticker.as_mut() else { return };
    let Some(kind) = alias(&s.kind) else {
        *sticker = None;
        return;
    };
    s.kind = kind.into();
    for t in [&mut s.text, &mut s.url, &mut s.post, &mut s.emoji, &mut s.date] {
        *t = t.trim().to_string();
    }
    s.options = s.options.iter().map(|o| o.trim().to_string()).filter(|o| !o.is_empty()).take(4).collect();
    if !matches!(kind, "sondage" | "quiz") {
        s.options.clear();
    }
    s.answer = s.answer.filter(|a| kind == "quiz" && *a < s.options.len());
    if kind != "lien" {
        s.url.clear();
    }
    if kind != "publication" {
        s.post.clear();
    }
    if kind != "curseur" {
        s.emoji.clear();
    }
    if kind != "compte-a-rebours" {
        s.date.clear();
    }
}

/// Ce qu'il manque au sticker pour être posé tel quel.
fn missing(s: &Sticker) -> Option<&'static str> {
    match s.kind.as_str() {
        "publication" if s.post.is_empty() => Some("le post à partager"),
        "sondage" | "quiz" if s.text.is_empty() => Some("la question"),
        "sondage" | "quiz" if s.options.len() < 2 => Some("2 à 4 réponses"),
        "quiz" if s.answer.is_none() => Some("la bonne réponse"),
        "question" | "curseur" if s.text.is_empty() => Some("la question"),
        "compte-a-rebours" if s.text.is_empty() || s.date.is_empty() => Some("son titre et sa date"),
        "lien" if s.url.is_empty() => Some("l'adresse"),
        "mention" if s.text.is_empty() => Some("le @compte"),
        _ => None,
    }
}

/// Ce qu'une story a de plus à surveiller qu'un carrousel : 7 écrans au plus, des stickers complets.
pub fn problems(d: &Design) -> Vec<Problem> {
    let mut out = Vec::new();
    if d.slides.len() > MAX_SCREENS {
        out.push(Problem { slide: None, text: format!("{} écrans : une story en garde {MAX_SCREENS} au plus pour qu'on la regarde jusqu'au bout", d.slides.len()) });
    }
    for (i, s) in d.slides.iter().enumerate() {
        if let Some(what) = s.sticker.as_ref().and_then(missing) {
            out.push(Problem { slide: Some(i), text: format!("Écran {} : il manque au sticker {what}", i + 1) });
        }
    }
    out
}

pub fn has_sticker(d: &Design) -> bool {
    d.slides.iter().any(|s| s.sticker.is_some())
}

/// Le sticker en une ligne, pour celui qui le pose dans Instagram.
pub fn describe(s: &Sticker) -> String {
    let quote = |t: &str| if t.is_empty() { String::new() } else { format!(" « {t} »") };
    match s.kind.as_str() {
        "publication" => format!("post partagé{} : ouvre-le dans Instagram, avion › Ajouter à ta story, puis cet écran en photo, derrière lui", quote(&s.text)),
        "sondage" | "quiz" => {
            let options: Vec<String> = s
                .options
                .iter()
                .enumerate()
                .map(|(i, o)| if s.kind == "quiz" && s.answer == Some(i) { format!("{o} (bonne réponse)") } else { o.clone() })
                .collect();
            format!("{}{}{}", label(&s.kind).to_lowercase(), quote(&s.text), if options.is_empty() { String::new() } else { format!(" : {}", options.join(" / ")) })
        }
        "curseur" => format!("curseur {}{}", if s.emoji.is_empty() { "😍" } else { &s.emoji }, quote(&s.text)),
        "compte-a-rebours" => format!("compte à rebours{}{}", quote(&s.text), if s.date.is_empty() { String::new() } else { format!(" jusqu'au {}", s.date) }),
        "lien" => format!("lien {}{}", s.url, quote(&s.text)),
        "mention" => format!("mention {}", s.text),
        _ => format!("question{}", quote(&s.text)),
    }
}

/// Une ligne par écran à sticker : « Écran 2 : sondage « Qui ? » : Le cuisinier / Le bouffon ».
pub fn notes(d: &Design) -> Vec<String> {
    d.slides.iter().enumerate().filter_map(|(i, s)| s.sticker.as_ref().map(|k| format!("Écran {} : {}", i + 1, describe(k)))).collect()
}

/// Le sticker dans l'aperçu de l'Atelier (jamais dans l'image) : là où il sera posé ; un post partagé se voit.
pub fn html(ctx: &super::render::Ctx, s: &Sticker, edit: Option<&BlockEdit>) -> String {
    let place = match edit.filter(|e| e.placed()) {
        Some(e) => format!("left:{}%;top:{}%;{}", e.x.unwrap_or(0.0), e.y.unwrap_or(0.0), e.w.map(|w| format!("width:{w}%;")).unwrap_or_default()),
        None => String::new(),
    };
    let options: String = s
        .options
        .iter()
        .enumerate()
        .map(|(i, o)| format!(r#"<span class="opt{}">{}</span>"#, if s.kind == "quiz" && s.answer == Some(i) { " good" } else { "" }, esc(o)))
        .collect();
    let body = match s.kind.as_str() {
        "publication" => {
            let picture = (ctx.image)(&super::shared::picture(&s.post)).map(|f| format!(r#"<img src="{}" alt="">"#, esc(&ctx.urls.of(&f)))).unwrap_or_default();
            format!(r#"<span class="shared"><b>{}</b>{picture}</span>"#, esc(&ctx.look.handle))
        }
        "curseur" => format!(r#"<span class="slider"><i></i><b>{}</b></span>"#, esc(if s.emoji.is_empty() { "😍" } else { &s.emoji })),
        "compte-a-rebours" => format!(r#"<span class="opt">{}</span>"#, esc(if s.date.is_empty() { "date à choisir" } else { &s.date })),
        "lien" => format!(r#"<span class="opt">🔗 {}</span>"#, esc(if s.text.is_empty() { &s.url } else { &s.text })),
        "question" => r#"<span class="opt">Écris ta réponse…</span>"#.to_string(),
        _ => options,
    };
    let title = if s.kind == "lien" || s.text.is_empty() { String::new() } else { format!("<strong>{}</strong>", esc(&s.text)) };
    format!(
        r#"<div class="b b-sticker k-{kind}{placed}" data-b="sticker"{style}><em>{label} · à poser dans Instagram</em>{title}{body}</div>"#,
        kind = s.kind,
        placed = if place.is_empty() { "" } else { " placed" },
        style = if place.is_empty() { String::new() } else { format!(r#" style="{place}""#) },
        label = label(&s.kind),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::carousel::model::{self, SlideDesign};

    #[test]
    fn stickers_are_tamed_and_described() {
        let mut d: Design = serde_json::from_str(
            r#"{"ratio":"9:16","slides":[
              {"layout":"texte","title":"Qui ?","sticker":{"kind":"Poll","text":" Qui est le coupable ? ","options":["Le cuisinier"," ","Le bouffon","A","B","C"],"answer":1,"url":"x"}},
              {"layout":"texte","title":"Quiz","sticker":{"kind":"quiz","text":"Combien ?","options":["2","3"],"answer":5}},
              {"layout":"texte","title":"Lien","sticker":{"kind":"link","text":"Joue","url":"https://exemple.fr"}},
              {"layout":"texte","title":"Autre","sticker":{"kind":"musique"}}
            ]}"#,
        )
        .unwrap();
        model::normalize(&mut d);
        let poll = d.slides[0].sticker.as_ref().unwrap();
        assert_eq!((poll.kind.as_str(), poll.text.as_str(), poll.options.len(), poll.answer, poll.url.as_str()), ("sondage", "Qui est le coupable ?", 4, None, ""));
        assert_eq!(d.slides[1].sticker.as_ref().unwrap().answer, None, "réponse hors des choix retirée");
        assert!(d.slides[3].sticker.is_none(), "un sticker inconnu est retiré");
        assert!(has_sticker(&d));
        let notes = notes(&d);
        assert_eq!(notes[0], "Écran 1 : sondage « Qui est le coupable ? » : Le cuisinier / Le bouffon / A / B");
        assert_eq!(notes[2], "Écran 3 : lien https://exemple.fr « Joue »");
        let p = problems(&d);
        assert!(p.iter().any(|p| p.slide == Some(1) && p.text.contains("la bonne réponse")));
        assert!(!p.iter().any(|p| p.slide == Some(0)));
    }

    /// Une story créée (sur Instagram, en 9:16 même si Claude écrit autre chose), montrée sans compte ni numéro, avec
    /// son sticker en pointillés ; elle part seule sans sticker, et attend le téléphone avec.
    #[test]
    fn a_story_is_made_then_published_alone_or_by_hand() {
        use crate::engine::workspace::Workspace;
        use crate::engine::{carousel as c, config, connections, drafts, editor, postdue};
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-story-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("config/games")).unwrap();
        std::fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["instagram".into()];
        let project = editor::save(&ws, &form).unwrap();

        let id = c::create(&ws, &project, Some("linkedin"), "story").unwrap();
        assert!(id.starts_with("story-"));
        let d = c::detail(&ws, &project, &id, "asset://localhost/").unwrap();
        assert_eq!((d.channel.as_str(), d.format.as_str(), d.design.ratio.as_str()), ("instagram", "story", "9:16"));
        assert!(d.problems[0].text.contains("Pas encore d'écran"));
        assert!(c::settings(&ws, &project, &id, None, Some("linkedin"), None).is_err());

        std::fs::write(
            c::design_file(&ws, &project, &id),
            r#"{"ratio":"4:5","slides":[{"layout":"cover","title":"Qui a volé la couronne ?"},{"layout":"texte","title":"À toi","sticker":{"kind":"poll","text":"Qui ?","options":["Le bouffon","La reine"]}}]}"#,
        )
        .unwrap();
        assert_eq!(c::after_turn(&ws, &c::context(&project, &id)), None);
        let d = c::detail(&ws, &project, &id, "asset://localhost/").unwrap();
        assert_eq!(d.design.ratio, "9:16");
        assert!(d.slides[1].contains("<strong>Qui ?</strong>") && d.slides[1].contains("Le bouffon"));
        assert!(d.slides[1].contains("b-sticker k-sondage") && d.slides[1].contains("safe top") && d.slides[0].contains(" story"));
        assert!(!d.slides[0].contains(r#"class="foot""#), "ni compte ni numéro sur une story");
        assert!(d.problems.is_empty(), "{:?}", d.problems);
        assert_eq!(drafts::one(&ws, &project, &id).unwrap().format, "story", "une retouche garde le format story");

        config::save_secret(&ws, "INSTAGRAM_APP_ID", "1234567890123456").unwrap();
        config::save_secret(&ws, "INSTAGRAM_APP_SECRET", "abc").unwrap();
        let game = config::load_game(&ws, &project).unwrap();
        let conn = connections::Connection { name: "T".into(), id: Some("1".into()), handle: None, at: chrono::Utc::now(), expires: None, scopes: vec![] };
        connections::save(&ws, "instagram", &postdue::account_of(&ws, &game), "jeton-factice", conn).unwrap();
        let listed = || drafts::list(&ws).unwrap().into_iter().find(|x| x.id == id).unwrap();
        let x = listed();
        assert_eq!(x.stickers, ["Écran 2 : sondage « Qui ? » : Le bouffon / La reine"]);
        assert!(!x.auto, "un sticker se pose depuis le téléphone");
        let mut design = d.design.clone();
        design.slides[1].sticker = None;
        c::save(&ws, &project, &id, &design, None, None).unwrap();
        let x = listed();
        assert!(x.auto && x.stickers.is_empty());
        assert!(!postdue::sends_itself(&ws, &game, "instagram", "carousel"), "un carrousel Instagram ne part pas encore seul");
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn a_story_keeps_seven_screens() {
        let d = Design { ratio: RATIO.into(), slides: vec![SlideDesign { layout: "texte".into(), title: "x".into(), ..Default::default() }; 8], model: None };
        assert!(problems(&d)[0].text.contains("7 au plus"));
        assert!(!has_sticker(&d) && notes(&d).is_empty());
    }
}
