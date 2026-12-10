//! Quel compte Instagram relier, quand Meta en partage plusieurs. Toutes les connexions d'une même
//! app Meta passent par un seul utilisateur système : la liste cochée à la dernière connexion vaut
//! pour toutes. Un compte décoché est donc coupé, même si son jeton reste valide ; il faut les
//! laisser tous cochés, et c'est à l'app de prendre le bon.

use anyhow::{bail, Result};
use serde_json::Value;

use super::super::config::{self, Game};
use super::super::connections;
use super::super::postdue;
use super::super::workspace::Workspace;
use super::Client;

/// Compte Instagram partagé avec l'app : identifiant et @nom (sans le @).
#[derive(Debug, Clone, PartialEq)]
pub struct Shared {
    pub id: String,
    pub username: String,
}

/// Ce que l'app sait déjà, pour reconnaître le compte à relier.
#[derive(Debug, Default)]
pub struct Known {
    /// @noms des projets de ce compte (Réseaux › Adresse du compte).
    pub declared: Vec<String>,
    /// Identifiant de la connexion précédente de ce compte.
    pub previous: Option<String>,
    /// Identifiants reliés aux autres comptes de l'app.
    pub taken: Vec<String>,
}

fn parse(v: &Value) -> Vec<Shared> {
    v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|a| {
            let id = a["id"].as_str().map(String::from).or_else(|| a["id"].as_u64().map(|n| n.to_string()))?;
            Some(Shared { id, username: a["username"].as_str().unwrap_or("").to_string() })
        })
        .collect()
}

/// @nom d'un profil saisi à la main : « @nom », « nom » ou l'adresse instagram.com.
fn username(profile: &str) -> Option<String> {
    let p = profile.trim();
    let p = p.split_once("instagram.com/").map_or(p, |(_, rest)| rest);
    let name = p.trim_start_matches('@').split(['/', '?', '#']).next().unwrap_or("").to_ascii_lowercase();
    (!name.is_empty() && !name.contains(':')).then_some(name)
}

fn names(list: &[Shared]) -> String {
    list.iter().map(|s| format!("@{}", s.username)).collect::<Vec<_>>().join(", ")
}

/// Le compte à relier : celui que le projet déclare, sinon celui qui porte le nom du compte de
/// l'app, sinon celui d'avant, sinon le seul qui n'est pas déjà relié ailleurs.
pub fn pick(shared: &[Shared], account: &str, known: &Known) -> Result<Shared> {
    if shared.is_empty() {
        bail!("Meta n'a partagé aucun compte Instagram avec l'app : recommence et choisis le compte Instagram professionnel du projet");
    }
    let norm = |s: &str| s.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_lowercase();
    let recognised = known
        .declared
        .iter()
        .find_map(|d| shared.iter().find(|s| s.username.eq_ignore_ascii_case(d)))
        .or_else(|| shared.iter().find(|s| norm(&s.username) == norm(account)))
        .or_else(|| shared.iter().find(|s| known.previous.as_ref() == Some(&s.id)));
    if let Some(s) = recognised {
        return Ok(s.clone());
    }
    let free: Vec<Shared> = shared.iter().filter(|s| !known.taken.contains(&s.id)).cloned().collect();
    match free.as_slice() {
        [one] => Ok(one.clone()),
        [] => bail!(
            "Meta n'a partagé que {}, déjà relié à un autre compte de l'app : recommence et coche aussi le compte Instagram de « {account} », sans décocher les autres",
            names(shared)
        ),
        _ => bail!(
            "Meta a partagé plusieurs comptes Instagram ({}) et l'app ne sait pas lequel est celui de « {account} » : renseigne « Adresse du compte » sous Instagram (projet › Réseaux), puis recommence en les laissant tous cochés",
            names(&free)
        ),
    }
}

/// Projets (toutes langues) qui publient avec ce compte de l'app.
fn games_of(ws: &Workspace, account: &str) -> Vec<Game> {
    let ids = config::load_studio(ws).map(|s| s.games).unwrap_or_default();
    ids.iter()
        .filter_map(|id| config::load_game(ws, id).ok())
        .flat_map(|g| {
            let langs: Vec<Game> = g.locales.keys().filter(|l| **l != g.main_language).filter_map(|l| config::load_locale(ws, &g.id, l).ok()).collect();
            std::iter::once(g).chain(langs)
        })
        .filter(|g| postdue::account_of(ws, g) == account)
        .collect()
}

