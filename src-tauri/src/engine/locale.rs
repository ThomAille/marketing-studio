//! Projets multilingues. `game.json` garde la langue principale (`language`) ; `locales.<lang>`
//! surcharge ce qui change dans une autre langue (nom, comptes, réseaux, créneaux, liens, phrases
//! d'appel, écran de fin, hashtags, règles, visuels). Un `file` d'image peut contenir `{lang}`.
//! Les posts sont écrits une fois, dans la langue principale ; chacun porte `translations.<lang>`.
//!
//! Une langue d'un projet est une « unité » : la langue principale garde l'identifiant du jeu
//! (clés d'état `jeu/post`), les autres s'appellent `jeu@lang` (clés `jeu@lang/post`).

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;

use super::config::{Game, Post};
use super::validate::validate_game;

/// Code de langue accepté : « de », « pt », « pt-BR », « zh-Hans »… (le même que dans les noms
/// de fichiers des captures, `…-{lang}.png`). Aucune liste figée : Claude écrit toutes les langues.
pub fn valid_code(code: &str) -> bool {
    let (base, region) = match code.split_once('-') {
        Some((b, r)) => (b, Some(r)),
        None => (code, None),
    };
    // Région en majuscules (pt-BR), en chiffres (es-419) ou écriture (zh-Hans) : « fin-de »
    // (didacticiel-fin-de.png) n'est pas une langue.
    let region_ok = |r: &str| {
        (r.len() == 2 && r.chars().all(|c| c.is_ascii_uppercase()))
            || (r.len() == 3 && r.chars().all(|c| c.is_ascii_digit()))
            || (r.len() == 4 && r.chars().next().is_some_and(|c| c.is_ascii_uppercase()) && r.chars().skip(1).all(|c| c.is_ascii_lowercase()))
    };
    (2..=3).contains(&base.len()) && base.chars().all(|c| c.is_ascii_lowercase()) && region.is_none_or(region_ok)
}

/// Champs de game.json qu'une langue peut surcharger.
pub const OVERRIDABLE: &[&str] =
    &["name", "active", "uploadPostProfile", "platforms", "slots", "sites", "socials", "ctaLines", "endCard", "hashtags", "rules", "images", "voice"];

/// Champs d'une image qu'une langue peut changer.
const IMAGE_FIELDS: &[&str] = &["file", "description", "zones", "spoilers", "kind", "usable"];

/// Identifiant d'unité : `jeu` pour la langue principale, `jeu@lang` pour les autres.
pub fn unit_id(game_id: &str, locale: Option<&str>) -> String {
    match locale {
        None => game_id.to_string(),
        Some(lang) => format!("{game_id}@{lang}"),
    }
}

/// `jeu@lang` → (`jeu`, Some(`lang`)).
pub fn split_unit(unit: &str) -> (&str, Option<&str>) {
    match unit.split_once('@') {
        Some((g, l)) => (g, Some(l)),
        None => (unit, None),
    }
}

/// L'unité appartient-elle à ce jeu ?
pub fn belongs(unit: &str, game_id: &str) -> bool {
    split_unit(unit).0 == game_id
}

/// Nom de la langue, pour les journaux et les consignes à Claude (l'interface a les siens).
pub fn language_name(lang: &str) -> &str {
    match lang {
        "fr" => "français",
        "en" => "anglais",
        "es" => "espagnol",
        "de" => "allemand",
        "it" => "italien",
        "pt" => "portugais",
        "pt-BR" => "portugais du Brésil",
        "nl" => "néerlandais",
        "pl" => "polonais",
        "sv" => "suédois",
        "da" => "danois",
        "fi" => "finnois",
        "cs" => "tchèque",
        "sk" => "slovaque",
        "hu" => "hongrois",
        "ro" => "roumain",
        "bg" => "bulgare",
        "el" => "grec",
        "hr" => "croate",
        "sl" => "slovène",
        "et" => "estonien",
        "lv" => "letton",
        "lt" => "lituanien",
        "ga" => "irlandais",
        "mt" => "maltais",
        "no" | "nb" => "norvégien",
        "ru" => "russe",
        "uk" => "ukrainien",
        "tr" => "turc",
        "ja" => "japonais",
        "ko" => "coréen",
        "zh" | "zh-Hans" => "chinois simplifié",
        "zh-Hant" => "chinois traditionnel",
        "ar" => "arabe",
        other => other,
    }
}

