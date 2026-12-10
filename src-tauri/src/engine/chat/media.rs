//! Images, vidéos et sons d'une conversation : ceux que Claude dépose dans `generated/` pendant un tour
//! (montrés d'office) et ceux qu'il cite dans son texte, par leur chemin ou celui de leur dossier.

use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use super::super::config::{self, Game};
use super::super::workspace::Workspace;
use super::project_of;

/// Ce que la fenêtre de l'app sait afficher ou jouer.
const IMAGES: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "svg"];
const VIDEOS: &[&str] = &["mp4", "mov", "m4v", "webm"];
const SOUNDS: &[&str] = &["mp3", "wav", "m4a", "aac", "flac", "aiff"];

/// Au-delà, le reste d'une demande ou d'un dossier n'est pas lu.
const MAX_CITES: usize = 500;
const MAX_PER_FOLDER: usize = 100;
/// Un fichier modifié à l'instant est peut-être encore en train de s'écrire.
const SETTLED_MS: u64 = 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Image,
    Video,
    Audio,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MediaFile {
    pub path: String,
    pub kind: Kind,
    /// Date de modification (ms) : un fichier refait sous le même nom se recharge.
    pub stamp: u64,
    /// Affiche d'une vidéo, quand le rendu en a laissé une à côté (même nom, en .jpg).
    pub poster: Option<String>,
}

/// Ce qu'une citation de Claude désigne : un fichier, les médias d'un dossier, ou rien.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Cited {
    pub cite: String,
    pub folder: bool,
    pub files: Vec<MediaFile>,
}

pub fn kind_of(path: &Path) -> Option<Kind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    let is = |list: &[&str]| list.contains(&ext.as_str());
    if is(IMAGES) {
        Some(Kind::Image)
    } else if is(VIDEOS) {
        Some(Kind::Video)
    } else {
        is(SOUNDS).then_some(Kind::Audio)
    }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn stamp_of(path: &Path) -> Option<u64> {
    let meta = fs::metadata(path).ok().filter(|m| m.is_file())?;
    Some(meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

fn hidden(path: &Path) -> bool {
    path.file_name().is_none_or(|n| n.to_string_lossy().starts_with('.'))
}

/// Les médias des dossiers `generated/` des projets et de leurs sous-dossiers, avec leur date.
pub fn made(ws: &Workspace, games: &[String]) -> BTreeMap<PathBuf, u64> {
    fn walk(dir: &Path, depth: usize, out: &mut BTreeMap<PathBuf, u64>) {
        for path in fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| !hidden(p)) {
            if path.is_dir() {
                if depth > 0 {
                    walk(&path, depth - 1, out);
                }
            } else if kind_of(&path).is_some() {
                out.extend(stamp_of(&path).map(|stamp| (path, stamp)));
            }
        }
    }
    let mut out = BTreeMap::new();
    for id in games {
        walk(&config::generated_dir(ws, id), 2, &mut out);
    }
    out
}

/// Les médias nouveaux ou refaits depuis `seen`, mis à jour au passage. Un fichier encore en train de
/// s'écrire attend la fois suivante, sauf si c'est la `last`.
pub fn fresh(ws: &Workspace, games: &[String], seen: &mut BTreeMap<PathBuf, u64>, last: bool) -> Vec<String> {
    let mut now = made(ws, games);
    let limit = now_ms().saturating_sub(SETTLED_MS);
    now.retain(|path, stamp| last || *stamp <= limit || seen.get(path) == Some(stamp));
    let new = now.iter().filter(|(path, stamp)| seen.get(*path) != Some(*stamp)).map(|(path, _)| path.to_string_lossy().into_owned()).collect();
    *seen = now;
    new
}

fn media_file(path: &Path) -> Option<MediaFile> {
    let kind = kind_of(path)?;
    let path = path.canonicalize().ok()?;
    let poster = Some(path.with_extension("jpg")).filter(|p| kind == Kind::Video && p.is_file());
    Some(MediaFile { stamp: stamp_of(&path)?, kind, poster: poster.map(|p| p.to_string_lossy().into_owned()), path: path.to_string_lossy().into_owned() })
}

/// Les médias d'un dossier, par nom, sans les affiches de ses vidéos.
fn folder_files(dir: &Path) -> Vec<MediaFile> {
    let mut paths: Vec<PathBuf> = fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| !hidden(p)).collect();
    paths.sort();
    let files: Vec<MediaFile> = paths.iter().filter_map(|p| media_file(p)).take(MAX_PER_FOLDER).collect();
    let posters: Vec<String> = files.iter().filter_map(|f| f.poster.clone()).collect();
    files.into_iter().filter(|f| !posters.contains(&f.path)).collect()
}

/// Où peut être ce que Claude cite : chemin absolu, dossier de travail, dossier du projet (ou
/// `@generated/…`, `@medias/…`), et pour un nom seul, les images générées et les fichiers ajoutés.
fn places(ws: &Workspace, games: &[Game], cite: &str) -> Vec<PathBuf> {
    if let Some(rest) = cite.strip_prefix("~/") {
        return std::env::var_os("HOME").map(|h| Path::new(&h).join(rest)).into_iter().collect();
    }
    if cite.starts_with('/') {
        return vec![cite.into()];
    }
    let mut out = vec![ws.root.join(cite)];
    for game in games {
        if !cite.contains('/') {
            let generated = config::generated_dir(ws, &game.id);
            out.extend([generated.join(cite), generated.join("essais").join(cite), config::imports_dir(ws, &game.id).join(cite)]);
        } else {
            out.extend([config::image_path(ws, game, cite), ws.game_dir(&game.id).join(cite)]);
        }
    }
    out
}

