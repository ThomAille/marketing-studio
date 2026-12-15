//! Le rangement de la médiathèque, fait à la main : des dossiers (un livre, une gamme…) avec une note
//! pour Claude, et la fiche de chaque visuel (son dossier, ses étiquettes, sa description corrigée).
//! Tout va dans media.json ; un fichier pas encore analysé garde sa fiche sous son nom de fichier,
//! puis sous son id une fois décrit par Claude.

use anyhow::{anyhow, bail, Result};

use crate::engine::config::{self, Card, LibraryFolder, MediaFile};
use crate::engine::workspace::Workspace;

pub const NAME_MAX: usize = 60;
pub const NOTE_MAX: usize = 1000;
pub const TAG_MAX: usize = 32;
pub const TAGS_MAX: usize = 12;
pub const DESCRIPTION_MAX: usize = 1200;

fn check_project(ws: &Workspace, game_id: &str) -> Result<()> {
    let ok = !game_id.is_empty() && game_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !ok || !ws.game_dir(game_id).join("game.json").is_file() {
        bail!("Projet inconnu : {game_id}");
    }
    Ok(())
}

pub(super) fn edit<T>(ws: &Workspace, game_id: &str, f: impl FnOnce(&mut MediaFile) -> Result<T>) -> Result<T> {
    check_project(ws, game_id)?;
    let mut media = config::load_media(ws, game_id);
    let out = f(&mut media)?;
    media.cards.retain(|_, c| !c.is_empty());
    config::save_media(ws, game_id, &media)?;
    Ok(out)
}

fn clean_name(name: &str) -> Result<String> {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() {
        bail!("Donne un nom au dossier");
    }
    if name.chars().count() > NAME_MAX {
        bail!("Nom trop long : {NAME_MAX} caractères au plus");
    }
    Ok(name)
}

fn clean_note(note: &str) -> Result<String> {
    let note = note.trim().to_string();
    if note.chars().count() > NOTE_MAX {
        bail!("Note trop longue : {NOTE_MAX} caractères au plus");
    }
    Ok(note)
}

