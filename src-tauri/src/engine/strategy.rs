//! Sections d'un projet construites avec les méthodes OpenClaudia (voir config/prompts/sections.md) :
//! positionnement, stratégie de contenu, réserve d'idées, lancement, croissance, bilan.

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

use super::config::Slot;
use super::workspace::Workspace;

pub mod audiences;
pub mod products;
use audiences::Audience;
use products::{Offer, Product};

pub const SECTIONS: &[&str] = &["positioning", "content", "ideas", "launch", "growth", "review"];

/// Nombre écrit 8 ou "8".
fn num<'de, D: Deserializer<'de>>(d: D) -> Result<f64, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => s.trim().trim_end_matches('%').trim().replace(',', ".").parse().unwrap_or(0.0),
        _ => 0.0,
    })
}

/// Valeur saisie (texte ou nombre), absente si vide.
fn opt_text<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::String(s) if !s.trim().is_empty() => Some(s),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    })
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AttrValue {
    pub attribute: String,
    pub value: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ValueProp {
    pub benefit: String,
    pub proof: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Persona {
    pub name: String,
    pub description: String,
    pub pains: Vec<String>,
    pub goals: Vec<String>,
    pub objections: Vec<String>,
    pub channels: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Positioning {
    pub skill: Option<String>,
    pub updated_at: Option<String>,
    pub alternatives: Vec<String>,
    pub unique_attributes: Vec<AttrValue>,
    /// Une à quatre cibles, la principale d'abord (voir audiences.rs).
    pub audiences: Vec<Audience>,
    /// Offres dont on ne parle pas de la même façon, chacune avec ses produits (voir products.rs) ; vide : une seule.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub offers: Vec<Offer>,
    /// Produits dont on ne parle pas de la même façon (voir products.rs) ; vide : un seul.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub products: Vec<Product>,
    pub category: String,
    pub statement: String,
    pub value_props: Vec<ValueProp>,
    pub do_not_say: Vec<String>,
    /// Ce qui change dans une autre langue du projet (mêmes champs : cibles, offres et produits par `id`, preuves, doNotSay…).
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    pub locales: std::collections::BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Pillar {
    pub id: String,
    pub name: String,
    #[serde(deserialize_with = "num")]
    pub share: f64,
    pub description: String,
    pub promotional: bool,
    /// Ids des cibles à qui parle le pilier (vide : toutes).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub audiences: Vec<String>,
    /// Les modèles de vidéo du pilier (voir engine::templates), choisis avec social-content.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub formats: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Mix {
    #[serde(deserialize_with = "num")]
    pub value: f64,
    #[serde(deserialize_with = "num")]
    pub promo: f64,
}

impl Default for Mix {
    fn default() -> Self {
        Self { value: 80.0, promo: 20.0 }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ThemeDay {
    pub day: u32,
    pub theme: String,
    pub pillar: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Frequency {
    pub platform: String,
    #[serde(deserialize_with = "num")]
    pub per_week: f64,
    pub best: String,
}

/// Combien de contenus de chaque format, par semaine, sur un réseau (`formatMix`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FormatMix {
    pub platform: String,
    #[serde(deserialize_with = "num")]
    pub video: f64,
    #[serde(deserialize_with = "num")]
    pub carrousel: f64,
    #[serde(deserialize_with = "num")]
    pub image: f64,
    #[serde(deserialize_with = "num")]
    pub texte: f64,
    /// Stories Instagram par semaine.
    #[serde(deserialize_with = "num")]
    pub story: f64,
    pub why: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct KeyDate {
    pub date: String,
    pub label: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Content {
    pub skill: Option<String>,
    pub updated_at: Option<String>,
    pub goal: String,
    pub capacity_per_week: Option<f64>,
    pub pillars: Vec<Pillar>,
    pub mix: Mix,
    pub theme_days: Vec<ThemeDay>,
    pub frequency: Vec<Frequency>,
    pub format_mix: Vec<FormatMix>,
    pub video_slots: Vec<Slot>,
    pub key_dates: Vec<KeyDate>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Idea {
    pub id: String,
    pub pillar: String,
    /// Id de la cible à qui parle l'idée (vide : celles de son pilier).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub audience: String,
    /// Id de l'offre dont parle l'idée (vide : celle de son produit, ou la marque).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub offer: String,
    /// Id du produit dont parle l'idée (vide : la marque, ou toute son offre).
    #[serde(skip_serializing_if = "String::is_empty")]
    pub product: String,
    pub title: String,
    pub format: String,
    pub platform: String,
    pub status: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Ideas {
    pub skill: Option<String>,
    pub updated_at: Option<String>,
    pub ideas: Vec<Idea>,
    pub repurpose: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Task {
    pub id: String,
    pub label: String,
    pub done: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Phase {
    pub name: String,
    pub tasks: Vec<Task>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Metric {
    pub name: String,
    pub target: String,
    #[serde(deserialize_with = "opt_text")]
    pub current: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Launch {
    pub skill: Option<String>,
    pub updated_at: Option<String>,
    #[serde(rename = "type")]
    pub kind: String,
    pub date: Option<String>,
    pub summary: String,
    pub phases: Vec<Phase>,
    pub metrics: Vec<Metric>,
    pub channels: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NorthStar {
    pub metric: String,
    pub why: String,
    #[serde(deserialize_with = "opt_text")]
    pub current: Option<String>,
    #[serde(deserialize_with = "opt_text")]
    pub target: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Stage {
    pub stage: String,
    pub metric: String,
    #[serde(deserialize_with = "opt_text")]
    pub current: Option<String>,
    pub benchmark: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Experiment {
    pub id: String,
    pub name: String,
    pub hypothesis: String,
    #[serde(deserialize_with = "num")]
    pub impact: f64,
    #[serde(deserialize_with = "num")]
    pub confidence: f64,
    #[serde(deserialize_with = "num")]
    pub ease: f64,
    pub status: String,
    pub result: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Month {
    pub month: u32,
    pub theme: String,
    pub actions: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Growth {
    pub skill: Option<String>,
    pub updated_at: Option<String>,
    pub north_star: NorthStar,
    pub funnel: Vec<Stage>,
    pub experiments: Vec<Experiment>,
    pub roadmap: Vec<Month>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Note {
    pub post: String,
    pub why: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Review {
    pub skill: Option<String>,
    pub updated_at: Option<String>,
    pub period: String,
    pub top: Vec<Note>,
    pub flop: Vec<Note>,
    pub learnings: Vec<String>,
    pub decisions: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Strategy {
    pub positioning: Option<Positioning>,
    pub content: Option<Content>,
    pub ideas: Option<Ideas>,
    pub launch: Option<Launch>,
    pub growth: Option<Growth>,
    pub review: Option<Review>,
    /// Fichiers présents mais illisibles.
    pub errors: Vec<String>,
}

pub fn dir(game_dir: &Path) -> PathBuf {
    game_dir.join("strategy")
}

fn read<T: serde::de::DeserializeOwned>(game_dir: &Path, name: &str, errors: &mut Vec<String>) -> Option<T> {
    let path = dir(game_dir).join(format!("{name}.json"));
    let text = fs::read_to_string(&path).ok()?;
    match serde_json::from_str(&text) {
        Ok(v) => Some(v),
        Err(e) => {
            errors.push(format!("{name}.json : {e}"));
            None
        }
    }
}

/// positioning.json au format actuel (les anciens fichiers n'avaient qu'une cible).
fn parse_positioning(mut v: Value) -> serde_json::Result<Positioning> {
    audiences::upgrade(&mut v);
    serde_json::from_value(v)
}

/// Stratégie de contenu seule (utilisée au chargement du jeu : piliers et créneaux).
pub fn content_of(game_dir: &Path) -> Option<Content> {
    read(game_dir, "content", &mut Vec::new())
}

pub fn load(ws: &Workspace, game_id: &str) -> Strategy {
    let d = ws.game_dir(game_id);
    let mut errors = Vec::new();
    let positioning = read(&d, "positioning", &mut errors).and_then(|v| parse_positioning(v).map_err(|e| errors.push(format!("positioning.json : {e}"))).ok());
    Strategy {
        positioning,
        content: read(&d, "content", &mut errors),
        ideas: read(&d, "ideas", &mut errors),
        launch: read(&d, "launch", &mut errors),
        growth: read(&d, "growth", &mut errors),
        review: read(&d, "review", &mut errors),
        errors,
    }
}

/// Erreur si un fichier de section est présent mais illisible (l'assistant l'a mal écrit).
pub fn check(ws: &Workspace, game_id: &str) -> Result<()> {
    let s = load(ws, game_id);
    if let Some(e) = s.errors.first() {
        bail!("{e}");
    }
    Ok(())
}

/// Modifie un fichier de section en place, sans toucher aux champs que l'app ne connaît pas.
fn update(ws: &Workspace, game_id: &str, section: &str, f: impl FnOnce(&mut Value) -> Result<()>) -> Result<()> {
    if !SECTIONS.contains(&section) {
        bail!("Section inconnue : {section}");
    }
    let path = dir(&ws.game_dir(game_id)).join(format!("{section}.json"));
    let text = fs::read_to_string(&path).with_context(|| format!("Section {section} pas encore construite"))?;
    let mut value: Value = serde_json::from_str(&text)?;
    f(&mut value)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&value)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

fn text_or_null(v: &str) -> Value {
    let v = v.trim();
    if v.is_empty() {
        Value::Null
    } else {
        Value::String(v.to_string())
    }
}

pub fn set_task(ws: &Workspace, game_id: &str, phase: usize, task: &str, done: bool) -> Result<()> {
    update(ws, game_id, "launch", |v| {
        let tasks = v.pointer_mut(&format!("/phases/{phase}/tasks")).and_then(Value::as_array_mut).ok_or_else(|| anyhow!("Phase introuvable"))?;
        let t = tasks.iter_mut().find(|t| t["id"].as_str() == Some(task)).ok_or_else(|| anyhow!("Tâche introuvable"))?;
        t["done"] = Value::Bool(done);
        Ok(())
    })
}

/// Valeur saisie : "launch:<i>", "northStar", "northStarTarget" ou "funnel:<i>".
pub fn set_value(ws: &Workspace, game_id: &str, field: &str, value: &str) -> Result<()> {
    let (section, parent, key) = if let Some(i) = field.strip_prefix("launch:") {
        ("launch", format!("/metrics/{}", i.parse::<usize>()?), "current")
    } else if let Some(i) = field.strip_prefix("funnel:") {
        ("growth", format!("/funnel/{}", i.parse::<usize>()?), "current")
    } else if field == "northStar" {
        ("growth", "/northStar".to_string(), "current")
    } else if field == "northStarTarget" {
        ("growth", "/northStar".to_string(), "target")
    } else {
        bail!("Champ inconnu : {field}")
    };
    update(ws, game_id, section, |v| {
        let obj = v.pointer_mut(&parent).and_then(Value::as_object_mut).ok_or_else(|| anyhow!("Champ introuvable : {field}"))?;
        obj.insert(key.to_string(), text_or_null(value));
        Ok(())
    })
}

pub fn set_status(ws: &Workspace, game_id: &str, section: &str, id: &str, status: &str) -> Result<()> {
    let (list, allowed): (&str, &[&str]) = match section {
        "growth" => ("experiments", &["idee", "en-cours", "termine", "abandonne"]),
        "ideas" => ("ideas", &["idee", "retenue", "faite"]),
        _ => bail!("Section sans statut : {section}"),
    };
    if !allowed.contains(&status) {
        bail!("Statut inconnu : {status}");
    }
    update(ws, game_id, section, |v| {
        let items = v[list].as_array_mut().ok_or_else(|| anyhow!("Liste introuvable"))?;
        let item = items.iter_mut().find(|x| x["id"].as_str() == Some(id)).ok_or_else(|| anyhow!("Élément introuvable"))?;
        item["status"] = Value::String(status.to_string());
        Ok(())
    })
}

/// La stratégie vue dans une langue : `positioning.locales.<lang>` remplace les champs qu'il donne
/// (les cibles, les offres et les produits, un par un, d'après leur `id`).
pub fn for_lang(s: &Strategy, lang: Option<&str>) -> Strategy {
    let mut out = s.clone();
    let Some(p) = &s.positioning else { return out };
    let Some(over) = lang.and_then(|l| p.locales.get(l)).and_then(Value::as_object) else {
        return out;
    };
    let Ok(mut v) = serde_json::to_value(p) else {
        return out;
    };
    for (k, x) in over.iter().filter(|(k, _)| k.as_str() != "locales") {
        match k.as_str() {
            "audiences" | "offers" | "products" => audiences::merge(&mut v[k], x),
            _ => v[k] = x.clone(),
        }
    }
    if let Ok(merged) = serde_json::from_value(v) {
        out.positioning = Some(merged);
    }
    out
}

/// À qui parle un contenu, et de quelle offre ou de quel produit : consigne des conversations qui en écrivent un.
pub fn focus(ws: &Workspace, project: &str) -> String {
    audiences::rule(ws, project) + &products::rule(ws, project)
}

/// Résumé de la stratégie pour l'écriture automatique des posts.
pub fn brief(s: &Strategy) -> String {
    let mut out = Vec::new();
    if let Some(p) = &s.positioning {
        if !p.statement.is_empty() {
            out.push(format!("Positionnement : {}", p.statement));
        }
        for v in &p.value_props {
            out.push(format!("- Promesse : {} (preuve : {})", v.benefit, v.proof));
        }
        out.extend(audiences::brief(p));
        out.extend(products::brief(p));
        for d in &p.do_not_say {
            out.push(format!("- À ne jamais dire : {d}"));
        }
    }
    if let Some(c) = &s.content {
        if !c.goal.is_empty() {
            out.push(format!("Objectif du contenu : {}", c.goal));
        }
        for t in &c.theme_days {
            out.push(format!("- Jour {} : {} (pilier {})", t.day, t.theme, t.pillar));
        }
    }
    if let Some(i) = &s.ideas {
        for idea in i.ideas.iter().filter(|x| x.status != "faite" && (x.format.is_empty() || x.format == "video")).take(12) {
            let mut to = if idea.audience.is_empty() { String::new() } else { format!(", pour {}", idea.audience) };
            if !idea.offer.is_empty() {
                to += &format!(", offre {}", idea.offer);
            }
            if !idea.product.is_empty() {
                to += &format!(", produit {}", idea.product);
            }
            out.push(format!("- Idée en réserve [{}{to}] : {}", idea.pillar, idea.title));
        }
    }
    out.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lenient_numbers_and_values() {
        let c: Content =
            serde_json::from_str(r#"{"pillars":[{"id":"a","name":"A","share":"30 %"},{"id":"b","name":"B","share":70}],"mix":{"value":80,"promo":"20"}}"#)
                .unwrap();
        assert_eq!(c.pillars[0].share, 30.0);
        assert_eq!(c.mix.promo, 20.0);
        let m: Metric = serde_json::from_str(r#"{"name":"J7","target":"30 %","current":12}"#).unwrap();
        assert_eq!(m.current.as_deref(), Some("12"));
        let g: Growth = serde_json::from_str("{}").unwrap();
        assert!(g.funnel.is_empty());
    }

    #[test]
    fn positioning_changes_per_language() {
        let raw = serde_json::from_str(
            r#"{"statement":"Pour les fans","target":{"who":"Francophones","situation":"Le soir"},"doNotSay":["a"],
                "locales":{"en":{"target":{"who":"English speakers"},"doNotSay":["Who Killed the King?"]}}}"#,
        )
        .unwrap();
        let s = Strategy { positioning: Some(parse_positioning(raw).unwrap()), ..Default::default() };
        let en = for_lang(&s, Some("en")).positioning.unwrap();
        assert_eq!(en.audiences[0].who, "English speakers");
        assert_eq!(en.audiences[0].situation, "Le soir");
        assert_eq!(en.do_not_say, vec!["Who Killed the King?".to_string()]);
        assert_eq!(en.statement, "Pour les fans");
        assert_eq!(for_lang(&s, None).positioning.unwrap().audiences[0].who, "Francophones");
        assert!(brief(&for_lang(&s, Some("en"))).contains("Who Killed the King?"));
    }
}
