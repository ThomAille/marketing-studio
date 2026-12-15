//! Reprise du code vidéo retouché à la main. Avant la 0.5.1, l'assistant pouvait modifier le montage
//! de l'app (src/video) pour donner un style aux vidéos ; l'app remet ses propres fichiers à chaque
//! lancement et met l'ancien code de côté dans data/sauvegardes/<date>/ (install.rs). Sans reprise,
//! les vidéos suivantes partaient avec le montage de l'app, sans que personne ne le sache.
//!
//! Ici, la dernière sauvegarde de src/video qui n'est pas une version livrée de l'app devient le
//! montage (montage.rs) de chaque projet vidéo qui n'a pas encore le sien :
//! config/games/<projet>/montages/<nom>/ (le code repris) et <nom>.tsx (son ShortVideo). Il n'est
//! choisi (game.json › montage) que s'il compile ; sinon il reste dans le dossier et le journal le
//! dit. Une sauvegarde n'est examinée qu'une fois : REPRIS.txt, dans son dossier, dit ce qui en a été fait.

use anyhow::{Context, Result};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

use super::config;
use super::install;
use super::journal::Logger;
use super::montage::{self, tree_hash};
use super::workspace::Workspace;

/// Empreintes (montage::tree_hash) de src/video tel que l'app l'a livré, version par version. Depuis
/// la 0.5.1, l'app note celle qu'elle installe et ne met de côté qu'un code changé à la main : il
/// n'y a plus à compléter cette liste.
const STOCK: &[&str] = &[
    "01a635f2bb4d07e3", // v0.2.0 à v0.5.0
    "82df624091c172cd", // v0.5.1
];
/// Marque d'une sauvegarde déjà examinée.
const DONE: &str = "REPRIS.txt";

/// Ce qu'une reprise a fait.
#[derive(Debug, Default, PartialEq)]
pub struct Rescue {
    pub montage: String,
    /// Projets qui montent désormais leurs vidéos avec le code repris.
    pub chosen: Vec<String>,
    /// Projets où il ne compile pas : (projet, erreur).
    pub failed: Vec<(String, String)>,
}

/// Reprend le code retouché, s'il y en a, et le note au journal. Sans moteur vidéo, attend le prochain appel.
pub fn run(ws: &Workspace, log: &mut Logger) {
    if !install::engine_ready(ws) {
        return;
    }
    match rescue(ws, |file| montage::preview_code(ws, file, &montage::signature(file)).map(|_| ())) {
        Ok(None) => {}
        Ok(Some(r)) => {
            if !r.chosen.is_empty() {
                log.info(format!(
                    "Montage retouché à la main repris (« {} ») : les vidéos pas encore parties de {} sont refaites avec, comme avant la mise à jour",
                    r.montage,
                    r.chosen.join(", ")
                ));
            }
            for (project, e) in &r.failed {
                log.warn(format!("{project} : le montage retouché à la main (« {} ») ne compile plus, il n'est pas utilisé — {e}", r.montage));
            }
        }
        Err(e) => log.error(format!("Reprise du montage retouché : {e:#}")),
    }
}

