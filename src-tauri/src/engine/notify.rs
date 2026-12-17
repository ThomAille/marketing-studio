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
/// Photos peut attendre une autorisation (Automatisation) : on n'attend pas plus, avec un peu de temps par fichier.
const PHOTOS_TIMEOUT: Duration = Duration::from_secs(120);
const PHOTOS_TIMEOUT_PER_FILE: Duration = Duration::from_secs(15);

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

// L'album d'abord, puis les fichiers un par un : importés ensemble, Photos les range dans un ordre quelconque.
// Chacun est daté d'une seconde après le précédent, même s'il portait déjà une date (vidéo montée, photo).
// La légende du post devient celle du fichier dans Photos : sur l'iPhone, elle se lit et se copie sous l'image.
const PHOTOS_SCRIPT: &str = r#"on run argv
  set albumName to item 1 of argv
  set legend to item 2 of argv
  set fs to {}
  repeat with i from 3 to count of argv
    set end of fs to POSIX file (item i of argv)
  end repeat
  set total to count of fs
  set startDate to (current date) - total
  tell application "Photos"
    if not (exists album albumName) then make new album named albumName
    repeat with i from 1 to total
      set added to import {item i of fs} into album albumName skip check duplicates true
      if (count of added) is 0 then error "fichier " & i & " sur " & total & " pas importé"
      try
        set date of item 1 of added to startDate + i
      end try
      if legend is not "" then
        try
          set description of item 1 of added to legend
        end try
      end if
    end repeat
  end tell
end run"#;

async fn import_photos(files: &[PathBuf], caption: &str) -> Result<()> {
    let child = tokio::process::Command::new("osascript")
        .arg("-e")
        .arg(PHOTOS_SCRIPT)
        .arg(ALBUM)
        .arg(caption)
        .args(files)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("osascript")?;
    let out = tokio::time::timeout(PHOTOS_TIMEOUT + PHOTOS_TIMEOUT_PER_FILE * files.len() as u32, child.wait_with_output())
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

/// Copie les fichiers dans `dir`, au nom du post (toutes les langues ont des vidéos du même nom, les
/// diapositives s'appellent 01, 02…). Renvoie les copies dans l'ordre où les envoyer : du dernier au premier,
/// chacune datée d'une seconde après la précédente. Instagram montre les plus récentes d'abord : la première
/// diapositive y est donc la première, et les autres la suivent.
fn stage(dir: &Path, files: &[(PathBuf, String)]) -> Result<Vec<PathBuf>> {
    let start = std::time::SystemTime::now() - Duration::from_secs(files.len() as u64);
    let mut out = Vec::new();
    for (i, (file, name)) in files.iter().rev().enumerate() {
        let to = dir.join(name);
        std::fs::copy(file, &to).with_context(|| format!("copie de {}", file.display()))?;
        let _ = std::fs::File::options().write(true).open(&to).and_then(|f| f.set_modified(start + Duration::from_secs(i as u64)));
        out.push(to);
    }
    Ok(out)
}

/// Dépose ces fichiers (chemin, nom à lui donner) dans Photos, pour qu'Instagram les montre dans cet ordre
/// (voir `stage`), avec la légende du post. Si Photos refuse, ils vont dans iCloud Drive. Renvoie où ils sont.
pub async fn files_to_photos(ws: &Workspace, files: &[(PathBuf, String)], caption: &str) -> Result<String> {
    if files.is_empty() {
        bail!("rien à envoyer");
    }
    if let Some((gone, _)) = files.iter().find(|(f, _)| !f.is_file()) {
        bail!("fichier introuvable : {}", gone.display());
    }
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let dir = ws.tmp().join(format!("photos-{}-{stamp}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir)?;
    let staged = stage(&dir, files)?;
    let place = match import_photos(&staged, caption).await {
        Ok(()) => format!("Photos, album « {ALBUM} »"),
        Err(e) => {
            let fallback = fallback_dir();
            std::fs::create_dir_all(&fallback)?;
            for (_, name) in files {
                std::fs::copy(dir.join(name), fallback.join(name))?;
            }
            format!("{} (Photos indisponible : {e:#})", fallback.display())
        }
    };
    let _ = std::fs::remove_dir_all(&dir);
    Ok(place)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn first_slide_is_sent_last_and_is_the_newest() {
        let root = std::env::temp_dir().join(format!("notify-stage-{}", std::process::id()));
        let (src, dir) = (root.join("src"), root.join("envoi"));
        std::fs::create_dir_all(&src).unwrap();
        std::fs::create_dir_all(&dir).unwrap();
        // Les diapositives sont dessinées plusieurs à la fois : leurs fichiers naissent dans le désordre.
        for i in [3, 1, 4, 2] {
            std::fs::write(src.join(format!("{i:02}.jpg")), format!("{i}")).unwrap();
        }
        let files: Vec<_> = (1..=4).map(|i| (src.join(format!("{i:02}.jpg")), format!("post-{i:02}.jpg"))).collect();
        let staged = stage(&dir, &files).unwrap();
        let names: Vec<_> = staged.iter().map(|p| p.file_name().unwrap().to_str().unwrap().to_string()).collect();
        assert_eq!(names, ["post-04.jpg", "post-03.jpg", "post-02.jpg", "post-01.jpg"]);
        assert_eq!(std::fs::read_to_string(dir.join("post-01.jpg")).unwrap(), "1");
        let dates: Vec<_> = staged.iter().map(|p| std::fs::metadata(p).unwrap().modified().unwrap()).collect();
        assert!(dates.windows(2).all(|w| w[1].duration_since(w[0]).is_ok_and(|d| d >= Duration::from_millis(900))), "une seconde entre chaque");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Le script se lit sans faute (il n'est pas lancé : il écrirait dans Photos).
    #[cfg(target_os = "macos")]
    #[test]
    fn photos_script_compiles() {
        let out = std::env::temp_dir().join(format!("photos-{}.scpt", std::process::id()));
        let done = Command::new("osacompile").arg("-o").arg(&out).arg("-e").arg(PHOTOS_SCRIPT).output().unwrap();
        let _ = std::fs::remove_file(&out);
        assert!(done.status.success(), "{}", String::from_utf8_lossy(&done.stderr));
    }
}
