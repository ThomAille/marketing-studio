//! Les voix de l'app, créées d'après une description libre (VoxCPM2). On écoute des essais, puis
//! l'essai gardé devient la voix : son fichier (data/voices/<id>.wav) et ce qu'il dit servent de
//! modèle à chaque phrase, qui garde ainsi la même voix d'une vidéo à l'autre (une voix seulement
//! décrite change un peu à chaque phrase). Une voix sert à tous les projets.

use anyhow::{anyhow, bail, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use super::VoiceDef;
use crate::engine::models;
use crate::engine::oauth::random_hex;
use crate::engine::workspace::Workspace;

pub const DESCRIPTION_MAX: usize = 300;
/// Les essais, dans data/tmp/ (l'app peut les faire écouter : data/ est ouvert à l'aperçu).
const TAKES: &str = "voice-takes";
/// Les voix gardées, dans data/ : leurs fichiers et leur fiche.
const DIR: &str = "voices";
const MADE: &str = "voices.json";

/// La fiche d'une voix : son nom, sa description, et la phrase que dit son fichier.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Made {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub lang: String,
    pub text: String,
}

/// Une voix de l'app, pour la page Voix off.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub id: String,
    #[serde(flatten)]
    pub made: Made,
    /// Son fichier, à écouter.
    pub path: String,
    /// Les projets qui l'ont choisie.
    pub used_by: Vec<String>,
}

/// Un identifiant de voix : 12 caractères hexadécimaux (il finit dans un nom de fichier).
pub fn valid_id(id: &str) -> bool {
    id.len() == 12 && id.chars().all(|c| c.is_ascii_hexdigit())
}

fn wav(ws: &Workspace, id: &str) -> PathBuf {
    ws.data().join(DIR).join(format!("{id}.wav"))
}

