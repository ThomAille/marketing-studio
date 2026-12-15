//! Supprimer des visuels de la médiathèque. Un fichier ajouté depuis l'app (`@medias/`) ou généré
//! (`@generated/`) part à la corbeille de l'app (data/trash/) ; un fichier des dossiers du projet reste
//! sur le disque : media.json le garde dans `removed`, et ni la grille ni l'analyse ne le reprennent.

use anyhow::{anyhow, bail, Result};
use std::fs;

use super::library::{check_key, edit};
use crate::engine::config::{self, GENERATED, IMPORTED};
use crate::engine::drafts::trash_file;
use crate::engine::workspace::Workspace;

/// Supprime des visuels (ids, ou fichiers en attente d'analyse) ; renvoie combien sont partis.
pub fn remove(ws: &Workspace, game_id: &str, keys: &[String]) -> Result<usize> {
    keys.iter().try_for_each(|k| check_key(k))?;
    let game = config::load_game(ws, game_id)?;
    let end = [&game.end_card.icon, &game.end_card.backdrop];
    if let Some(key) = keys.iter().find(|k| end.iter().any(|e| e.as_deref() == Some(k.as_str()))) {
        bail!("« {key} » sert à l'écran de fin des vidéos : change-le d'abord dans Identité");
    }
    edit(ws, game_id, |media| {
        let mut gone = 0;
        for key in keys {
            // Un visuel décrit (media.json, ou game.json pour les projets plus anciens), sinon un fichier en attente.
            let own = media.images.remove(key).map(|d| d.file);
            let old = if own.is_none() { game.images.get(key).map(|d| d.file.clone()) } else { None };
            let file = match (own, &old) {
                (Some(f), _) => f,
                (None, Some(f)) => {
                    media.removed.push(key.clone());
                    f.clone()
                }
                (None, None) if config::image_path(ws, &game, key).is_file() => key.clone(),
                (None, None) => continue,
            };
            let path = config::image_path(ws, &game, &file);
            if file.starts_with(GENERATED) || file.starts_with(IMPORTED) {
                if path.is_file() {
                    let name = path.file_name().ok_or_else(|| anyhow!("Fichier sans nom : {file}"))?.to_string_lossy();
                    fs::rename(&path, trash_file(ws, &format!("{game_id}-{name}"))?)?;
                }
            } else if !media.removed.contains(&file) {
                media.removed.push(file.clone());
            }
            media.excluded.retain(|id| id != key);
            for k in [key, &file] {
                media.cards.remove(k);
            }
            for folder in media.folders.iter_mut().filter(|f| f.cover.as_deref().is_some_and(|c| c == key || c == file)) {
                folder.cover = None;
            }
            gone += 1;
        }
        Ok(gone)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::{ImageDef, LibraryFolder};
    use crate::engine::media::{candidates, library};

    fn workspace() -> (Workspace, String) {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-media-remove-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = crate::engine::editor::blank_form();
        form.name = "Boutique".into();
        form.kind = "perso".into();
        let project = crate::engine::editor::save(&ws, &form).unwrap();
        (ws, project)
    }

    fn image(file: &str) -> ImageDef {
        ImageDef { file: file.into(), description: "Un visuel".into(), ..Default::default() }
    }

    #[test]
    fn removed_visuals_leave_the_library() {
        let (ws, p) = workspace();
        let imports = config::imports_dir(&ws, &p);
        fs::create_dir_all(&imports).unwrap();
        fs::write(imports.join("vase.png"), b"png").unwrap();
        fs::create_dir_all(ws.root.join("captures")).unwrap();
        fs::write(ws.root.join("captures/vitrine.png"), b"png").unwrap();
        fs::write(ws.root.join("captures/neuf.png"), b"png").unwrap();
        let mut media = config::load_media(&ws, &p);
        media.images.insert("vase".into(), image("@medias/vase.png"));
        media.images.insert("vitrine".into(), image("captures/vitrine.png"));
        media.folders.push(LibraryFolder { id: "ete".into(), name: "Été".into(), cover: Some("vase".into()), ..Default::default() });
        config::save_media(&ws, &p, &media).unwrap();
        library::move_to(&ws, &p, &["vase".into(), "captures/neuf.png".into()], Some("ete")).unwrap();

        let keys = ["vase", "vitrine", "captures/neuf.png", "inconnu"].map(String::from);
        assert_eq!(remove(&ws, &p, &keys).unwrap(), 3);
        // Le fichier ajouté depuis l'app est à la corbeille ; ceux du projet restent sur le disque.
        assert!(!imports.join("vase.png").exists());
        assert!(ws.data().join("trash").join(format!("{p}-vase.png")).is_file());
        assert!(ws.root.join("captures/vitrine.png").is_file() && ws.root.join("captures/neuf.png").is_file());
        let media = config::load_media(&ws, &p);
        assert!(media.images.is_empty() && media.cards.is_empty());
        assert_eq!(media.folder("ete").unwrap().cover, None);
        assert_eq!(media.removed, ["captures/vitrine.png", "captures/neuf.png"]);
        // Plus rien de tout ça dans le projet, ni parmi les fichiers à faire décrire.
        let game = config::load_game(&ws, &p).unwrap();
        assert!(game.images.is_empty());
        assert!(candidates(&ws, &game).is_empty());
    }
}
