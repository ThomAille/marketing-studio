//! Secrets du dossier de travail : variables d'environnement, sinon fichier .env (jamais dans config/).

use anyhow::Result;
use std::fs;

use super::workspace::Workspace;

const API_KEY_VAR: &str = "UPLOAD_POST_API_KEY";

fn read_env_file(ws: &Workspace) -> Vec<(String, String)> {
    let Ok(text) = fs::read_to_string(ws.env_file()) else {
        return Vec::new();
    };
    text.lines()
        .filter_map(|line| {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                return None;
            }
            let (k, v) = line.split_once('=')?;
            Some((k.trim().to_string(), v.trim().trim_matches('"').to_string()))
        })
        .collect()
}

/// Secret : variable d'environnement, sinon fichier .env du dossier de travail (jamais dans config/).
pub fn secret(ws: &Workspace, name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .or_else(|| read_env_file(ws).into_iter().find(|(k, _)| k == name).map(|(_, v)| v))
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Enregistre (ou efface, si vide) un secret dans .env, lisible par l'utilisateur seul.
pub fn save_secret(ws: &Workspace, name: &str, value: &str) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let mut entries: Vec<(String, String)> = read_env_file(ws).into_iter().filter(|(k, _)| k != name).collect();
    if !value.trim().is_empty() {
        entries.push((name.to_string(), value.trim().to_string()));
    }
    let body: String = entries.iter().map(|(k, v)| format!("{k}={v}\n")).collect();
    let path = ws.env_file();
    fs::write(&path, body)?;
    fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
    Ok(())
}

pub fn env_part(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_uppercase() } else { '_' }).collect()
}

pub fn discord_secret(game_id: &str) -> String {
    format!("DISCORD_WEBHOOK_{}", env_part(game_id))
}

pub fn site_secret(game_id: &str, site_id: &str) -> String {
    format!("SITE_{}_{}_PASSWORD", env_part(game_id), env_part(site_id))
}

/// Clé API Upload-Post.
pub fn api_key(ws: &Workspace) -> Option<String> {
    secret(ws, API_KEY_VAR)
}

pub fn save_api_key(ws: &Workspace, key: &str) -> Result<()> {
    save_secret(ws, API_KEY_VAR, key)
}
