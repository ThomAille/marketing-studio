//! Un post du projet montré dans une story (« post partagé »). `@post/<brouillon>` est sa couverture : la première
//! diapositive d'un carrousel ou d'un post image, dessinée par l'app telle qu'elle est maintenant, et gardée dans
//! data/partages/ tant qu'elle ne change pas. Une vidéo a déjà son affiche (`@video/…`, story.rs).

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;

use super::super::config::{self, Game};
use super::super::twins;
use super::super::workspace::Workspace;
use super::raster::{self, Drawn, Raster};
use super::{drafts, render, story};

pub const COVER: &str = "@post/";

/// L'image qui montre un post : `video:<unité>/<post>` ou l'identifiant d'un brouillon.
pub fn picture(post: &str) -> String {
    match post.strip_prefix("video:") {
        Some(key) => format!("{}{key}", story::POSTER),
        None => format!("{COVER}{post}"),
    }
}

/// Le fichier de la couverture d'un post (`@post/<brouillon>`), dessiné au besoin.
pub fn cover(ws: &Workspace, game: &Game, reference: &str) -> Option<PathBuf> {
    let id = reference.strip_prefix(COVER).filter(|id| super::valid_id(id))?;
    let (mut design, _) = super::load(ws, &game.id, id).ok()?;
    design.slides.truncate(1);
    let look = render::look(ws, game, "instagram");
    let mut h = DefaultHasher::new();
    (serde_json::to_string(&design).ok()?, format!("{look:?}")).hash(&mut h);
    let dir = ws.data().join("partages");
    let start = format!("{}-{id}-", game.id);
    let file = dir.join(format!("{start}{:016x}.png", h.finish()));
    if !file.is_file() {
        // Un post ne se montre pas lui-même : sa couverture n'en contient pas d'autre.
        let image = |r: &str| if r.starts_with(COVER) { None } else { render::image_file(ws, game, r) };
        let raster = Raster::with(look, Box::new(image), Some(&ws.root), false).ok()?;
        let Ok(Ok(Drawn::Image(p))) = catch_unwind(AssertUnwindSafe(|| raster.draw(&design, 0))) else { return None };
        fs::create_dir_all(&dir).ok()?;
        for old in fs::read_dir(&dir).ok()?.flatten().filter(|f| f.file_name().to_string_lossy().starts_with(&start)) {
            let _ = fs::remove_file(old.path());
        }
        let tmp = file.with_extension(format!("{}.tmp", std::process::id()));
        fs::write(&tmp, raster::encode(&p, false).ok()?).ok()?;
        fs::rename(&tmp, &file).ok()?;
    }
    file.canonicalize().ok()
}

/// Le post Instagram que montre un contenu, s'il y en a un à partager : lui-même, ou son jumeau sur Instagram.
pub fn on_instagram(ws: &Workspace, project: &str, from: &str) -> Option<String> {
    if from.starts_with("video:") {
        let (studio, game) = (config::load_studio(ws).ok()?, config::load_game(ws, project).ok()?);
        return config::auto_platforms(&studio, &game).iter().any(|p| p == "instagram").then(|| from.to_string());
    }
    let d = drafts::one(ws, project, from).ok()?;
    let here = |channel: &str, format: &str| channel == "instagram" && matches!(format, "carousel" | "image");
    if here(&d.channel, &d.format) {
        return Some(from.to_string());
    }
    twins::others(ws, project, from).into_iter().find(|t| here(&t.channel, &t.format)).map(|t| t.id)
}
