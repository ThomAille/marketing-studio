//! Ce qu'un projet emporte en ligne : son document (game.json), sa fiche, sa stratégie, ses mises en page et ses modèles,
//! sa médiathèque (visuels décrits et fichiers en attente de description), ses polices et ses contenus. Ce qui reste sur
//! ce Mac est dit dans `stays`. Même lecture que scripts/import-workspace.ts d'Iris by Nakiros, qui l'a précédée.

use anyhow::{bail, Context, Result};
use image::{DynamicImage, GenericImageView};
use serde::Serialize;
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use super::films::{self, DeskFilm};
use crate::engine::assets;
use crate::engine::config::{self, LibraryFolder, Rect, VideoDef, Zone};
use crate::engine::editor::slug;
use crate::engine::media::{self, video};
use crate::engine::workspace::Workspace;

/// Ce que la version en ligne accepte (apps/api/src/upload.ts) ; les photos plus grandes sont réduites ici.
pub const LONG_SIDE: u32 = 2400;
pub const MAX_IMAGE: u64 = 15 * 1024 * 1024;
pub const MAX_CLIP: u64 = 95 * 1024 * 1024;
const THUMB_SIDE: u32 = 480;

/// Un visuel de la médiathèque, prêt à être préparé puis envoyé.
#[derive(Debug, Clone)]
pub struct Medium {
    /// Son identifiant dans le projet (celui que citent les maquettes).
    pub key: String,
    /// Son nom de fichier, comme game.json le garde.
    pub file: String,
    /// Le fichier à envoyer : la copie convertie de data/assets s'il y en a une, sinon l'original.
    pub source: PathBuf,
    pub poster: Option<PathBuf>,
    pub clip: bool,
    pub size: Option<(u32, u32)>,
    pub description: String,
    pub zones: BTreeMap<String, Zone>,
    /// Les parties qui donnent une réponse, floutées dans ses vidéos.
    pub hidden: Vec<Rect>,
    pub kind: Option<String>,
    pub usable: bool,
    pub video: Option<VideoDef>,
    pub folder: Option<String>,
    pub tags: Vec<String>,
    /// La description a été corrigée à la main.
    pub edited: bool,
}

/// Un brouillon tel que l'app l'écrit (drafts/<id>.md et sa maquette <id>.slides.json).
#[derive(Debug, Clone, Serialize)]
pub struct DeskDraft {
    pub id: String,
    pub header: BTreeMap<String, String>,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub design: Option<Value>,
}

/// Un projet lu sur le disque, sans rien envoyer.
#[derive(Debug, Clone)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub color: String,
    pub doc: Value,
    pub product: Option<String>,
    pub strategy: Map<String, Value>,
    pub layouts: Option<Value>,
    pub models: Option<Value>,
    pub folders: Vec<LibraryFolder>,
    pub media: Vec<Medium>,
    /// (nom publié, comme assets.fonts le donne ; fichier).
    pub fonts: Vec<(String, PathBuf)>,
    pub contents: Vec<DeskDraft>,
    /// Les vidéos du calendrier et de l'atelier, avec leur date.
    pub films: Vec<DeskFilm>,
    /// Ce qui reste sur ce Mac, en phrases courtes.
    pub stays: Vec<String>,
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

/// « 1 vidéo », « 3 vidéos ».
pub fn count(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n > 1 { many } else { one })
}

/// `---\nclé: valeur\n---\n\ncorps`, comme drafts.rs l'écrit (les valeurs telles quelles, le corps sans ses blancs).
fn parse_draft(text: &str) -> (BTreeMap<String, String>, String) {
    let text = text.replace("\r\n", "\n");
    let Some(rest) = text.strip_prefix("---\n") else {
        return (BTreeMap::new(), text.trim().to_string());
    };
    let Some(end) = rest.find("\n---") else {
        return (BTreeMap::new(), text.trim().to_string());
    };
    let header = rest[..end].lines().filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_string(), v.trim().to_string())).filter(|(k, _)| !k.is_empty()).collect();
    let body = rest[end + 4..].strip_prefix('\n').unwrap_or(&rest[end + 4..]);
    (header, body.trim().to_string())
}

