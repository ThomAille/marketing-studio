use serde::Serialize;
use std::collections::HashSet;

use super::config::{Game, Post, Site};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Captions {
    pub tiktok: String,
    pub instagram: String,
    pub youtube_title: String,
    pub youtube_description: String,
    pub facebook_title: String,
    pub facebook: String,
    pub x: String,
}

pub const YOUTUBE_TITLE_MAX: usize = 100;

/// Décalage stable mais bien réparti : deux ids voisins (noel-avent-07, -08) tombent loin l'un de l'autre.
fn stable_offset(id: &str, len: usize) -> usize {
    if len == 0 {
        return 0;
    }
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in id.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h ^= h >> 33;
    h = h.wrapping_mul(0xff51_afd7_ed55_8ccd);
    h ^= h >> 33;
    (h % len as u64) as usize
}

/// Marque en premier, puis les hashtags du post, puis une rotation du reste du socle et de la réserve.
/// social-content : un seul hashtag de marque fixe, jamais le même ensemble sur chaque post.
fn hashtags(game: &Game, post: &Post, max: usize) -> Vec<String> {
    let mut ordered: Vec<&String> = Vec::new();
    ordered.extend(game.hashtags.core.first());
    ordered.extend(post.hashtags.iter());
    let rest: Vec<&String> = game.hashtags.core.iter().skip(1).chain(&game.hashtags.pool).collect();
    let offset = stable_offset(&post.id, rest.len());
    ordered.extend(rest.iter().cycle().skip(offset).take(rest.len()).copied());
    let mut seen = HashSet::new();
    ordered.into_iter().filter(|t| seen.insert(t.to_lowercase())).take(max).cloned().collect()
}

fn truncate_chars(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let mut out: String = s.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn link_label(game: &Game, site: &Site) -> String {
    let lang = game.language.as_str();
    match site.kind.as_str() {
        // Une langue sans libellé propre prend l'anglais.
        "store-ios" => match lang {
            "fr" => "iPhone et iPad",
            "es" => "iPhone y iPad",
            _ => "iPhone & iPad",
        }
        .to_string(),
        "store-android" => "Android".into(),
        "jeu" => match lang {
            "fr" => "Jouer",
            "es" => "Jugar",
            _ => "Play",
        }
        .to_string(),
        _ => site.label.clone(),
    }
}

/// Liens affichés dans les descriptions (pas de blog : il sert à publier des articles).
fn caption_sites(game: &Game) -> impl Iterator<Item = &Site> {
    game.sites.iter().filter(|s| s.kind != "blog")
}

fn store_links(game: &Game) -> String {
    // Espace avant les deux-points en français seulement.
    let sep = if game.language == "fr" { " :" } else { ":" };
    caption_sites(game).map(|s| format!("▶ {}{sep} {}", link_label(game, s), s.url)).collect::<Vec<_>>().join("\n")
}

/// Lien principal : store, sinon jeu en ligne, sinon site.
pub fn main_link(game: &Game) -> Option<&str> {
    ["store-ios", "store-android", "jeu", "site", "steam"]
        .iter()
        .find_map(|k| game.sites.iter().find(|s| s.kind == *k))
        .or_else(|| caption_sites(game).next())
        .map(|s| s.url.as_str())
}

/// X : 280 caractères, un lien compte pour 23.
fn x_text(game: &Game, post: &Post) -> String {
    let tags = hashtags(game, post, 2).join(" ");
    let link = main_link(game);
    let budget = 280 - tags.chars().count() - 4 - link.map_or(0, |_| 25);
    let body = truncate_chars(post.caption.trim(), budget);
    match link {
        Some(url) => format!("{body}\n\n{url}\n{tags}"),
        None => format!("{body}\n\n{tags}"),
    }
}

pub fn build(game: &Game, post: &Post) -> Captions {
    let body = match post.question.as_deref() {
        Some(q) if !q.trim().is_empty() => format!("{}\n\n{}", post.caption.trim(), q.trim()),
        _ => post.caption.trim().to_string(),
    };
    let links = store_links(game);
    let suffix = " #Shorts";
    let title = truncate_chars(post.youtube_title.trim(), YOUTUBE_TITLE_MAX - suffix.chars().count());
    let first_link = main_link(game);
    Captions {
        tiktok: format!("{body}\n\n{}", hashtags(game, post, 5).join(" ")),
        instagram: format!("{body}\n\n{}\n.\n.\n{}", game.cta_lines.instagram, hashtags(game, post, 12).join(" ")),
        youtube_title: format!("{title}{suffix}"),
        youtube_description: format!("{body}\n\n{}\n{links}\n\n{}", game.cta_lines.links, hashtags(game, post, 3).join(" ")),
        facebook_title: post.youtube_title.trim().to_string(),
        facebook: match first_link {
            Some(url) => format!("{body}\n\n{} 👉 {url}", game.cta_lines.links),
            None => body.clone(),
        },
        x: x_text(game, post),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::plan::tests::{game, post};

    #[test]
    fn brand_tag_first_and_no_duplicates() {
        let g = game();
        let mut p = post("abc");
        p.hashtags = vec!["#Jeu".into(), "#enigme".into()];
        p.question = Some("Et toi ?".into());
        let c = build(&g, &p);
        let tiktok: Vec<&str> = c.tiktok.rsplit('\n').next().unwrap().split(' ').collect();
        assert_eq!(&tiktok[..2], ["#jeu", "#enigme"]);
        assert_eq!(tiktok.len(), 5);
        assert!(c.tiktok.contains("Légende\n\nEt toi ?"));
        assert!(c.youtube_title.ends_with(" #Shorts"));
        assert!(c.youtube_description.contains("https://apps.apple.com/app/id1"));
        let tags: Vec<&str> = c.instagram.rsplit('\n').next().unwrap().split(' ').collect();
        assert_eq!(tags.len(), 6);
    }

    #[test]
    fn only_the_brand_tag_is_fixed() {
        let g = game();
        let lines: HashSet<String> =
            (0..10).map(|i| build(&g, &post(&format!("p{i}"))).youtube_description.rsplit('\n').next().unwrap().to_string()).collect();
        assert!(lines.iter().all(|l| l.starts_with("#jeu ")), "{lines:?}");
        assert!(lines.len() > 1, "{lines:?}");
        assert!(!lines.iter().all(|l| l.contains("#mobile")), "{lines:?}");
    }

    #[test]
    fn link_lines_follow_the_language() {
        let mut g = game();
        g.sites.push(Site { id: "web".into(), label: "Web".into(), url: "https://jeu.example".into(), kind: "jeu".into(), user: None });
        let fr = build(&g, &post("p")).youtube_description;
        assert!(fr.contains("▶ iPhone et iPad : https://apps.apple.com/app/id1"), "{fr}");
        assert!(fr.contains("▶ Jouer : https://jeu.example"), "{fr}");
        g.language = "es".into();
        let es = build(&g, &post("p")).youtube_description;
        assert!(es.contains("▶ iPhone y iPad: https://apps.apple.com/app/id1"), "{es}");
        assert!(es.contains("▶ Jugar: https://jeu.example"), "{es}");
        g.language = "de".into();
        assert!(build(&g, &post("p")).youtube_description.contains("▶ iPhone & iPad: "));
    }

    #[test]
    fn youtube_title_is_capped() {
        let g = game();
        let mut p = post("long");
        p.youtube_title = "x".repeat(150);
        let c = build(&g, &p);
        assert_eq!(c.youtube_title.chars().count(), YOUTUBE_TITLE_MAX);
    }
}
