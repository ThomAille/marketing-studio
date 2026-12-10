//! Cibles d'un projet (positioning.json › `audiences`, skill icp-builder) : une à quatre, la
//! principale d'abord. Un projet peut parler à des publics différents (les parents et les
//! professeurs) ; chaque contenu, lui, parle à une seule cible, celle de son pilier ou de sa fiche.
//! Les fichiers écrits avant décembre 2026 n'ont qu'une cible (`target` et `persona`) : ils sont lus
//! comme un projet à une cible, sans être réécrits.

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use super::{Persona, Pillar, Positioning};
use crate::engine::workspace::Workspace;

/// Id donné à la cible d'un fichier d'avant les cibles multiples.
const MAIN: &str = "principale";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Audience {
    pub id: String,
    /// Nom court : « Parents », « Professeurs ».
    pub name: String,
    pub who: String,
    pub situation: String,
    pub traits: String,
    /// Ce qu'on dit à cette cible en particulier, et la preuve qui la convainc.
    pub message: String,
    pub proof: String,
    pub persona: Persona,
}

impl Audience {
    pub fn label(&self) -> &str {
        [&self.name, &self.persona.name, &self.id].into_iter().find(|s| !s.is_empty()).map_or("", |s| s)
    }

    fn line(&self) -> String {
        let mut out = format!("`{}` {} : {}", self.id, self.label(), self.who);
        if !self.message.is_empty() {
            out += &format!(" ; message : {}", self.message);
        }
        if !self.proof.is_empty() {
            out += &format!(" (preuve : {})", self.proof);
        }
        out
    }
}

/// `target` et `persona` (une seule cible) → `audiences`, si le fichier n'en a pas.
fn lift(p: &mut Map<String, Value>, id: &str) {
    let (target, persona) = (p.remove("target"), p.remove("persona"));
    if p.get("audiences").and_then(Value::as_array).is_some_and(|a| !a.is_empty()) {
        return;
    }
    let mut one = match target {
        Some(Value::Object(t)) => t,
        _ => Map::new(),
    };
    if let Some(persona @ Value::Object(_)) = persona {
        one.insert("persona".into(), persona);
    }
    if !one.is_empty() {
        one.insert("id".into(), json!(id));
        p.insert("audiences".into(), json!([one]));
    }
}

/// Met positioning.json au format actuel, langues comprises.
pub fn upgrade(v: &mut Value) {
    let Some(p) = v.as_object_mut() else { return };
    lift(p, MAIN);
    let first = p.get("audiences").and_then(|a| a.pointer("/0/id")).and_then(Value::as_str).unwrap_or(MAIN).to_string();
    for locale in p.get_mut("locales").and_then(Value::as_object_mut).into_iter().flat_map(|l| l.values_mut()) {
        if let Some(l) = locale.as_object_mut() {
            lift(l, &first);
        }
    }
}

/// Applique les cibles (ou les produits) d'une langue sur ceux du projet : même `id`, seuls les champs donnés changent.
pub fn merge(base: &mut Value, patch: &Value) {
    let (Some(list), Some(patches)) = (base.as_array_mut(), patch.as_array()) else { return };
    for x in patches.iter().filter_map(Value::as_object) {
        let Some(a) = list.iter_mut().find(|a| a.get("id") == x.get("id")).and_then(Value::as_object_mut) else {
            list.push(Value::Object(x.clone()));
            continue;
        };
        for (k, v) in x {
            match (a.get_mut(k).and_then(Value::as_object_mut), v.as_object()) {
                (Some(old), Some(new)) => old.extend(new.clone()),
                _ => {
                    a.insert(k.clone(), v.clone());
                }
            }
        }
    }
}

/// Les cibles dans le résumé de la stratégie (écriture automatique des posts, traductions).
pub fn brief(p: &Positioning) -> Vec<String> {
    match p.audiences.as_slice() {
        [] => Vec::new(),
        [one] if one.persona.name.is_empty() => vec![format!("Cible : {}", one.who)],
        [one] => vec![format!("Cible : {} — {}", one.persona.name, one.persona.description)],
        many => std::iter::once("Cibles du projet (chaque post parle à une seule, celle de son pilier ; sinon, alterne) :".to_string())
            .chain(many.iter().map(|a| format!("- {}", a.line())))
            .collect(),
    }
}

/// À qui parle un pilier, pour la répartition donnée à Claude : « , pour parents ».
pub fn of_pillar(p: &Pillar) -> String {
    if p.audiences.is_empty() {
        String::new()
    } else {
        format!(", pour {}", p.audiences.join(" et "))
    }
}