/// `compiles` : le montage d'un projet compile (le lecteur de l'Atelier et le rendu le monteront).
pub fn rescue(ws: &Workspace, compiles: impl Fn(&Path) -> Result<()>) -> Result<Option<Rescue>> {
    let backups = ws.root.join(install::BACKUPS);
    let mut todo: Vec<PathBuf> =
        fs::read_dir(&backups).into_iter().flatten().flatten().map(|e| e.path()).filter(|d| d.join("src/video").is_dir() && !d.join(DONE).exists()).collect();
    if todo.is_empty() {
        return Ok(None);
    }
    // Les dossiers s'appellent « AAAA-MM-JJ HHhMM SS » : l'ordre des noms est celui des dates.
    todo.sort();
    let hand_made = todo.iter().rev().find(|d| tree_hash(&d.join("src/video")).is_some_and(|h| !STOCK.contains(&h.as_str()))).cloned();
    let Some(source) = hand_made else {
        for d in &todo {
            fs::write(d.join(DONE), "Code de l'app tel qu'il était livré : rien à reprendre.\n")?;
        }
        return Ok(None);
    };
    let stamp = source.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string();
    let base = format!("repris-{}", stamp.chars().filter(char::is_ascii_digit).take(8).collect::<String>());
    let mut report = Rescue::default();
    let studio = config::load_studio(ws)?;
    for id in &studio.games {
        let game = config::load_game(ws, id)?;
        if !game.makes_videos() || game.montage.as_deref().is_some_and(|m| !m.trim().is_empty()) {
            continue;
        }
        let dir = montage::dir(ws, id);
        let name = (1..)
            .map(|n| if n == 1 { base.clone() } else { format!("{base}-{n}") })
            .find(|n| !dir.join(n).exists() && !dir.join(format!("{n}.tsx")).exists())
            .unwrap_or_default();
        install::copy_dir(&source.join("src/video"), &dir.join(&name)).with_context(|| format!("Copie du code repris dans {}", dir.display()))?;
        let file = dir.join(format!("{name}.tsx"));
        fs::write(
            &file,
            format!(
                "// Montage repris tout seul par l'app : son code vidéo avait été retouché à la main, puis mis de côté\n\
                 // par la mise à jour (data/sauvegardes/{stamp}/). Le code repris est dans le dossier « {name}/ » à côté.\n\
                 // Pour revenir au montage de l'app, retire \"montage\": \"{name}\" de game.json.\n\
                 export {{ ShortVideo as default }} from './{name}/ShortVideo';\n"
            ),
        )?;
        report.montage = name.clone();
        match compiles(&file) {
            Ok(()) => {
                choose(ws, id, &name)?;
                report.chosen.push(game.name.clone());
            }
            Err(e) => report.failed.push((game.name.clone(), format!("{e:#}"))),
        }
    }
    let note = match (&report.chosen[..], &report.failed[..]) {
        ([], []) => "Code retouché à la main : aucun projet vidéo sans montage à qui le rendre.\n".to_string(),
        (chosen, failed) => format!(
            "Code retouché à la main, repris dans config/games/<projet>/{}/{}.tsx.\nUtilisé par : {}.\nNe compile pas pour : {}.\n",
            montage::DIR,
            report.montage,
            if chosen.is_empty() { "aucun projet".into() } else { chosen.join(", ") },
            if failed.is_empty() { "aucun".into() } else { failed.iter().map(|(p, _)| p.as_str()).collect::<Vec<_>>().join(", ") },
        ),
    };
    for d in &todo {
        let text = if *d == source { note.clone() } else { "Une sauvegarde plus récente a été reprise à sa place.\n".to_string() };
        fs::write(d.join(DONE), text)?;
    }
    Ok(Some(report))
}

