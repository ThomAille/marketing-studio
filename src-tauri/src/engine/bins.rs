use std::path::PathBuf;

// Lancée depuis le Finder ou par launchd, l'app n'a qu'un PATH minimal :
// on cherche aussi dans les emplacements habituels.

fn home() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}

fn in_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path).map(|dir| dir.join(name)).find(|p| p.is_file())
}

fn first_existing(candidates: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> {
    candidates.into_iter().find(|p| p.is_file())
}

pub fn node() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("NODE_BINARY").map(PathBuf::from).filter(|p| p.is_file()) {
        return Some(p);
    }
    if let Some(p) = in_path("node") {
        return Some(p);
    }
    let mut nvm: Vec<PathBuf> = std::fs::read_dir(home().join(".nvm/versions/node"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path().join("bin/node"))
        .filter(|p| p.is_file())
        .collect();
    nvm.sort();
    nvm.pop().or_else(|| first_existing([PathBuf::from("/opt/homebrew/bin/node"), PathBuf::from("/usr/local/bin/node")]))
}

/// npm, livré avec Node.js (installe le moteur vidéo de l'app autonome).
pub fn npm() -> Option<PathBuf> {
    node().and_then(|n| n.parent().map(|d| d.join("npm"))).filter(|p| p.is_file()).or_else(|| in_path("npm"))
}

pub fn claude() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("CLAUDE_BINARY").map(PathBuf::from).filter(|p| p.is_file()) {
        return Some(p);
    }
    in_path("claude").or_else(|| {
        first_existing([
            home().join(".local/bin/claude"),
            home().join(".claude/local/claude"),
            PathBuf::from("/opt/homebrew/bin/claude"),
            PathBuf::from("/usr/local/bin/claude"),
        ])
    })
}

/// CLI Codex (OpenAI), avec lequel l'assistant génère des images.
pub fn codex() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("CODEX_BINARY").map(PathBuf::from).filter(|p| p.is_file()) {
        return Some(p);
    }
    in_path("codex")
        .or_else(|| node().and_then(|n| n.parent().map(|d| d.join("codex"))).filter(|p| p.is_file()))
        .or_else(|| first_existing([PathBuf::from("/opt/homebrew/bin/codex"), PathBuf::from("/usr/local/bin/codex")]))
}

/// Tunnel Cloudflare (`brew install cloudflared`) : adresse publique d'une vidéo, pour Instagram.
pub fn cloudflared() -> Option<PathBuf> {
    in_path("cloudflared").or_else(|| first_existing([PathBuf::from("/opt/homebrew/bin/cloudflared"), PathBuf::from("/usr/local/bin/cloudflared")]))
}

/// ffmpeg et ffprobe : ceux de Homebrew, sinon ceux livrés avec Remotion dans le dossier de l'app.
pub fn ffmpeg_tool(name: &str, root: &std::path::Path) -> Option<PathBuf> {
    in_path(name).or_else(|| {
        first_existing([
            PathBuf::from("/opt/homebrew/bin").join(name),
            PathBuf::from("/usr/local/bin").join(name),
            root.join("node_modules/@remotion/compositor-darwin-arm64").join(name),
            root.join("node_modules/@remotion/compositor-darwin-x64").join(name),
        ])
    })
}

/// Le ffmpeg et le ffprobe de Remotion chargent leurs bibliothèques (libav*.dylib) depuis leur
/// dossier, que Remotion indique par DYLD_LIBRARY_PATH en les lançant : l'app fait de même.
/// À passer à `Command::envs` (rien pour un ffmpeg installé, Homebrew par exemple).
pub fn ffmpeg_env(bin: &std::path::Path) -> Option<(&'static str, PathBuf)> {
    let dir = bin.parent()?;
    dir.join("libavcodec.dylib").is_file().then(|| ("DYLD_LIBRARY_PATH", dir.to_path_buf()))
}

/// Navigateur sans fenêtre pour imprimer en PDF : celui livré avec Remotion, sinon un navigateur installé.
pub fn headless_browser(root: &std::path::Path) -> Option<PathBuf> {
    first_existing([
        root.join("node_modules/.remotion/chrome-headless-shell/mac-arm64/chrome-headless-shell-mac-arm64/chrome-headless-shell"),
        root.join("node_modules/.remotion/chrome-headless-shell/mac-x64/chrome-headless-shell-mac-x64/chrome-headless-shell"),
        PathBuf::from("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
        PathBuf::from("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
        PathBuf::from("/Applications/Chromium.app/Contents/MacOS/Chromium"),
        PathBuf::from("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
    ])
}

/// PATH à transmettre aux sous-processus (node, claude, codex) et au job launchd.
pub fn tool_path() -> String {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for bin in [node(), claude(), codex()].into_iter().flatten() {
        if let Some(dir) = bin.parent() {
            dirs.push(dir.to_path_buf());
        }
    }
    for d in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"] {
        dirs.push(PathBuf::from(d));
    }
    let mut seen = std::collections::HashSet::new();
    dirs.retain(|d| seen.insert(d.clone()));
    std::env::join_paths(dirs).map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Le ffmpeg de Remotion, celui d'un Mac sans Homebrew (et de la CI), démarre avec ses bibliothèques.
    #[test]
    fn remotion_ffmpeg_starts_with_its_libraries() {
        let remotion = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../node_modules/@remotion");
        let dir = remotion.join(if cfg!(target_arch = "aarch64") { "compositor-darwin-arm64" } else { "compositor-darwin-x64" });
        for name in ["ffmpeg", "ffprobe"] {
            let bin = dir.join(name);
            if !bin.is_file() {
                continue;
            }
            assert!(ffmpeg_env(&bin).is_some());
            let out = std::process::Command::new(&bin).envs(ffmpeg_env(&bin)).arg("-version").output().unwrap();
            assert!(out.status.success(), "{name} : {}", String::from_utf8_lossy(&out.stderr));
        }
        assert!(ffmpeg_env(std::path::Path::new("/usr/bin/true")).is_none());
    }
}
