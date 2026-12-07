//! Les polices qu'un projet peut choisir : celles qu'il utilise, celles ajoutées depuis l'app,
//! celle fournie par l'app (config/defaults/fonts) et celles trouvées dans le dossier du projet.

use anyhow::{bail, Result};
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::engine::config::{self, Game, PROJECT_FONT, STUDIO_FONT};
use crate::engine::workspace::Workspace;

pub const EXTENSIONS: &[&str] = &["ttf", "otf", "woff", "woff2"];
/// Dossiers de build, de dépendances ou de cache : jamais les polices du projet.
const SKIP: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "build",
    "out",
    "coverage",
    "storybook-static",
    "Library",
    "Temp",
    "Logs",
    "obj",
    "Pods",
    "DerivedData",
    "PackageCache",
];
const MAX_DEPTH: usize = 6;
const MAX_VISITED: usize = 20_000;
const MAX_FOUND: usize = 60;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FontChoice {
    /// Comment game.json désigne le fichier (`assets.fonts`), voir `config::font_path`.
    pub source: String,
    pub label: String,
    /// "projet" (son dossier), "ajoutée" (depuis l'app) ou "app" (fournie avec l'app).
    pub origin: &'static str,
    /// Chemin absolu, lisible par la page pour montrer la police.
    pub path: String,
}

fn ext_of(path: &Path) -> String {
    path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

pub fn is_font(path: &Path) -> bool {
    EXTENSIONS.contains(&ext_of(path).as_str())
}

/// « NewRocker-Regular.ttf » → « NewRocker Regular ».
fn label(path: &Path) -> String {
    path.file_stem().and_then(|s| s.to_str()).unwrap_or("police").replace(['-', '_'], " ")
}

fn origin_of(source: &str) -> &'static str {
    if source.starts_with(STUDIO_FONT) {
        "app"
    } else if source.starts_with(PROJECT_FONT) {
        "ajoutée"
    } else {
        "projet"
    }
}

fn fonts_in(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_file() && is_font(p)).collect();
    files.sort();
    files
}

/// Les polices du dossier du projet, sans ses dossiers de build ni ceux de l'app.
fn walk(dir: &Path, depth: usize, skip: &[PathBuf], visited: &mut usize, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    paths.sort();
    for path in paths {
        *visited += 1;
        if *visited > MAX_VISITED || out.len() >= MAX_FOUND {
            return;
        }
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            if depth > 0 && !SKIP.contains(&name) && !skip.iter().any(|s| path.canonicalize().is_ok_and(|p| &p == s)) {
                walk(&path, depth - 1, skip, visited, out);
            }
        } else if is_font(&path) {
            out.push(path);
        }
    }
}

pub fn choices(ws: &Workspace, game: &Game) -> Vec<FontChoice> {
    let mut out: Vec<FontChoice> = Vec::new();
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut push = |source: String, path: PathBuf| {
        let key = path.canonicalize().unwrap_or_else(|_| path.clone());
        if path.is_file() && seen.insert(key) {
            out.push(FontChoice { origin: origin_of(&source), label: label(&path), path: path.to_string_lossy().into_owned(), source });
        }
    };
    for source in game.assets.fonts.values() {
        push(source.clone(), config::font_path(ws, game, source));
    }
    for path in fonts_in(&ws.game_dir(&game.id).join("fonts")) {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        push(format!("{PROJECT_FONT}{name}"), path);
    }
    for path in fonts_in(&ws.config().join("defaults").join("fonts")) {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        push(format!("{STUDIO_FONT}fonts/{name}"), path);
    }
    if let Ok(root) = ws.root.join(&game.assets.source).canonicalize() {
        let skip: Vec<PathBuf> = [ws.data(), ws.config()].iter().filter_map(|p| p.canonicalize().ok()).collect();
        let mut found = Vec::new();
        walk(&root, MAX_DEPTH, &skip, &mut 0, &mut found);
        for path in found {
            if let Ok(rel) = path.strip_prefix(&root) {
                push(rel.to_string_lossy().into_owned(), path.clone());
            }
        }
    }
    out
}

/// Copie une police dans config/games/<projet>/fonts/ ; renvoie son nom pour game.json (`@fonts/…`).
pub fn add_font(ws: &Workspace, project: &str, path: &Path) -> Result<String> {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    if !path.is_file() || !is_font(path) {
        bail!("« {name} » n'est pas une police (TTF, OTF, WOFF ou WOFF2)");
    }
    let ext = ext_of(path);
    let stem: String = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let stem = if stem.trim_matches('-').is_empty() { "police".to_string() } else { stem };
    let dir = ws.game_dir(project).join("fonts");
    fs::create_dir_all(&dir)?;
    let bytes = fs::read(path)?;
    let mut file = format!("{stem}.{ext}");
    let mut n = 2;
    while dir.join(&file).exists() {
        if fs::read(dir.join(&file)).is_ok_and(|b| b == bytes) {
            return Ok(format!("{PROJECT_FONT}{file}"));
        }
        file = format!("{stem}-{n}.{ext}");
        n += 1;
    }
    fs::write(dir.join(&file), bytes)?;
    Ok(format!("{PROJECT_FONT}{file}"))
}
