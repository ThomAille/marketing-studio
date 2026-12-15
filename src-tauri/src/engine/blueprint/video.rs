//! L'éditeur des modèles de vidéo. Un modèle de vidéo s'ouvre dans l'Atelier sur une vidéo d'exemple cachée
//! (atelier/model.rs) : ses visuels viennent de la médiathèque, son montage et son style sont ceux du modèle. On y
//! retouche ses trois écrans (l'accroche, la scène, l'écran de fin) comme ceux d'une vidéo. À l'enregistrement, la
//! mise en page retouchée va dans le style du modèle (copié d'abord, sous le nom du modèle, s'il est de départ ou si
//! un autre modèle s'en sert), et le montage choisi dans le modèle.

use anyhow::{anyhow, bail, Result};
use serde_json::json;

use super::super::workspace::Workspace;
use super::super::config::Post;
use super::super::{assets, atelier, config, identity, templates, video_style};
use super::content::fresh_id;
use super::{adopt, all, find, put, settings, Blueprint, Settings, LOOSE_STYLE};

const HOOK: &str = "Ton accroche, avec *un mot* en couleur";

/// Ouvre le modèle de vidéo `id` dans l'Atelier ; renvoie l'id de sa vidéo d'exemple (celle déjà ouverte, si elle
/// attend encore).
pub fn edit_video(ws: &Workspace, project: &str, id: &str) -> Result<String> {
    let b = find(ws, project, id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    if !b.is_video() {
        bail!("« {} » n'est pas un modèle de vidéo", b.name);
    }
    if let Some(draft) = atelier::draft_of_model(ws, project, &b.id) {
        return Ok(draft);
    }
    let game = config::load_game(ws, project)?;
    let manifest = assets::sync_game(ws, &game).unwrap_or_else(|_| assets::read_manifest(ws, &game.unit()));
    let images = identity::sample_images(ws, &game, &manifest, 3);
    if images.is_empty() {
        bail!("Ajoute d'abord une image à la médiathèque : le modèle se règle sur une vidéo d'exemple faite de tes visuels");
    }
    let pick = |i: usize| images[i % images.len()].clone();
    let montage = b.montage.clone().filter(|m| templates::find(m).is_some()).unwrap_or_else(|| templates::DEFAULT.to_string());
    let style = b.style.clone().unwrap_or_else(|| video_style::base_of_template(Some(&montage)).id.clone());
    let post = json!({
        "id": format!("exemple-{}", b.id),
        "pillar": if b.pillar.is_empty() { "exemple" } else { b.pillar.as_str() },
        "template": montage,
        "style": style,
        "hook": HOOK,
        "scenes": [
            { "image": pick(0), "seconds": 2.4 },
            { "image": pick(1), "text": "Le texte d'une scène, *l'essentiel* en couleur", "seconds": 2.6 },
            { "image": pick(2), "text": "Chaque scène le place au même endroit", "seconds": 2.6 },
        ],
        "caption": "",
        "hashtags": [],
        "youtubeTitle": "",
    });
    atelier::create_for_model(ws, project, &b.id, post)
}

/// Enregistre le modèle retouché dans sa vidéo d'exemple (sa mise en page, son montage) et ce qu'on a réglé de lui
/// (`s` : nom, quand s'en servir, pilier), puis efface la vidéo d'exemple ; renvoie l'id du modèle. Un modèle de
/// départ retouché devient celui du projet ; rien ne change s'il n'a pas été retouché.
pub fn save_video(ws: &Workspace, project: &str, draft: &str, s: &Settings) -> Result<String> {
    let id = atelier::model_of(ws, project, draft).ok_or_else(|| anyhow!("Ce n'est pas la vidéo d'exemple d'un modèle"))?;
    let before = find(ws, project, &id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))?;
    let post = atelier::work_post(ws, project, draft)?;
    let mut b = before.clone();
    restyle(ws, project, &mut b, &post, s.name.as_deref())?;
    if b != before {
        put(ws, project, b)?;
    }
    let now = find(ws, project, &id).unwrap_or(before);
    let differs = |v: &Option<String>, cur: &str| v.as_deref().is_some_and(|x| x.trim() != cur);
    if differs(&s.name, &now.name) || differs(&s.when, &now.when) || differs(&s.pillar, &now.pillar) {
        settings(ws, project, &id, &Settings { name: s.name.clone(), when: s.when.clone(), pillar: s.pillar.clone(), style: None, montage: None })?;
    }
    atelier::discard_model_draft(ws, project, draft)?;
    Ok(id)
}

