//! Côté Mac pour les brouillons : notification, presse-papiers, et vidéo déposée dans Photos
//! (synchronisée par iCloud avec l'iPhone, pour publier depuis l'app Instagram).

use anyhow::{bail, Context, Result};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

use super::workspace::Workspace;

/// Album Photos où arrivent les vidéos à publier à la main.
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

const PHOTOS_SCRIPT: &str = r#"on run argv
  set f to POSIX file (item 1 of argv)
  set albumName to item 2 of argv
  tell application "Photos"
    if not (exists album albumName) then make new album named albumName
    import {f} into album albumName skip check duplicates true
  end tell
end run"#;

async fn import_photos(file: &Path) -> Result<()> {
    let child = tokio::process::Command::new("osascript")
        .arg("-e")
        .arg(PHOTOS_SCRIPT)
        .arg(file)
        .arg(ALBUM)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("osascript")?;
    let out = tokio::time::timeout(PHOTOS_TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| anyhow::anyhow!("Photos n'a pas répondu (autorisation « Automatisation » à donner dans Réglages Système ?)"))??;
    if !out.status.success() {
        bail!("Photos a refusé la vidéo : {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(())
}

/// Dossier iCloud Drive de secours (visible dans l'app Fichiers de l'iPhone), sinon ~/Movies.
fn fallback_dir() -> PathBuf {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    let icloud = home.join("Library/Mobile Documents/com~apple~CloudDocs");
    if icloud.is_dir() {
        icloud.join(ALBUM)
    } else {
        home.join("Movies").join(ALBUM)
    }
}

/// Dépose la vidéo dans Photos (album « Marketing Studio ») ; si Photos refuse, dans iCloud Drive.
/// Renvoie où elle est, en clair.
pub async fn to_photos(ws: &Workspace, video: &Path, name: &str) -> Result<String> {
    if !video.is_file() {
        bail!("vidéo introuvable : {}", video.display());
    }
    // Copie au nom du post : toutes les langues ont des vidéos du même nom.
    std::fs::create_dir_all(ws.tmp())?;
    let named = ws.tmp().join(name);
    std::fs::copy(video, &named)?;
    let photos = import_photos(&named).await;
    let place = match photos {
        Ok(()) => format!("Photos, album « {ALBUM} »"),
        Err(e) => {
            let dir = fallback_dir();
            std::fs::create_dir_all(&dir)?;
            std::fs::copy(&named, dir.join(name))?;
            format!("{} (Photos indisponible : {e:#})", dir.display())
        }
    };
    let _ = std::fs::remove_file(&named);
    Ok(place)
}
