//! Voix off des vidéos. Chaque scène lit sa phrase : le texte affiché (l'accroche sur la première),
//! ou `say` quand il est écrit. La voix est choisie par projet et par langue (`voice` de game.json,
//! `locales.<langue>.voice`) parmi celles de VoiceStudio, l'app de voix IA installée sur le Mac
//! (studio.rs). Les phrases sont générées avant le rendu et gardées dans data/assets/_voice/ : la
//! même phrase dans la même voix n'est jamais refaite. Sans VoiceStudio, la vidéo part sans voix.

pub mod designer;
pub mod settings;
pub mod studio;

use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::path::Path;

use super::config::{Game, Post};
use super::oauth::sha256_hex;
use super::workspace::Workspace;

/// Dossier des phrases, dans data/assets/ (lu par Remotion et par l'aperçu de l'Atelier).
pub const DIR: &str = "_voice";
/// Modèles où la voix off est mise d'office, si le projet a une voix (sinon : `voice: true`).
pub const DEFAULT_ON: &[&str] = &["recit", "tuto", "liste"];
/// Silence avant et après la phrase, dans sa scène (images à 30 par seconde). Même valeur que
/// VOICE_LEAD dans src/video/types.ts.
pub const LEAD_FRAMES: u32 = 4;
pub const TAIL_FRAMES: u32 = 10;
/// À changer pour faire regénérer toutes les phrases.
const VERSION: &str = "voice-v1";

/// La voix d'un projet dans une langue : une voix enregistrée dans VoiceStudio (`profile`), ou une
/// voix prête à l'emploi d'un moteur (`preset`, par exemple ff_siwis de Kokoro).
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VoiceDef {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<String>,
    /// Moteur de VoiceStudio ; absent : celui qui est actif dans l'app.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub engine: Option<String>,
    /// Nom affiché dans l'app.
    #[serde(default)]
    pub name: String,
    /// Débit (1 = normal).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
}

impl VoiceDef {
    pub fn usable(&self) -> bool {
        self.profile.is_some() != self.preset.is_some()
    }
}

/// La voix off est demandée : le projet a une voix dans cette langue, et le post la veut (ou son
/// modèle la met d'office).
pub fn wanted(game: &Game, post: &Post) -> bool {
    game.voice.as_ref().is_some_and(VoiceDef::usable) && post.voice.unwrap_or_else(|| default_on(post.template.as_deref()))
}

pub fn default_on(template: Option<&str>) -> bool {
    template.is_some_and(|t| DEFAULT_ON.contains(&t))
}

/// Le texte tel qu'il se dit : sans les astérisques de mise en couleur ni les emoji.
pub fn spoken(text: &str) -> String {
    let kept: String = text
        .chars()
        .filter(|c| !matches!(*c as u32, 0x1F000..=0x1FAFF | 0x2600..=0x27BF | 0xFE0F | 0x200D | 0x2B00..=0x2BFF) && *c != '*')
        .collect();
    kept.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// La phrase lue sur chaque scène, dans l'ordre (None : la scène reste muette).
pub fn lines(post: &Post) -> Vec<Option<String>> {
    post.scenes
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let written = s.say.as_deref().filter(|t| !t.trim().is_empty());
            let shown = if i == 0 { Some(post.hook.as_str()) } else { s.text.as_deref() };
            written.or(shown).map(spoken).filter(|t| !t.is_empty())
        })
        .collect()
}

fn file_name(voice: &VoiceDef, lang: &str, text: &str) -> String {
    let id = format!(
        "{VERSION}\n{}\n{}\n{}\n{}\n{lang}\n{text}",
        voice.engine.as_deref().unwrap_or(""),
        voice.profile.as_deref().unwrap_or(""),
        voice.preset.as_deref().unwrap_or(""),
        voice.speed.unwrap_or(1.0),
    );
    format!("{}.wav", &sha256_hex(&id)[..20])
}

