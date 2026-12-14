//! Installation autonome : l'app livrée en .dmg (feature `standalone`, construite par la CI) n'a pas
//! de dépôt à côté d'elle. Son dossier de travail est ~/Library/Application Support/Marketing Studio,
//! préparé à chaque lancement à partir des fichiers livrés dans l'app (Contents/Resources/seed) :
//!
//! - les fichiers de l'app (prompts, méthodes marketing, police par défaut, gabarits vidéo, script de rendu, liste des
//!   dépendances du moteur vidéo) sont remplacés à chaque lancement, pour suivre les mises à jour ; le code du
//!   montage modifié à la main est d'abord mis de côté dans data/sauvegardes/ (un montage propre à un projet
//!   va dans config/games/<projet>/montages/, voir montage.rs) ;
//! - ceux de l'utilisateur sont créés vides une seule fois, puis jamais touchés : config/games/
//!   (aucun projet), data/ (aucun historique), .env (secrets vides, droits 600) et
//!   config/studio.json (réglages neutres, copiés par `Workspace::at`).
//!
//! Le moteur vidéo (Remotion et son navigateur sans fenêtre) s'installe avec npm dans ce dossier,
//! sur le Mac même : seul Node.js reste à installer à la main, et npm y met les binaires du bon
//! processeur.

use anyhow::{anyhow, bail, Context, Result};
use std::collections::BTreeMap;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use super::bins;
use super::journal::Logger;
use super::montage::tree_hash;
use super::workspace::Workspace;

/// App construite pour être installée seule (le .dmg de la CI).
pub const STANDALONE: bool = cfg!(feature = "standalone");

/// Fichiers livrés par l'app et remplacés à chaque lancement, relatifs au dossier de travail.
pub const APP_FILES: &[&str] = &[
    "config/prompts",
    "config/methods",
    "config/defaults",
    "config/studio.example.json",
    "scripts/render-video.mjs",
    "scripts/build-montage.mjs",
    "scripts/models",
    "src/video",
    "package.json",
];
/// Le code du montage : mis de côté avant d'être remplacé s'il a été modifié à la main.
const KEPT_IF_CHANGED: &[&str] = &["src/video", "scripts/render-video.mjs", "scripts/build-montage.mjs"];
/// Empreintes de ce code tel que l'app l'a installé, pour reconnaître une modification à la main.
const INSTALLED: &str = ".app-files.json";
/// Où va le code de l'app modifié à la main, avant d'être remplacé.
pub const BACKUPS: &str = "data/sauvegardes";
/// Modèle du .env, livré sans point pour ne pas être un fichier caché dans l'app.
pub const ENV_EXAMPLE: &str = "env.example";

/// Marque laissée dans node_modules : la liste de dépendances avec laquelle le moteur a été installé.
const ENGINE_STAMP: &str = "node_modules/.marketing-studio-engine";

/// ~/Library/Application Support/Marketing Studio
pub fn home_dir() -> PathBuf {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"));
    home.join("Library/Application Support/Marketing Studio")
}

/// Fichiers livrés dans l'app : Contents/MacOS/tool-marketing → Contents/Resources/seed.
pub fn seed_dir() -> Result<PathBuf> {
    let exe = std::env::current_exe().context("Chemin de l'app")?;
    let seed = exe.parent().and_then(Path::parent).map(|contents| contents.join("Resources/seed")).ok_or_else(|| anyhow!("App hors de son paquet .app"))?;
    if !seed.is_dir() {
        bail!("Fichiers de l'app introuvables ({}) : réinstalle Marketing Studio depuis le .dmg", seed.display());
    }
    Ok(seed)
}

/// Prépare le dossier de travail : vide au premier lancement, fichiers de l'app à jour ensuite.
pub fn prepare(root: &Path, seed: &Path) -> Result<()> {
    for dir in ["config/games", "data"] {
        fs::create_dir_all(root.join(dir)).with_context(|| format!("Création de {}", root.join(dir).display()))?;
    }
    let marks_file = root.join(INSTALLED);
    let mut marks: BTreeMap<String, String> = fs::read_to_string(&marks_file).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let stamp = chrono::Local::now().format("%Y-%m-%d %Hh%M %S").to_string();
    for rel in APP_FILES {
        let (src, dst) = (seed.join(rel), root.join(rel));
        let watched = KEPT_IF_CHANGED.contains(rel);
        if watched && changed_by_hand(&src, &dst, marks.get(*rel)) {
            save_aside(root, rel, &stamp).with_context(|| format!("Sauvegarde de {rel}"))?;
        }
        replace(&src, &dst).with_context(|| format!("Installation de {rel}"))?;
        if let Some(h) = watched.then(|| tree_hash(&dst)).flatten() {
            marks.insert(rel.to_string(), h);
        }
    }
    fs::write(&marks_file, serde_json::to_string_pretty(&marks)? + "\n").context("Empreintes des fichiers de l'app")?;
    let env = root.join(".env");
    if !env.exists() {
        fs::copy(seed.join(ENV_EXAMPLE), &env).context("Création du .env")?;
        fs::set_permissions(&env, fs::Permissions::from_mode(0o600)).context("Droits du .env")?;
    }
    Ok(())
}