/// Un identifiant lisible tiré du nom, unique parmi les dossiers.
fn new_id(media: &MediaFile, name: &str) -> String {
    let base = match crate::engine::editor::slug(name) {
        s if s.is_empty() => "dossier".to_string(),
        s => s,
    };
    let mut id = base.clone();
    let mut n = 2;
    while media.folder(&id).is_some() {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

/// Crée un dossier (sans `id`) ou change son nom et sa note.
pub fn save_folder(ws: &Workspace, game_id: &str, id: Option<&str>, name: &str, note: &str) -> Result<LibraryFolder> {
    let (name, note) = (clean_name(name)?, clean_note(note)?);
    edit(ws, game_id, |media| {
        if media.folders.iter().any(|f| f.name.to_lowercase() == name.to_lowercase() && Some(f.id.as_str()) != id) {
            bail!("Un dossier s’appelle déjà « {name} »");
        }
        match id {
            Some(id) => {
                let f = media.folders.iter_mut().find(|f| f.id == id).ok_or_else(|| anyhow!("Dossier introuvable"))?;
                f.name = name;
                f.note = note;
                Ok(f.clone())
            }
            None => {
                let folder = LibraryFolder { id: new_id(media, &name), name, note, cover: None };
                media.folders.push(folder.clone());
                Ok(folder)
            }
        }
    })
}

/// Supprime un dossier ; ses visuels restent, sans dossier.
pub fn delete_folder(ws: &Workspace, game_id: &str, id: &str) -> Result<()> {
    edit(ws, game_id, |media| {
        let before = media.folders.len();
        media.folders.retain(|f| f.id != id);
        if media.folders.len() == before {
            bail!("Dossier introuvable");
        }
        for card in media.cards.values_mut().filter(|c| c.folder.as_deref() == Some(id)) {
            card.folder = None;
        }
        Ok(())
    })
}

pub(super) fn check_key(key: &str) -> Result<()> {
    if key.trim().is_empty() || key.len() > 300 || key.contains("..") {
        bail!("Visuel inconnu : {key}");
    }
    Ok(())
}

/// Range des visuels (ids, ou fichiers en attente d'analyse) dans un dossier (None : hors dossier).
pub fn move_to(ws: &Workspace, game_id: &str, keys: &[String], folder: Option<&str>) -> Result<()> {
    keys.iter().try_for_each(|k| check_key(k))?;
    edit(ws, game_id, |media| {
        if let Some(f) = folder {
            media.folder(f).ok_or_else(|| anyhow!("Dossier introuvable"))?;
        }
        for key in keys {
            media.cards.entry(key.clone()).or_default().folder = folder.map(String::from);
        }
        Ok(())
    })
}

/// Étiquettes propres : sans espaces en trop, sans doublon, en nombre et en longueur limités.
pub fn clean_tags(tags: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for t in tags {
        let t: String = t.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(TAG_MAX).collect();
        if !t.is_empty() && !out.iter().any(|o| o.to_lowercase() == t.to_lowercase()) {
            out.push(t);
        }
    }
    out.truncate(TAGS_MAX);
    out
}

/// La fiche d'un visuel : ses étiquettes et sa description (None : celle de Claude).
pub fn set_card(ws: &Workspace, game_id: &str, key: &str, description: Option<&str>, tags: &[String]) -> Result<()> {
    check_key(key)?;
    let description = description.map(str::trim).filter(|d| !d.is_empty()).map(String::from);
    if description.as_ref().is_some_and(|d| d.chars().count() > DESCRIPTION_MAX) {
        bail!("Description trop longue : {DESCRIPTION_MAX} caractères au plus");
    }
    edit(ws, game_id, |media| {
        let card = media.cards.entry(key.to_string()).or_default();
        card.tags = clean_tags(tags);
        card.description = description;
        Ok(())
    })
}

/// La couverture d'un dossier (None : l'app en choisit une).
pub fn set_cover(ws: &Workspace, game_id: &str, id: &str, cover: Option<&str>) -> Result<()> {
    if let Some(key) = cover {
        check_key(key)?;
    }
    edit(ws, game_id, |media| {
        let folder = media.folders.iter_mut().find(|f| f.id == id).ok_or_else(|| anyhow!("Dossier introuvable"))?;
        folder.cover = cover.map(String::from);
        Ok(())
    })
}

/// Un fichier vient d'être décrit sous `id` : sa fiche le suit, et la couverture qu'il était.
pub fn adopt(media: &mut MediaFile, file: &str, id: &str) {
    if let Some(card) = media.cards.remove(file) {
        media.cards.insert(id.to_string(), card);
    }
    for folder in media.folders.iter_mut().filter(|f| f.cover.as_deref() == Some(file)) {
        folder.cover = Some(id.to_string());
    }
}

/// Pour l'analyse : le dossier de chaque fichier rangé et ce que dit sa note (vide sans rangement).
pub fn hints<'a>(media: &MediaFile, files: impl Iterator<Item = &'a str>) -> String {
    let lines: Vec<String> = files
        .filter_map(|file| {
            let card = media.cards.get(file)?;
            let folder = card.folder.as_deref().and_then(|f| media.folder(f));
            let mut bits = Vec::new();
            if let Some(f) = folder {
                bits.push(if f.note.is_empty() { format!("dossier « {} »", f.name) } else { format!("dossier « {} » ({})", f.name, f.note) });
            }
            if !card.tags.is_empty() {
                bits.push(format!("étiquettes : {}", card.tags.join(", ")));
            }
            (!bits.is_empty()).then(|| format!("- {file} : {}", bits.join(" ; ")))
        })
        .collect();
    if lines.is_empty() {
        return String::new();
    }
    format!(
        "\n\nL'utilisateur a déjà rangé certains fichiers ; sers-toi de leur dossier pour les décrire (nomme le livre, \
le produit ou la série dont il s'agit) :\n{}",
        lines.join("\n")
    )
}

/// Les dossiers et les étiquettes d'un visuel, en une ligne pour Claude (vide sans rangement).
pub fn label(folders: &[LibraryFolder], card: Option<&Card>) -> String {
    let Some(card) = card else { return String::new() };
    let mut bits = Vec::new();
    if let Some(f) = card.folder.as_deref().and_then(|f| folders.iter().find(|x| x.id == f)) {
        bits.push(format!("dossier « {} »", f.name));
    }
    if !card.tags.is_empty() {
        bits.push(format!("étiquettes : {}", card.tags.join(", ")));
    }
    if bits.is_empty() {
        String::new()
    } else {
        format!(" ({})", bits.join(" ; "))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn workspace(tag: &str) -> Workspace {
        let root = std::env::temp_dir().join(format!("library-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let ws = Workspace { root };
        fs::create_dir_all(ws.game_dir("p")).unwrap();
        fs::write(ws.game_dir("p").join("game.json"), "{}").unwrap();
        ws
    }

    #[test]
    fn folders_keep_their_visuals_until_deleted() {
        let ws = workspace("folders");
        let a = save_folder(&ws, "p", None, "  Livre   1 ", "Album jeunesse, 3-6 ans").unwrap();
        assert_eq!((a.id.as_str(), a.name.as_str()), ("livre-1", "Livre 1"));
        assert!(save_folder(&ws, "p", None, "livre 1", "").unwrap_err().to_string().contains("déjà"));
        let b = save_folder(&ws, "p", None, "Livre 2", "").unwrap();
        move_to(&ws, "p", &["couverture".into(), "@medias/page.jpg".into()], Some(&a.id)).unwrap();
        assert!(move_to(&ws, "p", &["x".into()], Some("absent")).is_err());
        let renamed = save_folder(&ws, "p", Some(&a.id), "La forêt", "Livre 1").unwrap();
        assert_eq!(renamed.id, "livre-1");
        set_cover(&ws, "p", &a.id, Some("@medias/page.jpg")).unwrap();
        assert!(set_cover(&ws, "p", "absent", None).is_err());

        let mut media = config::load_media(&ws, "p");
        assert_eq!(media.cards["couverture"].folder.as_deref(), Some("livre-1"));
        adopt(&mut media, "@medias/page.jpg", "page-foret");
        assert_eq!(media.folder("livre-1").unwrap().cover.as_deref(), Some("page-foret"), "la couverture suit le fichier décrit");
        assert!(hints(&media, ["page-foret"].into_iter()).contains("« La forêt » (Livre 1)"));
        assert!(hints(&media, ["autre.jpg"].into_iter()).is_empty());

        delete_folder(&ws, "p", &a.id).unwrap();
        let media = config::load_media(&ws, "p");
        assert_eq!(media.folders, vec![b]);
        assert!(media.cards.is_empty(), "les fiches vides partent");
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn a_card_keeps_clean_tags_and_a_corrected_description() {
        let ws = workspace("card");
        set_card(&ws, "p", "couverture", Some("  Couverture du livre 2  "), &[" noël ".into(), "Noël".into(), "".into(), "salon".into()]).unwrap();
        let media = config::load_media(&ws, "p");
        let card = &media.cards["couverture"];
        assert_eq!(card.tags, ["noël", "salon"]);
        assert_eq!(card.description.as_deref(), Some("Couverture du livre 2"));
        let mut images = std::collections::BTreeMap::new();
        images.insert("couverture".to_string(), config::ImageDef { description: "De Claude".into(), ..Default::default() });
        media.apply_cards(&mut images);
        assert_eq!(images["couverture"].description, "Couverture du livre 2");
        assert_eq!(label(&media.folders, Some(card)), " (étiquettes : noël, salon)");
        set_card(&ws, "p", "couverture", None, &[]).unwrap();
        assert!(config::load_media(&ws, "p").cards.is_empty());
        assert!(set_card(&ws, "p", "../x", None, &[]).is_err());
        assert!(save_folder(&ws, "../p", None, "x", "").is_err());
        let _ = fs::remove_dir_all(&ws.root);
    }
}