/// Les canaux de brouillon qui ne sont pas des posts pour un réseau (drafts.rs › CHANNELS).
const NOT_POSTS: &[&str] = &["reddit", "discord", "article"];

/// Les contenus du projet ; à côté, combien de réponses aux commentaires et de brouillons hors réseaux restent ici.
fn contents(dir: &Path) -> (Vec<DeskDraft>, usize, usize) {
    let mut out = Vec::new();
    let (mut replies, mut others) = (0, 0);
    let Ok(entries) = fs::read_dir(dir) else {
        return (out, 0, 0);
    };
    let mut files: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    files.sort();
    for path in files {
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else { continue };
        let Some(id) = name.strip_suffix(".md").filter(|_| !name.starts_with('.')) else { continue };
        let Ok(text) = fs::read_to_string(&path) else { continue };
        let (mut header, body) = parse_draft(&text);
        // Un vieux post parti sans date notée : le jour de son fichier, plutôt que celui de la copie.
        if header.get("status").is_some_and(|s| s == "done") && !header.contains_key("published") && !header.contains_key("slot") {
            if let Some(t) = path.metadata().ok().and_then(|m| m.modified().ok()) {
                header.insert("published".into(), chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339_opts(chrono::SecondsFormat::Secs, true));
            }
        }
        let channel = header.get("channel").map(String::as_str).unwrap_or("");
        // Les modèles ouverts dans l'éditeur sont des brouillons de travail, pas des contenus.
        if header.contains_key("model") {
            continue;
        }
        if channel == "comment" {
            replies += 1;
            continue;
        }
        if NOT_POSTS.contains(&channel) {
            others += 1;
            continue;
        }
        let design = read_json(&dir.join(format!("{id}.slides.json")));
        out.push(DeskDraft { id: id.to_string(), header, body, design });
    }
    (out, replies, others)
}

/// Une clé libre pour un fichier en attente de description : son nom, sans extension.
fn free_key(file: &str, taken: &mut HashSet<String>) -> String {
    let stem = Path::new(file).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let base = Some(slug(&stem)).filter(|s| !s.is_empty()).unwrap_or_else(|| "visuel".into());
    let mut key = base.clone();
    let mut n = 2;
    while taken.contains(&key) {
        key = format!("{base}-{n}");
        n += 1;
    }
    taken.insert(key.clone());
    key
}