/// Phrase déjà générée : (chemin relatif à data/assets, durée en secondes).
pub fn cached(ws: &Workspace, voice: &VoiceDef, lang: &str, text: &str) -> Option<(String, f64)> {
    let rel = format!("{DIR}/{}", file_name(voice, lang, text));
    wav_seconds(&ws.assets().join(&rel)).map(|s| (rel, s))
}

/// Durée d'un fichier WAV, lue dans son en-tête.
pub fn wav_seconds(path: &Path) -> Option<f64> {
    let len = fs::metadata(path).ok()?.len() as usize;
    let mut head = Vec::new();
    fs::File::open(path).ok()?.take(4096).read_to_end(&mut head).ok()?;
    wav_seconds_of(&head, len)
}

fn wav_seconds_of(b: &[u8], file_len: usize) -> Option<f64> {
    if b.len() < 12 || &b[0..4] != b"RIFF" || &b[8..12] != b"WAVE" {
        return None;
    }
    let u32_at = |i: usize| b.get(i..i + 4).and_then(|s| s.try_into().ok()).map(u32::from_le_bytes);
    let mut i = 12;
    let mut byte_rate = None;
    while i + 8 <= b.len() {
        let id = &b[i..i + 4];
        let size = u32_at(i + 4)? as usize;
        let body = i + 8;
        if id == b"fmt " {
            byte_rate = u32_at(body + 8);
        } else if id == b"data" {
            let rate = byte_rate.filter(|r| *r > 0)? as f64;
            let size = size.min(file_len.saturating_sub(body));
            return Some(size as f64 / rate);
        }
        i = body + size + (size & 1);
    }
    None
}

/// Où en est la voix off d'un post, pour l'Atelier.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub text: Option<String>,
    /// Phrase générée : son fichier (relatif à data/assets) et sa durée.
    pub src: Option<String>,
    pub seconds: Option<f64>,
}

pub fn line_status(ws: &Workspace, game: &Game, post: &Post) -> Vec<Line> {
    let voice = game.voice.as_ref().filter(|v| v.usable());
    lines(post)
        .into_iter()
        .map(|text| {
            let hit = match (&text, voice) {
                (Some(t), Some(v)) => cached(ws, v, &game.language, t),
                _ => None,
            };
            Line { text, src: hit.as_ref().map(|h| h.0.clone()), seconds: hit.map(|h| h.1) }
        })
        .collect()
}

/// Génère les phrases qui manquent à un post (VoiceStudio ouvert au besoin) ; renvoie leur nombre.
pub async fn prepare(ws: &Workspace, game: &Game, post: &Post) -> Result<usize> {
    if !wanted(game, post) {
        return Ok(0);
    }
    let Some(voice) = game.voice.as_ref() else { return Ok(0) };
    let mut missing: Vec<String> = Vec::new();
    for text in lines(post).into_iter().flatten() {
        if cached(ws, voice, &game.language, &text).is_none() && !missing.contains(&text) {
            missing.push(text);
        }
    }
    if missing.is_empty() {
        return Ok(0);
    }
    studio::ensure().await?;
    let dir = ws.assets().join(DIR);
    fs::create_dir_all(&dir)?;
    for text in &missing {
        let wav = studio::speak(voice, &game.language, text).await?;
        let path = dir.join(file_name(voice, &game.language, text));
        let tmp = path.with_extension("wav.tmp");
        fs::write(&tmp, &wav)?;
        fs::rename(&tmp, &path)?;
    }
    Ok(missing.len())
}

