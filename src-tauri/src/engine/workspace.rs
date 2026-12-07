use anyhow::{bail, Context, Result};
use std::path::{Path, PathBuf};

use super::install;

/// Dossier de travail : config/ (jeux, posts, prompts), data/ (assets, rendus, état, journaux).
#[derive(Debug, Clone)]
pub struct Workspace {
    pub root: PathBuf,
}

impl Workspace {
    /// `MARKETING_HOME` si défini ; sinon, pour l'app installée seule (.dmg), son dossier dans
    /// ~/Library/Application Support, préparé au passage ; sinon le dossier du projet (parent de src-tauri).
    pub fn locate() -> Result<Self> {
        if let Some(root) = std::env::var_os("MARKETING_HOME") {
            return Self::at(Path::new(&root));
        }
        if install::STANDALONE && !cfg!(test) {
            let root = install::home_dir();
            install::prepare(&root, &install::seed_dir()?).with_context(|| format!("Préparation de {}", root.display()))?;
            return Self::at(&root);
        }
        Self::at(&Path::new(env!("CARGO_MANIFEST_DIR")).join(".."))
    }

    pub fn at(root: &Path) -> Result<Self> {
        let root = root.canonicalize().with_context(|| format!("Dossier de travail introuvable : {}", root.display()))?;
        let studio = root.join("config/studio.json");
        let example = root.join("config/studio.example.json");
        if !studio.exists() && example.exists() {
            // Premier lancement : réglages neutres, que l'utilisateur complète dans l'app. Copie puis
            // renommage, pour qu'un autre processus ne lise jamais un studio.json à moitié écrit.
            static COPIES: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let n = COPIES.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let tmp = root.join(format!("config/studio.json.{}-{n}.tmp", std::process::id()));
            std::fs::copy(&example, &tmp).with_context(|| format!("Copie de {}", example.display()))?;
            std::fs::rename(&tmp, &studio).with_context(|| format!("Création de {}", studio.display()))?;
        }
        if !studio.exists() {
            bail!("{} ne contient pas config/studio.json", root.display());
        }
        Ok(Self { root })
    }

    pub fn config(&self) -> PathBuf {
        self.root.join("config")
    }
    pub fn game_dir(&self, game_id: &str) -> PathBuf {
        self.config().join("games").join(game_id)
    }
    pub fn data(&self) -> PathBuf {
        self.root.join("data")
    }
    pub fn assets(&self) -> PathBuf {
        self.data().join("assets")
    }
    pub fn renders(&self, game_id: &str) -> PathBuf {
        self.data().join("renders").join(game_id)
    }
    pub fn music(&self) -> PathBuf {
        self.data().join("music")
    }
    pub fn tmp(&self) -> PathBuf {
        self.data().join("tmp")
    }
    pub fn logs(&self) -> PathBuf {
        self.data().join("logs")
    }
    pub fn state_file(&self) -> PathBuf {
        self.data().join("state.json")
    }
    pub fn env_file(&self) -> PathBuf {
        self.root.join(".env")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un clone n'a que studio.example.json : l'app en fait son studio.json, qui se charge.
    #[test]
    fn first_launch_starts_from_the_example() {
        let root = std::env::temp_dir().join(format!("tm-ws-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("config")).unwrap();
        let example = Path::new(env!("CARGO_MANIFEST_DIR")).join("../config/studio.example.json");
        std::fs::copy(&example, root.join("config/studio.example.json")).unwrap();
        let ws = Workspace::at(&root).unwrap();
        let studio = crate::engine::config::load_studio(&ws).unwrap();
        assert!(studio.games.is_empty());
        assert!(studio.studio_profile.is_none());
        let _ = std::fs::remove_dir_all(&root);
    }
}
