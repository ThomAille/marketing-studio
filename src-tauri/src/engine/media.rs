//! Médiathèque : Claude ouvre les nouveaux visuels d'un jeu, les classe, les décrit
//! et propose des cadrages pour la vidéo verticale. Le résultat va dans media.json.

use anyhow::{anyhow, Result};
use serde::Deserialize;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use super::assets;
use super::config::{self, Game, ImageDef, Rect, Studio, Zone};
use super::generate::{json_array, run_claude};
use super::journal::Logger;
use super::workspace::Workspace;

const MIN_SIDE: u32 = 700;
const BATCH: usize = 6;
const MAX_PER_SCAN: usize = 36;
const EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp"];
pub const KINDS: &[&str] = &["capture", "maquette", "illustration", "asset", "marketing"];

pub struct Candidate {
    /// Relatif à assets.source, comme `ImageDef::file`.
    pub file: String,
    pub abs: PathBuf,
    pub width: u32,
    pub height: u32,
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if depth > 0 {
                walk(&path, depth - 1, out);
            }
        } else if path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        {
            out.push(path);
        }
    }
}

/// Visuels des dossiers `media` du jeu pas encore décrits, assez grands pour une vidéo.
pub fn candidates(ws: &Workspace, game: &Game) -> Vec<Candidate> {
    let known: HashSet<&str> = game.images.values().map(|d| d.file.as_str()).collect();
    // (fichier absolu, nom tel que game.json le garde)
    let mut files: Vec<(PathBuf, String)> = Vec::new();
    if let Ok(source) = ws.root.join(&game.assets.source).canonicalize() {
        let mut found = Vec::new();
        for folder in &game.media {
            walk(&source.join(&folder.path), 2, &mut found);
        }
        files.extend(found.into_iter().filter_map(|abs| {
            let file = abs.strip_prefix(&source).ok()?.to_string_lossy().into_owned();
            Some((abs, file))
        }));
    }
    // Images générées avec Codex depuis l'assistant.
    let mut generated = Vec::new();
    walk(&config::generated_dir(ws, &game.id), 0, &mut generated);
    files.extend(generated.into_iter().filter_map(|abs| {
        let name = abs.file_name()?.to_string_lossy().into_owned();
        Some((abs, format!("{}{name}", config::GENERATED)))
    }));
    files.sort();
    files.dedup();
    files
        .into_iter()
        .filter_map(|(abs, file)| {
            if known.contains(file.as_str()) {
                return None;
            }
            let (width, height) = image::image_dimensions(&abs).ok()?;
            (width.min(height) >= MIN_SIDE).then_some(Candidate { file, abs, width, height })
        })
        .collect()
}

#[derive(Deserialize)]
struct Scanned {
    file: String,
    id: String,
    kind: String,
    usable: bool,
    description: String,
    /// Objet nommé {"ensemble": {...}} ou liste [{"name": "ensemble", ...}] : Claude écrit l'un ou l'autre.
    #[serde(default)]
    zones: serde_json::Value,
    #[serde(default)]
    spoilers: Vec<Rect>,
}

fn parse_zones(value: serde_json::Value) -> Vec<(String, Zone)> {
    let parse = |v: &serde_json::Value| serde_json::from_value::<Zone>(v.clone()).ok();
    match value {
        serde_json::Value::Object(map) => map.iter().filter_map(|(k, v)| Some((k.clone(), parse(v)?))).collect(),
        serde_json::Value::Array(items) => items
            .iter()
            .enumerate()
            .filter_map(|(i, v)| {
                let name = ["name", "id", "label"]
                    .iter()
                    .find_map(|k| v.get(*k).and_then(|n| n.as_str()))
                    .map(String::from)
                    .unwrap_or_else(|| if i == 0 { "ensemble".into() } else { format!("zone-{}", i + 1) });
                Some((name, parse(v)?))
            })
            .collect(),
        _ => Vec::new(),
    }
}