/// Un essai de la voix (bouton « Écouter » des Réglages) : une phrase de présentation du projet.
pub async fn sample(ws: &Workspace, game: &Game, voice: &VoiceDef) -> Result<String> {
    let text = match game.language.split('-').next().unwrap_or("fr") {
        "en" => format!("Hi! This is the voice of {}, in its next videos.", game.name),
        "es" => format!("¡Hola! Esta es la voz de {} en sus próximos vídeos.", game.name),
        "de" => format!("Hallo! Das ist die Stimme von {} in den nächsten Videos.", game.name),
        _ => format!("Bonjour ! Voici la voix de {} dans ses prochaines vidéos.", game.name),
    };
    let rel = format!("{DIR}/{}", file_name(voice, &game.language, &text));
    let path = ws.assets().join(&rel);
    if !path.is_file() {
        studio::ensure().await?;
        let wav = studio::speak(voice, &game.language, &text).await?;
        fs::create_dir_all(ws.assets().join(DIR))?;
        fs::write(&path, wav)?;
    }
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod live_tests;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::Scene;

    fn post(template: Option<&str>) -> Post {
        serde_json::from_value(serde_json::json!({
            "id": "p", "pillar": "x", "hook": "Qui a *tué* le roi ? 👑", "caption": "", "youtubeTitle": "",
            "scenes": [{ "image": "a" }, { "image": "b", "text": "Le cuisinier ment." }, { "image": "c" }],
            "template": template,
        }))
        .unwrap()
    }

    #[test]
    fn each_scene_reads_its_text_or_its_line() {
        let mut p = post(None);
        assert_eq!(lines(&p), vec![Some("Qui a tué le roi ?".into()), Some("Le cuisinier ment.".into()), None]);
        p.scenes[2] = Scene { image: "c".into(), say: Some("Et toi, tu l'aurais vu ?".into()), ..Default::default() };
        p.scenes[1].say = Some("  ".into());
        assert_eq!(lines(&p)[1].as_deref(), Some("Le cuisinier ment."));
        assert_eq!(lines(&p)[2].as_deref(), Some("Et toi, tu l'aurais vu ?"));
    }

    #[test]
    fn voice_needs_a_project_voice_and_the_post_or_its_template() {
        let mut game = crate::engine::plan::tests::game();
        assert!(!wanted(&game, &post(Some("recit"))));
        game.voice = Some(VoiceDef { preset: Some("ff_siwis".into()), engine: Some("mlx-audio".into()), ..Default::default() });
        assert!(wanted(&game, &post(Some("recit"))) && !wanted(&game, &post(None)));
        let mut p = post(None);
        p.voice = Some(true);
        assert!(wanted(&game, &p));
        let mut p = post(Some("tuto"));
        p.voice = Some(false);
        assert!(!wanted(&game, &p));
        game.voice = Some(VoiceDef { profile: Some("a".into()), preset: Some("b".into()), ..Default::default() });
        assert!(!wanted(&game, &post(Some("recit"))));
    }

    #[test]
    fn reads_the_length_of_a_wav() {
        let mut wav = b"RIFF\0\0\0\0WAVE".to_vec();
        wav.extend(b"fmt ");
        wav.extend(16u32.to_le_bytes());
        wav.extend([1, 0, 1, 0]); // PCM, mono
        wav.extend(24_000u32.to_le_bytes());
        wav.extend(48_000u32.to_le_bytes()); // octets par seconde
        wav.extend([2, 0, 16, 0]);
        wav.extend(b"data");
        wav.extend(72_000u32.to_le_bytes());
        let header = wav.len();
        assert_eq!(wav_seconds_of(&wav, header + 72_000), Some(1.5));
        // Fichier tronqué : la durée de ce qui est là.
        assert_eq!(wav_seconds_of(&wav, header + 24_000), Some(0.5));
        assert_eq!(wav_seconds_of(b"ID3 pas un wav", 20), None);
    }

    #[test]
    fn same_line_same_voice_same_file() {
        let v = VoiceDef { profile: Some("abc".into()), ..Default::default() };
        assert_eq!(file_name(&v, "fr", "Bonjour"), file_name(&v, "fr", "Bonjour"));
        assert_ne!(file_name(&v, "fr", "Bonjour"), file_name(&v, "en", "Bonjour"));
        let faster = VoiceDef { speed: Some(1.1), ..v.clone() };
        assert_ne!(file_name(&v, "fr", "Bonjour"), file_name(&faster, "fr", "Bonjour"));
    }
}
