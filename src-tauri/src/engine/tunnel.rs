//! Adresse publique temporaire pour une vidéo du Mac. Instagram ne reçoit pas de fichier : il
//! télécharge la vidéo à une adresse publique. L'app la sert donc elle-même (petit serveur local,
//! adresse impossible à deviner) derrière un tunnel Cloudflare « rapide » (sans compte, adresse au
//! hasard en trycloudflare.com), le temps qu'Instagram la récupère ; tout est fermé ensuite. Les
//! images d'une story passent de même, toutes par le même tunnel.

use anyhow::{anyhow, bail, Context, Result};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncSeekExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::{Child, Command};
use tokio::task::JoinHandle;

use super::bins;
use super::oauth;

/// Fichiers servis tant que cette valeur vit : le tunnel et le serveur s'arrêtent avec elle.
pub struct Shared {
    /// L'adresse du premier fichier (la vidéo).
    pub url: String,
    /// L'adresse de chaque fichier, dans l'ordre.
    pub urls: Vec<String>,
    server: JoinHandle<()>,
    _tunnel: Child,
}

impl Drop for Shared {
    fn drop(&mut self) {
        self.server.abort();
    }
}

#[derive(Debug, PartialEq)]
enum Range {
    Full,
    Part(u64, u64),
    Unsatisfiable,
}

/// En-tête « Range: bytes=… » ; une plage invalide est ignorée (fichier entier), comme le veut HTTP.
fn parse_range(header: &str, size: u64) -> Range {
    let Some(spec) = header.trim().strip_prefix("bytes=") else {
        return Range::Full;
    };
    let first = spec.split(',').next().unwrap_or("").trim();
    let Some((a, b)) = first.split_once('-') else {
        return Range::Full;
    };
    if size == 0 {
        return Range::Full;
    }
    let (a, b) = (a.trim(), b.trim());
    if a.is_empty() {
        return match b.parse::<u64>() {
            Ok(0) => Range::Unsatisfiable,
            Ok(n) => Range::Part(size - n.min(size), size - 1),
            Err(_) => Range::Full,
        };
    }
    let Ok(start) = a.parse::<u64>() else {
        return Range::Full;
    };
    if start >= size {
        return Range::Unsatisfiable;
    }
    match b {
        "" => Range::Part(start, size - 1),
        _ => match b.parse::<u64>() {
            Ok(end) if end >= start => Range::Part(start, end.min(size - 1)),
            _ => Range::Full,
        },
    }
}

async fn read_head(sock: &mut TcpStream) -> Result<String> {
    let mut buf = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    loop {
        let n = sock.read(&mut chunk).await?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&chunk[..n]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.len() > 16 * 1024 {
            break;
        }
    }
    Ok(String::from_utf8_lossy(&buf).into_owned())
}

/// Un fichier servi : son chemin secret, le fichier, sa taille.
struct Served {
    path: String,
    file: PathBuf,
    size: u64,
}

fn content_type(file: &Path) -> &'static str {
    match file.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("jpg" | "jpeg") => "image/jpeg",
        Some("png") => "image/png",
        _ => "video/mp4",
    }
}

async fn respond(mut sock: TcpStream, files: &[Served]) -> Result<()> {
    let head = tokio::time::timeout(Duration::from_secs(30), read_head(&mut sock)).await??;
    let mut lines = head.lines();
    let mut parts = lines.next().unwrap_or("").split_whitespace();
    let (method, target) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
    let range = lines.find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.trim().eq_ignore_ascii_case("range").then(|| v.trim().to_string())
    });
    let found = files.iter().find(|f| target.split('?').next() == Some(f.path.as_str()));
    let Some(Served { file, size, .. }) = found.filter(|_| matches!(method, "GET" | "HEAD")) else {
        sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await?;
        return Ok(());
    };
    let size = *size;
    let common = format!("Content-Type: {}\r\nAccept-Ranges: bytes\r\nConnection: close", content_type(file));
    let (start, len, head) = match range.map(|r| parse_range(&r, size)).unwrap_or(Range::Full) {
        Range::Full => (0, size, format!("HTTP/1.1 200 OK\r\n{common}\r\nContent-Length: {size}\r\n\r\n")),
        Range::Part(s, e) => {
            (s, e - s + 1, format!("HTTP/1.1 206 Partial Content\r\n{common}\r\nContent-Length: {}\r\nContent-Range: bytes {s}-{e}/{size}\r\n\r\n", e - s + 1))
        }
        Range::Unsatisfiable => {
            let h = format!("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{size}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            sock.write_all(h.as_bytes()).await?;
            return Ok(());
        }
    };
    sock.write_all(head.as_bytes()).await?;
    if method == "GET" {
        let mut f = tokio::fs::File::open(file).await?;
        f.seek(std::io::SeekFrom::Start(start)).await?;
        tokio::io::copy(&mut f.take(len), &mut sock).await?;
    }
    sock.shutdown().await?;
    Ok(())
}

