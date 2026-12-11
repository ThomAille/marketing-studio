//! Mise à jour automatique de l'app installée depuis le .dmg. Dès qu'une version plus récente est
//! publiée, l'app télécharge son .dmg et vérifie que la nouvelle app vient du même développeur :
//! signature Apple valide, même Team ID, même identifiant d'app, la version annoncée, notarisée.
//! Elle la prépare dans data/tmp/update/, puis remplace l'ancienne quand l'utilisateur quitte l'app,
//! ou tout de suite avec « Redémarrer » (l'app se rouvre seule). Une app qui ne peut pas se remplacer
//! (lancée depuis le .dmg ou depuis Téléchargements, dossier où l'on ne peut pas écrire) garde le
//! chemin à la main : télécharger le .dmg et glisser l'app dans Applications.

use anyhow::{anyhow, bail, Context, Result};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;

use super::super::workspace::Workspace;
use super::{current, newer, Release};

/// Où en est la préparation de la nouvelle version, dans ce lancement de l'app.
#[derive(Debug, Clone, PartialEq)]
pub enum Prep {
    Downloading { version: String, pct: Option<u8> },
    Checking { version: String },
    Failed { version: String, error: String },
}

static PREP: Mutex<Option<Prep>> = Mutex::new(None);

pub fn prep() -> Option<Prep> {
    PREP.lock().ok().and_then(|p| p.clone())
}

fn set(p: Option<Prep>) {
    if let Ok(mut g) = PREP.lock() {
        *g = p;
    }
}

/// Une préparation est en cours (téléchargement ou vérification).
pub fn preparing() -> bool {
    matches!(prep(), Some(Prep::Downloading { .. } | Prep::Checking { .. }))
}

/// Réserve la préparation de `version` ; faux si une autre est déjà en cours.
pub fn claim(version: &str) -> bool {
    let Ok(mut g) = PREP.lock() else { return false };
    if matches!(*g, Some(Prep::Downloading { .. } | Prep::Checking { .. })) {
        return false;
    }
    *g = Some(Prep::Downloading { version: version.into(), pct: Some(0) });
    true
}

fn dir(ws: &Workspace) -> PathBuf {
    ws.data().join("tmp").join("update")
}

/// Le paquet .app de l'app qui tourne : …/Marketing Studio.app/Contents/MacOS/tool-marketing.
pub fn bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    let app = exe.parent()?.parent()?.parent()?;
    (app.extension().is_some_and(|e| e == "app")).then(|| app.to_path_buf())
}

/// Ce qui empêche l'app de se remplacer elle-même ; rien si elle le peut.
pub fn blocker(app: &Path) -> Option<String> {
    let path = app.to_string_lossy();
    if path.contains("/AppTranslocation/") {
        return Some(
            "l’app a été ouverte sans être rangée dans Applications : glisse-la dans Applications une fois, les mises à jour se feront ensuite toutes seules"
                .into(),
        );
    }
    if path.starts_with("/Volumes/") {
        return Some("l’app tourne depuis le .dmg : glisse-la dans Applications, les mises à jour se feront ensuite toutes seules".into());
    }
    let parent = app.parent()?;
    let probe = parent.join(format!(".marketing-studio-{}", std::process::id()));
    match fs::File::create(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            None
        }
        Err(_) => Some(format!("ce Mac ne permet pas de remplacer l’app dans {} : il faut un compte administrateur", parent.display())),
    }
}

fn run(cmd: &mut Command) -> Result<std::process::Output> {
    let name = cmd.get_program().to_string_lossy().into_owned();
    let out = cmd.stdin(Stdio::null()).output().with_context(|| format!("{name} introuvable"))?;
    Ok(out)
}

