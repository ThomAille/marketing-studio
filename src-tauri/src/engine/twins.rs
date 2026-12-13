//! Un post sur plusieurs réseaux : un brouillon par réseau, des « jumeaux » que l'en-tête
//! `twins: <id>, <id>` relie. Ils partagent la maquette (carrousel, post image), le titre, l'heure et la
//! validation ; chacun garde son réseau, sa légende (ou son texte), sa musique, son envoi et sa
//! publication (« C'est publié » ne vaut que pour son réseau). Un jumeau publié ne bouge plus.
//! Une story ne part que sur Instagram : elle n'a pas de jumeau.

use anyhow::{bail, Result};
use serde::Serialize;
use std::collections::HashMap;

use super::carousel::{self, Design};
use super::creation::TEXT_NETWORKS;
use super::drafts::{self, Draft};
use super::publish::label;
use super::workspace::Workspace;

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Twin {
    pub id: String,
    pub channel: String,
    pub status: String,
}

/// L'en-tête `twins` : les identifiants, séparés par des virgules.
pub fn parse(value: Option<&str>) -> Vec<Twin> {
    value
        .map(|v| v.split(',').map(str::trim).filter(|s| carousel::valid_id(s)).map(|id| Twin { id: id.into(), ..Default::default() }).collect())
        .unwrap_or_default()
}

/// La liste complète : le réseau et l'état de chaque jumeau, ceux qui n'existent plus en moins.
pub fn resolve(all: &mut [Draft]) {
    let known: HashMap<(String, String), (String, String)> =
        all.iter().map(|d| ((d.game_id.clone(), d.id.clone()), (d.channel.clone(), d.status.clone()))).collect();
    for d in all.iter_mut() {
        let game = d.game_id.clone();
        d.twins.retain_mut(|t| match known.get(&(game.clone(), t.id.clone())) {
            Some((channel, status)) => {
                t.channel = channel.clone();
                t.status = status.clone();
                true
            }
            None => false,
        });
    }
}

/// Ce format peut partir sur ce réseau.
pub fn accepts(format: &str, network: &str) -> bool {
    match format {
        "text" => TEXT_NETWORKS.contains(&network),
        "carousel" | "image" => carousel::NETWORKS.contains(&network),
        _ => false,
    }
}

/// Les autres brouillons du même post, tels que leurs fichiers les disent.
pub fn others(ws: &Workspace, project: &str, id: &str) -> Vec<Draft> {
    let Ok(d) = drafts::one(ws, project, id) else {
        return Vec::new();
    };
    d.twins.iter().filter(|t| t.id != id).filter_map(|t| drafts::one(ws, project, &t.id).ok()).collect()
}

/// Chaque membre du groupe nomme les autres (seul, il n'a plus d'en-tête `twins`).
fn relink(ws: &Workspace, project: &str, members: &[String]) -> Result<()> {
    for m in members {
        let rest: Vec<&str> = members.iter().filter(|x| *x != m).map(String::as_str).collect();
        drafts::update_header(ws, project, m, &[("twins", (!rest.is_empty()).then(|| rest.join(", ")))])?;
    }
    Ok(())
}

