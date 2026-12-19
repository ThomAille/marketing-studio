//! Médiathèque : Claude ouvre les nouveaux visuels d'un projet, les classe, les décrit
//! et propose des cadrages pour la vidéo verticale. Le résultat va dans media.json.

mod clips;
pub mod download;
mod import;
pub mod library;
mod remove;
pub use clips::{remove_moment, set_moment};
pub use remove::remove;
pub mod strip;
pub mod video;
pub use import::{import, Imported, Skipped};

use anyhow::{anyhow, Result};
use serde::Deserialize;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use super::assets;
use super::config::{self, Game, ImageDef, MediaFile, Rect, Studio, VideoDef, Zone};
use super::costs::Spend;
use super::generate::{json_array, run_claude};
use super::journal::Logger;
use super::workspace::Workspace;

const MIN_SIDE: u32 = 700;
const BATCH: usize = 6;
const MAX_PER_SCAN: usize = 36;
const EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp"];
pub const KINDS: &[&str] = &["capture", "photo", "illustration", "maquette", "asset", "marketing"];
/// Les genres de visuels qui peuvent passer en vidéo, si Claude et les règles du projet le permettent.
const SHOWN: &[&str] = &["capture", "photo", "illustration"];

/// Une analyse à la fois : chacune réécrit media.json.
fn scan_lock() -> &'static tokio::sync::Mutex<()> {
    static LOCK: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| tokio::sync::Mutex::new(()))
}

pub struct Candidate {
    /// Relatif à assets.source, comme `ImageDef::file` (ou `@generated/…`, `@medias/…`).
    pub file: String,
    pub abs: PathBuf,
    pub width: u32,
    pub height: u32,
    /// Clip vidéo : ses mesures et son affiche (data/assets/_clips).
    pub clip: Option<(video::Probe, PathBuf)>,
}

fn is_image(path: &Path) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|e| EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if depth > 0 {
                walk(&path, depth - 1, out);
            }
        } else if is_image(&path) || video::is_video(&path) {
            out.push(path);
        }
    }
}

