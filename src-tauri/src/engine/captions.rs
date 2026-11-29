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

fn stable_offset(id: &str, len: usize) -> usize {
    if len == 0 {
        return 0;
    }
    id.bytes().fold(0usize, |acc, b| acc.wrapping_mul(31).wrapping_add(b as usize)) % len
}

/// Marque en premier, puis les hashtags du post, le reste du socle, et une rotation de la réserve.
fn hashtags(game: &Game, post: &Post, max: usize, with_pool: bool) -> Vec<String> {
    let mut ordered: Vec<&String> = Vec::new();
    ordered.extend(game.hashtags.core.first());
    ordered.extend(post.hashtags.iter());
    ordered.extend(game.hashtags.core.iter().skip(1));
    if with_pool {
        let pool = &game.hashtags.pool;
        let offset = stable_offset(&post.id, pool.len());
        ordered.extend(pool.iter().cycle().skip(offset).take(pool.len()));
    }
    let mut seen = HashSet::new();
    ordered
        .into_iter()
        .filter(|t| seen.insert(t.to_lowercase()))
        .take(max)
        .cloned()
        .collect()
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
    let en = game.language == "en";
    match site.kind.as_str() {
        "store-ios" => if en { "iPhone & iPad" } else { "iPhone et iPad" }.to_string(),
        "store-android" => "Android".into(),
        "jeu" => if en { "Play" } else { "Jouer" }.to_string(),
        _ => site.label.clone(),
    }
}

/// Liens affichés dans les descriptions (pas de blog : il sert à publier des articles).
fn caption_sites(game: &Game) -> impl Iterator<Item = &Site> {
    game.sites.iter().filter(|s| s.kind != "blog")
}

fn store_links(game: &Game) -> String {
    let sep = if game.language == "en" { ":" } else { " :" };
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
    let tags = hashtags(game, post, 2, false).join(" ");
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
        tiktok: format!("{body}\n\n{}", hashtags(game, post, 5, false).join(" ")),
        instagram: format!(
            "{body}\n\n{}\n.\n.\n{}",
            game.cta_lines.instagram,
            hashtags(game, post, 12, true).join(" ")
        ),
        youtube_title: format!("{title}{suffix}"),
        youtube_description: format!(
            "{body}\n\n{}\n{links}\n\n{}",
            game.cta_lines.links,
            hashtags(game, post, 3, false).join(" ")
        ),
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
        assert!(c.tiktok.ends_with("#jeu #enigme #mobile"));
        assert!(c.tiktok.contains("Légende\n\nEt toi ?"));
        assert!(c.youtube_title.ends_with(" #Shorts"));
        assert!(c.youtube_description.contains("https://apps.apple.com/app/id1"));
        let tags: Vec<&str> = c.instagram.rsplit('\n').next().unwrap().split(' ').collect();
        assert_eq!(tags.len(), 6);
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