pub fn made(ws: &Workspace) -> BTreeMap<String, Made> {
    fs::read_to_string(ws.data().join(MADE)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_all(ws: &Workspace, all: &BTreeMap<String, Made>) -> Result<()> {
    let path = ws.data().join(MADE);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(all)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

/// Le fichier d'une voix et sa fiche, pour la faire parler.
pub fn reference(ws: &Workspace, id: &str) -> Result<(PathBuf, Made)> {
    let file = wav(ws, id);
    match made(ws).remove(id) {
        Some(m) if valid_id(id) && file.is_file() => Ok((file, m)),
        _ => bail!("La voix du projet n’existe plus : choisis-en une autre dans Identité › Voix off"),
    }
}

/// Les projets dont une langue a choisi cette voix (game.json : `voice` et `locales.<langue>.voice`).
fn users(ws: &Workspace, id: &str) -> Vec<String> {
    let mut out: Vec<String> = fs::read_dir(ws.config().join("games"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let raw: serde_json::Value = serde_json::from_str(&fs::read_to_string(e.path().join("game.json")).ok()?).ok()?;
            let uses = |v: &serde_json::Value| v["voice"]["id"].as_str() == Some(id);
            let used = uses(&raw) || raw["locales"].as_object().is_some_and(|l| l.values().any(uses));
            used.then(|| raw["name"].as_str().map(String::from).unwrap_or_else(|| e.file_name().to_string_lossy().into_owned()))
        })
        .collect();
    out.sort();
    out
}

/// Les voix de l'app, par nom.
pub fn list(ws: &Workspace) -> Vec<Saved> {
    let mut out: Vec<Saved> = made(ws)
        .into_iter()
        .filter(|(id, _)| wav(ws, id).is_file())
        .map(|(id, made)| Saved { path: wav(ws, &id).to_string_lossy().into_owned(), used_by: users(ws, &id), id, made })
        .collect();
    out.sort_by_key(|s| s.made.name.to_lowercase());
    out
}

/// Un essai à écouter.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Take {
    pub path: String,
    pub text: String,
    pub seed: u64,
}

/// La phrase d'essai : assez longue (8 à 12 secondes) pour servir ensuite de modèle à la voix.
pub fn sample_text(lang: &str) -> &'static str {
    match lang.split('-').next().unwrap_or("fr") {
        "en" => "Hello! I'll be the voice of your next videos. Every week, I'll tell you a new story, calmly and clearly, from the very first word to the last.",
        "es" => "¡Hola! Seré la voz de tus próximos vídeos. Cada semana te contaré una nueva historia, con calma y claridad, de la primera palabra a la última.",
        "de" => "Hallo! Ich bin die Stimme deiner nächsten Videos. Jede Woche erzähle ich dir eine neue Geschichte, ruhig und klar, vom ersten bis zum letzten Wort.",
        "it" => "Ciao! Sarò la voce dei tuoi prossimi video. Ogni settimana ti racconterò una nuova storia, con calma e chiarezza, dalla prima all'ultima parola.",
        "pt" => "Olá! Serei a voz dos teus próximos vídeos. Todas as semanas vou contar-te uma nova história, com calma e clareza, da primeira à última palavra.",
        _ => "Bonjour ! Je serai la voix de tes prochaines vidéos. Chaque semaine, je te raconte une nouvelle histoire, avec calme et clarté, du premier mot jusqu'au dernier.",
    }
}

/// Fait dire la phrase d'essai par une voix décrite ; chaque essai a sa graine, donc sa voix.
pub async fn try_voice(ws: &Workspace, lang: &str, description: &str) -> Result<Take> {
    let description = description.trim();
    if description.is_empty() {
        bail!("Décris la voix, par exemple : a middle-aged woman, low and warm voice, calm storyteller");
    }
    if description.chars().count() > DESCRIPTION_MAX {
        bail!("Description trop longue : {DESCRIPTION_MAX} caractères au plus");
    }
    let seed = u64::from_str_radix(&random_hex(3)?, 16)?;
    let text = sample_text(lang);
    let dir = ws.tmp().join(TAKES);
    fs::create_dir_all(&dir)?;
    forget_old(&dir);
    let path = dir.join(format!("{seed}.wav"));
    let line = models::voice::Line { text: text.into(), out: path.clone(), description: Some(description.into()), seed: Some(seed), ..Default::default() };
    models::voice::speak(&ws.root, &[line]).await?;
    Ok(Take { path: path.to_string_lossy().into_owned(), text: text.into(), seed })
}

/// Les essais de plus d'un jour partent.
fn forget_old(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let age = entry.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
        if age.is_some_and(|a| a.as_secs() > 86_400) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// L'essai, s'il a bien été fait ici, dans cette langue.
fn take_file(ws: &Workspace, lang: &str, take: &Take) -> Result<PathBuf> {
    let path = PathBuf::from(&take.path);
    let here = path.parent() == Some(ws.tmp().join(TAKES).as_path()) && path.extension().is_some_and(|e| e == "wav");
    if !here || !path.is_file() {
        bail!("Essai introuvable : refais un essai");
    }
    if take.text != sample_text(lang) {
        bail!("Cet essai est dans une autre langue : refais un essai");
    }
    Ok(path)
}

/// Garde la voix d'un essai : son fichier devient le modèle de la voix.
pub fn keep(ws: &Workspace, lang: &str, name: &str, description: &str, take: &Take) -> Result<VoiceDef> {
    let name = name.trim();
    if name.is_empty() {
        bail!("Donne un nom à la voix");
    }
    let from = take_file(ws, lang, take)?;
    let id = random_hex(6)?;
    fs::create_dir_all(ws.data().join(DIR))?;
    fs::copy(&from, wav(ws, &id))?;
    let mut all = made(ws);
    all.insert(id.clone(), Made { name: name.into(), description: description.trim().into(), lang: lang.into(), text: take.text.clone() });
    save_all(ws, &all)?;
    Ok(VoiceDef { id, name: name.into() })
}

/// Supprime une voix qu'aucun projet n'a choisie.
pub fn remove(ws: &Workspace, id: &str) -> Result<()> {
    if !valid_id(id) {
        bail!("Voix inconnue");
    }
    let used = users(ws, id);
    if !used.is_empty() {
        bail!("Cette voix lit encore les vidéos de {} : choisis-en une autre avant de la supprimer", used.join(", "));
    }
    let mut all = made(ws);
    all.remove(id).ok_or_else(|| anyhow!("Voix inconnue"))?;
    save_all(ws, &all)?;
    let _ = fs::remove_file(wav(ws, id));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace(tag: &str) -> Workspace {
        let root = std::env::temp_dir().join(format!("voice-designer-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("data/tmp").join(TAKES)).unwrap();
        Workspace { root }
    }

    fn take(path: &Path, lang: &str) -> Take {
        Take { path: path.to_string_lossy().into(), text: sample_text(lang).into(), seed: 123 }
    }

    #[test]
    fn only_a_take_made_here_in_this_language_can_be_kept() {
        let ws = workspace("take");
        let file = ws.tmp().join(TAKES).join("123.wav");
        fs::write(&file, b"RIFF").unwrap();
        assert!(take_file(&ws, "fr", &take(&file, "fr")).is_ok());
        assert!(take_file(&ws, "en", &take(&file, "fr")).unwrap_err().to_string().contains("autre langue"));
        let outside = ws.tmp().join(TAKES).join("../123.wav");
        assert!(take_file(&ws, "fr", &take(&outside, "fr")).is_err());
        assert!(take_file(&ws, "fr", &take(&ws.tmp().join(TAKES).join("absent.wav"), "fr")).is_err());
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn a_kept_voice_is_listed_and_removed_only_when_unused() {
        let ws = workspace("keep");
        let file = ws.tmp().join(TAKES).join("123.wav");
        fs::write(&file, b"RIFF").unwrap();
        let voice = keep(&ws, "fr", " La conteuse ", "a calm voice", &take(&file, "fr")).unwrap();
        assert!(valid_id(&voice.id) && voice.usable());
        assert_eq!(voice.name, "La conteuse");
        let (wav, made) = reference(&ws, &voice.id).unwrap();
        assert!(wav.is_file());
        assert_eq!(made.text, sample_text("fr"));
        assert_eq!(list(&ws).len(), 1);

        fs::create_dir_all(ws.game_dir("p")).unwrap();
        let game = serde_json::json!({ "name": "Projet P", "locales": { "en": { "voice": { "id": voice.id, "name": "x" } } } });
        fs::write(ws.game_dir("p").join("game.json"), game.to_string()).unwrap();
        assert_eq!(list(&ws)[0].used_by, ["Projet P"]);
        assert!(remove(&ws, &voice.id).unwrap_err().to_string().contains("Projet P"));
        fs::write(ws.game_dir("p").join("game.json"), "{}").unwrap();
        remove(&ws, &voice.id).unwrap();
        assert!(list(&ws).is_empty() && reference(&ws, &voice.id).is_err());
        assert!(remove(&ws, "../../x").is_err());
        let _ = fs::remove_dir_all(&ws.root);
    }
}