/// Le fichier (ou dossier) installé diffère de ce que l'app y avait mis. Sans empreinte (première
/// version qui les note), on le compare à celui de l'app : une ancienne version est alors aussi mise de côté.
fn changed_by_hand(src: &Path, dst: &Path, installed: Option<&String>) -> bool {
    let Some(now) = tree_hash(dst) else {
        return false;
    };
    match installed {
        Some(h) => *h != now,
        None => tree_hash(src).as_ref() != Some(&now),
    }
}

/// Copie `rel` dans data/sauvegardes/<date>/, avec un mot d'explication.
fn save_aside(root: &Path, rel: &str, stamp: &str) -> Result<()> {
    let dir = root.join(BACKUPS).join(stamp);
    let (src, dst) = (root.join(rel), dir.join(rel));
    if src.is_dir() {
        copy_dir(&src, &dst)?;
    } else {
        fs::create_dir_all(dst.parent().unwrap_or(&dir))?;
        fs::copy(&src, &dst)?;
    }
    let note = dir.join("LISEZMOI.txt");
    if !note.exists() {
        fs::write(
            &note,
            "Ces fichiers de l'app Marketing Studio avaient été modifiés à la main (ou venaient d'une ancienne version).\n\
             L'app remplace ses propres fichiers à chaque lancement : ils ont été mis de côté ici avant d'être remplacés.\n\n\
             Pour garder un montage vidéo propre à un projet, demande à l'assistant de le reprendre dans\n\
             config/games/<projet>/montages/ : ce dossier-là n'est jamais remplacé.\n",
        )?;
    }
    Ok(())
}

fn replace(src: &Path, dst: &Path) -> Result<()> {
    if src.is_dir() {
        if dst.exists() {
            fs::remove_dir_all(dst)?;
        }
        copy_dir(src, dst)
    } else {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(src, dst).with_context(|| format!("Copie de {}", src.display()))?;
        Ok(())
    }
}

pub(crate) fn copy_dir(src: &Path, dst: &Path) -> Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src).with_context(|| format!("Lecture de {}", src.display()))? {
        let entry = entry?;
        let to = dst.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &to)?;
        } else {
            fs::copy(entry.path(), &to)?;
        }
    }
    Ok(())
}