/// Consigne de langue donnée à Claude (écriture et transcréation).
pub fn language_rule(lang: &str) -> String {
    match lang {
        "fr" => "français, avec la typographie française (espaces avant ? ! : ;, guillemets « »)".to_string(),
        "en" => "anglais (English), naturel et idiomatique".to_string(),
        "es" => "espagnol (español) neutre, compris en Espagne comme en Amérique latine, tutoiement, avec la ponctuation \
                 espagnole (¿ ? et ¡ !)"
            .to_string(),
        other => format!(
            "{} (code {other}), naturel et idiomatique comme l'écrirait un créateur natif, avec la ponctuation et la \
             typographie de cette langue, et le tutoiement si la langue en a un",
            language_name(other)
        ),
    }
}

fn substitute_lang(images: &mut Value, lang: &str) {
    if let Some(map) = images.as_object_mut() {
        for def in map.values_mut() {
            if let Some(file) = def.get("file").and_then(Value::as_str).map(|f| f.replace("{lang}", lang)) {
                def["file"] = Value::String(file);
            }
        }
    }
}

/// game.json tel que le voit une langue : la racine, surchargée par `locales.<lang>` (images
/// fusionnées une par une), `{lang}` remplacé dans les fichiers. `None` : la langue principale.
pub fn merge(raw: &Value, locale: Option<&str>) -> Result<Value> {
    let mut out = raw.clone();
    let main = raw["language"].as_str().unwrap_or("fr").to_string();
    let lang = match locale {
        None => main.clone(),
        Some(l) => {
            let Some(over) = raw.pointer(&format!("/locales/{l}")).and_then(Value::as_object) else {
                bail!("langue « {l} » absente de locales");
            };
            // La voix off ne passe pas d'une langue à l'autre : chaque langue choisit la sienne.
            if let Some(o) = out.as_object_mut() {
                o.remove("voice");
            }
            for (k, v) in over {
                if k == "images" {
                    merge_images(&mut out, v);
                } else if OVERRIDABLE.contains(&k.as_str()) {
                    out[k] = v.clone();
                }
            }
            out["language"] = Value::String(l.to_string());
            l.to_string()
        }
    };
    if let Some(images) = out.get_mut("images") {
        substitute_lang(images, &lang);
    }
    Ok(out)
}

fn merge_images(out: &mut Value, over: &Value) {
    let Some(over) = over.as_object() else { return };
    if !out["images"].is_object() {
        out["images"] = Value::Object(Map::new());
    }
    let images = out["images"].as_object_mut().expect("objet créé juste avant");
    for (id, def) in over {
        match (images.get_mut(id).and_then(Value::as_object_mut), def.as_object()) {
            (Some(base), Some(patch)) => {
                for (k, v) in patch {
                    if IMAGE_FIELDS.contains(&k.as_str()) {
                        base.insert(k.clone(), v.clone());
                    }
                }
            }
            _ => {
                images.insert(id.clone(), def.clone());
            }
        }
    }
}

/// Erreurs de déclaration des langues d'un jeu.
pub fn check_codes(game: &Game) -> Vec<String> {
    let mut errors = Vec::new();
    for lang in game.locales.keys() {
        if !valid_code(lang) {
            errors.push(format!("{} : code de langue « {lang} » invalide (par exemple de, pt ou pt-BR)", game.id));
        } else if *lang == game.main_language {
            errors.push(format!("{} : « {lang} » est déjà la langue principale", game.id));
        }
    }
    errors
}

