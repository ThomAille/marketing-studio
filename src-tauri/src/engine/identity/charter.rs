//! La charte de la page Identité au-delà des couleurs : signature, places du logo, style des visuels,
//! ton et hashtags. Enregistrée dans game.json (`brand.handle`, `brand.logoOn`, `brand.style`, `tone`,
//! `toneRules`, `hashtags.core`) sans refaire l'aperçu vidéo.

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;

use crate::engine::carousel::render;
use crate::engine::config::{self, Game, ToneRules, VisualStyle, LOGO_PLACES};
use crate::engine::workspace::Workspace;

const MAX_WORDS: usize = 20;
const MAX_REFS: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Charter {
    /// Signature des diapositives ; vide : le compte du projet sur chaque réseau.
    pub handle: String,
    pub logo_on: Vec<String>,
    pub style: VisualStyle,
    /// Le ton en texte libre (le champ `tone` du projet).
    pub tone: String,
    pub rules: ToneRules,
    /// Les hashtags de chaque post (`hashtags.core`).
    pub hashtags: Vec<String>,
}

pub fn of(game: &Game) -> Charter {
    Charter {
        handle: game.brand.handle.clone().unwrap_or_default(),
        logo_on: LOGO_PLACES.iter().filter(|p| game.brand.logo_on(p)).map(|p| p.to_string()).collect(),
        style: game.brand.style.clone().unwrap_or_default(),
        tone: game.tone.clone(),
        rules: game.tone_rules.clone().unwrap_or_default(),
        hashtags: game.hashtags.core.clone(),
    }
}

/// La signature quand le projet n'en choisit pas : son compte Instagram, sinon son nom.
pub fn default_handle(game: &Game) -> String {
    render::handle(game, "instagram")
}

/// Les lignes de consigne de la charte pour Claude : le ton, puis le style des visuels ; vide si rien n'est réglé.
pub fn brief(ws: &Workspace, project: &str) -> String {
    let Ok(game) = config::load_game(ws, project) else {
        return String::new();
    };
    let mut out = String::new();
    let tone = game.tone_text();
    if !tone.is_empty() {
        out += &format!("\n- Ton du projet (page Identité ; il prime sur celui de la stratégie) : {tone}");
    }
    let style = game.style_text();
    let refs = game.brand.style.as_ref().map(|s| s.refs.clone()).unwrap_or_default();
    if !style.is_empty() || !refs.is_empty() {
        let refs = if refs.is_empty() { String::new() } else { format!(" Ses images de référence (médiathèque) : {}.", refs.join(", ")) };
        let line = format!("{style}{refs} Choisis les visuels et décris les images à dessiner dans ce style.");
        out += &format!("\n- {}", line.trim_start());
    }
    out
}

/// Une liste de mots : sans doublon ni vide, 20 au plus.
fn words(list: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for w in list.iter().map(|w| w.trim()).filter(|w| !w.is_empty()) {
        if !out.iter().any(|x| x.to_lowercase() == w.to_lowercase()) {
            out.push(w.to_string());
        }
    }
    out.truncate(MAX_WORDS);
    out
}

/// « jeu, #enigme  mobile » → « #jeu », « #enigme », « #mobile ».
pub fn hashtags(list: &[String]) -> Vec<String> {
    let tags: Vec<String> = list
        .iter()
        .flat_map(|l| l.split(|c: char| c.is_whitespace() || c == ',' || c == ';'))
        .map(|t| t.trim_start_matches('#'))
        .filter(|t| !t.is_empty())
        .map(|t| format!("#{t}"))
        .collect();
    words(&tags)
}

fn checked(game: &Game, c: &Charter) -> Result<Charter> {
    let rules = ToneRules {
        address: c.rules.address.clone().filter(|a| a == "tu" || a == "vous"),
        emojis: match c.rules.emojis {
            Some(n) if n > 2 => bail!("Emojis : 0, 1 ou 2"),
            n => n,
        },
        words: words(&c.rules.words),
        avoid: words(&c.rules.avoid),
    };
    let mut refs = Vec::new();
    for id in c.style.refs.iter().map(|r| r.trim()).filter(|r| !r.is_empty()) {
        match game.images.get(id) {
            None => bail!("Style des visuels : « {id} » n'est pas dans la médiathèque"),
            Some(def) if def.video.is_some() => bail!("Style des visuels : « {id} » est un clip vidéo ; choisis une image"),
            Some(_) if !refs.iter().any(|r| r == id) => refs.push(id.to_string()),
            Some(_) => {}
        }
    }
    refs.truncate(MAX_REFS);
    Ok(Charter {
        handle: c.handle.trim().to_string(),
        logo_on: LOGO_PLACES.iter().filter(|p| c.logo_on.iter().any(|x| x == *p)).map(|p| p.to_string()).collect(),
        style: VisualStyle { refs, text: c.style.text.trim().to_string(), avoid: c.style.avoid.trim().to_string() },
        tone: c.tone.trim().to_string(),
        rules,
        hashtags: hashtags(&c.hashtags),
    })
}

/// Enregistre la charte dans game.json (remis tel quel si le projet ne se charge plus) ; renvoie ce qui a été retenu.
pub fn save(ws: &Workspace, project: &str, charter: &Charter) -> Result<Charter> {
    let game = config::load_game(ws, project)?;
    let c = checked(&game, charter)?;
    let path = ws.game_dir(project).join("game.json");
    let before = fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()))?;
    let mut g: Value = serde_json::from_str(&before)?;
    let brand = g["brand"].as_object_mut().context("game.json sans « brand »")?;
    match c.handle.is_empty() {
        true => brand.remove("handle"),
        false => brand.insert("handle".into(), json!(c.handle)),
    };
    brand.insert("logoOn".into(), json!(c.logo_on));
    match c.style == VisualStyle::default() {
        true => brand.remove("style"),
        false => brand.insert("style".into(), json!(c.style)),
    };
    g["tone"] = json!(c.tone);
    match c.rules == ToneRules::default() {
        true => g.as_object_mut().map(|o| o.remove("toneRules")),
        false => g.as_object_mut().map(|o| o.insert("toneRules".into(), json!(c.rules))),
    };
    g["hashtags"]["core"] = json!(c.hashtags);

    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&g)? + "\n")?;
    fs::rename(&tmp, &path)?;
    match config::load_game(ws, project) {
        Ok(game) => Ok(of(&game)),
        Err(e) => {
            fs::write(&path, before)?;
            bail!("Charte refusée : {e:#}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashtags_are_cleaned() {
        let got = hashtags(&["jeu, #enigme  mobile".into(), "#Jeu".into()]);
        assert_eq!(got, vec!["#jeu", "#enigme", "#mobile"]);
    }

    #[test]
    fn tone_reads_as_one_sentence() {
        let mut game = crate::engine::plan::tests::game();
        game.tone = "Complice et malicieux.".into();
        game.tone_rules = Some(ToneRules { address: Some("tu".into()), emojis: Some(0), words: vec!["suspect".into()], avoid: vec![] });
        assert_eq!(game.tone_text(), "Complice et malicieux ; on tutoie le lecteur ; aucun emoji ; nos mots : suspect.");
        game.brand.style = Some(VisualStyle { refs: vec![], text: "Captures du jeu".into(), avoid: "photos réalistes".into() });
        assert_eq!(game.style_text(), "Style des visuels du projet : Captures du jeu. À éviter : photos réalistes.");
        assert!(game.brand.logo_on("fin") && game.brand.logo_on("video") && !game.brand.logo_on("coin"));
    }
}