/// Sert ces seuls fichiers sur 127.0.0.1 ; renvoie le port, le chemin secret de chacun et la tâche du serveur.
async fn serve(files: &[PathBuf]) -> Result<(u16, Vec<String>, JoinHandle<()>)> {
    let secret = oauth::random_hex(16)?;
    let mut served = Vec::new();
    for (i, file) in files.iter().enumerate() {
        let size = tokio::fs::metadata(file).await.with_context(|| format!("Lecture de {}", file.display()))?.len();
        let ext = file.extension().and_then(|e| e.to_str()).unwrap_or("mp4").to_ascii_lowercase();
        served.push(Served { path: format!("/{secret}/{:02}.{ext}", i + 1), file: file.clone(), size });
    }
    let paths = served.iter().map(|s| s.path.clone()).collect();
    let listener = TcpListener::bind("127.0.0.1:0").await.context("Serveur local des fichiers")?;
    let port = listener.local_addr()?.port();
    let served = std::sync::Arc::new(served);
    let task = tokio::spawn(async move {
        while let Ok((sock, _)) = listener.accept().await {
            let served = served.clone();
            tokio::spawn(async move {
                let _ = respond(sock, &served).await;
            });
        }
    });
    Ok((port, paths, task))
}

/// Adresse du tunnel dans une ligne du journal de cloudflared.
fn tunnel_url(line: &str) -> Option<String> {
    let start = line.find("https://")?;
    let url: String = line[start..].chars().take_while(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '/' | '.' | '-')).collect();
    let host = url.trim_start_matches("https://").trim_end_matches('/');
    (host.ends_with(".trycloudflare.com") && host != "api.trycloudflare.com" && !host.contains('/')).then(|| format!("https://{host}"))
}