/// Traduction d'un post dans une langue, écrite par Claude (transcréation) ou à la main.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Translation {
    pub hook: String,
    /// Texte de chaque scène, dans l'ordre des scènes (null pour la première).
    #[serde(default)]
    pub texts: Vec<Option<String>>,
    /// Les blocs de texte de chaque scène (Scene::blocks), dans l'ordre ; vide quand le post n'en a pas.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub blocks: Vec<Vec<String>>,
    pub caption: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub question: Option<String>,
    #[serde(default)]
    pub hashtags: Vec<String>,
    pub youtube_title: String,
    /// Empreinte du texte source au moment de la traduction : s'il change, la traduction est à refaire.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
}

/// Les blocs de texte de chaque scène à traduire ; vide quand le post n'en a aucun.
pub fn block_texts(post: &Post) -> Vec<Vec<String>> {
    let all: Vec<Vec<String>> = post.scenes.iter().map(|s| s.blocks.iter().filter(|b| translatable(b)).map(|b| b.text.clone()).collect()).collect();
    if all.iter().all(Vec::is_empty) { Vec::new() } else { all }
}

/// Un bloc dont le texte est le sien (le compte du projet ne se traduit pas).
fn translatable(b: &super::carousel::element::Element) -> bool {
    b.kind == "text" && b.role.as_deref() != Some("handle") && !b.text.trim().is_empty()
}

/// Empreinte des textes d'un post (accroche, scènes et leurs blocs, légende, question, titre).
pub fn fingerprint(post: &Post) -> String {
    let texts: Vec<&str> = post.scenes.iter().map(|s| s.text.as_deref().unwrap_or("")).collect();
    let source = format!("{}\n{}\n{}\n{}\n{}", post.hook, texts.join("\u{1f}"), post.caption, post.question.as_deref().unwrap_or(""), post.youtube_title);
    // Un post sans bloc garde son empreinte d'avant : sa traduction n'est pas à refaire.
    let blocks = block_texts(post);
    let source = if blocks.is_empty() { source } else { format!("{source}\n{}", blocks.iter().map(|l| l.join("\u{1f}")).collect::<Vec<_>>().join("\u{1e}")) };
    super::oauth::sha256_hex(&source)[..16].to_string()
}

/// Ce qu'on peut faire d'un post dans une langue.
// Valeur de passage, jamais stockée en nombre : la taille de `Ready` ne coûte rien.
#[allow(clippy::large_enum_variant)]
#[derive(Debug, Clone, PartialEq)]
pub enum Localized {
    /// Pas de traduction.
    Missing,
    /// Le texte source a changé depuis la traduction.
    Stale,
    /// Traduction mal formée (nombre de scènes).
    Invalid(String),
    Ready(Post),
}

/// Applique la traduction `lang` au post : même identifiant, mêmes scènes, `after` et `days`.
pub fn localize_post(post: &Post, lang: &str) -> Localized {
    let Some(t) = post.translations.get(lang) else {
        return Localized::Missing;
    };
    if t.from.as_ref().is_some_and(|f| *f != fingerprint(post)) {
        return Localized::Stale;
    }
    if t.texts.len() != post.scenes.len() {
        return Localized::Invalid(format!("{} textes de scène pour {} scènes", t.texts.len(), post.scenes.len()));
    }
    let wanted: Vec<usize> = block_texts(post).iter().map(Vec::len).collect();
    if t.blocks.iter().map(Vec::len).ne(wanted) {
        return Localized::Invalid("les blocs de texte traduits ne correspondent pas à ceux des scènes".into());
    }
    let mut out = post.clone();
    out.translations.clear();
    out.hook = t.hook.clone();
    out.caption = t.caption.clone();
    out.question = t.question.clone();
    out.hashtags = t.hashtags.clone();
    out.youtube_title = t.youtube_title.clone();
    for (scene, text) in out.scenes.iter_mut().zip(&t.texts) {
        scene.text = text.clone().filter(|s| !s.trim().is_empty());
        // La phrase de la voix off est écrite dans la langue principale : la traduction lit son texte.
        scene.say = None;
    }
    for (scene, texts) in out.scenes.iter_mut().zip(&t.blocks) {
        for (block, text) in scene.blocks.iter_mut().filter(|b| translatable(b)).zip(texts) {
            block.text = text.clone();
        }
    }
    Localized::Ready(out)
}

