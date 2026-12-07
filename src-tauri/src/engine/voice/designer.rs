//! Créer une voix d'après une description libre (VoxCPM2). On écoute des essais, puis la voix gardée
//! est enregistrée dans VoiceStudio comme une copie de l'essai choisi : elle reste ainsi la même
//! d'une phrase et d'une vidéo à l'autre (une voix seulement décrite change un peu à chaque phrase).

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use super::{studio, VoiceDef};
use crate::engine::oauth::random_hex;
use crate::engine::workspace::Workspace;

pub const DESCRIPTION_MAX: usize = 300;
/// Les essais, dans data/tmp/ (l'app peut les faire écouter : data/ est ouvert à l'aperçu).
const TAKES: &str = "voice-takes";
/// Les voix créées par l'app, dans data/.
const MADE: &str = "voices.json";

/// Une voix créée par l'app : VoiceStudio ne garde ni le moteur ni la description d'une voix copiée.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Made {
    pub engine: String,
    pub description: String,
}

pub fn made(ws: &Workspace) -> BTreeMap<String, Made> {
    fs::read_to_string(ws.data().join(MADE)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn remember(ws: &Workspace, id: &str, voice: Made) -> Result<()> {
    let mut all = made(ws);
    all.insert(id.into(), voice);
    let path = ws.data().join(MADE);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&all)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

/// Un essai à écouter.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Take {
    pub path: String,
    pub text: String,
    pub seed: u64,
}

/// La phrase d'essai : assez longue (8 à 12 secondes) pour servir ensuite de modèle à la copie.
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

fn check_engine(engine: &str) -> Result<()> {
    if engine.is_empty() || !engine.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        bail!("Moteur de voix inconnu : {engine}");
    }
    Ok(())
}

/// Fait dire la phrase d'essai par une voix décrite ; chaque essai a sa graine, donc sa voix.
pub async fn try_voice(ws: &Workspace, engine: &str, lang: &str, description: &str) -> Result<Take> {
    check_engine(engine)?;
    let description = description.trim();
    if description.is_empty() {
        bail!("Décris la voix, par exemple : a middle-aged woman, low and warm voice, calm storyteller");
    }
    if description.chars().count() > DESCRIPTION_MAX {
        bail!("Description trop longue : {DESCRIPTION_MAX} caractères au plus");
    }
    let seed = u64::from_str_radix(&random_hex(3)?, 16)?;
    let text = sample_text(lang);
    studio::ensure().await?;
    let wav = studio::speak_described(engine, description, lang, text, seed).await?;
    let dir = ws.tmp().join(TAKES);
    fs::create_dir_all(&dir)?;
    forget_old(&dir);
    let path = dir.join(format!("{seed}.wav"));
    fs::write(&path, wav)?;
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

/// Garde la voix de l'essai : elle est copiée dans VoiceStudio et dite ensuite par `engine`.
pub async fn keep(ws: &Workspace, engine: &str, lang: &str, name: &str, description: &str, take: &Take) -> Result<VoiceDef> {
    check_engine(engine)?;
    let name = name.trim();
    if name.is_empty() {
        bail!("Donne un nom à la voix");
    }
    let path = take_file(ws, lang, take)?;
    let id = studio::copy_voice(name, lang, engine, &path, &take.text).await?;
    remember(ws, &id, Made { engine: engine.into(), description: description.trim().into() })?;
    Ok(VoiceDef { profile: Some(id), engine: Some(engine.into()), name: name.into(), ..Default::default() })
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

    #[test]
    fn only_a_take_made_here_in_this_language_can_be_kept() {
        let ws = workspace("take");
        let file = ws.tmp().join(TAKES).join("123.wav");
        fs::write(&file, b"RIFF").unwrap();
        let take = |path: &Path, lang: &str| Take { path: path.to_string_lossy().into(), text: sample_text(lang).into(), seed: 123 };
        assert!(take_file(&ws, "fr", &take(&file, "fr")).is_ok());
        assert!(take_file(&ws, "en", &take(&file, "fr")).unwrap_err().to_string().contains("autre langue"));
        let outside = ws.tmp().join(TAKES).join("../123.wav");
        assert!(take_file(&ws, "fr", &take(&outside, "fr")).is_err());
        assert!(take_file(&ws, "fr", &take(&ws.tmp().join(TAKES).join("absent.wav"), "fr")).is_err());
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn the_app_remembers_the_engine_of_its_voices() {
        let ws = workspace("made");
        assert!(made(&ws).is_empty());
        remember(&ws, "abc", Made { engine: "voxcpm2".into(), description: "a calm voice".into() }).unwrap();
        remember(&ws, "def", Made { engine: "voxcpm2".into(), description: String::new() }).unwrap();
        let all = made(&ws);
        assert_eq!(all.len(), 2);
        assert_eq!(all["abc"].engine, "voxcpm2");
        assert!(check_engine("voxcpm2").is_ok() && check_engine("../x").is_err() && check_engine("").is_err());
        let _ = fs::remove_dir_all(&ws.root);
    }
}