/// Le post part aussi sur `network` : un nouveau brouillon, copie de celui-ci (maquette, légende ou texte,
/// image, titre, heure), à relire avant de partir. Renvoie son identifiant.
pub fn add(ws: &Workspace, project: &str, id: &str, network: &str) -> Result<String> {
    let d = drafts::one(ws, project, id)?;
    if !d.post {
        bail!("Ce brouillon n'est pas un post pour un réseau");
    }
    if d.format == "story" {
        bail!("Une story ne part que sur Instagram");
    }
    if !accepts(&d.format, network) {
        if d.format == "text" && network == "instagram" {
            bail!("Instagram ne prend pas de post texte : passe ce post en image pour l'y mettre aussi");
        }
        bail!("Ce post ne peut pas partir sur {}", label(network));
    }
    let others = others(ws, project, id);
    if d.channel == network || others.iter().any(|t| t.channel == network) {
        bail!("Ce post part déjà sur {}", label(network));
    }
    let base = match d.format.as_str() {
        "text" => "post",
        "image" => "image",
        _ => "carrousel",
    };
    let new = drafts::free_id(ws, project, &format!("{base}-{network}"));
    // L'heure d'un post déjà publié est passée : le nouveau réseau prend le prochain créneau libre.
    let slot = drafts::field(ws, project, id, "slot").filter(|_| d.status != "done");
    let mut header = vec![("channel", network), ("format", d.format.as_str()), ("title", d.title.as_str()), ("status", "draft")];
    if let Some(s) = slot.as_deref() {
        header.push(("slot", s));
    }
    if let Some(i) = d.image.as_deref() {
        header.push(("image", i));
    }
    drafts::create(ws, project, &new, &header, if d.format == "text" { &d.body } else { &d.caption })?;
    if d.format != "text" {
        let (design, _) = carousel::load(ws, project, id)?;
        carousel::put(ws, project, &new, &design)?;
        carousel::history::push(ws, project, &new, "toi", Some(format!("copie du post {}", label(&d.channel))), &design, &d.caption)?;
    }
    let members: Vec<String> = std::iter::once(d.id).chain(others.into_iter().map(|t| t.id)).chain(std::iter::once(new.clone())).collect();
    relink(ws, project, &members)?;
    Ok(new)
}

/// Le brouillon quitte son groupe (il part à la corbeille, ou change de format) ; les autres restent liés.
pub fn unlink(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    let rest: Vec<String> = others(ws, project, id).into_iter().map(|t| t.id).collect();
    if drafts::field(ws, project, id, "twins").is_some() {
        drafts::update_header(ws, project, id, &[("twins", None)])?;
    }
    if rest.is_empty() {
        return Ok(());
    }
    relink(ws, project, &rest)
}

/// Les champs partagés (titre, heure, validation) passent aux jumeaux pas encore publiés.
pub fn spread(ws: &Workspace, project: &str, id: &str, fields: &[(&str, Option<String>)]) -> Result<()> {
    if fields.is_empty() {
        return Ok(());
    }
    for t in others(ws, project, id).into_iter().filter(|t| t.status != "done") {
        drafts::update_header(ws, project, &t.id, fields)?;
    }
    Ok(())
}

