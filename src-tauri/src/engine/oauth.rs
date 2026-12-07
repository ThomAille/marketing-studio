//! Connexion OAuth depuis l'app de bureau : le navigateur revient sur un petit serveur local
//! (127.0.0.1, port libre) qui récupère le code d'autorisation.

use anyhow::{anyhow, bail, Context, Result};
use reqwest::Url;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::io::Read;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

/// Jeton aléatoire en hexadécimal (`bytes` octets de /dev/urandom).
pub fn random_hex(bytes: usize) -> Result<String> {
    let mut buf = vec![0u8; bytes];
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut buf)).context("Générateur aléatoire")?;
    Ok(hex(&buf))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// SHA-256 en hexadécimal : le « code_challenge » que TikTok demande aux apps de bureau.
pub fn sha256_hex(text: &str) -> String {
    hex(&Sha256::digest(text.as_bytes()))
}

/// HMAC-SHA256 en hexadécimal : l'« appsecret_proof » qui accompagne les appels à l'API de Meta.
pub fn hmac_sha256_hex(key: &[u8], message: &[u8]) -> String {
    let mut block = [0u8; 64];
    if key.len() > 64 {
        block[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        block[..key.len()].copy_from_slice(key);
    }
    let inner = Sha256::new().chain_update(block.map(|b| b ^ 0x36)).chain_update(message).finalize();
    hex(&Sha256::new().chain_update(block.map(|b| b ^ 0x5c)).chain_update(inner).finalize())
}

/// Les réseaux qui refusent 127.0.0.1 (Meta) reviennent sur une page https que chaque utilisateur
/// héberge sur son propre site (modèle : site/connexion/index.html du dépôt). Elle renvoie aussitôt
/// le navigateur vers le serveur local de l'app.
///
/// `state` à utiliser avec cette page : « <port>-<jeton> », la page y lit le port du serveur local.
pub fn site_state(port: u16) -> Result<String> {
    Ok(format!("{port}-{}", random_hex(16)?))
}

pub struct Loopback {
    listener: TcpListener,
    pub port: u16,
}

const DONE_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Marketing Studio</title>\
<body style=\"font:16px system-ui;padding:48px;background:#111;color:#eee\">\
<h2>C'est bon.</h2><p>Tu peux fermer cet onglet et revenir dans Marketing Studio.</p></body>";
const FAIL_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Marketing Studio</title>\
<body style=\"font:16px system-ui;padding:48px;background:#111;color:#eee\">\
<h2>La connexion n'a pas abouti.</h2><p>Reviens dans Marketing Studio pour voir pourquoi.</p></body>";

impl Loopback {
    pub async fn bind() -> Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0").await.context("Serveur local de connexion")?;
        let port = listener.local_addr()?.port();
        Ok(Self { listener, port })
    }

    /// Attend le retour du navigateur (5 minutes au plus) et renvoie les paramètres de l'adresse.
    pub async fn wait(self) -> Result<Vec<(String, String)>> {
        let wait = async {
            loop {
                let (mut sock, _) = self.listener.accept().await?;
                let mut buf = vec![0u8; 16 * 1024];
                let n = sock.read(&mut buf).await.unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]).to_string();
                let params = query_of(&request);
                if !params.iter().any(|(k, _)| k == "code" || k == "error") {
                    // favicon.ico et autres requêtes du navigateur
                    let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                    continue;
                }
                let body = if params.iter().any(|(k, _)| k == "code") { DONE_PAGE } else { FAIL_PAGE };
                let response =
                    format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
                let _ = sock.write_all(response.as_bytes()).await;
                let _ = sock.shutdown().await;
                return Ok::<_, anyhow::Error>(params);
            }
        };
        tokio::time::timeout(Duration::from_secs(300), wait).await.map_err(|_| anyhow!("Connexion abandonnée : pas de retour du navigateur en 5 minutes"))?
    }
}

