//! Récupérer un fichier de la médiathèque : une copie dans ~/Downloads. Vaut pour les visuels et clips
//! décrits (leur id), comme pour ceux qui attendent encore l'analyse : images de Codex (`@generated/…`),
//! fichiers ajoutés (`@medias/…`) ou trouvés dans les dossiers du projet (leur chemin).

use anyhow::{anyhow, bail, Context, Result};
use std::fs;
use std::path::PathBuf;

use super::super::config::{self, Game};
use super::super::workspace::Workspace;

/// Le fichier d'un élément de la médiathèque, s'il existe.
pub fn file_of(ws: &Workspace, game: &Game, reference: &str) -> Option<PathBuf> {
    let r = reference.trim();
    if r.is_empty() || r.contains("..") {
        return None;
    }
    let file = match game.images.get(r) {
        Some(def) => def.file.replace("{lang}", &game.language),
        None if r.starts_with(config::GENERATED) || r.starts_with(config::IMPORTED) => r.to_string(),
        // Un fichier des dossiers du projet pas encore analysé : seulement s'il est bien de la médiathèque.
        None if super::candidates(ws, game).iter().any(|c| c.file == r) => r.to_string(),
        None => return None,
    };
    config::image_path(ws, game, &file).canonicalize().ok().filter(|p| p.is_file())
}

/// Copie le fichier dans `dir` sans écraser ce qui y est déjà (« -2 », « -3 »…) ; renvoie la copie.
fn copy_into(src: &std::path::Path, dir: &std::path::Path, project: &str) -> Result<PathBuf> {
    fs::create_dir_all(dir)?;
    let stem = src.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "image".into());
    let ext = src.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let base = if stem.starts_with(project) { stem } else { format!("{project}-{stem}") };
    let dest = (1..)
        .map(|n| dir.join(if n == 1 { format!("{base}{ext}") } else { format!("{base}-{n}{ext}") }))
        .find(|p| !p.exists())
        .ok_or_else(|| anyhow!("Pas de nom libre dans {}", dir.display()))?;
    fs::copy(src, &dest).with_context(|| format!("Copie dans {}", dir.display()))?;
    Ok(dest)
}

/// Une copie du fichier dans ~/Downloads ; renvoie son chemin.
pub fn download(ws: &Workspace, game_id: &str, reference: &str) -> Result<PathBuf> {
    let game = config::load_game(ws, game_id)?;
    let Some(src) = file_of(ws, &game, reference) else {
        bail!("Fichier introuvable dans la médiathèque : {reference}");
    };
    copy_into(&src, &super::super::unlinked::downloads_dir()?, game_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_without_overwriting() {
        let tmp = std::env::temp_dir().join(format!("tm-download-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        let src = tmp.join("dispo-codex.png");
        fs::write(&src, b"png").unwrap();
        let out = tmp.join("out");
        let a = copy_into(&src, &out, "qatlr").unwrap();
        let b = copy_into(&src, &out, "qatlr").unwrap();
        assert_eq!(a.file_name().unwrap(), "qatlr-dispo-codex.png");
        assert_eq!(b.file_name().unwrap(), "qatlr-dispo-codex-2.png");
        assert_eq!(fs::read(&b).unwrap(), b"png");
        let named = tmp.join("qatlr-affiche.png");
        fs::write(&named, b"x").unwrap();
        assert_eq!(copy_into(&named, &out, "qatlr").unwrap().file_name().unwrap(), "qatlr-affiche.png");
        let _ = fs::remove_dir_all(&tmp);
    }
}