/// game.json › montage, sans toucher au reste du fichier.
fn choose(ws: &Workspace, id: &str, name: &str) -> Result<()> {
    let path = ws.game_dir(id).join("game.json");
    let mut raw: Value = serde_json::from_str(&fs::read_to_string(&path)?).with_context(|| format!("JSON invalide dans {}", path.display()))?;
    raw["montage"] = Value::String(name.to_string());
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&raw)? + "\n")?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::editor;

    /// tree_hash calcule les empreintes de STOCK comme le script qui les a tirées des versions livrées.
    #[test]
    fn the_stock_fingerprints_use_the_same_hash() {
        let dir = std::env::temp_dir().join(format!("tm-stock-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("ShortVideo.tsx"), "export const ShortVideo = () => null;\n").unwrap();
        fs::write(dir.join("types.ts"), "export type VideoProps = {};\n").unwrap();
        fs::write(dir.join(".DS_Store"), "ignoré").unwrap();
        assert_eq!(tree_hash(&dir).as_deref(), Some("9f64ba9c3b18e2db"));
        let _ = fs::remove_dir_all(&dir);
    }

    fn workspace(name: &str) -> (Workspace, PathBuf) {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-rescue-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        // Le vrai studio.json, sans ses projets : leurs dossiers ne sont pas copiés, le test crée les siens.
        let mut studio: serde_json::Value = serde_json::from_str(&fs::read_to_string(real.config().join("studio.json")).unwrap()).unwrap();
        studio["games"] = serde_json::json!([]);
        fs::write(tmp.join("config/studio.json"), serde_json::to_string_pretty(&studio).unwrap()).unwrap();
        (Workspace::at(&tmp).unwrap(), real.root)
    }

    fn project(ws: &Workspace, name: &str, formats: &[&str]) -> String {
        let mut form = editor::blank_form();
        form.name = name.into();
        form.kind = "activite".into();
        form.formats = formats.iter().map(|f| f.to_string()).collect();
        form.platforms = vec!["instagram".into()];
        editor::save(ws, &form).unwrap()
    }

    #[test]
    fn hand_edits_become_the_montage_of_video_projects() {
        let (ws, repo) = workspace("main");
        let video = project(&ws, "Histoires", &["video"]);
        let images = project(&ws, "Carnet", &["photo"]);
        // Sauvegarde d'un code livré (rien à reprendre), puis d'un code retouché.
        let stock = ws.root.join(install::BACKUPS).join("2026-12-14 17h00 01");
        install::copy_dir(&repo.join("src/video"), &stock.join("src/video")).unwrap();
        let edited = ws.root.join(install::BACKUPS).join("2026-12-14 18h02 33");
        install::copy_dir(&repo.join("src/video"), &edited.join("src/video")).unwrap();
        fs::write(edited.join("src/video/accent.ts"), "export const underline = true;\n").unwrap();

        let r = rescue(&ws, |_| Ok(())).unwrap().unwrap();
        assert_eq!(r.montage, "repris-20261214");
        assert_eq!(r.chosen, vec!["Histoires".to_string()], "seul le projet vidéo le reçoit");
        let game = config::load_game(&ws, &video).unwrap();
        assert_eq!(game.montage.as_deref(), Some("repris-20261214"));
        assert!(montage::of(&ws, &game).unwrap().is_some());
        assert!(montage::dir(&ws, &video).join("repris-20261214/accent.ts").is_file());
        assert!(config::load_game(&ws, &images).unwrap().montage.is_none());
        assert!(stock.join(DONE).exists() && edited.join(DONE).exists());
        assert_eq!(rescue(&ws, |_| Ok(())).unwrap(), None, "une sauvegarde n'est reprise qu'une fois");
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn a_montage_that_does_not_compile_is_kept_but_not_chosen() {
        let (ws, repo) = workspace("broken");
        let video = project(&ws, "Histoires", &["video"]);
        let edited = ws.root.join(install::BACKUPS).join("2026-12-14 18h02 33");
        install::copy_dir(&repo.join("src/video"), &edited.join("src/video")).unwrap();
        fs::write(edited.join("src/video/ShortVideo.tsx"), "export const Autre = 1;\n").unwrap();
        let r = rescue(&ws, |_| anyhow::bail!("ShortVideo introuvable")).unwrap().unwrap();
        assert!(r.chosen.is_empty() && r.failed.len() == 1);
        assert!(config::load_game(&ws, &video).unwrap().montage.is_none(), "le montage de l'app reste");
        assert!(montage::dir(&ws, &video).join("repris-20261214.tsx").is_file());
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn a_stock_backup_is_left_alone() {
        let (ws, repo) = workspace("stock");
        // Le code du dépôt est celui livré en 0.5.1 tant qu'il ne change pas ; après, ce test n'a plus d'objet.
        if !tree_hash(&repo.join("src/video")).is_some_and(|h| STOCK.contains(&h.as_str())) {
            return;
        }
        let video = project(&ws, "Histoires", &["video"]);
        let stock = ws.root.join(install::BACKUPS).join("2026-12-14 17h00 01");
        install::copy_dir(&repo.join("src/video"), &stock.join("src/video")).unwrap();
        assert_eq!(rescue(&ws, |_| Ok(())).unwrap(), None);
        assert!(config::load_game(&ws, &video).unwrap().montage.is_none());
        assert!(stock.join(DONE).exists());
        let _ = fs::remove_dir_all(&ws.root);
    }
}
