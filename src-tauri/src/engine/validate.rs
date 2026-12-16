use std::collections::HashSet;

use super::config::{Game, Post};
use super::media::video::{MAX_SCENE_SECONDS, MAX_SPEED, MIN_SPEED};

pub const PILLARS: &[&str] = &["enigme", "reponse", "gameplay", "fonctionnalite", "coulisses", "humour", "defi", "univers", "communaute"];

const HOOK_MAX: usize = 70;
const TEXT_MAX: usize = 90;
/// Phrase dite par la voix off sur une scène (`say`) : une dizaine de secondes au plus.
pub const SAY_MAX: usize = 160;
/// Blocs de texte d'une scène, en plus de son texte.
pub const BLOCKS_MAX: usize = 6;
const CAPTION_MAX: usize = 700;
const YOUTUBE_TITLE_MAX: usize = 90;

fn chars(s: &str) -> usize {
    s.chars().count()
}

fn valid_hashtag(tag: &str) -> bool {
    let Some(rest) = tag.strip_prefix('#') else {
        return false;
    };
    !rest.is_empty() && rest.chars().all(|c| c.is_alphanumeric() || c == '_')
}

/// Vérifie un post. `known_ids` : identifiants déjà présents avant lui dans la réserve.
pub fn validate_post(game: &Game, post: &Post, known_ids: &HashSet<String>) -> Vec<String> {
    let mut errors = Vec::new();
    let mut err = |msg: String| errors.push(format!("{} : {msg}", post.id));

    if post.id.is_empty() || !post.id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        err("l'id doit être en minuscules, chiffres et tirets".into());
    }
    if known_ids.contains(&post.id) {
        err("id déjà utilisé".into());
    }
    if !PILLARS.contains(&post.pillar.as_str()) && !game.pillar_ids.contains(&post.pillar) {
        let mut known: Vec<&str> = game.pillar_ids.iter().map(String::as_str).collect();
        known.extend(PILLARS);
        err(format!("pilier inconnu « {} » (attendu : {})", post.pillar, known.join(", ")));
    }
    if post.hook.trim().is_empty() || chars(&post.hook) > HOOK_MAX {
        err(format!("accroche vide ou trop longue (max {HOOK_MAX} caractères)"));
    }
    if !(2..=6).contains(&post.scenes.len()) {
        err("il faut entre 2 et 6 scènes".into());
    }
    for (i, scene) in post.scenes.iter().enumerate() {
        let n = i + 1;
        match game.images.get(&scene.image) {
            None => err(format!("scène {n} : image inconnue « {} »", scene.image)),
            Some(def) if def.zones.is_empty() => err(format!("scène {n} : l'image « {} » est réservée à l'écran de fin", scene.image)),
            Some(def) if def.usable == Some(false) => err(format!("scène {n} : l'image « {} » est exclue de la médiathèque", scene.image)),
            Some(def) => {
                if let Some(zone) = &scene.zone {
                    if !def.zones.contains_key(zone) {
                        err(format!("scène {n} : zone « {zone} » inconnue pour « {} »", scene.image));
                    }
                }
                match &def.video {
                    Some(v) => {
                        if let Some(m) = scene.moment.as_ref().filter(|m| !v.moments.contains_key(*m)) {
                            err(format!("scène {n} : passage « {m} » inconnu pour le clip « {} »", scene.image));
                        }
                        if let Some(start) = scene.start.filter(|s| !(0.0..v.duration).contains(s)) {
                            err(format!("scène {n} : début {start} s hors du clip « {} » ({} s)", scene.image, v.duration));
                        }
                    }
                    None if scene.moment.is_some() || scene.start.is_some() || scene.sound.is_some() || scene.speed.is_some() => {
                        err(format!("scène {n} : moment, start, sound et speed ne valent que pour un clip vidéo (« {} » est une image)", scene.image));
                    }
                    None => {}
                }
            }
        }
        if i == 0 && scene.text.is_some() {
            err("scène 1 : pas de texte, l'accroche s'y affiche".into());
        }
        if let Some(text) = &scene.text {
            if text.trim().is_empty() || chars(text) > TEXT_MAX {
                err(format!("scène {n} : texte vide ou trop long (max {TEXT_MAX})"));
            }
        }
        if scene.say.as_ref().is_some_and(|s| chars(s) > SAY_MAX) {
            err(format!("scène {n} : phrase de la voix off trop longue (max {SAY_MAX} caractères, une dizaine de secondes)"));
        }
        if let Some(s) = scene.speed.filter(|s| !(MIN_SPEED..=MAX_SPEED).contains(s)) {
            err(format!("scène {n} : vitesse {s} hors de {MIN_SPEED}–{MAX_SPEED}"));
        }
        if scene.blocks.len() > BLOCKS_MAX {
            err(format!("scène {n} : {BLOCKS_MAX} blocs de texte au plus"));
        }
        if scene.blocks.iter().any(|b| b.kind == "text" && b.role.as_deref() != Some("handle") && chars(&b.text) > TEXT_MAX) {
            err(format!("scène {n} : bloc de texte trop long (max {TEXT_MAX})"));
        }
        if let Some(pos) = &scene.position {
            if pos != "top" && pos != "bottom" {
                err(format!("scène {n} : position « {pos} » (attendu top ou bottom)"));
            }
        }
        if let Some(s) = scene.seconds {
            let clip = game.images.get(&scene.image).is_some_and(|d| d.video.is_some());
            let max = if clip { MAX_SCENE_SECONDS } else { 5.0 };
            if !(1.2..=max).contains(&s) {
                err(format!("scène {n} : durée {s} s hors de 1,2–{max} s"));
            }
        }
    }
    for src in super::video_style::cover_unknown(game, post) {
        err(format!("couverture : image inconnue « {src} »"));
    }
    for e in super::templates::check(post) {
        err(e);
    }
    if post.caption.trim().is_empty() || chars(&post.caption) > CAPTION_MAX {
        err(format!("légende vide ou trop longue (max {CAPTION_MAX})"));
    }
    if post.hashtags.len() > 5 {
        err("5 hashtags maximum par post".into());
    }
    for tag in &post.hashtags {
        if !valid_hashtag(tag) {
            err(format!("hashtag invalide « {tag} » (lettres, chiffres, _ ; pas d'espace ni de tiret)"));
        }
    }
    if post.youtube_title.trim().is_empty() || chars(&post.youtube_title) > YOUTUBE_TITLE_MAX {
        err(format!("titre YouTube vide ou trop long (max {YOUTUBE_TITLE_MAX})"));
    }
    if let Some(days) = &post.days {
        if days.is_empty() || days.iter().any(|d| !(1..=7).contains(d)) {
            err("days : jours de 1 (lundi) à 7 (dimanche)".into());
        }
    }
    if let Some(dep) = &post.after {
        if !known_ids.contains(dep) {
            err(format!("after : « {dep} » doit être un post placé avant dans la réserve"));
        }
    }
    errors
}