pub fn known(ws: &Workspace, account: &str) -> Known {
    let linked = connections::load(ws).remove("instagram").unwrap_or_default();
    Known {
        declared: games_of(ws, account).iter().flat_map(|g| &g.socials).filter(|s| s.platform == "instagram").filter_map(|s| username(&s.profile)).collect(),
        previous: linked.get(account).and_then(|c| c.id.clone()),
        taken: linked.iter().filter(|(a, _)| *a != account).filter_map(|(_, c)| c.id.clone()).collect(),
    }
}

impl Client {
    /// Comptes Instagram que ce jeton peut utiliser aujourd'hui.
    pub async fn shared_accounts(&self) -> Result<Vec<Shared>> {
        Ok(parse(&self.get("me/assigned_instagram_accounts", &[("fields", "id,username"), ("limit", "100")]).await?))
    }
}

/// Autres comptes reliés à l'app que Meta ne lui laisse plus utiliser (décochés à la connexion).
/// Chacun est vérifié avec son propre jeton ; sans réponse de Meta, il n'est pas compté.
pub async fn lost(ws: &Workspace, account: &str) -> Vec<String> {
    let mut out = Vec::new();
    for (other, conn) in connections::load(ws).remove("instagram").unwrap_or_default() {
        let Some(id) = conn.id.filter(|_| other != account) else { continue };
        let Ok(client) = Client::for_account(ws, &other).await else { continue };
        if client.shared_accounts().await.is_ok_and(|list| list.iter().all(|s| s.id != id)) {
            out.push(conn.name);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn shared() -> Vec<Shared> {
        parse(&json!({ "data": [{ "id": "1", "username": "odysseaspace" }, { "id": 2, "username": "quiatueleroi" }] }))
    }

    /// Le cas de décembre 2026 : @odysseaspace à relier au compte « ailleaume-labs », les deux cochés.
    #[test]
    fn takes_the_account_not_linked_elsewhere() {
        let known = Known { taken: vec!["2".into()], ..Known::default() };
        assert_eq!(pick(&shared(), "ailleaume-labs", &known).unwrap().username, "odysseaspace");
    }

    #[test]
    fn recognises_the_account_by_address_name_or_past_connection() {
        assert_eq!(pick(&shared(), "quiatueleroi", &Known::default()).unwrap().id, "2");
        let declared = Known { declared: vec!["OdysseaSpace".into()], ..Known::default() };
        assert_eq!(pick(&shared(), "quiatueleroi", &declared).unwrap().id, "1");
        let previous = Known { previous: Some("1".into()), ..Known::default() };
        assert_eq!(pick(&shared(), "ailleaume-labs", &previous).unwrap().id, "1");
        let dotted = [Shared { id: "3".into(), username: "ailleaume.labs".into() }, shared()[0].clone()];
        assert_eq!(pick(&dotted, "ailleaume-labs", &Known::default()).unwrap().id, "3");
    }

    #[test]
    fn a_single_account_is_taken_unless_it_belongs_to_another() {
        let one = &shared()[..1];
        assert_eq!(pick(one, "jeu", &Known::default()).unwrap().id, "1");
        let known = Known { taken: vec!["1".into()], ..Known::default() };
        let e = pick(one, "quiatueleroi", &known).unwrap_err().to_string();
        assert!(e.contains("@odysseaspace") && e.contains("sans décocher les autres"), "{e}");
    }

    #[test]
    fn never_asks_to_untick_an_account() {
        let e = pick(&shared(), "jeu", &Known::default()).unwrap_err().to_string();
        assert!(e.contains("@quiatueleroi") && e.contains("tous cochés"), "{e}");
        assert!(pick(&[], "jeu", &Known::default()).is_err());
    }

    #[test]
    fn reads_the_name_of_a_typed_profile() {
        assert_eq!(username("https://www.instagram.com/QuiATueLeRoi/?hl=fr").as_deref(), Some("quiatueleroi"));
        assert_eq!(username("@odysseaspace").as_deref(), Some("odysseaspace"));
        assert_eq!(username("odysseaspace").as_deref(), Some("odysseaspace"));
        assert_eq!(username("https://exemple.fr/moi"), None);
        assert_eq!(username(" "), None);
    }
}
