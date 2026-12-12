//! `studio morceau` : le morceau qu'un contenu (vidéo, carrousel, image, story) prendra dans Instagram ou
//! TikTok, choisi avec l'utilisateur dans la conversation. Aucune API ne pose ces musiques : l'app montre le
//! titre là où l'on publie (éditeur, Aujourd'hui, notification), pour l'ajouter dans l'app du réseau. Une
//! story part écran par écran : chacun a son morceau (`--ecran <n>`, 1 pour le premier).

use anyhow::{anyhow, bail, Result};

use super::cli::{parse, project};
use crate::engine::music::{self, Pick};
use crate::engine::workspace::Workspace;

const USAGE: &str = "studio morceau <projet> <contenu> \"<titre>\" \"<artiste>\" [--pourquoi \"<phrase>\"] [--lien <url>] [--ecran <n>] | --retirer [--ecran <n>]";
const FIELD_MAX: usize = 120;

fn field(v: &str, what: &str) -> Result<String> {
    let v = v.trim();
    if v.is_empty() || v.chars().count() > FIELD_MAX || v.contains('\n') {
        bail!("{what} : une ligne de {FIELD_MAX} caractères au plus");
    }
    Ok(v.to_string())
}

pub fn run(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &["pourquoi", "lien", "ecran"], &["retirer"])?;
    let game = project(ws, a.pos.first(), USAGE)?;
    let Some(id) = a.pos.get(1) else { bail!("Usage : {USAGE}") };
    let screen = match a.opts.get("ecran") {
        Some(n) => Some(n.trim().parse::<u32>().map_err(|_| anyhow!("--ecran : le numéro de l'écran (1 pour le premier), reçu « {n} »"))?),
        None => None,
    };
    let key = music::pick_key(ws, &game.id, id, screen)?;
    let on = screen.map(|n| format!(" (écran {n})")).unwrap_or_default();
    if a.flags.iter().any(|f| f == "retirer") {
        music::set_pick(ws, &key, None)?;
        println!("Plus de morceau proposé pour {id}{on}.");
        return Ok(0);
    }
    let (Some(title), Some(artist)) = (a.pos.get(2), a.pos.get(3)) else { bail!("Usage : {USAGE}") };
    let url = a.opts.get("lien").map(|u| u.trim().to_string()).filter(|u| !u.is_empty());
    if url.as_deref().is_some_and(|u| !u.starts_with("https://")) {
        bail!("--lien : une adresse https://");
    }
    let pick = Pick {
        title: field(title, "Titre")?,
        artist: field(artist, "Artiste")?,
        url,
        why: a.opts.get("pourquoi").map(|w| w.trim().chars().take(300).collect()).filter(|w: &String| !w.is_empty()),
        country: String::new(),
        by: Some("claude".into()),
    };
    music::set_pick(ws, &key, Some(pick.clone()))?;
    println!("Morceau proposé pour {id}{on} : « {} » — {}. L'app le montre au moment de publier.", pick.title, pick.artist);
    Ok(0)
}
