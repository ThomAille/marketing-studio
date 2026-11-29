//! Passages via launchd (macOS) : le quotidien (`--daily`) et, toutes les 15 minutes, la
//! publication à l'heure d'Instagram et X (`--publish-due`). Les deux s'installent ensemble.

use anyhow::{bail, Context, Result};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use super::bins;
use super::time::parse_hhmm;
use super::workspace::Workspace;
use chrono::Timelike;

pub const LABEL: &str = "com.ailleaume-labs.tool-marketing.daily";
pub const DUE_LABEL: &str = "com.ailleaume-labs.tool-marketing.publish";
/// Intervalle du passage de publication à l'heure.
const DUE_EVERY_SECONDS: u32 = 900;

fn plist_path_of(label: &str) -> PathBuf {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();
    home.join("Library/LaunchAgents").join(format!("{label}.plist"))
}

fn plist_path() -> PathBuf {
    plist_path_of(LABEL)
}

/// Le passage de publication à l'heure est installé.
pub fn due_installed() -> bool {
    plist_path_of(DUE_LABEL).exists()
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn uid() -> Result<String> {
    let out = Command::new("id").arg("-u").output().context("id -u")?;
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// Programme installé : chemin du binaire appelé, s'il y en a un.
pub fn installed_program() -> Option<String> {
    let text = fs::read_to_string(plist_path()).ok()?;
    let start = text.find("<array>")?;
    let rest = &text[start..];
    let s = rest.find("<string>")? + "<string>".len();
    let e = rest[s..].find("</string>")?;
    Some(rest[s..s + e].replace("&amp;", "&"))
}

fn plist(ws: &Workspace, label: &str, exe: &Path, arg: &str, trigger: &str, log: &Path) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{exe}</string>
    <string>{arg}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>MARKETING_HOME</key><string>{home}</string>
    <key>PATH</key><string>{path}</string>
  </dict>
{trigger}
  <key>WorkingDirectory</key><string>{home}</string>
  <key>StandardOutPath</key><string>{log}</string>
  <key>StandardErrorPath</key><string>{log}</string>
</dict>
</plist>
"#,
        exe = xml_escape(&exe.to_string_lossy()),
        home = xml_escape(&ws.root.to_string_lossy()),
        path = xml_escape(&bins::tool_path()),
        log = xml_escape(&log.to_string_lossy()),
    )
}

fn load(label: &str, contents: &str) -> Result<()> {
    let path = plist_path_of(label);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let domain = format!("gui/{}", uid()?);
    let _ = Command::new("launchctl").args(["bootout", &format!("{domain}/{label}")]).output();
    fs::write(&path, contents)?;
    let out = Command::new("launchctl")
        .args(["bootstrap", &domain, &path.to_string_lossy()])
        .output()
        .context("launchctl bootstrap")?;
    if !out.status.success() {
        bail!("launchctl : {}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(())
}

pub fn install(ws: &Workspace, exe: &Path, time: &str) -> Result<()> {
    let t = parse_hhmm(time)?;
    fs::create_dir_all(ws.logs())?;
    let daily = format!(
        "  <key>StartCalendarInterval</key>\n  <dict>\n    <key>Hour</key><integer>{}</integer>\n    <key>Minute</key><integer>{}</integer>\n  </dict>",
        t.hour(),
        t.minute()
    );
    load(LABEL, &plist(ws, LABEL, exe, "--daily", &daily, &ws.logs().join("launchd.log")))?;
    let due = format!("  <key>StartInterval</key><integer>{DUE_EVERY_SECONDS}</integer>");
    load(DUE_LABEL, &plist(ws, DUE_LABEL, exe, "--publish-due", &due, &ws.logs().join("publish.log")))
}

/// Installe le passage à l'heure s'il manque à côté d'un passage quotidien déjà installé
/// (installations faites avant qu'il existe).
pub fn ensure_due(ws: &Workspace) -> Result<()> {
    let Some(program) = installed_program() else { return Ok(()) };
    if due_installed() {
        return Ok(());
    }
    let due = format!("  <key>StartInterval</key><integer>{DUE_EVERY_SECONDS}</integer>");
    load(DUE_LABEL, &plist(ws, DUE_LABEL, Path::new(&program), "--publish-due", &due, &ws.logs().join("publish.log")))
}

pub fn uninstall() -> Result<()> {
    let domain = format!("gui/{}", uid()?);
    for label in [LABEL, DUE_LABEL] {
        let _ = Command::new("launchctl").args(["bootout", &format!("{domain}/{label}")]).output();
        let path = plist_path_of(label);
        if path.exists() {
            fs::remove_file(path)?;
        }
    }
    Ok(())
}
