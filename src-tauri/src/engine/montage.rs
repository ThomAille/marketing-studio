//! Montages propres à un projet : config/games/<projet>/montages/<nom>.tsx, un composant React
//! (export par défaut) qui reçoit les props de la vidéo (src/video/types.ts › VideoProps) et rend
//! toute la vidéo. game.json › `montage` choisit celui du projet ; sans lui, le montage de l'app.
//!
//! Ces fichiers sont à l'utilisateur : l'app ne les remplace jamais, contrairement à src/video
//! (install.rs). Le rendu (scripts/render-video.mjs) et l'aperçu de l'Atelier (scripts/build-montage.mjs,
//! joué par le lecteur de l'app) compilent le même fichier : ce qu'on voit est ce qui sera monté.
//! Un montage importe `remotion`, `react` et les briques de l'app depuis `@studio/video` (src/video/kit.ts).

use anyhow::{anyhow, bail, Context, Result};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;

use super::bins;
use super::config::Game;
use super::workspace::Workspace;

/// Dossier des montages, dans celui du projet.
pub const DIR: &str = "montages";

pub fn valid_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 60 && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn dir(ws: &Workspace, game_id: &str) -> PathBuf {
    ws.game_dir(game_id).join(DIR)
}

/// Les montages écrits pour le projet (noms des fichiers .tsx).
pub fn list(ws: &Workspace, game_id: &str) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir(ws, game_id))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.path().file_name()?.to_str()?.strip_suffix(".tsx").map(String::from))
        .filter(|n| valid_name(n))
        .collect();
    names.sort();
    names
}

/// Le montage choisi par le projet : son nom et son fichier ; une erreur s'il manque.
pub fn of(ws: &Workspace, game: &Game) -> Result<Option<(String, PathBuf)>> {
    let Some(name) = game.montage.as_deref().map(str::trim).filter(|n| !n.is_empty()) else {
        return Ok(None);
    };
    if !valid_name(name) {
        bail!("game.json › montage « {name} » : un nom en minuscules, chiffres et tirets est attendu");
    }
    let file = dir(ws, &game.id).join(format!("{name}.tsx"));
    if !file.is_file() {
        bail!("Montage « {name} » introuvable : config/games/{}/{DIR}/{name}.tsx", game.id);
    }
    Ok(Some((name.to_string(), file)))
}

/// Empreinte du dossier des montages (un montage peut importer ses voisins) : elle change dès
/// qu'un fichier change, et les vidéos pas encore parties sont alors refaites.
pub fn signature(file: &Path) -> String {
    tree_hash(file.parent().unwrap_or(file)).unwrap_or_default()
}

/// Empreinte d'un fichier, ou d'un dossier (chemins relatifs et contenus) ; None s'il n'existe pas.
pub fn tree_hash(path: &Path) -> Option<String> {
    let mut h = Fnv::new();
    if path.is_file() {
        h.write(&fs::read(path).ok()?);
    } else if path.is_dir() {
        let mut paths: Vec<PathBuf> = Vec::new();
        collect(path, &mut paths);
        paths.sort();
        for p in paths {
            h.write(p.strip_prefix(path).unwrap_or(&p).to_string_lossy().as_bytes());
            h.write(&[0]);
            h.write(&fs::read(&p).unwrap_or_default());
            h.write(&[0]);
        }
    } else {
        return None;
    }
    Some(format!("{:016x}", h.0))
}

fn collect(dir: &Path, out: &mut Vec<PathBuf>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() {
            collect(&p, out);
        } else if p.file_name().and_then(|n| n.to_str()).is_some_and(|n| !n.starts_with('.')) {
            out.push(p);
        }
    }
}

/// FNV-1a 64 bits : une empreinte qui ne change pas d'une version de Rust à l'autre.
pub struct Fnv(pub u64);

impl Fnv {
    pub fn new() -> Self {
        Self(0xcbf2_9ce4_8422_2325)
    }
    pub fn write(&mut self, bytes: &[u8]) {
        for b in bytes {
            self.0 ^= u64::from(*b);
            self.0 = self.0.wrapping_mul(0x0100_0000_01b3);
        }
    }
}

/// Code compilé par montage, tant que son empreinte ne change pas.
static COMPILED: Mutex<Option<HashMap<PathBuf, (String, String)>>> = Mutex::new(None);

/// Le montage compilé pour le lecteur de l'app : un script qui définit `__montage`.
pub fn preview_code(ws: &Workspace, file: &Path, signature: &str) -> Result<String> {
    if let Some((sig, code)) = COMPILED.lock().unwrap_or_else(|e| e.into_inner()).as_ref().and_then(|m| m.get(file)) {
        if sig == signature {
            return Ok(code.clone());
        }
    }
    let node = bins::node().ok_or_else(|| anyhow!("Node.js introuvable : il compile le montage du projet"))?;
    let out = Command::new(node)
        .arg(ws.root.join("scripts/build-montage.mjs"))
        .arg(file)
        .current_dir(&ws.root)
        .env("PATH", bins::tool_path())
        .stdin(Stdio::null())
        .output()
        .context("Compilation du montage")?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        let lines: Vec<&str> = err.lines().filter(|l| !l.trim().is_empty()).take(6).collect();
        bail!("le montage ne compile pas : {}", if lines.is_empty() { "erreur inconnue".into() } else { lines.join(" · ") });
    }
    let code = String::from_utf8(out.stdout).context("Montage compilé illisible")?;
    COMPILED.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(file.to_path_buf(), (signature.to_string(), code.clone()));
    Ok(code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_stay_inside_the_folder() {
        assert!(valid_name("carnet"));
        assert!(valid_name("carnet-2"));
        assert!(!valid_name("../src/video/index"));
        assert!(!valid_name("Carnet"));
        assert!(!valid_name(""));
    }

    #[test]
    fn the_signature_follows_every_file_of_the_folder() {
        let dir = std::env::temp_dir().join(format!("tm-montage-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("lib")).unwrap();
        fs::write(dir.join("carnet.tsx"), "export default () => null;").unwrap();
        fs::write(dir.join("lib/papier.ts"), "export const papier = '#f4ecd8';").unwrap();
        let a = signature(&dir.join("carnet.tsx"));
        assert_eq!(a, signature(&dir.join("carnet.tsx")));
        fs::write(dir.join("lib/papier.ts"), "export const papier = '#fff';").unwrap();
        assert_ne!(a, signature(&dir.join("carnet.tsx")));
        let _ = fs::remove_dir_all(&dir);
    }
}