/// Lit le projet `id` : rien n'est envoyé, rien n'est modifié.
pub fn read(ws: &Workspace, id: &str) -> Result<Project> {
    let dir = ws.game_dir(id);
    let doc = read_json(&dir.join("game.json")).with_context(|| format!("Projet introuvable : {id}"))?;
    let game = config::load_game(ws, id)?;
    let manifest = assets::read_manifest(ws, &game.unit());
    let mut stays = Vec::new();

    let mut media = Vec::new();
    let mut missing = 0;
    let mut taken: HashSet<String> = game.images.keys().cloned().collect();
    for (key, def) in &game.images {
        let entry = manifest.get(key);
        let converted = entry.map(|m| ws.assets().join(&m.path)).filter(|p| p.is_file());
        let source = converted.unwrap_or_else(|| config::image_path(ws, &game, &def.file));
        if !source.is_file() {
            missing += 1;
            continue;
        }
        let card = game.cards.get(key);
        media.push(Medium {
            key: key.clone(),
            file: def.file.clone(),
            clip: def.video.is_some() || video::is_video(&source),
            poster: entry.and_then(|m| m.poster.as_ref()).map(|p| ws.assets().join(p)).filter(|p| p.is_file()),
            size: entry.filter(|m| m.width > 0 && m.height > 0).map(|m| (m.width, m.height)),
            source,
            description: def.description.clone(),
            zones: def.zones.clone(),
            hidden: def.spoilers.clone(),
            kind: def.kind.clone(),
            usable: def.usable != Some(false),
            video: def.video.clone(),
            folder: card.and_then(|c| c.folder.clone()),
            tags: card.map(|c| c.tags.clone()).unwrap_or_default(),
            edited: card.is_some_and(|c| c.description.is_some()),
        });
    }
    // Les fichiers ajoutés que Claude n'a pas encore décrits : ils sont dans la médiathèque, ils partent aussi.
    for c in media::candidates(ws, &game) {
        let card = game.cards.get(&c.file);
        media.push(Medium {
            key: free_key(&c.file, &mut taken),
            clip: c.clip.is_some(),
            poster: c.clip.as_ref().map(|(_, poster)| poster.clone()).filter(|p| p.is_file()),
            size: Some((c.width, c.height)),
            source: c.abs,
            file: c.file,
            description: card.and_then(|c| c.description.clone()).unwrap_or_default(),
            zones: BTreeMap::new(),
            hidden: Vec::new(),
            kind: None,
            usable: true,
            video: None,
            folder: card.and_then(|c| c.folder.clone()),
            tags: card.map(|c| c.tags.clone()).unwrap_or_default(),
            edited: card.is_some_and(|c| c.description.is_some()),
        });
    }
    if missing > 0 {
        stays.push(format!("{} dont le fichier n’est plus sur ce Mac", count(missing, "visuel", "visuels")));
    }

    let mut fonts = Vec::new();
    for (published, src) in &game.assets.fonts {
        if src.starts_with(config::STUDIO_FONT) {
            continue;
        }
        let file = config::font_path(ws, &game, src);
        if file.is_file() {
            fonts.push((published.clone(), file));
        } else {
            stays.push(format!("la police {published}, introuvable sur ce Mac"));
        }
    }

    let strategy: Map<String, Value> = fs::read_dir(dir.join("strategy"))
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|e| {
                    let path = e.path();
                    let name = path.file_name()?.to_str()?.strip_suffix(".json")?.to_string();
                    Some((name, read_json(&path)?))
                })
                .collect()
        })
        .unwrap_or_default();

    let (contents, replies, others) = contents(&dir.join("drafts"));
    let videos = films::read(ws, &game, chrono::Utc::now()).unwrap_or_else(|e| films::Films { stays: vec![format!("les vidéos, illisibles : {e:#}")], ..Default::default() });
    stays.extend(videos.stays);
    if others > 0 {
        stays.push(format!("{} Reddit, Discord ou d’article", count(others, "brouillon", "brouillons")));
    }
    if replies > 0 {
        stays.push(count(replies, "réponse aux commentaires", "réponses aux commentaires"));
    }

    Ok(Project {
        id: id.to_string(),
        name: game.name.clone(),
        color: doc["color"].as_str().unwrap_or("#888888").to_string(),
        product: fs::read_to_string(dir.join("product.md")).ok(),
        strategy,
        layouts: read_json(&dir.join("layouts.json")),
        models: read_json(&dir.join("models.json")),
        folders: game.folders.clone(),
        media,
        fonts,
        contents,
        films: videos.list,
        stays,
        doc,
    })
}

// --- préparer un visuel ------------------------------------------------------------------------------------

/// Un fichier prêt à partir : réduit s'il le fallait, avec sa vignette et sa couleur moyenne.
#[derive(Debug)]
pub struct Prepared {
    pub file: PathBuf,
    pub mime: &'static str,
    pub thumb: Option<PathBuf>,
    pub size: Option<(u32, u32)>,
    pub average: Option<String>,
}

pub fn mime_of(path: &Path) -> Option<&'static str> {
    Some(match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => return None,
    })
}

/// Sur fond blanc : un JPEG n'a pas de transparence.
fn flat(img: &DynamicImage) -> image::RgbImage {
    let rgba = img.to_rgba8();
    image::RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let p = rgba.get_pixel(x, y).0;
        let a = p[3] as u32;
        image::Rgb([0, 1, 2].map(|i| ((p[i] as u32 * a + 255 * (255 - a)) / 255) as u8))
    })
}

fn jpeg(img: &DynamicImage, side: u32, quality: u8, dest: &Path) -> Result<()> {
    let small = if img.width().max(img.height()) > side { img.resize(side, side, image::imageops::FilterType::CatmullRom) } else { img.clone() };
    let mut out = std::io::BufWriter::new(fs::File::create(dest)?);
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality).encode_image(&flat(&small))?;
    Ok(())
}