/// Visuels et clips pas encore décrits, assez grands pour une vidéo : dossiers `media` du projet,
/// images générées et fichiers ajoutés depuis l'app (sauf ceux supprimés de la médiathèque).
pub fn candidates(ws: &Workspace, game: &Game) -> Vec<Candidate> {
    // Les captures des autres langues du projet (`-{lang}`) sont déjà décrites, elles aussi.
    let others: Vec<Game> = game.locales.keys().filter_map(|l| config::load_locale(ws, &game.id, l).ok()).collect();
    let removed = config::load_media(ws, &game.id).removed;
    let known: HashSet<&str> = game.images.values().chain(others.iter().flat_map(|g| g.images.values())).map(|d| d.file.as_str()).chain(removed.iter().map(String::as_str)).collect();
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
    // Fichiers ajoutés depuis l'app.
    let mut imported = Vec::new();
    walk(&config::imports_dir(ws, &game.id), 0, &mut imported);
    files.extend(imported.into_iter().filter_map(|abs| {
        let name = abs.file_name()?.to_string_lossy().into_owned();
        Some((abs, format!("{}{name}", config::IMPORTED)))
    }));
    files.sort();
    files.dedup();
    files
        .into_iter()
        .filter_map(|(abs, file)| {
            if known.contains(file.as_str()) {
                return None;
            }
            if video::is_video(&abs) {
                let (probe, poster) = video::pending(ws, &abs)?;
                let fits = probe.width.min(probe.height) >= MIN_SIDE && probe.duration <= video::MAX_SECONDS;
                return fits.then(|| Candidate { file, abs, width: probe.width, height: probe.height, clip: Some((probe, poster)) });
            }
            let (width, height) = image::image_dimensions(&abs).ok()?;
            (width.min(height) >= MIN_SIDE).then_some(Candidate { file, abs, width, height, clip: None })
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
    /// Clips : les passages proposés (voir clips::parse_moments).
    #[serde(default)]
    moments: serde_json::Value,
}

fn parse_zones(value: serde_json::Value) -> Vec<(String, Zone)> {
    let parse = |v: &serde_json::Value| serde_json::from_value::<Zone>(v.clone()).ok();
    match value {
        serde_json::Value::Object(map) => map.iter().filter_map(|(k, v)| Some((k.clone(), parse(v)?))).collect(),
        serde_json::Value::Array(items) => items
            .iter()
            .enumerate()
            .filter_map(|(i, v)| {
                let name = ["name", "id", "label"].iter().find_map(|k| v.get(*k).and_then(|n| n.as_str())).map(String::from).unwrap_or_else(|| {
                    if i == 0 {
                        "ensemble".into()
                    } else {
                        format!("zone-{}", i + 1)
                    }
                });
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

/// L'image du lot dont Claude parle : chemin exact, ou sans le `@` du début, ou même nom de fichier s'il est unique.
fn find_in<'a>(batch: &[&'a Candidate], file: &str) -> Option<&'a Candidate> {
    let bare = |f: &str| f.trim().trim_start_matches('@').to_string();
    let name = |f: &str| f.rsplit('/').next().unwrap_or(f).to_string();
    batch.iter().find(|c| bare(&c.file) == bare(file)).copied().or_else(|| {
        let same: Vec<&Candidate> = batch.iter().filter(|c| name(&c.file) == name(file)).copied().collect();
        (same.len() == 1).then(|| same[0])
    })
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

fn rules_of(game: &Game) -> String {
    let rules = game.rules.iter().map(|r| format!("- {r}")).collect::<Vec<_>>().join("\n");
    if rules.is_empty() {
        "- aucune".to_string()
    } else {
        rules
    }
}

fn prompt(game: &Game, batch: &[&Candidate], hints: &str) -> String {
    let files = batch.iter().map(|c| format!("- {} ({}×{}) → {}", c.file, c.width, c.height, c.abs.display())).collect::<Vec<_>>().join("\n");
    format!(
        "Tu prépares la médiathèque marketing du projet « {name} » (jeu, app, produit, service ou personne : \
config/games/{id}/game.json le décrit, et sa fiche product.md s'il en a une, si tu as un doute). Ouvre chacune des images ci-dessous avec l'outil Read \
(chemin absolu après la flèche), regarde-la vraiment, puis décris-la.

Règles de publication du projet :
{rules}

Images :
{files}{hints}

Pour chaque image, un objet JSON :
- `file` : le chemin exact donné avant les dimensions, recopié tel quel (avec le `@` initial s'il y en a un) ;
- `id` : identifiant court en minuscules et tirets, en français, unique (ex. « bureau-carte-galaxie », « atelier-mains-argile ») ;
- `kind` : `capture` (capture d'écran d'une interface : jeu, app, site, logiciel), `photo` (photographie réelle : personne, \
lieu, objet, produit, coulisses), `illustration` (dessin, art conceptuel, image générée), `maquette` (proposition de design, \
écran pas encore réel), `asset` (logo, icône, sprite, planche d'éléments) ou `marketing` (visuel déjà composé pour un post : \
affiche, carrousel, texte incrusté) ;
- `usable` : true si l'image peut apparaître telle quelle en plein écran dans une vidéo, d'après les règles ci-dessus. \
Sans règle contraire : capture et photo → true ; illustration → true si c'est un visuel fini sans texte incrusté ; \
maquette, asset et marketing → false. Une image floue, illisible ou trop chargée → false ;
- `description` : 1 à 3 phrases factuelles sur ce qu'on voit, en reprenant entre « » les textes lisibles ;
- `zones` : 1 à 3 cadrages nommés (`ensemble`, puis le nom de l'élément montré) pour une vidéo verticale 1080×1920, chacun \
`{{\"x\": …, \"y\": …, \"zoom\": …, \"fit\": \"cover\" ou \"contain\"}}` :
  · `contain` montre l'image entière au milieu de l'écran sur un fond flouté ; zoom 1 = image entière, 1,5 à 2,2 = gros plan \
autour de (x, y). Pour une image horizontale ou carrée dont tout compte (capture d'ordinateur, texte à lire).
  · `cover` remplit tout l'écran vertical en recadrant autour de (x, y) ; pour une image verticale, ou une photo horizontale \
dont le sujet tient dans une bande verticale (visage, objet).
  · x, y : centre de l'élément important, en fraction de l'image (0 = gauche/haut, 1 = droite/bas).
- `spoilers` : [] (sauf si une partie de l'image donne la réponse d'une énigme ou une info à cacher : rectangles \
{{x, y, w, h}} en fraction).

Réponds UNIQUEMENT par le tableau JSON des {n} objets, sans texte autour.",
        name = game.name,
        id = game.id,
        rules = rules_of(game),
        n = batch.len(),
    )
}

async fn ask(spend: Spend<'_>, studio: &Studio, prompt: &str, dirs: &[String], log: &mut Logger) -> Option<Vec<Scanned>> {
    let answer = match run_claude(spend, studio, prompt, "Read", dirs).await {
        Ok(a) => a,
        Err(e) => {
            log.error(format!("Médiathèque : {e:#}"));
            return None;
        }
    };
    json_array(&answer).map_err(|e| log.error(format!("Médiathèque : {e:#}"))).ok()
}

/// Range dans media.json un visuel ou un clip décrit par Claude.
fn record(media: &mut MediaFile, ids: &mut HashSet<String>, batch: &[&Candidate], item: Scanned, log: &mut Logger) -> bool {
    let Some(c) = find_in(batch, &item.file) else {
        log.error(format!("Médiathèque : fichier inattendu « {} »", item.file));
        return false;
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
    let shown = SHOWN.contains(&kind.as_str());
    let zones: BTreeMap<String, Zone> =
        parse_zones(item.zones).into_iter().take(3).map(|(name, z)| (slug(&name), clean_zone(z, landscape))).filter(|(name, _)| !name.is_empty()).collect();
    let usable = item.usable && shown && !zones.is_empty();
    let video = c.clip.as_ref().map(|(p, _)| VideoDef {
        duration: (p.duration * 10.0).round() / 10.0,
        audio: p.audio,
        moments: clips::parse_moments(item.moments, p.duration),
    });
    ids.insert(id.clone());
    library::adopt(media, &c.file, &id);
    let def = ImageDef {
        file: c.file.clone(),
        description: item.description.trim().to_string(),
        zones,
        spoilers: item.spoilers,
        kind: Some(kind),
        usable: Some(usable),
        video,
    };
    media.images.insert(id, def);
    true
}

/// Analyse jusqu'à `MAX_PER_SCAN` nouveaux visuels et clips (ceux de `only` s'il est donné).
/// Renvoie le nombre ajouté et le nombre restant.
pub async fn scan(ws: &Workspace, studio: &Studio, game_id: &str, only: Option<&[String]>, log: &mut Logger) -> Result<(usize, usize)> {
    let _one_at_a_time = scan_lock().lock().await;
    let game = config::load_game(ws, game_id)?;
    let all: Vec<Candidate> = candidates(ws, &game).into_iter().filter(|c| only.is_none_or(|files| files.contains(&c.file))).collect();
    if all.is_empty() {
        log.info(format!("{} : aucun nouveau visuel à analyser", game.name));
        return Ok((0, 0));
    }
    let remaining_after = all.len().saturating_sub(MAX_PER_SCAN);
    let todo: Vec<Candidate> = all.into_iter().take(MAX_PER_SCAN).collect();
    log.info(format!("{} : analyse de {} visuel(s) par Iris…", game.name, todo.len()));
    let mut media = config::load_media(ws, game_id);
    let mut ids: HashSet<String> = game.images.keys().cloned().collect();
    let mut added = 0;
    let (clip_list, stills): (Vec<&Candidate>, Vec<&Candidate>) = todo.iter().partition(|c| c.clip.is_some());
    for batch in stills.chunks(BATCH) {
        let mut dirs: Vec<String> = batch.iter().filter_map(|c| c.abs.parent().map(|d| format!("Read(/{}/**)", d.display()))).collect();
        dirs.sort();
        dirs.dedup();
        let hints = library::hints(&media, batch.iter().map(|c| c.file.as_str()));
        let spend = Spend::new(ws, "media").project(game_id).units(batch.len());
        let Some(scanned) = ask(spend, studio, &prompt(&game, batch, &hints), &dirs, log).await else {
            continue;
        };
        // Pendant que Claude regardait, l'utilisateur a pu ranger ou corriger des visuels : on repart du fichier.
        media = config::load_media(ws, game_id);
        for item in scanned {
            added += usize::from(record(&mut media, &mut ids, batch, item, log));
        }
        config::save_media(ws, game_id, &media)?;
        log.info(format!("{} : {added} visuel(s) décrits", game.name));
    }
    // Les clips : Claude regarde des images prises tout au long de chacun.
    for (n, batch) in clip_list.chunks(clips::BATCH).enumerate() {
        let dir = ws.tmp().join(format!("analyse-clips-{}-{n}", std::process::id()));
        let mut sampled = Vec::new();
        for (i, c) in batch.iter().enumerate() {
            let Some((probe, _)) = c.clip.as_ref() else { continue };
            match video::sample(ws, &c.abs, probe.duration, &dir.join(format!("clip-{}", i + 1))) {
                Ok(frames) => sampled.push(clips::Sampled { clip: c, probe, frames }),
                Err(e) => log.error(format!("Médiathèque : {} : {e:#}", c.file)),
            }
        }
        let answer = if sampled.is_empty() {
            None
        } else {
            let hints = library::hints(&media, sampled.iter().map(|s| s.clip.file.as_str()));
            let spend = Spend::new(ws, "media").project(game_id).units(sampled.len());
            ask(spend, studio, &clips::prompt(&game, &rules_of(&game), &sampled, &hints), &[format!("Read(/{}/**)", dir.display())], log).await
        };
        let _ = fs::remove_dir_all(&dir);
        let Some(scanned) = answer else {
            continue;
        };
        let shown: Vec<&Candidate> = sampled.iter().map(|s| s.clip).collect();
        media = config::load_media(ws, game_id);
        for item in scanned {
            added += usize::from(record(&mut media, &mut ids, &shown, item, log));
        }
        config::save_media(ws, game_id, &media)?;
        log.info(format!("{} : {added} visuel(s) décrits", game.name));
    }
    // Vignettes et fichiers prêts pour la vidéo.
    let game = config::load_game(ws, game_id)?;
    assets::sync_game(ws, &game).map_err(|e| anyhow!("Conversion des visuels : {e:#}"))?;
    let failures = assets::read_failures(ws, &game.unit());
    if !failures.is_empty() {
        log.warn(format!("{} : {} visuel(s) sans copie pour les vidéos : {}", game.name, failures.len(), assets::failures_line(&failures)));
    }
    Ok((added, remaining_after))
}

/// Un clip en une ligne pour Claude : durée, son et passages (`moment`).
pub fn clip_summary(v: &VideoDef) -> String {
    let secs = |x: f64| format!("{x:.1}").replace('.', ",");
    let moments = v.ordered().iter().map(|(name, m)| format!("`{name}` {}–{} s : {}", secs(m.start), secs(m.end), m.description)).collect::<Vec<_>>();
    format!(
        "clip vidéo de {} s{} — passages : {}",
        secs(v.duration),
        if v.audio { ", avec son" } else { ", sans son" },
        if moments.is_empty() { "aucun (choisir `start`)".to_string() } else { moments.join(" ; ") }
    )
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
    fn finds_the_file_claude_means() {
        let c = |file: &str| Candidate { file: file.into(), abs: PathBuf::from(file), width: 1000, height: 1000, clip: None };
        let owned = vec![c("@medias/photo.jpg"), c("captures/ecran.png"), c("@generated/a.png"), c("autres/a.png")];
        let batch: Vec<&Candidate> = owned.iter().collect();
        assert_eq!(find_in(&batch, "medias/photo.jpg").map(|c| c.file.as_str()), Some("@medias/photo.jpg"));
        assert_eq!(find_in(&batch, "ecran.png").map(|c| c.file.as_str()), Some("captures/ecran.png"));
        assert_eq!(find_in(&batch, "generated/a.png").map(|c| c.file.as_str()), Some("@generated/a.png"));
        assert!(find_in(&batch, "a.png").is_none());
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
