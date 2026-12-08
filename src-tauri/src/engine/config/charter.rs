//! La charte d'un projet au-delà des couleurs et des polices (page Identité) : où va le logo, le style
//! des visuels et les règles de ton. Claude et Codex les reçoivent dans leurs consignes.

use serde::{Deserialize, Serialize};

/// Les places possibles du logo : dernière diapositive, coin des diapositives et des images, écran de fin des vidéos.
pub const LOGO_PLACES: &[&str] = &["fin", "coin", "video"];
/// Sans choix enregistré : la dernière diapositive et l'écran de fin, comme avant la charte.
pub const LOGO_DEFAULT: &[&str] = &["fin", "video"];

/// Le style des visuels : des images de la médiathèque qui donnent le ton, et ce qu'on veut ou évite.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(default)]
pub struct VisualStyle {
    pub refs: Vec<String>,
    pub text: String,
    pub avoid: String,
}

/// Les règles de ton, en plus du texte libre `tone` : tu ou vous, emojis, mots à employer ou à éviter.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(default)]
pub struct ToneRules {
    /// « tu » ou « vous » ; absent : rien d'imposé.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub address: Option<String>,
    /// 0 : aucun, 1 : un ou deux, 2 : volontiers ; absent : rien d'imposé.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub emojis: Option<u8>,
    pub words: Vec<String>,
    pub avoid: Vec<String>,
}

impl super::Brand {
    /// Le logo va-t-il à cette place (« fin », « coin », « video ») ?
    pub fn logo_on(&self, place: &str) -> bool {
        match &self.logo_on {
            Some(places) => places.iter().any(|p| p == place),
            None => LOGO_DEFAULT.contains(&place),
        }
    }
}

impl super::Game {
    /// Le ton tel que Claude le reçoit : le texte du projet, puis ses règles.
    pub fn tone_text(&self) -> String {
        let mut parts: Vec<String> = Vec::new();
        if !self.tone.trim().is_empty() {
            parts.push(self.tone.trim().trim_end_matches('.').to_string());
        }
        let r = self.tone_rules.clone().unwrap_or_default();
        match r.address.as_deref() {
            Some("tu") => parts.push("on tutoie le lecteur".into()),
            Some("vous") => parts.push("on vouvoie le lecteur".into()),
            _ => {}
        }
        match r.emojis {
            Some(0) => parts.push("aucun emoji".into()),
            Some(1) => parts.push("un ou deux emojis au plus".into()),
            Some(2) => parts.push("des emojis volontiers".into()),
            _ => {}
        }
        if !r.words.is_empty() {
            parts.push(format!("nos mots : {}", r.words.join(", ")));
        }
        if !r.avoid.is_empty() {
            parts.push(format!("à ne jamais écrire : {}", r.avoid.join(", ")));
        }
        if parts.is_empty() {
            return String::new();
        }
        let mut s = parts.join(" ; ");
        s.push('.');
        s
    }

    /// Le style des visuels en une phrase, pour choisir ou faire dessiner une image ; vide sans style.
    pub fn style_text(&self) -> String {
        let s = self.brand.style.clone().unwrap_or_default();
        let mut out = Vec::new();
        if !s.text.trim().is_empty() {
            out.push(format!("Style des visuels du projet : {}", s.text.trim().trim_end_matches('.')));
        }
        if !s.avoid.trim().is_empty() {
            out.push(format!("À éviter : {}", s.avoid.trim().trim_end_matches('.')));
        }
        if out.is_empty() {
            return String::new();
        }
        out.join(". ") + "."
    }
}
