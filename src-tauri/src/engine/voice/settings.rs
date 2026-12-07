//! La voix de chaque langue d'un projet, dans game.json : `voice` pour la langue principale,
//! `locales.<langue>.voice` pour les autres.

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;

use super::VoiceDef;
use crate::engine::config;
use crate::engine::locale::language_name;
use crate::engine::workspace::Workspace;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LangVoice {
    pub lang: String,
    pub label: String,
    pub main: bool,
    pub voice: Option<VoiceDef>,
}

fn read(ws: &Workspace, project: &str) -> Result<(String, Value)> {
    let path = ws.game_dir(project).join("game.json");
    let text = fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()))?;
    let raw: Value = serde_json::from_str(&text)?;
    Ok((text, raw))
}

fn voice_of(v: &Value) -> Option<VoiceDef> {
    serde_json::from_value::<Option<VoiceDef>>(v["voice"].clone()).ok().flatten()
}

/// La voix de chaque langue du projet, la langue principale d'abord.
pub fn list(ws: &Workspace, project: &str) -> Result<Vec<LangVoice>> {
    let (_, raw) = read(ws, project)?;
    let main = raw["language"].as_str().unwrap_or("fr").to_string();
    let mut out = vec![LangVoice { label: language_name(&main).to_string(), voice: voice_of(&raw), lang: main, main: true }];
    for (lang, over) in raw["locales"].as_object().into_iter().flatten() {
        out.push(LangVoice { lang: lang.clone(), label: language_name(lang).to_string(), main: false, voice: voice_of(over) });
    }
    Ok(out)
}

/// Choisit (ou retire, avec None) la voix d'une langue du projet.
pub fn save(ws: &Workspace, project: &str, lang: &str, voice: Option<&VoiceDef>) -> Result<()> {
    if voice.is_some_and(|v| !v.usable()) {
        bail!("Voix incomplète : une voix enregistrée ou une voix d'un moteur, pas les deux");
    }
    let (before, mut raw) = read(ws, project)?;
    let main = raw["language"].as_str().unwrap_or("fr").to_string();
    let target = if lang == main {
        &mut raw
    } else {
        raw.pointer_mut(&format!("/locales/{lang}")).ok_or_else(|| anyhow!("Langue « {lang} » absente du projet"))?
    };
    let obj = target.as_object_mut().ok_or_else(|| anyhow!("game.json mal formé"))?;
    match voice {
        Some(v) => {
            obj.insert("voice".into(), json!(v));
        }
        None => {
            obj.remove("voice");
        }
    }
    let path = ws.game_dir(project).join("game.json");
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&raw)? + "\n")?;
    fs::rename(&tmp, &path)?;
    let check = if lang == main { config::load_game(ws, project) } else { config::load_locale(ws, project, lang) };
    if let Err(e) = check {
        fs::write(&path, before)?;
        bail!("Voix refusée : {e:#}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_language_keeps_its_own_voice() {
        let root = std::env::temp_dir().join(format!("voice-settings-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let ws = Workspace { root: root.clone() };
        fs::create_dir_all(ws.game_dir("p")).unwrap();
        fs::write(ws.game_dir("p").join("game.json"), r#"{"language":"fr","locales":{"en":{"name":"P"}}}"#).unwrap();
        let fr = VoiceDef { preset: Some("ff_siwis".into()), engine: Some("mlx-audio".into()), name: "Siwis".into(), ..Default::default() };
        // Le fichier de test n'est pas un projet complet : l'enregistrement est refusé et game.json reste tel quel.
        assert!(save(&ws, "p", "fr", Some(&fr)).is_err());
        assert!(list(&ws, "p").unwrap()[0].voice.is_none());
        assert!(save(&ws, "p", "de", Some(&fr)).is_err());
        let both = VoiceDef { profile: Some("a".into()), ..fr.clone() };
        assert!(save(&ws, "p", "fr", Some(&both)).unwrap_err().to_string().contains("incomplète"));
        let listed = list(&ws, "p").unwrap();
        assert_eq!(listed.iter().map(|l| (l.lang.as_str(), l.main)).collect::<Vec<_>>(), [("fr", true), ("en", false)]);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_language_without_its_own_voice_has_none() {
        let raw = serde_json::json!({ "language": "fr", "voice": { "preset": "ff_siwis", "engine": "mlx-audio", "name": "Siwis" },
            "locales": { "en": {}, "es": { "voice": { "profile": "abc", "name": "Mía" } } } });
        assert!(crate::engine::locale::merge(&raw, None).unwrap()["voice"].is_object());
        assert!(crate::engine::locale::merge(&raw, Some("en")).unwrap().get("voice").is_none());
        assert_eq!(crate::engine::locale::merge(&raw, Some("es")).unwrap()["voice"]["profile"], "abc");
    }
}
