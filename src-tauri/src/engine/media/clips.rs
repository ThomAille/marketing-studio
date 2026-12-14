//! L'analyse des clips vidéo : Claude ne regarde pas la vidéo elle-même mais des images prises
//! à intervalles réguliers, puis propose des passages (`moments`) à monter dans une vidéo courte.

use anyhow::{anyhow, bail, Result};
use std::collections::BTreeMap;
use std::path::PathBuf;

use super::video::{Probe, MAX_SCENE_SECONDS};
use super::{slug, Candidate};
use crate::engine::config::{self, Game, Moment};
use crate::engine::workspace::Workspace;

pub const BATCH: usize = 2;
const MAX_MOMENTS: usize = 5;
const MIN_MOMENT: f64 = 1.2;

/// Un clip prêt à être montré à Claude : ses images et leurs instants.
pub struct Sampled<'a> {
    pub clip: &'a Candidate,
    pub probe: &'a Probe,
    pub frames: Vec<(f64, PathBuf)>,
}

fn secs(x: f64) -> String {
    format!("{x:.1}").replace('.', ",")
}

/// `hints` : le rangement fait par l'utilisateur (media::library::hints), placé après la liste.
pub fn prompt(game: &Game, rules: &str, clips: &[Sampled], hints: &str) -> String {
    let list = clips
        .iter()
        .map(|s| {
            let frames = s.frames.iter().map(|(at, f)| format!("  · {} s → {}", secs(*at), f.display())).collect::<Vec<_>>().join("\n");
            format!(
                "- {} ({}×{}, {} s, {})\n{frames}",
                s.clip.file,
                s.probe.width,
                s.probe.height,
                secs(s.probe.duration),
                if s.probe.audio { "avec son" } else { "sans son" }
            )
        })
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "Tu prépares la médiathèque marketing du projet « {name} » (jeu, app, produit, service ou personne : \
config/games/{id}/game.json le décrit, et sa fiche product.md s'il en a une, si tu as un doute). Voici des clips vidéo. Tu ne vois pas la vidéo elle-même : pour \
chaque clip, des images prises à intervalles réguliers. Ouvre-les toutes avec l'outil Read (chemin absolu après la flèche), \
dans l'ordre, pour comprendre ce qui se passe, puis décris le clip.

Règles de publication du projet :
{rules}

Clips (chemin, dimensions, durée, puis l'instant de chaque image) :
{list}{hints}

Pour chaque clip, un objet JSON :
- `file` : le chemin exact du clip donné avant les dimensions, recopié tel quel (avec le `@` initial s'il y en a un) ;
- `id` : identifiant court en minuscules et tirets, en français, unique (ex. « partie-chateau-5x5 », « atelier-tour-potier ») ;
- `kind` : `capture` (enregistrement d'écran d'un jeu, d'une app, d'un site), `photo` (vidéo filmée : personne, lieu, objet, \
coulisses), `illustration` (animation, vidéo générée), `maquette` (prototype pas encore réel), `asset` (logo ou élément \
graphique animé) ou `marketing` (vidéo déjà montée : bande-annonce, reel avec texte ou musique ajoutés) ;
- `usable` : true si des passages du clip peuvent apparaître tels quels en plein écran dans une vidéo, d'après les règles \
ci-dessus. Sans règle contraire : capture et photo → true ; illustration → true sans texte incrusté ; maquette, asset et \
marketing → false. Un clip flou, illisible ou qui bouge trop → false ;
- `description` : 1 à 3 phrases factuelles sur ce qui se passe dans le clip, en reprenant entre « » les textes lisibles ;
- `zones` : 1 à 3 cadrages nommés (`ensemble`, puis le nom de l'élément montré) pour une vidéo verticale 1080×1920, \
chacun `{{\"x\": …, \"y\": …, \"zoom\": …, \"fit\": \"cover\" ou \"contain\"}}` : `contain` montre l'image entière au milieu \
de l'écran sur un fond flouté (clip horizontal dont tout compte) ; `cover` remplit l'écran vertical en recadrant autour de \
(x, y) (clip vertical, ou sujet qui tient dans une bande verticale) ; x, y en fraction de l'image, zoom de 1 à 2,2 ;
- `moments` : 1 à {max} passages de 2 à 8 secondes à montrer dans une vidéo courte (une action qui se voit, une réussite, \
une révélation, un avant/après), du plus fort au moins fort, chacun `{{\"name\": …, \"start\": …, \"end\": …, \
\"description\": …}}` : `name` court en minuscules et tirets, `start` et `end` en secondes d'après les instants des images, \
`description` en une phrase. Aucun passage montrable : [] ;
- `spoilers` : [] (sauf si une partie de l'image donne la réponse d'une énigme ou une info à cacher pendant tout le clip : \
rectangles {{x, y, w, h}} en fraction).

Réponds UNIQUEMENT par le tableau JSON des {n} objets, sans texte autour.",
        name = game.name,
        id = game.id,
        max = MAX_MOMENTS,
        n = clips.len(),
    )
}

/// Les passages proposés par Claude, remis dans le clip : objet nommé ou liste, bornes corrigées,
/// au plus `MAX_SCENE_SECONDS` chacun.
pub fn parse_moments(value: serde_json::Value, duration: f64) -> BTreeMap<String, Moment> {
    let items: Vec<(Option<String>, serde_json::Value)> = match value {
        serde_json::Value::Object(map) => map.into_iter().map(|(k, v)| (Some(k), v)).collect(),
        serde_json::Value::Array(list) => list.into_iter().map(|v| (None, v)).collect(),
        _ => Vec::new(),
    };
    let mut out = BTreeMap::new();
    for (i, (key, v)) in items.into_iter().enumerate() {
        let num = |k: &str| v.get(k).and_then(|x| x.as_f64().or_else(|| x.as_str().and_then(|s| s.replace(',', ".").parse().ok())));
        let (Some(start), Some(end)) = (num("start"), num("end")) else {
            continue;
        };
        let start = start.clamp(0.0, duration);
        let end = end.clamp(start, duration).min(start + MAX_SCENE_SECONDS);
        if end - start < MIN_MOMENT {
            continue;
        }
        let raw = key.or_else(|| v.get("name").and_then(|n| n.as_str()).map(String::from)).unwrap_or_default();
        let mut name = slug(&raw);
        if name.is_empty() {
            name = format!("passage-{}", i + 1);
        }
        while out.contains_key(&name) {
            name.push_str("-2");
        }
        let description = v.get("description").and_then(|d| d.as_str()).unwrap_or("").trim().to_string();
        out.insert(name, Moment { start: (start * 10.0).round() / 10.0, end: (end * 10.0).round() / 10.0, description });
        if out.len() >= MAX_MOMENTS {
            break;
        }
    }
    out
}

/// Règle un passage d'un clip depuis sa fiche ; sans nom, en crée un. Renvoie son nom.
pub fn set_moment(ws: &Workspace, game_id: &str, image_id: &str, name: Option<&str>, start: f64, end: f64) -> Result<String> {
    let mut media = config::load_media(ws, game_id);
    let v = media.images.get_mut(image_id).and_then(|d| d.video.as_mut()).ok_or_else(|| anyhow!("« {image_id} » n'est pas un clip de la médiathèque"))?;
    let start = start.clamp(0.0, v.duration);
    let end = end.clamp(0.0, v.duration);
    if end - start < MIN_MOMENT {
        bail!("Un passage dure au moins 1,2 s : place la fin après le début");
    }
    if end - start > MAX_SCENE_SECONDS {
        bail!("Un passage dure au plus 10 s");
    }
    let name = match name {
        Some(n) if v.moments.contains_key(n) => n.to_string(),
        Some(n) => bail!("Passage « {n} » inconnu"),
        None => (1..).map(|i| format!("passage-{i}")).find(|n| !v.moments.contains_key(n)).unwrap_or_default(),
    };
    let description = v.moments.get(&name).map(|m| m.description.clone()).unwrap_or_default();
    v.moments.insert(name.clone(), Moment { start: (start * 10.0).round() / 10.0, end: (end * 10.0).round() / 10.0, description });
    config::save_media(ws, game_id, &media)?;
    Ok(name)
}

/// Retire un passage, s'il ne sert à aucune vidéo du calendrier.
pub fn remove_moment(ws: &Workspace, game_id: &str, image_id: &str, name: &str) -> Result<()> {
    let used = config::load_posts(ws, game_id)
        .unwrap_or_default()
        .iter()
        .filter(|p| p.scenes.iter().any(|s| s.image == image_id && s.moment.as_deref() == Some(name)))
        .count();
    if used > 0 {
        bail!("Ce passage sert à {used} vidéo(s) du calendrier : change-les d'abord");
    }
    let mut media = config::load_media(ws, game_id);
    let v = media.images.get_mut(image_id).and_then(|d| d.video.as_mut()).ok_or_else(|| anyhow!("« {image_id} » n'est pas un clip de la médiathèque"))?;
    v.moments.remove(name);
    config::save_media(ws, game_id, &media)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn moments_are_kept_inside_the_clip() {
        let list = serde_json::json!([
            { "name": "La victoire !", "start": 4.0, "end": 9.5, "description": "Trois étoiles." },
            { "name": "debut", "start": "0,5", "end": 2.5 },
            { "name": "trop-court", "start": 3.0, "end": 3.5 },
            { "name": "trop-long", "start": 10.0, "end": 40.0 },
            { "start": 1.0 }
        ]);
        let m = parse_moments(list, 30.0);
        assert_eq!(m.len(), 3);
        assert_eq!(m["la-victoire"].end, 9.5);
        assert_eq!(m["debut"].start, 0.5);
        assert_eq!(m["trop-long"].end, 20.0);
        let named = serde_json::json!({ "fin": { "start": 25.0, "end": 31.0 } });
        assert_eq!(parse_moments(named, 30.0)["fin"].end, 30.0);
    }
}
