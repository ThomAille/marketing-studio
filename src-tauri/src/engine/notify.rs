//! Côté Mac pour les brouillons : notification, presse-papiers, et vidéo ou images déposées dans Photos
//! (synchronisées par iCloud avec l'iPhone, pour publier depuis l'app du réseau).

use anyhow::{bail, Context, Result};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

use super::workspace::Workspace;

/// Album Photos où arrivent les vidéos et les images à publier à la main.
pub const ALBUM: &str = "Marketing Studio";
/// Photos peut attendre une autorisation (Automatisation) : on n'attend pas plus.
const PHOTOS_TIMEOUT: Duration = Duration::from_secs(120);

/// Copie le texte dans le presse-papiers (pbcopy).
pub fn copy(text: &str) -> Result<()> {
    let mut child = Command::new("pbcopy").stdin(Stdio::piped()).spawn().context("pbcopy")?;
    child.stdin.take().context("entrée de pbcopy")?.write_all(text.as_bytes())?;
    if !child.wait()?.success() {
        bail!("pbcopy a échoué");
    }
    Ok(())
}

/// Affiche une notification (le texte passe en argument, jamais dans le script).
pub fn show(title: &str, subtitle: &str, body: &str) -> Result<()> {
    let status = Command::new("osascript")
        .args([
            "-e",
            "on run argv",
            "-e",
            "display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv) sound name \"Glass\"",
            "-e",
            "end run",
            "--",
            title,
            subtitle,
            body,
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .context("osascript")?;
    if !status.success() {
        bail!("notification refusée par macOS");
    }
    Ok(())
}

// L'album d'abord, puis les fichiers, importés ensemble.
const PHOTOS_SCRIPT: &str = r#"on run argv
  set albumName to item 1 of argv
  set fs to {}
  repeat with i from 2 to count of argv
    set end of fs to POSIX file (item i of argv)
  end repeat
  tell application "Photos"
    if not (exists album albumName) then make new album named albumName
    import fs into album albumName skip check duplicates true
  end tell
end run"#;

async fn import_photos(files: &[PathBuf]) -> Result<()> {
    let child = tokio::process::Command::new("osascript")
        .arg("-e")
        .arg(PHOTOS_SCRIPT)
        .arg(ALBUM)
        .args(files)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("osascript")?;
    let out = tokio::time::timeout(PHOTOS_TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| anyhow::anyhow!("Photos n'a pas répondu (autorisation « Automatisation » à donner dans Réglages Système ?)"))??;
    if !out.status.success() {
        bail!("Photos a refusé {} : {}", if files.len() > 1 { "les fichiers" } else { "le fichier" }, String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(())
}

/// Le dossier « Marketing Studio » d'iCloud Drive (app Fichiers de l'iPhone), s'il y a iCloud Drive.
pub fn phone_folder() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    let icloud = home.join("Library/Mobile Documents/com~apple~CloudDocs");
    icloud.is_dir().then(|| icloud.join(ALBUM))
}

/// Dossier iCloud Drive de secours (visible dans l'app Fichiers de l'iPhone), sinon ~/Movies.
fn fallback_dir() -> PathBuf {
    phone_folder().unwrap_or_else(|| std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default().join("Movies").join(ALBUM))
}

/// Dépose la vidéo dans Photos (album « Marketing Studio ») ; si Photos refuse, dans iCloud Drive.
/// Renvoie où elle est, en clair.
pub async fn to_photos(ws: &Workspace, video: &Path, name: &str) -> Result<String> {
    if !video.is_file() {
        bail!("vidéo introuvable : {}", video.display());
    }
    files_to_photos(ws, &[(video.to_path_buf(), name.to_string())]).await
}

/// Dépose ces fichiers (chemin, nom à lui donner) dans Photos, dans l'ordre : chacun date d'une seconde
/// après le précédent, l'album les range ainsi. Si Photos refuse, ils vont dans iCloud Drive. Renvoie où ils sont.
pub async fn files_to_photos(ws: &Workspace, files: &[(PathBuf, String)]) -> Result<String> {
    if files.is_empty() {
        bail!("rien à envoyer");
    }
    // Copies au nom du post (toutes les langues ont des vidéos du même nom, les diapositives s'appellent 01, 02…).
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let dir = ws.tmp().join(format!("photos-{}-{stamp}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir)?;
    let start = std::time::SystemTime::now() - Duration::from_secs(files.len() as u64);
    let mut named = Vec::new();
    for (i, (file, name)) in files.iter().enumerate() {
        let to = dir.join(name);
        std::fs::copy(file, &to).with_context(|| format!("copie de {}", file.display()))?;
        let _ = std::fs::File::options().write(true).open(&to).and_then(|f| f.set_modified(start + Duration::from_secs(i as u64)));
        named.push(to);
    }
    let place = match import_photos(&named).await {
        Ok(()) => format!("Photos, album « {ALBUM} »"),
        Err(e) => {
            let fallback = fallback_dir();
            std::fs::create_dir_all(&fallback)?;
            for (file, (_, name)) in named.iter().zip(files) {
                std::fs::copy(file, fallback.join(name))?;
            }
            format!("{} (Photos indisponible : {e:#})", fallback.display())
        }
    };
    let _ = std::fs::remove_dir_all(&dir);
    Ok(place)
}