/// Paramètres de la ligne « GET /chemin?a=b HTTP/1.1 » d'une requête.
fn query_of(request: &str) -> Vec<(String, String)> {
    let target = request.split_whitespace().nth(1).unwrap_or("/");
    Url::parse(&format!("http://127.0.0.1{target}")).map(|u| u.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect()).unwrap_or_default()
}

/// Code d'autorisation, après vérification du `state` et des erreurs renvoyées.
pub fn code_from(params: &[(String, String)], state: &str) -> Result<String> {
    let get = |k: &str| params.iter().find(|(x, _)| x == k).map(|(_, v)| v.clone());
    if let Some(e) = get("error") {
        bail!("Connexion refusée : {}", get("error_description").filter(|d| !d.is_empty()).unwrap_or(e));
    }
    if get("state").as_deref() != Some(state) {
        bail!("Réponse de connexion inattendue : recommence depuis l'app");
    }
    get("code").ok_or_else(|| anyhow!("Réponse de connexion sans code"))
}

pub fn http() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(900)).user_agent("marketing-studio/0.1").build()?)
}

/// Corps JSON d'une réponse, ou erreur lisible (`error_description`, `error.message`…).
pub async fn json_or_error(resp: reqwest::Response, service: &str) -> Result<Value> {
    let status = resp.status();
    let text = resp.text().await?;
    let value = serde_json::from_str::<Value>(&text).unwrap_or(Value::String(text.chars().take(300).collect()));
    if !status.is_success() {
        bail!("{service} HTTP {} : {}", status.as_u16(), error_message(&value));
    }
    Ok(value)
}

pub fn error_message(v: &Value) -> String {
    let candidates = [v.pointer("/error_description"), v.pointer("/error/message"), v.pointer("/error"), v.pointer("/message")];
    for c in candidates.into_iter().flatten() {
        if let Some(s) = c.as_str().filter(|s| !s.is_empty()) {
            return s.to_string();
        }
    }
    v.to_string().chars().take(300).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_hex_matches_known_vector() {
        assert_eq!(sha256_hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    /// RFC 4231, cas 2
    #[test]
    fn hmac_matches_known_vector() {
        assert_eq!(hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?"), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    }

    /// Même forme que celle que lit la page du site : /^(\d{2,5})-[0-9a-f]{16,128}$/
    #[test]
    fn site_state_carries_the_port() {
        let s = site_state(53817).unwrap();
        let (port, token) = s.split_once('-').unwrap();
        assert_eq!(port, "53817");
        assert_eq!(token.len(), 32);
        assert!(token.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
    }

    #[test]
    fn reads_code_and_checks_state() {
        let params = query_of("GET /callback/?code=a%2Fb&state=xyz&scopes=video.upload HTTP/1.1\r\nHost: x\r\n\r\n");
        assert_eq!(code_from(&params, "xyz").unwrap(), "a/b");
        assert!(code_from(&params, "other").is_err());
        let denied = query_of("GET /?error=access_denied&error_description=Refus&state=xyz HTTP/1.1");
        assert!(code_from(&denied, "xyz").unwrap_err().to_string().contains("Refus"));
    }

    #[tokio::test]
    async fn loopback_returns_the_browser_callback() {
        let lb = Loopback::bind().await.unwrap();
        let url = format!("http://127.0.0.1:{}/callback/?code=abc&state=s1", lb.port);
        let browser = tokio::spawn(async move {
            // le navigateur demande souvent l'icône avant la page
            let http = reqwest::Client::new();
            let _ = http.get(url.replace("/callback/?code=abc&state=s1", "/favicon.ico")).send().await;
            http.get(url).send().await.unwrap().text().await.unwrap()
        });
        let params = lb.wait().await.unwrap();
        assert_eq!(code_from(&params, "s1").unwrap(), "abc");
        assert!(browser.await.unwrap().contains("C'est bon"));
    }

    #[test]
    fn random_hex_has_expected_length() {
        let a = random_hex(32).unwrap();
        assert_eq!(a.len(), 64);
        assert_ne!(a, random_hex(32).unwrap());
    }
}