fn average(img: &DynamicImage) -> String {
    let px = flat(&img.thumbnail(48, 48));
    let n = (px.width() * px.height()).max(1) as f64;
    let sum = px.pixels().fold([0f64; 3], |s, p| [s[0] + p[0] as f64, s[1] + p[1] as f64, s[2] + p[2] as f64]);
    format!("#{:02x}{:02x}{:02x}", (sum[0] / n).round() as u8, (sum[1] / n).round() as u8, (sum[2] / n).round() as u8)
}

/// Prépare `m` dans `tmp` : `n` rend ses fichiers uniques. Une erreur dit pourquoi il ne part pas.
pub fn prepare(m: &Medium, tmp: &Path, n: usize) -> Result<Prepared> {
    let bytes = fs::metadata(&m.source)?.len();
    let Some(mime) = mime_of(&m.source).filter(|t| !t.starts_with("font/")) else {
        bail!("format que la version en ligne ne lit pas ({})", m.source.extension().and_then(|e| e.to_str()).unwrap_or("?"));
    };
    if mime.starts_with("video/") {
        if bytes > MAX_CLIP {
            bail!("clip trop lourd pour l’envoi ({} Mo, 95 au plus)", bytes / 1024 / 1024);
        }
        let thumb = match m.poster.as_ref().and_then(|p| image::open(p).ok()) {
            Some(poster) => {
                let dest = tmp.join(format!("{n}-affiche.jpg"));
                jpeg(&poster, THUMB_SIDE, 82, &dest)?;
                Some(dest)
            }
            None => None,
        };
        return Ok(Prepared { file: m.source.clone(), mime, thumb, size: m.size, average: None });
    }
    let img = match image::open(&m.source) {
        Ok(img) => img,
        // WebP, GIF : l'app ne les décode pas ; ils partent tels quels s'ils ne sont pas trop lourds.
        Err(_) if bytes <= MAX_IMAGE => return Ok(Prepared { file: m.source.clone(), mime, thumb: None, size: m.size, average: None }),
        Err(e) => bail!("image illisible ({e})"),
    };
    let (w, h) = img.dimensions();
    let (file, mime, img) = if w.max(h) > LONG_SIDE || bytes > MAX_IMAGE {
        let dest = tmp.join(format!("{n}-photo.jpg"));
        jpeg(&img, LONG_SIDE, 86, &dest)?;
        let reduced = image::open(&dest)?;
        (dest, "image/jpeg", reduced)
    } else {
        (m.source.clone(), mime, img)
    };
    let thumb = tmp.join(format!("{n}-vignette.jpg"));
    jpeg(&img, THUMB_SIDE, 82, &thumb)?;
    Ok(Prepared { file, mime, thumb: Some(thumb), size: Some(img.dimensions()), average: Some(average(&img)) })
}

/// Le projet tel que `import_project` le reçoit, une fois ses fichiers envoyés (`paths` : leurs chemins en ligne,
/// dans l'ordre de `media` ; None pour ceux qui ne sont pas partis).
pub fn payload(p: &Project, paths: &[Option<String>], fonts: &[(String, String)], replace: bool) -> Value {
    let media: Vec<Value> = p
        .media
        .iter()
        .zip(paths)
        .filter_map(|(m, path)| {
            Some(serde_json::json!({
                "ref": m.key,
                "file": m.file,
                "path": path.as_ref()?,
                "description": m.description,
                "zones": m.zones,
                "hidden": m.hidden,
                "kind": m.kind,
                "usable": m.usable,
                "video": m.video,
                "folder": m.folder,
                "tags": m.tags,
                "edited": m.edited,
            }))
        })
        .collect();
    serde_json::json!({
        "slug": p.id,
        "doc": p.doc,
        "product": p.product,
        "strategy": p.strategy,
        "layouts": p.layouts,
        "models": p.models,
        "folders": p.folders.iter().map(|f| serde_json::json!({ "id": f.id, "name": f.name, "note": f.note, "cover": f.cover })).collect::<Vec<_>>(),
        "media": media,
        "fonts": fonts.iter().map(|(name, path)| serde_json::json!({ "name": name, "path": path })).collect::<Vec<_>>(),
        "replace": replace,
    })
}

#[cfg(test)]
#[path = "bundle_tests.rs"]
mod tests;