/// Vérifie la configuration du jeu et toute sa réserve.
/// Renvoie les erreurs et les ids des posts valides.
pub fn validate_game(game: &Game, posts: &[Post]) -> (Vec<String>, HashSet<String>) {
    let mut errors = Vec::new();
    for tag in game.hashtags.core.iter().chain(&game.hashtags.pool) {
        if !valid_hashtag(tag) {
            errors.push(format!("{} : hashtag invalide « {tag} » dans game.json", game.id));
        }
    }
    for id in [&game.end_card.icon, &game.end_card.backdrop].into_iter().flatten() {
        match game.images.get(id) {
            None => errors.push(format!("{} : image de fin « {id} » absente de game.json", game.id)),
            Some(def) if def.video.is_some() => errors.push(format!("{} : « {id} » est un clip vidéo, pas une image de fin", game.id)),
            Some(_) => {}
        }
    }
    let mut known = HashSet::new();
    let mut valid = HashSet::new();
    for post in posts {
        let post_errors = validate_post(game, post, &known);
        if post_errors.is_empty() {
            valid.insert(post.id.clone());
        }
        errors.extend(post_errors.into_iter().map(|e| format!("{} · {e}", game.id)));
        known.insert(post.id.clone());
    }
    (errors, valid)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::{ImageDef, Scene, Zone};
    use crate::engine::plan::tests::{game, post};
    use std::collections::BTreeMap;

    fn game_with_images() -> Game {
        let mut g = game();
        let mut zones = BTreeMap::new();
        zones.insert("chateau".to_string(), Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None });
        g.images.insert(
            "jeu".into(),
            ImageDef { file: "a.png".into(), description: String::new(), zones, spoilers: vec![], kind: None, usable: None, video: None },
        );
        g.images.insert(
            "icone".into(),
            ImageDef { file: "i.png".into(), description: String::new(), zones: BTreeMap::new(), spoilers: vec![], kind: None, usable: None, video: None },
        );
        g.images.insert(
            "fond".into(),
            ImageDef { file: "f.png".into(), description: String::new(), zones: BTreeMap::new(), spoilers: vec![], kind: None, usable: None, video: None },
        );
        g
    }

    fn scene(image: &str, zone: Option<&str>, text: Option<&str>) -> Scene {
        Scene {
            image: image.into(),
            zone: zone.map(String::from),
            text: text.map(String::from),
            position: None,
            seconds: Some(2.5),
            reveal: None,
            ..Default::default()
        }
    }

    #[test]
    fn accepts_a_well_formed_post() {
        let g = game_with_images();
        let mut p = post("ok");
        p.scenes = vec![scene("jeu", Some("chateau"), None), scene("jeu", None, Some("Texte"))];
        p.hashtags = vec!["#jeuindé".into()];
        assert!(validate_post(&g, &p, &HashSet::new()).is_empty());
    }

    #[test]
    fn rejects_bad_references() {
        let g = game_with_images();
        let mut p = post("ko");
        p.scenes = vec![scene("jeu", None, Some("pas ici")), scene("icone", None, None), scene("jeu", Some("nulle-part"), None)];
        p.hashtags = vec!["#casse-tête".into()];
        p.after = Some("inconnu".into());
        let errors = validate_post(&g, &p, &HashSet::new());
        assert_eq!(errors.len(), 5, "{errors:#?}");
    }
}