fn plist(app: &Path, key: &str) -> Result<String> {
    let out = run(Command::new("/usr/libexec/PlistBuddy").arg("-c").arg(format!("Print :{key}")).arg(app.join("Contents/Info.plist")))?;
    if !out.status.success() {
        bail!("{key} absent de l'Info.plist de {}", app.display());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// L'équipe Apple qui a signé l'app (« 3WW6A4ZQF2 ») ; rien pour une app sans signature de développeur.
fn team_id(app: &Path) -> Result<Option<String>> {
    let out = run(Command::new("/usr/bin/codesign").args(["-dv", "--verbose=2"]).arg(app))?;
    Ok(team_of(&String::from_utf8_lossy(&out.stderr)))
}

fn team_of(codesign: &str) -> Option<String> {
    codesign.lines().find_map(|l| l.strip_prefix("TeamIdentifier=")).map(str::trim).filter(|t| !t.is_empty() && *t != "not set").map(String::from)
}

/// La nouvelle app est bien la suivante de celle qui tourne.
pub fn verify(new: &Path, running: &Path, version: &str) -> Result<()> {
    let out = run(Command::new("/usr/bin/codesign").args(["--verify", "--deep", "--strict"]).arg(new))?;
    if !out.status.success() {
        bail!("signature de la nouvelle app invalide : {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    let mine = team_id(running)?.ok_or_else(|| anyhow!("cette app n'est pas signée par un développeur : mise à jour à la main"))?;
    match team_id(new)? {
        Some(t) if t == mine => {}
        other => bail!("la nouvelle app n'est pas signée par le même développeur ({} au lieu de {mine})", other.unwrap_or_else(|| "aucun".into())),
    }
    let (id, new_id) = (plist(running, "CFBundleIdentifier")?, plist(new, "CFBundleIdentifier")?);
    if id != new_id {
        bail!("la nouvelle app n'est pas Marketing Studio ({new_id})");
    }
    let got = plist(new, "CFBundleShortVersionString")?;
    if got != version {
        bail!("le .dmg contient la version {got}, pas la {version}");
    }
    let out = run(Command::new("/usr/sbin/spctl").args(["--assess", "--type", "execute"]).arg(new))?;
    if !out.status.success() {
        bail!("macOS refuse la nouvelle app (notarisation) : {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(())
}

async fn download(url: &str, dest: &Path, version: &str) -> Result<()> {
    let client = reqwest::Client::builder().user_agent(format!("Marketing-Studio/{}", current())).build()?;
    let mut resp = client.get(url).send().await.context("téléchargement impossible (pas de connexion ?)")?.error_for_status()?;
    let total = resp.content_length();
    let mut file = fs::File::create(dest)?;
    let mut done: u64 = 0;
    while let Some(chunk) = resp.chunk().await.context("téléchargement interrompu")? {
        file.write_all(&chunk)?;
        done += chunk.len() as u64;
        let pct = total.filter(|t| *t > 0).map(|t| (done * 100 / t).min(100) as u8);
        set(Some(Prep::Downloading { version: version.into(), pct }));
    }
    file.flush()?;
    Ok(())
}

/// Monte le .dmg, copie son app dans `into`, puis le démonte.
fn extract(dmg: &Path, mount: &Path, into: &Path) -> Result<()> {
    fs::create_dir_all(mount)?;
    let out = run(Command::new("/usr/bin/hdiutil").args(["attach", "-nobrowse", "-noautoopen", "-readonly", "-quiet", "-mountpoint"]).arg(mount).arg(dmg))?;
    if !out.status.success() {
        bail!(".dmg illisible : {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    let copied = (|| {
        let app = fs::read_dir(mount)?
            .flatten()
            .map(|e| e.path())
            .find(|p| p.extension().is_some_and(|e| e == "app"))
            .ok_or_else(|| anyhow!("pas d'app dans le .dmg"))?;
        if into.exists() {
            fs::remove_dir_all(into)?;
        }
        let out = run(Command::new("/usr/bin/ditto").arg(&app).arg(into))?;
        if !out.status.success() {
            bail!("copie de la nouvelle app impossible : {}", String::from_utf8_lossy(&out.stderr).trim());
        }
        Ok(())
    })();
    let _ = run(Command::new("/usr/bin/hdiutil").args(["detach", "-quiet", "-force"]).arg(mount));
    copied
}

/// Télécharge, vérifie et prépare `release` pour l'app `running` ; l'état se suit avec `prep()`.
pub async fn prepare(ws: &Workspace, release: &Release, running: &Path) -> Result<()> {
    let version = release.version.clone();
    set(Some(Prep::Downloading { version: version.clone(), pct: Some(0) }));
    let result = async {
        let url = release.dmg.as_deref().ok_or_else(|| anyhow!("pas de .dmg joint à la version {version}"))?;
        let dir = dir(ws);
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir)?;
        let dmg = dir.join("update.dmg");
        download(url, &dmg, &version).await?;
        set(Some(Prep::Checking { version: version.clone() }));
        let name = running.file_name().ok_or_else(|| anyhow!("nom de l'app inconnu"))?;
        let staged = dir.join(name);
        extract(&dmg, &dir.join("mnt"), &staged)?;
        let _ = fs::remove_file(&dmg);
        verify(&staged, running, &version)?;
        fs::write(dir.join("ready"), &version)?;
        anyhow::Ok(())
    }
    .await;
    match &result {
        Ok(()) => set(None),
        Err(e) => {
            let _ = fs::remove_dir_all(dir(ws));
            set(Some(Prep::Failed { version, error: format!("{e:#}") }));
        }
    }
    result
}

/// La nouvelle version prête à remplacer l'app : sa version et son paquet.
pub fn staged(ws: &Workspace) -> Option<(String, PathBuf)> {
    let dir = dir(ws);
    let version = fs::read_to_string(dir.join("ready")).ok()?.trim().to_string();
    let app = fs::read_dir(&dir).ok()?.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|e| e == "app"))?;
    newer(&version, current()).then_some((version, app))
}

/// Remplace `target` par `new` : l'ancienne app est mise de côté, puis effacée ; remise en place si
/// la nouvelle ne peut pas prendre sa place.
pub fn swap(new: &Path, target: &Path) -> Result<()> {
    let name = target.file_name().ok_or_else(|| anyhow!("chemin de l'app invalide"))?.to_string_lossy();
    let old = target.with_file_name(format!(".{name}.ancienne"));
    if old.exists() {
        fs::remove_dir_all(&old)?;
    }
    fs::rename(target, &old).with_context(|| format!("impossible de déplacer {}", target.display()))?;
    let placed = fs::rename(new, target).or_else(|_| {
        // Pas sur le même disque : copie, puis effacement de la copie préparée.
        let out = run(Command::new("/usr/bin/ditto").arg(new).arg(target))?;
        if !out.status.success() {
            bail!("{}", String::from_utf8_lossy(&out.stderr).trim());
        }
        let _ = fs::remove_dir_all(new);
        Ok(())
    });
    if let Err(e) = placed {
        let _ = fs::remove_dir_all(target);
        fs::rename(&old, target).context("remise en place de l'ancienne app")?;
        return Err(e.context("installation de la nouvelle app"));
    }
    let _ = fs::remove_dir_all(&old);
    Ok(())
}

/// Installe la version prête à la place de l'app qui tourne ; la version installée, s'il y en avait une.
pub fn install(ws: &Workspace) -> Result<Option<String>> {
    let Some((version, app)) = staged(ws) else {
        return Ok(None);
    };
    let target = bundle().ok_or_else(|| anyhow!("l'app ne tourne pas depuis son paquet .app"))?;
    if let Some(why) = blocker(&target) {
        bail!("{why}");
    }
    swap(&app, &target)?;
    let _ = fs::remove_dir_all(dir(ws));
    super::installed(ws, &version);
    Ok(Some(version))
}

/// Rouvre l'app une fois ce processus terminé (`open` ne fait que réveiller une app encore ouverte).
pub fn relaunch(app: &Path) -> Result<()> {
    use std::os::unix::process::CommandExt;
    Command::new("/bin/sh")
        .arg("-c")
        .arg("while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; sleep 0.5; exec /usr/bin/open \"$2\"")
        .arg("relance")
        .arg(std::process::id().to_string())
        .arg(app)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .context("relance de l'app")?;
    Ok(())
}

/// Au lancement : efface une préparation dépassée (version déjà installée).
pub fn tidy(ws: &Workspace) {
    let dir = dir(ws);
    if dir.exists() && staged(ws).is_none() && !preparing() {
        let _ = fs::remove_dir_all(dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_team_is_read_from_codesign() {
        assert_eq!(team_of("Identifier=x\nTeamIdentifier=3WW6A4ZQF2\nRuntime Version=15.5.0"), Some("3WW6A4ZQF2".into()));
        assert_eq!(team_of("TeamIdentifier=not set"), None);
        assert_eq!(team_of("Signature=adhoc"), None);
    }

    #[test]
    fn apps_that_cannot_replace_themselves_say_why() {
        assert!(blocker(Path::new("/private/var/folders/x/AppTranslocation/1234/d/Marketing Studio.app")).unwrap().contains("Applications"));
        assert!(blocker(Path::new("/Volumes/Marketing Studio/Marketing Studio.app")).unwrap().contains(".dmg"));
        let dir = std::env::temp_dir().join(format!("upd-blocker-{}", std::process::id()));
        fs::create_dir_all(dir.join("Marketing Studio.app")).unwrap();
        assert_eq!(blocker(&dir.join("Marketing Studio.app")), None);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn the_new_app_takes_the_place_of_the_old_one() {
        let root = std::env::temp_dir().join(format!("upd-swap-{}", std::process::id()));
        let (target, new) = (root.join("Apps/Marketing Studio.app"), root.join("tmp/Marketing Studio.app"));
        for (app, v) in [(&target, "ancienne"), (&new, "nouvelle")] {
            fs::create_dir_all(app.join("Contents")).unwrap();
            fs::write(app.join("Contents/v"), v).unwrap();
        }
        swap(&new, &target).unwrap();
        assert_eq!(fs::read_to_string(target.join("Contents/v")).unwrap(), "nouvelle");
        assert!(!new.exists() && !root.join("Apps/.Marketing Studio.app.ancienne").exists());
        // Rien à mettre à la place : l'ancienne reste où elle était.
        assert!(swap(&root.join("tmp/absente.app"), &target).is_err());
        assert_eq!(fs::read_to_string(target.join("Contents/v")).unwrap(), "nouvelle");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn an_app_from_another_developer_is_refused() {
        // Calculatrice : signée par Apple, sans Team ID de développeur.
        let calc = Path::new("/System/Applications/Calculator.app");
        let e = verify(calc, calc, "1.0").unwrap_err().to_string();
        assert!(e.contains("pas signée par un développeur"), "{e}");
    }

    /// Toute la chaîne sur une copie de l'app installée et la vraie dernière release :
    /// `UPDATE_FROM="/Applications/Marketing Studio.app" cargo test --lib live_update -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn live_update() {
        let from = PathBuf::from(std::env::var("UPDATE_FROM").expect("UPDATE_FROM = une app installée, plus ancienne que la release"));
        let root = std::env::temp_dir().join(format!("upd-live-{}", std::process::id()));
        let apps = root.join("Applications");
        fs::create_dir_all(&apps).unwrap();
        let running = apps.join(from.file_name().unwrap());
        assert!(Command::new("/usr/bin/ditto").arg(&from).arg(&running).status().unwrap().success());
        let ws = Workspace { root: root.join("ws") };
        let release = super::super::fetch().await.unwrap();
        eprintln!("installée : {}, publiée : {}", plist(&running, "CFBundleShortVersionString").unwrap(), release.version);
        let t = std::time::Instant::now();
        prepare(&ws, &release, &running).await.unwrap();
        eprintln!("prête en {:?}", t.elapsed());
        let ready = fs::read_to_string(dir(&ws).join("ready")).unwrap();
        let app = dir(&ws).join(running.file_name().unwrap());
        swap(&app, &running).unwrap();
        assert_eq!(plist(&running, "CFBundleShortVersionString").unwrap(), ready);
        assert!(Command::new("/usr/bin/codesign").args(["--verify", "--deep", "--strict"]).arg(&running).status().unwrap().success());
        eprintln!("remplacée : {}", plist(&running, "CFBundleShortVersionString").unwrap());
        let _ = fs::remove_dir_all(root);
    }
}