/// Attend que l'adresse réponde depuis Internet (le nom du tunnel met quelques secondes à exister).
async fn wait_reachable(url: &str) -> Result<()> {
    let http = reqwest::Client::builder().timeout(Duration::from_secs(10)).build()?;
    let mut last = String::new();
    for _ in 0..20 {
        match http.get(url).header("Range", "bytes=0-0").send().await {
            Ok(r) if r.status().is_success() => return Ok(()),
            Ok(r) => last = format!("HTTP {}", r.status().as_u16()),
            Err(e) => last = e.to_string(),
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
    }
    bail!("le tunnel Cloudflare ne répond pas ({last})")
}

/// Rend la vidéo accessible à une adresse publique, le temps que la valeur renvoyée vit.
pub async fn share(file: &Path) -> Result<Shared> {
    share_all(&[file.to_path_buf()]).await
}

/// Rend ces fichiers accessibles par un même tunnel, le temps que la valeur renvoyée vit.
pub async fn share_all(files: &[PathBuf]) -> Result<Shared> {
    let bin = bins::cloudflared()
        .ok_or_else(|| anyhow!("cloudflared absent : installe-le avec « brew install cloudflared » (Instagram télécharge les fichiers par ce tunnel)"))?;
    if files.is_empty() {
        bail!("Rien à partager");
    }
    let (port, paths, server) = serve(files).await?;
    let opened = async {
        let mut child = Command::new(bin)
            .args(["tunnel", "--no-autoupdate", "--url", &format!("http://127.0.0.1:{port}")])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .context("Lancement de cloudflared")?;
        let mut lines = BufReader::new(child.stderr.take().ok_or_else(|| anyhow!("journal de cloudflared absent"))?).lines();
        let found = tokio::time::timeout(Duration::from_secs(60), async {
            let mut tail: Vec<String> = Vec::new();
            while let Some(line) = lines.next_line().await? {
                if let Some(u) = tunnel_url(&line) {
                    return Ok(u);
                }
                tail.push(line);
                if tail.len() > 4 {
                    tail.remove(0);
                }
            }
            bail!("cloudflared s'est arrêté : {}", tail.join(" / "))
        })
        .await
        .map_err(|_| anyhow!("cloudflared n'a pas donné d'adresse en une minute"))??;
        // Le journal doit continuer d'être lu, sinon cloudflared se bloque.
        tokio::spawn(async move { while let Ok(Some(_)) = lines.next_line().await {} });
        let urls: Vec<String> = paths.iter().map(|p| format!("{found}{p}")).collect();
        // Simple attente : si le Mac lui-même n'y arrive pas (DNS local), Instagram peut y arriver ;
        // sinon il refuse le fichier et l'envoi est retenté au passage suivant.
        let _ = wait_reachable(&urls[0]).await;
        Ok::<_, anyhow::Error>((urls, child))
    }
    .await;
    match opened {
        Ok((urls, child)) => Ok(Shared { url: urls[0].clone(), urls, server, _tunnel: child }),
        Err(e) => {
            server.abort();
            Err(e)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_follow_http() {
        assert_eq!(parse_range("bytes=0-0", 100), Range::Part(0, 0));
        assert_eq!(parse_range("bytes=10-", 100), Range::Part(10, 99));
        assert_eq!(parse_range("bytes=90-500", 100), Range::Part(90, 99));
        assert_eq!(parse_range("bytes=-30", 100), Range::Part(70, 99));
        assert_eq!(parse_range("bytes=100-", 100), Range::Unsatisfiable);
        assert_eq!(parse_range("bytes=5-2", 100), Range::Full);
        assert_eq!(parse_range("items=1-2", 100), Range::Full);
    }

    #[test]
    fn finds_the_quick_tunnel_address() {
        let line = "2026-11-29T01:02:03Z INF |  https://lazy-cat-tunnel-mice.trycloudflare.com                                  |";
        assert_eq!(tunnel_url(line).as_deref(), Some("https://lazy-cat-tunnel-mice.trycloudflare.com"));
        assert_eq!(tunnel_url("ERR failed to request quick Tunnel: Post \"https://api.trycloudflare.com/tunnel\""), None);
        assert_eq!(tunnel_url("INF Thank you for trying Cloudflare Tunnel. https://www.cloudflare.com/website-terms/"), None);
    }

    #[tokio::test]
    async fn serves_only_the_secret_path_with_ranges() {
        let dir = std::env::temp_dir().join(format!("tunnel-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("v.mp4");
        std::fs::write(&file, b"0123456789").unwrap();
        let jpg = dir.join("01.JPG");
        std::fs::write(&jpg, b"jpeg").unwrap();
        let (port, paths, task) = serve(&[file, jpg]).await.unwrap();
        let path = &paths[0];
        let http = reqwest::Client::new();
        let base = format!("http://127.0.0.1:{port}");
        let full = http.get(format!("{base}{path}")).send().await.unwrap();
        assert_eq!(full.status().as_u16(), 200);
        assert_eq!(full.bytes().await.unwrap().as_ref(), b"0123456789");
        let part = http.get(format!("{base}{path}")).header("Range", "bytes=2-4").send().await.unwrap();
        assert_eq!(part.status().as_u16(), 206);
        assert_eq!(part.headers()["content-range"], "bytes 2-4/10");
        assert_eq!(part.bytes().await.unwrap().as_ref(), b"234");
        let head = http.head(format!("{base}{path}")).send().await.unwrap();
        assert_eq!((head.headers()["content-length"].to_str().unwrap(), head.headers()["content-type"].to_str().unwrap()), ("10", "video/mp4"));
        let image = http.get(format!("{base}{}", paths[1])).send().await.unwrap();
        assert_eq!(image.headers()["content-type"], "image/jpeg");
        assert_eq!(image.bytes().await.unwrap().as_ref(), b"jpeg");
        assert!(paths[1].ends_with("/02.jpg") && paths[0][..33] == paths[1][..33], "un même secret pour tous les fichiers");
        assert_eq!(http.get(format!("{base}/video.mp4")).send().await.unwrap().status().as_u16(), 404);
        task.abort();
        let _ = std::fs::remove_dir_all(dir);
    }
}