/// Consigne des conversations qui écrivent un contenu ; vide pour un projet à une seule cible.
pub fn rule(ws: &Workspace, project: &str) -> String {
    let audiences = super::load(ws, project).positioning.map(|p| p.audiences).unwrap_or_default();
    if audiences.len() < 2 {
        return String::new();
    }
    let lines: Vec<String> = audiences.iter().map(|a| format!("  - {}", a.line())).collect();
    format!(
        "\n- Le projet a {} cibles (config/games/{project}/strategy/positioning.json › `audiences`) :\n{}\n  Ce contenu parle à UNE seule \
d'entre elles : celle de sa fiche, de son idée ou de son pilier (`audiences`), sinon celle qui va le mieux au sujet. Prends ses mots, son \
message et sa preuve, et dis à l'utilisateur à qui tu parles.",
        audiences.len(),
        lines.join("\n")
    )
}

#[cfg(test)]
mod tests {
    use super::super::{for_lang, parse_positioning, Strategy};
    use super::*;

    fn strategy(v: Value) -> Strategy {
        Strategy { positioning: Some(parse_positioning(v).unwrap()), ..Default::default() }
    }

    fn school() -> Value {
        json!({ "statement": "Pour les familles", "audiences": [
            { "id": "parents", "name": "Parents", "who": "Parents d'enfants de 6 à 10 ans", "message": "Dix minutes par soir", "proof": "Séances de 10 min",
              "persona": { "name": "Sophie", "description": "Deux enfants", "pains": ["Les devoirs"] } },
            { "id": "profs", "name": "Professeurs", "who": "Professeurs des écoles" }
        ]})
    }

    #[test]
    fn a_project_can_speak_to_several_audiences() {
        let s = strategy(school());
        let b = super::super::brief(&s);
        assert!(b.contains("`parents` Parents") && b.contains("`profs` Professeurs") && b.contains("une seule"), "{b}");
        assert!(b.contains("Dix minutes par soir (preuve : Séances de 10 min)"), "{b}");
    }

    /// Les fichiers d'avant : une cible et son portrait, aussi dans les langues.
    #[test]
    fn older_files_are_read_as_one_audience() {
        let s = strategy(json!({ "target": { "who": "Francophones", "situation": "Le soir" }, "persona": { "name": "Claire", "description": "32 ans", "pains": ["a"] },
            "locales": { "en": { "target": { "who": "English speakers" }, "persona": { "name": "Emma" } } } }));
        let p = s.positioning.as_ref().unwrap();
        assert_eq!((p.audiences.len(), p.audiences[0].id.as_str(), p.audiences[0].label()), (1, MAIN, "Claire"));
        assert_eq!(super::super::brief(&s), "Cible : Claire — 32 ans");
        let en = &for_lang(&s, Some("en")).positioning.unwrap().audiences;
        assert_eq!((en.len(), en[0].who.as_str(), en[0].situation.as_str()), (1, "English speakers", "Le soir"));
        assert_eq!((en[0].persona.name.as_str(), en[0].persona.pains.len()), ("Emma", 1));
    }

    #[test]
    fn a_language_changes_one_audience_and_keeps_the_others() {
        let mut v = school();
        v["locales"] = json!({ "en": { "audiences": [{ "id": "profs", "who": "Primary school teachers" }] } });
        let en = for_lang(&strategy(v), Some("en")).positioning.unwrap().audiences;
        assert_eq!((en.len(), en[0].who.as_str()), (2, "Parents d'enfants de 6 à 10 ans"));
        assert_eq!((en[1].name.as_str(), en[1].who.as_str()), ("Professeurs", "Primary school teachers"));
    }

    #[test]
    fn writing_rules_only_mention_audiences_when_there_are_several() {
        let root = std::env::temp_dir().join(format!("audiences-{}", std::process::id()));
        let dir = root.join("config/games/g/strategy");
        std::fs::create_dir_all(&dir).unwrap();
        let ws = Workspace { root: root.clone() };
        std::fs::write(dir.join("positioning.json"), r#"{ "target": { "who": "Joueurs" } }"#).unwrap();
        assert_eq!(rule(&ws, "g"), "");
        std::fs::write(dir.join("positioning.json"), school().to_string()).unwrap();
        let r = rule(&ws, "g");
        assert!(r.contains("2 cibles") && r.contains("UNE seule") && r.contains("`profs`"), "{r}");
        let _ = std::fs::remove_dir_all(root);
    }
}