fn find_one(ws: &Workspace, games: &[Game], cite: &str) -> Cited {
    let clean = cite.trim().trim_start_matches("file://");
    let places = if clean.is_empty() || clean.len() > 1000 { vec![] } else { places(ws, games, clean) };
    if let Some(file) = places.iter().find_map(|p| media_file(p)) {
        return Cited { cite: cite.into(), folder: false, files: vec![file] };
    }
    // Un dossier n'est lu que dans le dossier de travail : ailleurs (Téléchargements, Bureau…), macOS
    // demanderait une autorisation à l'utilisateur pour une simple phrase de Claude.
    let inside = |p: &PathBuf| p.canonicalize().ok().filter(|d| d.is_dir() && d.starts_with(&ws.root) && *d != ws.root);
    let files = if clean.contains('/') { places.iter().find_map(inside).map(|d| folder_files(&d)).unwrap_or_default() } else { vec![] };
    Cited { cite: cite.into(), folder: true, files }
}

/// Ce que désigne chaque citation d'une conversation, dans l'ordre demandé.
pub fn find(ws: &Workspace, context: &str, cites: &[String]) -> Vec<Cited> {
    let project = project_of(context);
    let ids = config::load_studio(ws).map(|s| s.games).unwrap_or_default();
    let games: Vec<Game> = ids.iter().filter(|g| project == "studio" || *g == project).filter_map(|id| config::load_game(ws, id).ok()).collect();
    cites.iter().take(MAX_CITES).map(|c| find_one(ws, &games, c)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace(name: &str) -> Workspace {
        let root = std::env::temp_dir().join(format!("chat-media-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("config/games/p/generated/essais")).unwrap();
        Workspace { root: root.canonicalize().unwrap() }
    }

    #[test]
    fn shows_what_is_new_or_redone_once_written() {
        let ws = workspace("made");
        let games = ["p".to_string()];
        let dir = config::generated_dir(&ws, "p");
        let old = |path: &Path, seconds: u64| {
            let at = SystemTime::now() - std::time::Duration::from_secs(seconds);
            fs::File::options().write(true).open(path).unwrap().set_modified(at).unwrap();
        };
        fs::write(dir.join("avant.png"), "a").unwrap();
        old(&dir.join("avant.png"), 60);
        let mut seen = made(&ws, &games);
        assert!(fresh(&ws, &games, &mut seen, false).is_empty());
        for name in ["essais/piste.mp3", "clip.mp4", "notes.json", ".cache.png"] {
            fs::write(dir.join(name), "b").unwrap();
        }
        // À peine écrits : ils attendent.
        assert!(fresh(&ws, &games, &mut seen, false).is_empty());
        old(&dir.join("clip.mp4"), 5);
        old(&dir.join("avant.png"), 10);
        let shown = fresh(&ws, &games, &mut seen, false);
        assert_eq!(shown.len(), 2, "{shown:?}");
        assert!(shown[0].ends_with("/avant.png") && shown[1].ends_with("/clip.mp4"));
        // Fin du tour : le reste est montré, une seule fois.
        assert!(fresh(&ws, &games, &mut seen, true)[0].ends_with("/essais/piste.mp3"));
        assert!(fresh(&ws, &games, &mut seen, true).is_empty());
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn finds_cited_files_and_folders() {
        let ws = workspace("find");
        let renders = ws.root.join("data/renders/p/pilote");
        fs::create_dir_all(&renders).unwrap();
        for name in ["un.mp4", "un.jpg", "deux.mp4", "post.json"] {
            fs::write(renders.join(name), "v").unwrap();
        }
        let outside = std::env::temp_dir().join(format!("chat-media-dehors-{}", std::process::id()));
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("voix.wav"), "s").unwrap();
        let find = |cite: &str| find_one(&ws, &[], cite);

        let video = find("data/renders/p/pilote/un.mp4");
        assert!(!video.folder && video.files[0].kind == Kind::Video && video.files[0].poster.as_deref().unwrap().ends_with("/un.jpg"));
        let folder = find("data/renders/p/pilote/");
        let names: Vec<&str> = folder.files.iter().map(|f| f.path.rsplit('/').next().unwrap()).collect();
        assert_eq!((folder.folder, names), (true, vec!["deux.mp4", "un.mp4"]));
        // Hors du dossier de travail : un fichier cité se montre, un dossier ne se lit pas.
        assert_eq!(find(&outside.join("voix.wav").to_string_lossy()).files[0].kind, Kind::Audio);
        assert!(find(&format!("{}/", outside.display())).files.is_empty());
        for nothing in ["data/renders/p/pilote/post.json", "data/renders/p/pilote/trois.mp4", "", "/", "src/ui"] {
            assert!(find(nothing).files.is_empty(), "{nothing}");
        }
        let _ = (fs::remove_dir_all(&ws.root), fs::remove_dir_all(&outside));
    }
}
