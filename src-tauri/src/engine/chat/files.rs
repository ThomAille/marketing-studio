//! Fichiers joints à un message de l'assistant : copiés dans data/chat/files/<conversation>/<envoi>/
//! pour que Claude les lise (Read) même si l'original bouge, et que la conversation les montre.

use anyhow::{bail, Context, Result};
use chrono::Utc;
use std::fs;
use std::path::{Path, PathBuf};

use super::super::workspace::Workspace;

/// Au-delà, le fichier n'est pas joint : Claude ne le lirait pas en entier.
const MAX_BYTES: u64 = 50 * 1024 * 1024;
const MAX_FILES: usize = 10;

fn safe(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect()
}

fn root(ws: &Workspace, context: &str) -> PathBuf {
    ws.data().join("chat").join("files").join(safe(context))
}

fn name_of(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Copie les fichiers choisis et renvoie les chemins des copies, dans l'ordre.
pub fn attach(ws: &Workspace, context: &str, paths: &[String]) -> Result<Vec<String>> {
    if paths.len() > MAX_FILES {
        bail!("{MAX_FILES} fichiers au plus par message");
    }
    let base = root(ws, context);
    let batch = base.join(Utc::now().format("%Y%m%d-%H%M%S%3f").to_string());
    let mut out = Vec::new();
    for raw in paths {
        let src = Path::new(raw);
        let name = name_of(src);
        if name.starts_with(".env") {
            bail!("Pas de fichier des secrets (.env) dans la conversation");
        }
        let meta = fs::metadata(src).with_context(|| format!("Fichier introuvable : {raw}"))?;
        if !meta.is_file() {
            bail!("« {name} » n'est pas un fichier (un dossier ne se joint pas)");
        }
        if meta.len() > MAX_BYTES {
            bail!("« {name} » dépasse 50 Mo");
        }
        // Déjà joint plus tôt dans cette conversation : on le garde tel quel.
        if src.starts_with(&base) {
            out.push(raw.clone());
            continue;
        }
        fs::create_dir_all(&batch)?;
        let mut dest = batch.join(&name);
        let mut n = 2;
        while dest.exists() {
            let p = Path::new(&name);
            let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
            dest = batch.join(format!("{stem} ({n}){ext}"));
            n += 1;
        }
        fs::copy(src, &dest).with_context(|| format!("Copie de « {name} »"))?;
        out.push(dest.to_string_lossy().into_owned());
    }
    Ok(out)
}

/// Ce que Claude lit après le message.
pub fn mention(files: &[String]) -> String {
    if files.is_empty() {
        return String::new();
    }
    let list = files.iter().map(|f| format!("- {f}")).collect::<Vec<_>>().join("\n");
    format!("\n\nFichiers joints par l'utilisateur (lis-les avec Read) :\n{list}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_each_file_once_and_refuses_secrets() {
        let root = std::env::temp_dir().join(format!("chat-files-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let outside = root.join("ailleurs");
        fs::create_dir_all(outside.join("b")).unwrap();
        fs::write(outside.join("notes.md"), "a").unwrap();
        fs::write(outside.join("b").join("notes.md"), "b").unwrap();
        let ws = Workspace { root: root.join("ws") };
        let picked = [outside.join("notes.md"), outside.join("b").join("notes.md")].map(|p| p.to_string_lossy().into_owned());
        let copies = attach(&ws, "video:a/b", &picked).unwrap();
        assert_eq!(copies.len(), 2);
        assert!(copies[0].contains("chat/files/video-a-b/") && copies[0].ends_with("/notes.md"));
        assert!(copies[1].ends_with("/notes (2).md"));
        assert_eq!(fs::read_to_string(&copies[1]).unwrap(), "b");
        // Rejoindre une copie ne la recopie pas.
        assert_eq!(attach(&ws, "video:a/b", &copies[..1]).unwrap(), copies[..1]);
        fs::write(outside.join(".env"), "SECRET=1").unwrap();
        assert!(attach(&ws, "studio", &[outside.join(".env").to_string_lossy().into_owned()]).is_err());
        assert!(attach(&ws, "studio", &[outside.to_string_lossy().into_owned()]).is_err());
        assert!(mention(&copies).contains("lis-les avec Read") && mention(&[]).is_empty());
        let _ = fs::remove_dir_all(root);
    }
}
