//! Offres et produits d'un projet (positioning.json › `offers` et `products`, skill product-marketing) : une
//! activité peut proposer plusieurs offres (une classe qui écrit son livre, une précommande pour les familles),
//! et chaque offre plusieurs produits (des livres, des gammes). On n'en parle pas de la même façon : l'offre
//! donne la cible, le message, le prix et ce qu'on demande de faire ; le produit précise. Le reste du
//! positionnement vaut pour la marque entière. `folder` relie un produit à son dossier de la médiathèque,
//! donc à ses visuels. Tout est facultatif : un projet sans `offers` ni `products` n'en vend qu'un.

use serde::{Deserialize, Serialize};

use super::Positioning;
use crate::engine::workspace::Workspace;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Offer {
    pub id: String,
    pub name: String,
    /// Ce qu'on propose, en une phrase.
    pub what: String,
    /// Ids des cibles du projet à qui elle s'adresse (vide : toutes).
    pub audiences: Vec<String>,
    pub message: String,
    pub proof: String,
    /// Ce que son ton a de particulier ; il précise celui du projet.
    pub tone: String,
    /// Le prix ou les conditions (« gratuit pour l'école », « 14 € le livre »).
    pub price: String,
    /// Ce qu'on demande de faire (« inscrire sa classe », « précommander »).
    pub action: String,
    pub do_not_say: Vec<String>,
    pub link: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Product {
    pub id: String,
    pub name: String,
    /// L'offre dont il fait partie (`offers[].id`) ; absent : hors offre.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offer: Option<String>,
    /// Dossier de la médiathèque (media.json › `folders`) qui contient ses visuels.
    pub folder: Option<String>,
    /// Ce que c'est, en une phrase.
    pub what: String,
    /// Ids des cibles du projet à qui il s'adresse (vide : celles de son offre, sinon toutes).
    pub audiences: Vec<String>,
    pub message: String,
    pub proof: String,
    /// Ce que son ton a de particulier ; il précise celui de son offre et du projet.
    pub tone: String,
    pub do_not_say: Vec<String>,
    pub link: Option<String>,
}

/// `id` « nom » : quoi ; puis les champs remplis, dans l'ordre donné.
fn line(id: &str, name: &str, what: &str, fields: &[(&str, String)]) -> String {
    let mut out = format!("`{id}` « {name} » : {what}");
    for (label, value) in fields.iter().filter(|(_, v)| !v.is_empty()) {
        out += &format!(" ; {label} : {value}");
    }
    out
}

impl Offer {
    fn line(&self) -> String {
        line(
            &self.id,
            &self.name,
            &self.what,
            &[
                ("pour", self.audiences.join(", ")),
                ("message", self.message.clone()),
                ("preuve", self.proof.clone()),
                ("ton", self.tone.clone()),
                ("prix", self.price.clone()),
                ("appel à l'action", self.action.clone()),
                ("à ne jamais dire", self.do_not_say.join(" / ")),
                ("lien", self.link.clone().unwrap_or_default()),
            ],
        )
    }
}

impl Product {
    fn line(&self) -> String {
        line(
            &self.id,
            &self.name,
            &self.what,
            &[
                ("pour", self.audiences.join(", ")),
                ("message", self.message.clone()),
                ("preuve", self.proof.clone()),
                ("ton", self.tone.clone()),
                ("à ne jamais dire", self.do_not_say.join(" / ")),
                ("lien", self.link.clone().unwrap_or_default()),
                ("visuels : dossier", self.folder.clone().unwrap_or_default()),
            ],
        )
    }
}

/// Les produits d'une offre ; `None` : ceux qui ne sont dans aucune des offres connues.
fn products_of<'a>(p: &'a Positioning, offer: Option<&'a str>) -> impl Iterator<Item = &'a Product> {
    p.products.iter().filter(move |x| match (offer, x.offer.as_deref()) {
        (Some(o), Some(of)) => o == of,
        (None, Some(of)) => !p.offers.iter().any(|o| o.id == of),
        (None, None) => true,
        (Some(_), None) => false,
    })
}

/// Les offres, chacune suivie de ses produits, puis les produits hors offre.
fn lines(p: &Positioning, indent: &str) -> Vec<String> {
    let mut out = Vec::new();
    for o in &p.offers {
        out.push(format!("{indent}- Offre {}", o.line()));
        out.extend(products_of(p, Some(&o.id)).map(|x| format!("{indent}  - produit {}", x.line())));
    }
    let loose: Vec<&Product> = products_of(p, None).collect();
    match (p.offers.is_empty(), loose.is_empty()) {
        (_, true) => {}
        (true, false) => out.extend(loose.iter().map(|x| format!("{indent}- {}", x.line()))),
        (false, false) => {
            out.push(format!("{indent}- Hors offre :"));
            out.extend(loose.iter().map(|x| format!("{indent}  - produit {}", x.line())));
        }
    }
    out
}

/// Les offres et produits dans le résumé de la stratégie (écriture automatique des posts, traductions).
pub fn brief(p: &Positioning) -> Vec<String> {
    let head = match (p.offers.is_empty(), p.products.is_empty()) {
        (true, true) => return Vec::new(),
        (true, false) => "Produits du projet (un post parle d'un seul produit, avec son message, son ton et ses visuels, ou de la marque ; varie les produits) :",
        (false, _) => "Offres du projet (un post parle d'une seule offre, et au plus d'un de ses produits, avec le message, la cible, le ton et l'appel à l'action de cette offre ; ou de la marque ; varie les offres) :",
    };
    std::iter::once(head.to_string()).chain(lines(p, "")).collect()
}

/// Ce qu'on ne dit jamais, pour le projet, pour chacune de ses offres et pour chacun de ses produits.
pub fn never_say(p: &Positioning) -> Vec<String> {
    let offers = p.offers.iter().flat_map(|x| x.do_not_say.iter().map(move |d| format!("{d} (à propos de l'offre « {} »)", x.name)));
    let products = p.products.iter().flat_map(|x| x.do_not_say.iter().map(move |d| format!("{d} (à propos de « {} »)", x.name)));
    p.do_not_say.iter().cloned().chain(offers).chain(products).collect()
}

/// Le projet a-t-il des offres ou des produits dont on parle chacun à sa façon ?
pub fn sells_several(p: &Positioning) -> bool {
    !p.offers.is_empty() || !p.products.is_empty()
}

/// Consigne des conversations qui écrivent un contenu ; vide pour un projet sans offres ni produits.
pub fn rule(ws: &Workspace, project: &str) -> String {
    let Some(p) = super::load(ws, project).positioning.filter(sells_several) else {
        return String::new();
    };
    let file = format!("config/games/{project}/strategy/positioning.json");
    let visuals = "Prends ses visuels dans le dossier de la médiathèque du produit (media.json › `cards.<visuel>.folder`), jamais dans celui d'un autre produit.";
    if p.offers.is_empty() {
        return format!(
            "\n- Le projet vend plusieurs produits, dont on ne parle pas de la même façon ({file} › `products`) :\n{}\n  \
Ce contenu parle d'UN seul produit, celui de sa fiche, de son idée ou de la demande, ou de la marque si aucun n'est en jeu. Ne mélange pas leurs \
messages. Le ton du produit précise celui du projet. {visuals}",
            lines(&p, "  ").join("\n")
        );
    }
    format!(
        "\n- Le projet propose plusieurs offres, avec leurs produits, dont on ne parle pas de la même façon ({file} › `offers` et `products`) :\n{}\n  \
Ce contenu parle d'UNE seule offre, celle de sa fiche, de son idée ou de la demande, et au plus d'un de ses produits ; ou de la marque si aucune \
n'est en jeu. L'offre donne la cible, le message, le prix ou les conditions et l'appel à l'action ; le produit précise le message et le ton, \
sans contredire son offre. Ne mélange pas les offres : un contenu pour les familles ne reprend pas les conditions de l'offre aux écoles. {visuals}",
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

    fn offers() -> Value {
        let mut v = shop();
        v["offers"] = json!([
            { "id": "classe", "name": "Le livre de la classe", "what": "La classe écrit son livre", "audiences": ["profs"],
              "message": "Un vrai livre, sans frais pour l'école", "price": "Gratuit pour l'école", "action": "Inscrire sa classe", "doNotSay": ["Le prix des livres"] },
            { "id": "familles", "name": "Précommande", "what": "Les familles commandent le livre", "action": "Précommander" }
        ]);
        v["products"][0]["offer"] = json!("familles");
        v["products"][1]["offer"] = json!("inconnue");
        v["locales"]["en"]["offers"] = json!([{ "id": "familles", "name": "Pre-order" }]);
        v
    }

    #[test]
    fn each_product_keeps_its_own_message_and_tone() {
        let s = Strategy { positioning: Some(parse_positioning(shop()).unwrap()), ..Default::default() };
        let b = strategy_brief(&s);
        assert!(b.contains("`renard` « Le Renard bleu » : Album sur la différence ; pour : parents ; message : Parler de la différence sans leçon ; ton : Tendre"), "{b}");
        assert!(b.contains("`gouter` « Le Grand Goûter » : Album drôle ; ton : Espiègle"), "{b}");
        assert!(!b.contains("Offre"), "{b}");
        assert_eq!(never_say(s.positioning.as_ref().unwrap()), ["Des délais", "La fin (à propos de « Le Renard bleu »)"]);
        let en = for_lang(&s, Some("en")).positioning.unwrap().products;
        assert_eq!((en.len(), en[0].name.as_str(), en[0].tone.as_str()), (2, "The Blue Fox", "Tendre"));
    }

    #[test]
    fn offers_hold_their_products() {
        let s = Strategy { positioning: Some(parse_positioning(offers()).unwrap()), ..Default::default() };
        let b = strategy_brief(&s);
        let classe = b.find("- Offre `classe` « Le livre de la classe » : La classe écrit son livre ; pour : profs ; message : Un vrai livre, sans frais pour l'école ; prix : Gratuit pour l'école ; appel à l'action : Inscrire sa classe").expect(&b);
        let familles = b.find("- Offre `familles` « Précommande »").expect(&b);
        let renard = b.find("  - produit `renard` « Le Renard bleu »").expect(&b);
        let loose = b.find("- Hors offre :\n  - produit `gouter`").expect(&b);
        assert!(classe < familles && familles < renard && renard < loose, "{b}");
        let p = s.positioning.as_ref().unwrap();
        assert_eq!(never_say(p)[1], "Le prix des livres (à propos de l'offre « Le livre de la classe »)");
        let en = for_lang(&s, Some("en")).positioning.unwrap();
        assert_eq!((en.offers[1].name.as_str(), en.offers[1].action.as_str()), ("Pre-order", "Précommander"));
        // Rien n'est écrit pour un produit sans offre.
        let back = serde_json::to_value(parse_positioning(shop()).unwrap()).unwrap();
        assert!(back["products"][0].get("offer").is_none() && back.get("offers").is_none(), "{back}");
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
        std::fs::write(dir.join("positioning.json"), offers().to_string()).unwrap();
        let r = rule(&ws, "g");
        assert!(r.contains("UNE seule offre") && r.contains("  - Offre `classe`") && r.contains("    - produit `renard`"), "{r}");
        let _ = std::fs::remove_dir_all(root);
    }
}