fn slug(s: &str) -> String {
    let mut out = String::new();
    for c in s.to_lowercase().chars() {
        let c = match c {
            'à' | 'â' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' => 'i',
            'ô' | 'ö' => 'o',
            'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            c => c,
        };
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    out.trim_matches('-').chars().take(48).collect()
}

fn clean_zone(mut z: Zone, landscape: bool) -> Zone {
    z.x = z.x.clamp(0.0, 1.0);
    z.y = z.y.clamp(0.0, 1.0);
    z.zoom = z.zoom.clamp(1.0, 2.5);
    z.fit = match z.fit.as_deref() {
        Some("contain") => Some("contain".into()),
        Some("cover") => None,
        _ if landscape => Some("contain".into()),
        _ => None,
    };
    z
}

fn prompt(game: &Game, batch: &[Candidate]) -> String {
    let rules = game.rules.iter().map(|r| format!("- {r}")).collect::<Vec<_>>().join("\n");
    let files = batch
        .iter()
        .map(|c| format!("- {} ({}×{}) → {}", c.file, c.width, c.height, c.abs.display()))
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "Tu prépares la médiathèque marketing du jeu vidéo « {name} ». Ouvre chacune des images ci-dessous avec l'outil Read \
(chemin absolu après la flèche), regarde-la vraiment, puis décris-la.

Règles de publication du jeu :
{rules}

Images :
{files}

Pour chaque image, un objet JSON :
- `file` : le chemin relatif exact donné avant les dimensions ;
- `id` : identifiant court en minuscules et tirets, en français, unique (ex. « bureau-carte-galaxie ») ;
- `kind` : `capture` (vraie capture d'écran de l'interface du jeu), `maquette` (proposition de design, écran pas encore dans le jeu), \
`illustration` (art conceptuel, image générée, personnage isolé hors interface), `asset` (sprite, icône, planche d'éléments) \
ou `marketing` (visuel composé pour un post : carrousel, affiche, titre ajouté) ;
- `usable` : true seulement si l'image peut apparaître dans une vidéo selon les règles du jeu (en général : capture → true, \
le reste → false) ;
- `description` : 1 à 3 phrases factuelles sur ce qu'on voit, en reprenant entre « » les textes lisibles à l'écran ;
- `zones` : 1 à 3 cadrages nommés (`ensemble`, puis le nom de l'élément montré) pour une vidéo verticale 1080×1920, chacun \
`{{\"x\": …, \"y\": …, \"zoom\": …, \"fit\": \"cover\" ou \"contain\"}}` :
  · `contain` montre l'image entière au milieu de l'écran sur un fond flouté ; zoom 1 = image entière, 1,5 à 2,2 = gros plan \
autour de (x, y). Obligatoire pour une image horizontale ou carrée (capture d'ordinateur).
  · `cover` remplit tout l'écran vertical en recadrant ; réservé aux images verticales (téléphone, portrait).
  · x, y : centre de l'élément important, en fraction de l'image (0 = gauche/haut, 1 = droite/bas).
- `spoilers` : [] (sauf si une partie de l'image donne la réponse d'une énigme : rectangles {{x, y, w, h}} en fraction).

Réponds UNIQUEMENT par le tableau JSON des {n} objets, sans texte autour.",
        name = game.name,
        rules = if rules.is_empty() { "- aucune".to_string() } else { rules },
        n = batch.len(),
    )
}

/// Analyse jusqu'à `MAX_PER_SCAN` nouveaux visuels. Renvoie le nombre ajouté et le nombre restant.
pub async fn scan(ws: &Workspace, studio: &Studio, game_id: &str, log: &mut Logger) -> Result<(usize, usize)> {
    let game = config::load_game(ws, game_id)?;
    let all = candidates(ws, &game);
    if all.is_empty() {
        log.info(format!("{} : aucun nouveau visuel à analyser", game.name));
        return Ok((0, 0));
    }
    let remaining_after = all.len().saturating_sub(MAX_PER_SCAN);
    let todo: Vec<Candidate> = all.into_iter().take(MAX_PER_SCAN).collect();
    log.info(format!("{} : analyse de {} visuel(s) par Claude…", game.name, todo.len()));
    let mut media = config::load_media(ws, game_id);
    let mut ids: HashSet<String> = game.images.keys().cloned().collect();
    let mut added = 0;
    for batch in todo.chunks(BATCH) {
        let mut dirs: Vec<String> = batch
            .iter()
            .filter_map(|c| c.abs.parent().map(|d| format!("Read(/{}/**)", d.display())))
            .collect();
        dirs.sort();
        dirs.dedup();
        let answer = match run_claude(studio, &prompt(&game, batch), "Read", &dirs).await {
            Ok(a) => a,
            Err(e) => {
                log.error(format!("Médiathèque : {e:#}"));
                continue;
            }
        };
        let scanned: Vec<Scanned> = match json_array(&answer) {
            Ok(s) => s,
            Err(e) => {
                log.error(format!("Médiathèque : {e:#}"));
                continue;
            }
        };
        for item in scanned {
            let Some(c) = batch.iter().find(|c| c.file == item.file) else {
                log.error(format!("Médiathèque : fichier inattendu « {} »", item.file));
                continue;
            };
            let mut id = slug(&item.id);
            if id.is_empty() {
                id = slug(Path::new(&c.file).file_stem().and_then(|s| s.to_str()).unwrap_or("visuel"));
            }
            let base = id.clone();
            let mut n = 2;
            while ids.contains(&id) {
                id = format!("{base}-{n}");
                n += 1;
            }
            let kind = if KINDS.contains(&item.kind.as_str()) { item.kind.clone() } else { "illustration".into() };
            let landscape = c.width as f64 / c.height as f64 > 0.8;
            let zones: BTreeMap<String, Zone> = parse_zones(item.zones)
                .into_iter()
                .take(3)
                .map(|(name, z)| (slug(&name), clean_zone(z, landscape)))
                .filter(|(name, _)| !name.is_empty())
                .collect();
            let usable = item.usable && kind == "capture" && !zones.is_empty();
            ids.insert(id.clone());
            media.images.insert(
                id,
                ImageDef {
                    file: c.file.clone(),
                    description: item.description.trim().to_string(),
                    zones,
                    spoilers: item.spoilers,
                    kind: Some(kind),
                    usable: Some(usable),
                },
            );
            added += 1;
        }
        config::save_media(ws, game_id, &media)?;
        log.info(format!("{} : {added} visuel(s) décrits", game.name));
    }
    // Vignettes et fichiers prêts pour la vidéo.
    let game = config::load_game(ws, game_id)?;
    assets::sync_game(ws, &game).map_err(|e| anyhow!("Conversion des visuels : {e:#}"))?;
    Ok((added, remaining_after))
}

/// Inclure ou exclure un visuel des vidéos.
pub fn set_usable(ws: &Workspace, game_id: &str, image_id: &str, usable: bool) -> Result<()> {
    let mut media = config::load_media(ws, game_id);
    media.excluded.retain(|id| id != image_id);
    if let Some(def) = media.images.get_mut(image_id) {
        def.usable = Some(usable);
    } else if !usable {
        media.excluded.push(image_id.to_string());
    }
    config::save_media(ws, game_id, &media)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zones_as_map_or_list() {
        let map = serde_json::json!({ "ensemble": { "x": 0.5, "y": 0.5, "zoom": 1.0, "fit": "contain" } });
        assert_eq!(parse_zones(map).len(), 1);
        let list = serde_json::json!([{ "name": "carte", "x": 0.4, "y": 0.6, "zoom": 1.8 }, { "x": 0.5, "y": 0.5, "zoom": 1 }]);
        let zones = parse_zones(list);
        assert_eq!(zones[0].0, "carte");
        assert_eq!(zones[1].0, "zone-2");
    }

    #[test]
    fn slug_and_zone_cleanup() {
        assert_eq!(slug("Bureau : carte de la Galaxie !"), "bureau-carte-de-la-galaxie");
        let z = clean_zone(Zone { x: 1.4, y: -0.2, zoom: 4.0, fit: Some("cover".into()) }, true);
        assert_eq!((z.x, z.y, z.zoom), (1.0, 0.0, 2.5));
        assert_eq!(z.fit, None);
        let z = clean_zone(Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None }, true);
        assert_eq!(z.fit.as_deref(), Some("contain"));
    }
}
