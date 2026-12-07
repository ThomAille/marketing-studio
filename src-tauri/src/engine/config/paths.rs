//! Où sont les fichiers d'un projet : images générées (Codex), fichiers ajoutés depuis l'app, polices.

use super::Game;
use crate::engine::workspace::Workspace;

/// Préfixe des images générées (Codex) : rangées dans config/games/<jeu>/generated/.
pub const GENERATED: &str = "@generated/";

/// Dossier des images générées d'un projet.
pub fn generated_dir(ws: &Workspace, id: &str) -> std::path::PathBuf {
    ws.game_dir(id).join("generated")
}

/// Préfixe des fichiers ajoutés depuis l'app (glisser-déposer, « Ajouter des fichiers ») :
/// copiés dans config/games/<projet>/medias/.
pub const IMPORTED: &str = "@medias/";

/// Dossier des fichiers ajoutés depuis l'app.
pub fn imports_dir(ws: &Workspace, id: &str) -> std::path::PathBuf {
    ws.game_dir(id).join("medias")
}

/// Police fournie par l'app (config/defaults/), pour les projets sans police à eux.
pub const STUDIO_FONT: &str = "@studio/";
/// Police ajoutée depuis l'app (Identité visuelle) : copiée dans config/games/<projet>/fonts/.
pub const PROJECT_FONT: &str = "@fonts/";

/// Fichier d'une police d'`assets.fonts` : `@studio/…`, `@fonts/…`, ou relatif au dossier du projet.
pub fn font_path(ws: &Workspace, game: &Game, src: &str) -> std::path::PathBuf {
    if let Some(rest) = src.strip_prefix(STUDIO_FONT) {
        return ws.config().join("defaults").join(rest);
    }
    if let Some(rest) = src.strip_prefix(PROJECT_FONT) {
        return ws.game_dir(&game.id).join("fonts").join(rest);
    }
    ws.root.join(&game.assets.source).join(src)
}

/// Fichier d'une image du jeu : relatif au dossier du jeu, `@generated/…` pour une image générée,
/// `@medias/…` pour un fichier ajouté depuis l'app.
pub fn image_path(ws: &Workspace, game: &Game, file: &str) -> std::path::PathBuf {
    if let Some(name) = file.strip_prefix(GENERATED) {
        return generated_dir(ws, &game.id).join(name);
    }
    if let Some(name) = file.strip_prefix(IMPORTED) {
        return imports_dir(ws, &game.id).join(name);
    }
    ws.root.join(&game.assets.source).join(file)
}