/// Le modèle `b` prend la mise en page et le montage de la vidéo `post`. Sa mise en page retouchée va dans son
/// style : sur place s'il est au projet et à ce modèle seul, sinon dans une copie nommée `name` (ou comme le modèle).
fn restyle(ws: &Workspace, project: &str, b: &mut Blueprint, post: &Post, name: Option<&str>) -> Result<()> {
    let chosen = post.style.clone().filter(|x| x != video_style::MODEL);
    if post.layout.as_ref().is_some_and(|l| !l.is_empty()) {
        let styles = video_style::load(ws, project);
        let others = all(ws, project);
        let own = chosen.as_deref().filter(|sid| styles.styles.iter().any(|t| t.id == *sid) && !others.iter().any(|m| m.id != b.id && m.style.as_deref() == Some(*sid)));
        let name = name.map(str::trim).filter(|n| !n.is_empty()).unwrap_or(&b.name).to_string();
        b.style = Some(video_style::save_from(ws, project, post, &name, own)?);
    } else if chosen.is_some() {
        b.style = chosen;
    }
    if let Some(t) = post.template.as_deref().filter(|t| templates::find(t).is_some()) {
        b.montage = Some(t.to_string());
    }
    Ok(())
}

/// Les modèles de vidéo, pour en choisir un dans l'Atelier : ceux du projet, ceux de départ, puis les styles du
/// projet qu'aucun modèle n'utilise (« style:<id> », sans montage à eux).
pub fn video_models(ws: &Workspace, project: &str) -> Vec<Blueprint> {
    let mut out: Vec<Blueprint> = all(ws, project).into_iter().filter(Blueprint::is_video).collect();
    let taken: Vec<String> = out.iter().filter_map(|b| b.style.clone()).collect();
    for st in video_style::load(ws, project).styles.into_iter().filter(|s| !taken.contains(&s.id)) {
        out.push(Blueprint { id: format!("{LOOSE_STYLE}{}", st.id), name: st.name, by: st.by, format: "video".into(), when: st.note, style: Some(st.id), ..Default::default() });
    }
    out
}

/// La mise en page et le montage de la vidéo `draft` (un contenu de l'Atelier) dans un modèle : un nouveau nommé
/// `name`, ou le modèle `into` mis à jour (son style copié d'abord s'il est de départ ou partagé). Renvoie le modèle.
pub fn from_video(ws: &Workspace, project: &str, draft: &str, name: &str, into: Option<&str>) -> Result<Blueprint> {
    let post = atelier::work_post(ws, project, draft)?;
    let id = match into {
        Some(m) => {
            let id = adopt(ws, project, m)?;
            let before = find(ws, project, &id).filter(Blueprint::is_video).ok_or_else(|| anyhow!("Modèle de vidéo introuvable : {m}"))?;
            let mut b = before.clone();
            restyle(ws, project, &mut b, &post, None)?;
            if b != before {
                put(ws, project, b)?;
            }
            id
        }
        None => {
            let name = name.trim();
            if name.is_empty() {
                bail!("Donne un nom au modèle");
            }
            let style = video_style::save_from(ws, project, &post, name, None)?;
            let montage = post.template.clone().filter(|t| templates::find(t).is_some()).unwrap_or_else(|| templates::DEFAULT.into());
            let b = Blueprint { id: fresh_id(ws, project, name), name: name.into(), by: "toi".into(), format: "video".into(), style: Some(style), montage: Some(montage), ..Default::default() };
            put(ws, project, b)?
        }
    };
    find(ws, project, &id).ok_or_else(|| anyhow!("Modèle introuvable : {id}"))
}

/// Ferme le modèle sans rien garder : sa vidéo d'exemple s'efface.
pub fn close_video(ws: &Workspace, project: &str, draft: &str) -> Result<()> {
    atelier::discard_model_draft(ws, project, draft)
}
