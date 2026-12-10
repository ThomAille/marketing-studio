//! Produits d'un projet (positioning.json › `products`, skill product-marketing) : une activité qui vend
//! plusieurs livres ou plusieurs gammes ne parle pas de chacun de la même façon. Chaque produit a son
//! message, sa preuve, son ton et ses cibles ; le reste du positionnement vaut pour la marque entière.
//! `folder` le relie à son dossier de la médiathèque, donc à ses visuels. Facultatif : un projet sans
//! `products` n'en vend qu'un.

use serde::{Deserialize, Serialize};

use super::Positioning;
use crate::engine::workspace::Workspace;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Product {
    pub id: String,
    pub name: String,
    /// Dossier de la médiathèque (media.json › `folders`) qui contient ses visuels.
    pub folder: Option<String>,
    /// Ce que c'est, en une phrase.
    pub what: String,
    /// Ids des cibles du projet à qui il s'adresse (vide : toutes).
    pub audiences: Vec<String>,
    pub message: String,
    pub proof: String,
    /// Ce que son ton a de particulier ; il précise celui du projet.
    pub tone: String,
    pub do_not_say: Vec<String>,
    pub link: Option<String>,
}

impl Product {
    fn line(&self) -> String {
        let mut out = format!("`{}` « {} » : {}", self.id, self.name, self.what);
        let mut add = |label: &str, value: &str| {
            if !value.is_empty() {
                out += &format!(" ; {label} : {value}");
            }
        };
        add("pour", &self.audiences.join(", "));
        add("message", &self.message);
        add("preuve", &self.proof);
        add("ton", &self.tone);
        add("à ne jamais dire", &self.do_not_say.join(" / "));
        add("lien", self.link.as_deref().unwrap_or(""));
        add("visuels : dossier", self.folder.as_deref().unwrap_or(""));
        out
    }
}

fn lines(p: &Positioning, indent: &str) -> Vec<String> {
    p.products.iter().map(|x| format!("{indent}- {}", x.line())).collect()
}

/// Les produits dans le résumé de la stratégie (écriture automatique des posts, traductions).
pub fn brief(p: &Positioning) -> Vec<String> {
    if p.products.is_empty() {
        return Vec::new();
    }
    let head = "Produits du projet (un post parle d'un seul produit, avec son message, son ton et ses visuels, ou de la marque ; varie les produits) :";
    std::iter::once(head.to_string()).chain(lines(p, "")).collect()
}

/// Ce qu'on ne dit jamais, pour le projet et pour chacun de ses produits.
pub fn never_say(p: &Positioning) -> Vec<String> {
    let own = p.products.iter().flat_map(|x| x.do_not_say.iter().map(move |d| format!("{d} (à propos de « {} »)", x.name)));
    p.do_not_say.iter().cloned().chain(own).collect()
}

/// Consigne des conversations qui écrivent un contenu ; vide pour un projet sans produits.
pub fn rule(ws: &Workspace, project: &str) -> String {
    let Some(p) = super::load(ws, project).positioning.filter(|p| !p.products.is_empty()) else {
        return String::new();
    };
    format!(
        "\n- Le projet vend plusieurs produits, dont on ne parle pas de la même façon (config/games/{project}/strategy/positioning.json › `products`) :\n{}\n  \
Ce contenu parle d'UN seul produit, celui de sa fiche, de son idée ou de la demande, ou de la marque si aucun n'est en jeu. Ne mélange pas leurs \
messages. Le ton du produit précise celui du projet. Prends ses visuels dans son dossier de la médiathèque (media.json › `cards.<visuel>.folder`), \
jamais dans celui d'un autre produit.",
        lines(&p, "  ").join("\n")
    )
}

#[cfg(test)]
mod tests {
    use super::super::{brief as strategy_brief, for_lang, parse_positioning, Strategy};
    use super::*;
    use serde_json::{json, Value};

    fn shop() -> Value {
        json!({ "doNotSay": ["Des délais"], "audiences": [{ "id": "parents", "name": "Parents", "who": "Parents" }],
            "products": [
                { "id": "renard", "name": "Le Renard bleu", "folder": "livre-1", "what": "Album sur la différence", "audiences": ["parents"],
                  "message": "Parler de la différence sans leçon", "tone": "Tendre", "doNotSay": ["La fin"], "link": null },
                { "id": "gouter", "name": "Le Grand Goûter", "what": "Album drôle", "tone": "Espiègle" }
            ],
            "locales": { "en": { "products": [{ "id": "renard", "name": "The Blue Fox" }] } } })
    }

    #[test]
    fn each_product_keeps_its_own_message_and_tone() {
        let s = Strategy { positioning: Some(parse_positioning(shop()).unwrap()), ..Default::default() };
        let b = strategy_brief(&s);
        assert!(b.contains("`renard` « Le Renard bleu » : Album sur la différence ; pour : parents ; message : Parler de la différence sans leçon ; ton : Tendre"), "{b}");
        assert!(b.contains("`gouter` « Le Grand Goûter » : Album drôle ; ton : Espiègle"), "{b}");
        assert_eq!(never_say(s.positioning.as_ref().unwrap()), ["Des délais", "La fin (à propos de « Le Renard bleu »)"]);
        let en = for_lang(&s, Some("en")).positioning.unwrap().products;
        assert_eq!((en.len(), en[0].name.as_str(), en[0].tone.as_str()), (2, "The Blue Fox", "Tendre"));
    }

    #[test]
    fn projects_without_products_are_unchanged() {
        let root = std::env::temp_dir().join(format!("products-{}", std::process::id()));
        let dir = root.join("config/games/g/strategy");
        std::fs::create_dir_all(&dir).unwrap();
        let ws = Workspace { root: root.clone() };
        assert_eq!(rule(&ws, "g"), "");
        std::fs::write(dir.join("positioning.json"), r#"{ "statement": "Un jeu" }"#).unwrap();
        assert_eq!(rule(&ws, "g"), "");
        assert_eq!(strategy_brief(&super::super::load(&ws, "g")), "Positionnement : Un jeu");
        std::fs::write(dir.join("positioning.json"), shop().to_string()).unwrap();
        let r = rule(&ws, "g");
        assert!(r.contains("UN seul produit") && r.contains("visuels : dossier : livre-1"), "{r}");
        let _ = std::fs::remove_dir_all(root);
    }
}