static ENGINE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static INSTALLING: AtomicBool = AtomicBool::new(false);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);
/// L'étape en cours de l'installation du moteur (son numéro, sur `ENGINE_STEPS`), pour la pastille
/// d'installation et Réglages › Installation.
static STEP: Mutex<Option<(u8, &'static str)>> = Mutex::new(None);
const ENGINE_STEPS: u8 = 2;

fn set_step(step: Option<(u8, &'static str)>) {
    *STEP.lock().unwrap_or_else(|e| e.into_inner()) = step;
}

/// L'état du moteur vidéo, pour la pastille d'installation et Réglages › Installation.
#[derive(Debug, Clone, serde::Serialize)]
pub struct EngineStatus {
    /// ready, installing, failed, missing (pas encore installé), no-node (Node.js manque).
    pub state: &'static str,
    pub step: Option<&'static str>,
    /// Pendant l'installation : l'étape en cours (1, 2…) sur `steps` ; 0 sinon.
    pub index: u8,
    pub steps: u8,
    pub error: Option<String>,
}

pub fn engine_status(ws: &Workspace) -> EngineStatus {
    let state = if engine_ready(ws) {
        "ready"
    } else if INSTALLING.load(Ordering::SeqCst) {
        "installing"
    } else if bins::node().is_none() {
        "no-node"
    } else if LAST_ERROR.lock().unwrap_or_else(|e| e.into_inner()).is_some() {
        "failed"
    } else {
        "missing"
    };
    let current = if state == "installing" { *STEP.lock().unwrap_or_else(|e| e.into_inner()) } else { None };
    let error = if state == "failed" { LAST_ERROR.lock().unwrap_or_else(|e| e.into_inner()).clone() } else { None };
    EngineStatus { state, step: current.map(|(_, s)| s), index: current.map_or(0, |(i, _)| i), steps: ENGINE_STEPS, error }
}

pub fn engine_ready(ws: &Workspace) -> bool {
    ws.root.join("node_modules/@remotion/renderer").exists()
        && (!STANDALONE || fs::read(ws.root.join(ENGINE_STAMP)).ok() == fs::read(ws.root.join("package.json")).ok())
}

/// Le moteur vidéo est prêt ; dans l'app autonome, il s'installe (ou se met à jour) au besoin.
pub async fn ensure_video_engine(ws: &Workspace, log: &mut Logger) -> Result<()> {
    if !STANDALONE {
        if !ws.root.join("node_modules/@remotion/renderer").exists() {
            bail!("Dépendances Node absentes : lance « npm install » dans {}", ws.root.display());
        }
        return Ok(());
    }
    let _one_at_a_time = ENGINE.lock().await;
    if engine_ready(ws) {
        return Ok(());
    }
    log.info("Installation du moteur vidéo (Remotion), une seule fois : quelques minutes…");
    INSTALLING.store(true, Ordering::SeqCst);
    let result = install_engine(ws).await;
    INSTALLING.store(false, Ordering::SeqCst);
    *LAST_ERROR.lock().unwrap_or_else(|e| e.into_inner()) = result.as_ref().err().map(|e| format!("{e:#}"));
    result?;
    log.info("Moteur vidéo installé.");
    Ok(())
}

async fn install_engine(ws: &Workspace) -> Result<()> {
    let npm = bins::npm().ok_or_else(|| anyhow!("Node.js introuvable : installe-le depuis nodejs.org, puis relance l'app"))?;
    let node = bins::node().ok_or_else(|| anyhow!("Node.js introuvable : installe-le depuis nodejs.org, puis relance l'app"))?;
    let result = async {
        set_step(Some((1, "Bibliothèques de Remotion (npm, environ 170 Mo)")));
        run(ws, &npm, &["install", "--omit=dev", "--no-audit", "--no-fund", "--loglevel=error"], "npm install").await?;
        // Le navigateur sans fenêtre de Remotion : rendu des vidéos et impression des carrousels.
        set_step(Some((2, "Navigateur de rendu (environ 190 Mo)")));
        let script = "import { ensureBrowser } from '@remotion/renderer'; await ensureBrowser();";
        run(ws, &node, &["--input-type=module", "-e", script], "Navigateur de rendu").await?;
        fs::copy(ws.root.join("package.json"), ws.root.join(ENGINE_STAMP)).context("Marque du moteur vidéo")?;
        Ok(())
    }
    .await;
    set_step(None);
    result
}

async fn run(ws: &Workspace, program: &Path, args: &[&str], what: &str) -> Result<()> {
    let out = tokio::process::Command::new(program)
        .args(args)
        .current_dir(&ws.root)
        .env("PATH", bins::tool_path())
        .stdin(Stdio::null())
        .output()
        .await
        .with_context(|| format!("Lancement de {}", program.display()))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let tail: Vec<&str> = stderr.lines().filter(|l| !l.trim().is_empty()).collect();
        bail!("{what} a échoué : {}", tail[tail.len().saturating_sub(6)..].join("\n"));
    }
    Ok(())
}

/// Ce qui empêche encore les vidéos, pour l'écran Aujourd'hui (rien hors de l'app autonome).
pub fn video_engine_problem(ws: &Workspace) -> Option<String> {
    // Sans Node.js, l'alerte « Node.js introuvable » suffit.
    if !STANDALONE || engine_ready(ws) || bins::node().is_none() {
        return None;
    }
    if INSTALLING.load(Ordering::SeqCst) {
        return Some("Installation du moteur vidéo en cours (premier lancement, quelques minutes) : les vidéos se feront ensuite.".into());
    }
    let last = LAST_ERROR.lock().unwrap_or_else(|e| e.into_inner()).clone();
    Some(match last {
        Some(e) => format!("Le moteur vidéo ne s'est pas installé : {e}. Nouvel essai au prochain rendu."),
        None => "Moteur vidéo pas encore installé : il s'installera au prochain rendu.".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;
    use std::collections::BTreeSet;

    fn repo() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
    }

    /// Les ressources de tauri.standalone.conf.json, telles qu'elles arrivent dans Contents/Resources.
    fn bundled() -> Vec<(PathBuf, String)> {
        let conf: Value = serde_json::from_str(&fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("tauri.standalone.conf.json")).unwrap()).unwrap();
        conf["bundle"]["resources"]
            .as_object()
            .unwrap()
            .iter()
            .map(|(src, dst)| (Path::new(env!("CARGO_MANIFEST_DIR")).join(src), dst.as_str().unwrap().to_string()))
            .collect()
    }

    /// Une graine comme celle du .dmg, construite à partir des ressources déclarées.
    fn seed_at(dir: &Path) {
        for (src, dst) in bundled() {
            replace(&src, &dir.join(dst.strip_prefix("seed/").unwrap())).unwrap();
        }
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tm-install-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    /// La configuration du .dmg livre exactement ce que `prepare` installe.
    #[test]
    fn the_bundle_ships_every_app_file() {
        let targets: BTreeSet<String> = bundled().into_iter().map(|(_, dst)| dst).collect();
        let mut expected: BTreeSet<String> = APP_FILES.iter().map(|f| format!("seed/{f}")).collect();
        expected.insert(format!("seed/{ENV_EXAMPLE}"));
        assert_eq!(targets, expected);
        for (src, _) in bundled() {
            assert!(src.exists(), "{} manque", src.display());
        }
    }

    /// Premier lancement : rien de l'utilisateur, un .env vide et privé, des réglages neutres.
    #[test]
    fn first_launch_makes_an_empty_workspace() {
        let dir = scratch("first");
        let (seed, root) = (dir.join("seed"), dir.join("Marketing Studio"));
        seed_at(&seed);
        prepare(&root, &seed).unwrap();
        let ws = Workspace::at(&root).unwrap();

        let env = root.join(".env");
        assert_eq!(fs::metadata(&env).unwrap().permissions().mode() & 0o777, 0o600);
        assert_eq!(fs::read_to_string(&env).unwrap(), fs::read_to_string(repo().join(".env.example")).unwrap());
        assert!(crate::engine::config::api_key(&ws).is_none());
        assert_eq!(fs::read_dir(root.join("config/games")).unwrap().count(), 0);
        assert_eq!(fs::read_dir(root.join("data")).unwrap().count(), 0);
        let studio = crate::engine::config::load_studio(&ws).unwrap();
        assert!(studio.games.is_empty());
        assert!(root.join("config/prompts/generate-posts.md").is_file());
        assert!(root.join("src/video/index.ts").is_file());
        let _ = fs::remove_dir_all(&dir);
    }

    /// Mise à jour : les fichiers de l'app sont remplacés, ceux de l'utilisateur restent.
    #[test]
    fn an_update_keeps_the_user_files() {
        let dir = scratch("update");
        let (seed, root) = (dir.join("seed"), dir.join("Marketing Studio"));
        seed_at(&seed);
        prepare(&root, &seed).unwrap();
        Workspace::at(&root).unwrap();
        fs::write(root.join(".env"), "GOOGLE_CLIENT_ID=le-mien\n").unwrap();
        fs::write(root.join("config/studio.json"), r#"{"studio":"Écrivons une histoire","games":[]}"#).unwrap();
        fs::create_dir_all(root.join("config/games/ecrivons")).unwrap();
        fs::write(root.join("data/state.json"), "{}").unwrap();
        fs::write(root.join("config/prompts/ancien.md"), "retiré de l'app").unwrap();
        fs::write(root.join("scripts/render-video.mjs"), "// vieille version").unwrap();

        prepare(&root, &seed).unwrap();
        assert_eq!(fs::read_to_string(root.join(".env")).unwrap(), "GOOGLE_CLIENT_ID=le-mien\n");
        assert!(fs::read_to_string(root.join("config/studio.json")).unwrap().contains("Écrivons"));
        assert!(root.join("config/games/ecrivons").is_dir());
        assert!(root.join("data/state.json").is_file());
        assert!(!root.join("config/prompts/ancien.md").exists());
        assert_eq!(fs::read_to_string(root.join("scripts/render-video.mjs")).unwrap(), fs::read_to_string(repo().join("scripts/render-video.mjs")).unwrap());
        let _ = fs::remove_dir_all(&dir);
    }

    /// Le code du montage modifié à la main est mis de côté avant d'être remplacé ; celui de l'app, non.
    #[test]
    fn hand_edits_of_the_montage_code_are_saved_aside() {
        let dir = scratch("aside");
        let (seed, root) = (dir.join("seed"), dir.join("Marketing Studio"));
        seed_at(&seed);
        let saved = || root.join(BACKUPS);
        prepare(&root, &seed).unwrap();
        prepare(&root, &seed).unwrap();
        assert!(!saved().exists(), "rien n'a été modifié");

        fs::write(root.join("src/video/ShortVideo.tsx"), "// carnet").unwrap();
        fs::write(root.join("src/video/Carnet.tsx"), "// nouveau").unwrap();
        prepare(&root, &seed).unwrap();
        let stamp = fs::read_dir(saved()).unwrap().flatten().next().unwrap().path();
        assert_eq!(fs::read_to_string(stamp.join("src/video/ShortVideo.tsx")).unwrap(), "// carnet");
        assert!(stamp.join("src/video/Carnet.tsx").is_file());
        assert!(stamp.join("LISEZMOI.txt").is_file());
        assert!(!stamp.join("scripts").exists(), "seul ce qui a changé est mis de côté");
        assert!(!root.join("src/video/Carnet.tsx").exists());
        assert_eq!(fs::read_to_string(root.join("src/video/ShortVideo.tsx")).unwrap(), fs::read_to_string(repo().join("src/video/ShortVideo.tsx")).unwrap());

        // Un dossier d'une version qui ne notait pas les empreintes : comparé à celui de l'app.
        fs::remove_dir_all(saved()).unwrap();
        fs::remove_file(root.join(INSTALLED)).unwrap();
        prepare(&root, &seed).unwrap();
        assert!(!saved().exists(), "identique à celui de l'app");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Essai réel, avec npm et le réseau, dans un dossier vierge :
    /// `cargo test --lib --features standalone live_video_engine -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn live_video_engine_installs_in_a_blank_workspace() {
        assert!(STANDALONE, "à lancer avec --features standalone");
        let dir = scratch("engine");
        let (seed, root) = (dir.join("seed"), dir.join("Marketing Studio"));
        seed_at(&seed);
        prepare(&root, &seed).unwrap();
        let ws = Workspace::at(&root).unwrap();
        assert!(video_engine_problem(&ws).is_some());
        let mut log = Logger::new(&ws);
        ensure_video_engine(&ws, &mut log).await.unwrap();
        assert!(engine_ready(&ws));
        assert!(crate::engine::bins::headless_browser(&ws.root).is_some_and(|b| b.starts_with(&ws.root)));
        assert!(root.join("node_modules/@fontsource/geist/files/geist-latin-400-normal.woff2").is_file());
        assert_eq!(video_engine_problem(&ws), None);
        let _ = fs::remove_dir_all(&dir);
    }

    /// Le moteur vidéo livré a les versions du dépôt et tout ce que les gabarits importent.
    #[test]
    fn the_video_engine_matches_the_repo() {
        let read = |p: PathBuf| serde_json::from_str::<Value>(&fs::read_to_string(p).unwrap()).unwrap();
        let engine = read(Path::new(env!("CARGO_MANIFEST_DIR")).join("standalone/video-engine.json"));
        let root = read(repo().join("package.json"));
        let deps = engine["dependencies"].as_object().unwrap();
        for (name, version) in deps {
            assert_eq!(Some(version), root["dependencies"].get(name), "{name} : version différente du package.json du dépôt");
        }
        let mut sources = vec![repo().join("scripts/render-video.mjs")];
        sources.extend(fs::read_dir(repo().join("src/video")).unwrap().flatten().map(|e| e.path()));
        for file in sources {
            for line in fs::read_to_string(&file).unwrap().lines() {
                // `import … from '…'`, ou la fin d'un import sur plusieurs lignes : `} from '…'`.
                let line = line.trim();
                if !(line.starts_with("import ") || line.starts_with('}')) {
                    continue;
                }
                let Some(spec) = line.split(" from '").nth(1).and_then(|s| s.split('\'').next()) else {
                    continue;
                };
                // `@studio/…` : les alias que render-video.mjs donne au montage d'un projet.
                if spec.starts_with('.') || spec.starts_with("node:") || spec.starts_with("@studio/") {
                    continue;
                }
                let package =
                    if spec.starts_with('@') { spec.splitn(3, '/').take(2).collect::<Vec<_>>().join("/") } else { spec.split('/').next().unwrap().to_string() };
                assert!(deps.contains_key(&package), "{} importe {package}, absent de standalone/video-engine.json", file.display());
            }
        }
        // Police des carrousels, lue dans node_modules.
        assert!(deps.contains_key("@fontsource/geist"));
    }
}