/// La maquette retouchée passe aux jumeaux du même format pas encore publiés (une version de plus dans
/// leur historique).
pub fn spread_design(ws: &Workspace, project: &str, id: &str, format: &str, design: &Design) -> Result<()> {
    let others: Vec<Draft> = others(ws, project, id).into_iter().filter(|t| t.status != "done" && t.format == format).collect();
    if others.is_empty() {
        return Ok(());
    }
    let from = drafts::one(ws, project, id).map(|d| label(&d.channel).to_string()).unwrap_or_default();
    for t in others {
        if carousel::put(ws, project, &t.id, design)? {
            carousel::history::push(ws, project, &t.id, "toi", Some(format!("retouche du post {from}")), design, &t.caption)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace(tag: &str) -> (Workspace, String) {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-twins-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("config/games")).unwrap();
        std::fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::editor::blank_form();
        form.name = "Livres".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["instagram".into(), "linkedin".into()];
        let project = super::super::editor::save(&ws, &form).unwrap();
        (ws, project)
    }

    fn get(ws: &Workspace, project: &str, id: &str) -> Draft {
        drafts::list(ws).unwrap().into_iter().find(|d| d.game_id == project && d.id == id).unwrap()
    }

    #[test]
    fn one_post_on_two_networks() {
        let (ws, project) = workspace("carrousel");
        let id = carousel::create(&ws, &project, Some("instagram"), "carousel").unwrap();
        std::fs::write(carousel::design_file(&ws, &project, &id), r#"{"ratio":"4:5","slides":[{"layout":"couverture","title":"Le salon"}]}"#).unwrap();
        carousel::save(&ws, &project, &id, &carousel::read_design(&ws, &project, &id).unwrap(), Some("Légende Instagram #livres"), None).unwrap();
        carousel::settings(&ws, &project, &id, None, None, Some("2026-12-20T12:00")).unwrap();

        let twin = add(&ws, &project, &id, "linkedin").unwrap();
        assert!(add(&ws, &project, &id, "linkedin").is_err(), "un seul brouillon par réseau");
        assert!(add(&ws, &project, &twin, "instagram").is_err());
        let (a, b) = (get(&ws, &project, &id), get(&ws, &project, &twin));
        assert_eq!(
            (b.channel.as_str(), b.format.as_str(), b.caption.as_str(), b.status.as_str()),
            ("linkedin", "carousel", "Légende Instagram #livres", "draft")
        );
        assert_eq!(a.twins, vec![Twin { id: twin.clone(), channel: "linkedin".into(), status: "draft".into() }]);
        assert_eq!(b.twins[0].id, id);
        assert_eq!((b.local_date.as_deref(), b.local_time.as_deref()), (Some("2026-12-20"), Some("12:00")), "même heure");

        // La maquette, le titre et l'heure se partagent ; la légende reste à chacun.
        let mut design = carousel::read_design(&ws, &project, &id).unwrap();
        design.slides[0].title = "Le salon du livre".into();
        carousel::save(&ws, &project, &id, &design, Some("Autre légende"), None).unwrap();
        assert_eq!(carousel::read_design(&ws, &project, &twin).unwrap().slides[0].title, "Le salon du livre");
        assert_eq!(get(&ws, &project, &twin).caption, "Légende Instagram #livres");
        carousel::settings(&ws, &project, &twin, Some("Salon"), None, Some("2026-12-21T09:30")).unwrap();
        let a = get(&ws, &project, &id);
        assert_eq!((a.title.as_str(), a.local_time.as_deref()), ("Salon", Some("09:30")));

        // Valider l'un valide l'autre ; publié, chacun l'est pour son réseau.
        super::super::textposts::set_status(&ws, &project, &id, "ready", a.slot.as_deref(), None).unwrap();
        assert_eq!(get(&ws, &project, &twin).status, "ready");
        super::super::textposts::set_status(&ws, &project, &twin, "done", None, None).unwrap();
        assert_eq!(get(&ws, &project, &id).status, "ready");
        super::super::textposts::set_status(&ws, &project, &id, "draft", None, None).unwrap();
        assert_eq!(get(&ws, &project, &twin).status, "done", "un jumeau publié ne bouge plus");

        // À la corbeille, il quitte le groupe.
        drafts::remove(&ws, &project, &twin).unwrap();
        assert!(get(&ws, &project, &id).twins.is_empty());
        assert!(drafts::field(&ws, &project, &id, "twins").is_none());
        let _ = std::fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn twins_without_a_time_take_the_same_free_slot() {
        let (ws, _) = workspace("texte");
        let mut form = super::super::editor::blank_form();
        form.name = "Perso".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["linkedin".into(), "x".into()];
        form.days = vec![1, 2, 3, 4, 5, 6, 7];
        form.time = "08:00".into();
        let project = super::super::editor::save(&ws, &form).unwrap();
        let first = drafts::free_id(&ws, &project, "bilan");
        drafts::create(
            &ws,
            &project,
            &first,
            &[("channel", "linkedin"), ("format", "text"), ("title", "Bilan"), ("status", "draft")],
            "Le bilan de la semaine.",
        )
        .unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        let other = drafts::free_id(&ws, &project, "post");
        drafts::create(&ws, &project, &other, &[("channel", "linkedin"), ("format", "text"), ("title", "Autre"), ("status", "draft")], "Autre").unwrap();
        let twin = add(&ws, &project, &first, "x").unwrap();
        assert!(add(&ws, &project, &first, "instagram").unwrap_err().to_string().contains("passe ce post en image"));
        let (a, b, c) = (get(&ws, &project, &first), get(&ws, &project, &twin), get(&ws, &project, &other));
        assert!(a.planned && b.planned && a.slot.is_some());
        assert_eq!(a.slot, b.slot, "le même post part au même moment");
        assert_ne!(a.slot, c.slot, "un autre post prend le créneau suivant");
        assert_eq!(b.body, "Le bilan de la semaine.");
        let _ = std::fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn a_text_post_goes_where_text_goes() {
        assert!(accepts("text", "linkedin") && accepts("text", "x") && !accepts("text", "instagram"));
        assert!(accepts("carousel", "instagram") && accepts("image", "linkedin") && !accepts("story", "instagram"));
        let twins = parse(Some("a-1, b-2,, ../x"));
        assert_eq!(twins.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(), ["a-1", "b-2"]);
    }
}