/// Un post vu dans l'état des traductions.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PostRef {
    pub id: String,
    pub hook: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

/// Où en sont les traductions d'une langue.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    /// Posts publiables dans cette langue.
    pub ready: usize,
    pub missing: Vec<PostRef>,
    pub stale: Vec<PostRef>,
    /// Traduction refusée (limites, captures…).
    pub invalid: Vec<PostRef>,
    /// Traduction bonne, mais l'énigme attend sa solution (ou l'inverse).
    pub waiting: Vec<PostRef>,
}

impl Coverage {
    /// Posts que Claude doit (re)traduire, dans l'ordre de la réserve.
    pub fn to_translate(&self) -> Vec<String> {
        self.missing.iter().chain(&self.stale).chain(&self.invalid).map(|p| p.id.clone()).collect()
    }
}

fn post_ref(post: &Post, reason: Option<String>) -> PostRef {
    PostRef { id: post.id.clone(), hook: post.hook.replace('*', ""), reason }
}

/// Posts publiables d'une langue (`unit` : le jeu vu dans cette langue), l'état des traductions
/// et les erreurs de configuration de la langue. `posts` : la réserve, dans la langue principale.
pub fn unit_posts(unit: &Game, posts: &[Post]) -> (Vec<Post>, Coverage, Vec<String>) {
    let lang = unit.language.as_str();
    let mut coverage = Coverage::default();
    let mut candidates = Vec::new();
    for post in posts {
        match localize_post(post, lang) {
            Localized::Missing => coverage.missing.push(post_ref(post, None)),
            Localized::Stale => coverage.stale.push(post_ref(post, Some("texte d'origine modifié depuis".into()))),
            Localized::Invalid(e) => coverage.invalid.push(post_ref(post, Some(e))),
            Localized::Ready(p) => candidates.push(p),
        }
    }
    let (errors, mut valid) = validate_game(unit, &candidates);
    let (config_errors, post_errors): (Vec<String>, Vec<String>) =
        errors.into_iter().partition(|e| !candidates.iter().any(|p| e.contains(&format!("· {} :", p.id))));
    // Une énigme ne part pas sans sa solution, ni une solution sans son énigme.
    loop {
        let before = valid.len();
        for p in posts {
            let Some(dep) = &p.after else { continue };
            if !valid.contains(&p.id) || !valid.contains(dep) {
                valid.remove(&p.id);
                valid.remove(dep);
            }
        }
        if valid.len() == before {
            break;
        }
    }
    let by_id = |id: &str| posts.iter().find(|p| p.id == id);
    for p in &candidates {
        if valid.contains(&p.id) {
            continue;
        }
        let own: Vec<&String> = post_errors.iter().filter(|e| e.contains(&format!("· {} :", p.id))).collect();
        let source = by_id(&p.id).unwrap_or(p);
        if !own.is_empty() {
            let reason = own.iter().map(|e| e.split_once(" : ").map_or(e.as_str(), |(_, r)| r)).collect::<Vec<_>>().join(" ; ");
            coverage.invalid.push(post_ref(source, Some(reason)));
        } else {
            let reason = if p.after.is_some() { "son énigme n'est pas encore traduite" } else { "sa solution n'est pas encore traduite" };
            coverage.waiting.push(post_ref(source, Some(reason.into())));
        }
    }
    let ready: Vec<Post> = candidates.into_iter().filter(|p| valid.contains(&p.id)).collect();
    coverage.ready = ready.len();
    let mut seen = HashSet::new();
    let config_errors = config_errors.into_iter().filter(|e| seen.insert(e.clone())).collect();
    (ready, coverage, config_errors)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::{ImageDef, Scene, Zone};
    use crate::engine::plan::tests::{game, post};
    use serde_json::json;
    use std::collections::BTreeMap;

    #[test]
    fn locale_overrides_fields_and_merges_images() {
        let raw = json!({
            "language": "fr", "name": "Qui ?", "active": true, "pitch": "p",
            "images": {
                "jeu": { "file": "captures/jeu-{lang}.png", "description": "Partie", "zones": { "a": {} } },
                "icone": { "file": "icon.png", "description": "Icône" }
            },
            "locales": { "en": {
                "name": "Who?", "active": false, "pitch": "ignoré",
                "images": { "jeu": { "description": "Game" }, "icone": { "usable": false } }
            }}
        });
        let fr = merge(&raw, None).unwrap();
        assert_eq!(fr["images"]["jeu"]["file"], "captures/jeu-fr.png");
        assert_eq!(fr["name"], "Qui ?");
        let en = merge(&raw, Some("en")).unwrap();
        assert_eq!(en["language"], "en");
        assert_eq!(en["name"], "Who?");
        assert_eq!(en["active"], false);
        assert_eq!(en["pitch"], "p", "pitch ne se surcharge pas");
        assert_eq!(en["images"]["jeu"]["file"], "captures/jeu-en.png");
        assert_eq!(en["images"]["jeu"]["description"], "Game");
        assert!(en["images"]["jeu"]["zones"]["a"].is_object());
        assert_eq!(en["images"]["icone"]["usable"], false);
        assert!(merge(&raw, Some("es")).is_err());
        assert_eq!(unit_id("jeu", Some("en")), "jeu@en");
        assert_eq!(split_unit("jeu@en"), ("jeu", Some("en")));
        assert!(belongs("jeu@en", "jeu") && belongs("jeu", "jeu") && !belongs("jeu2", "jeu"));
        for ok in ["de", "pt-BR", "zh-Hans", "es-419", "fil"] {
            assert!(valid_code(ok), "{ok}");
        }
        for ko in ["", "D", "deu-", "fr_FR", "de-", "a", "../x", "fin-de", "pt-br"] {
            assert!(!valid_code(ko), "{ko}");
        }
        assert!(language_rule("de").contains("allemand (code de)"));
    }

    fn translated(mut p: Post, lang: &str, texts: Vec<Option<&str>>) -> Post {
        let t = Translation {
            hook: format!("{} ({lang})", p.hook),
            texts: texts.into_iter().map(|t| t.map(String::from)).collect(),
            blocks: vec![],
            caption: "Caption".into(),
            question: None,
            hashtags: vec![],
            youtube_title: "Title".into(),
            from: Some(fingerprint(&p)),
            created_at: None,
        };
        p.translations.insert(lang.into(), t);
        p
    }

    fn unit() -> Game {
        let mut g = game();
        g.language = "en".into();
        g.locale = Some("en".into());
        let mut zones = BTreeMap::new();
        zones.insert("z".to_string(), Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None });
        g.images.insert(
            "jeu".into(),
            ImageDef { file: "a.png".into(), description: String::new(), zones, spoilers: vec![], kind: None, usable: None, video: None },
        );
        for id in ["icone", "fond"] {
            g.images.insert(
                id.into(),
                ImageDef { file: "i.png".into(), description: String::new(), zones: BTreeMap::new(), spoilers: vec![], kind: None, usable: None, video: None },
            );
        }
        g
    }

    fn two_scenes(id: &str) -> Post {
        let mut p = post(id);
        p.scenes.push(Scene { image: "jeu".into(), zone: None, text: Some("Texte".into()), position: None, seconds: None, reveal: None, ..Default::default() });
        p
    }

    #[test]
    fn text_blocks_are_translated_in_their_order() {
        let bare = two_scenes("a");
        let mut p = bare.clone();
        p.scenes[1].blocks = serde_json::from_str(
            r#"[{"type":"text","text":"Un"},{"type":"text","role":"handle","text":"@moi"},{"type":"text","text":"Deux"}]"#,
        )
        .unwrap();
        assert!(block_texts(&bare).is_empty());
        assert_eq!(block_texts(&p), vec![vec![], vec!["Un".to_string(), "Deux".to_string()]]);
        assert_ne!(fingerprint(&p), fingerprint(&bare), "un bloc ajouté rend la traduction à refaire");
        let mut p = translated(p, "en", vec![None, Some("Text")]);
        assert!(matches!(localize_post(&p, "en"), Localized::Invalid(_)), "les blocs manquent");
        p.translations.get_mut("en").unwrap().blocks = vec![vec![], vec!["One".into(), "Two".into()]];
        let Localized::Ready(en) = localize_post(&p, "en") else { panic!("traduction attendue") };
        assert_eq!(en.scenes[1].blocks.iter().map(|b| b.text.as_str()).collect::<Vec<_>>(), ["One", "@moi", "Two"]);
    }

    #[test]
    fn translation_applies_goes_stale_and_checks_scene_count() {
        let p = translated(two_scenes("a"), "en", vec![None, Some("Text")]);
        let Localized::Ready(en) = localize_post(&p, "en") else { panic!("traduction attendue") };
        assert_eq!(en.hook, "Accroche (en)");
        assert_eq!(en.scenes[1].text.as_deref(), Some("Text"));
        assert!(en.translations.is_empty());
        assert_eq!(localize_post(&p, "es"), Localized::Missing);
        let mut edited = p.clone();
        edited.caption = "Nouvelle légende".into();
        assert_eq!(localize_post(&edited, "en"), Localized::Stale);
        let short = translated(two_scenes("b"), "en", vec![None]);
        assert!(matches!(localize_post(&short, "en"), Localized::Invalid(_)));
    }

    #[test]
    fn riddle_waits_for_its_translated_solution() {
        let riddle = translated(two_scenes("enigme"), "en", vec![None, Some("Who lies?")]);
        let mut answer = two_scenes("reponse");
        answer.after = Some("enigme".into());
        let other = translated(two_scenes("autre"), "en", vec![None, Some("Hello")]);
        let posts = vec![riddle, answer.clone(), other];
        let (ready, cov, errors) = unit_posts(&unit(), &posts);
        assert!(errors.is_empty(), "{errors:?}");
        assert_eq!(ready.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(), vec!["autre"]);
        assert_eq!(cov.missing.len(), 1);
        assert_eq!(cov.waiting[0].reason.as_deref(), Some("sa solution n'est pas encore traduite"));
        assert_eq!(cov.to_translate(), vec!["reponse".to_string()]);
        let answer = translated(answer, "en", vec![None, Some("The mage")]);
        let posts = vec![posts[0].clone(), answer, posts[2].clone()];
        let (ready, cov, _) = unit_posts(&unit(), &posts);
        assert_eq!(ready.len(), 3);
        assert_eq!(cov.ready, 3);
    }
}

#[cfg(test)]
mod real_config {
    use crate::engine::pipeline::load_ctx;
    use crate::engine::workspace::Workspace;

    /// Les projets de l'utilisateur (absents d'un clone du dépôt) se chargent dans toutes leurs langues.
    #[test]
    fn every_language_of_the_real_projects_loads() {
        let ws = Workspace::locate().unwrap();
        let Ok(ctx) = load_ctx(&ws) else { return };
        for (game, _) in ctx.games.iter().filter(|(g, _)| g.locale.is_none()) {
            for lang in game.locales.keys() {
                let unit = super::unit_id(&game.id, Some(lang));
                assert!(ctx.unit(&unit).is_some(), "{unit} : langue non chargée ({:?})", ctx.errors);
            }
        }
        let locale_errors: Vec<&String> = ctx.errors.iter().filter(|e| e.contains("(en ") && !e.contains(" · ")).collect();
        assert!(locale_errors.is_empty(), "{locale_errors:#?}");
    }
}
