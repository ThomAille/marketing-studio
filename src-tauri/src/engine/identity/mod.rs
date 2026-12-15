//! Identité d'un projet : la charte de tout ce qu'il publie. Couleurs, polices, style des cartes de texte
//! et écran de fin (`brand`, `assets.fonts` et `endCard` de game.json), avec l'aperçu vidéo joué dans
//! l'app ; puis signature, logo, style des visuels et ton (charter.rs), et l'aperçu des autres formats (samples.rs).

pub mod charter;
mod fonts;
mod palette;
mod samples;
pub use charter::Charter;
pub use fonts::{add_font, FontChoice};
pub use palette::Palette;
pub use samples::Samples;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;

use super::assets::{self, AssetEntry, Manifest};
use super::atelier::Preview;
use super::config::{self, Game, ImageDef, Post, Zone};
use super::render;
use super::workspace::Workspace;

/// Le fond sombre des vidéos quand le projet n'en choisit pas : le violet nuit d'origine.
pub const DEFAULT_SHADE: &str = "#0c0620";
/// Image grise de l'aperçu, pour un projet qui n'a pas encore de visuel utilisable.
const PLACEHOLDER: &str = "_apercu-identite";

/// Ce que la page règle.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    pub gold: String,
    pub accent: String,
    pub ink: String,
    pub parchment: String,
    pub shade: Option<String>,
    /// "light" ou "dark".
    pub card_style: String,
    /// Police des textes et police du titre, comme `assets.fonts` les désigne (voir `config::font_path`).
    pub font: String,
    pub title_font: String,
    /// Logo et fond de l'écran de fin : des visuels de la médiathèque.
    pub icon: Option<String>,
    pub backdrop: Option<String>,
    /// L'identité propre aux vidéos ; absente : elles reprennent celle-ci.
    #[serde(default)]
    pub video: Option<VideoLook>,
}

/// Couleurs, polices (comme `assets.fonts` les désigne) et tailles des vidéos, quand elles ont les leurs.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VideoLook {
    pub gold: String,
    pub accent: String,
    pub ink: String,
    pub parchment: String,
    #[serde(default)]
    pub shade: Option<String>,
    pub font: String,
    pub title_font: String,
    #[serde(default)]
    pub title_scale: Option<f32>,
    #[serde(default)]
    pub text_scale: Option<f32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Identity {
    pub look: Look,
    pub default_shade: &'static str,
    /// Textes de l'écran de fin (langue principale ; chaque langue a les siens, dans Réglages du projet).
    pub end_title: String,
    pub end_lines: Vec<String>,
    pub fonts: Vec<FontChoice>,
    pub preview: Option<Preview>,
    pub preview_error: Option<String>,
    pub charter: Charter,
    /// La signature quand le projet n'en choisit pas.
    pub default_handle: String,
}

/// Après un enregistrement : ce qui a été retenu, et l'aperçu refait.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub look: Look,
    pub preview: Option<Preview>,
    pub preview_error: Option<String>,
}

fn look_of(game: &Game) -> Look {
    let source = |published: &str| game.assets.fonts.get(published).cloned().unwrap_or_else(|| published.to_string());
    Look {
        gold: game.brand.gold.clone(),
        accent: game.brand.accent.clone(),
        ink: game.brand.ink.clone(),
        parchment: game.brand.parchment.clone(),
        shade: game.brand.shade.clone(),
        card_style: game.brand.card_style.clone().unwrap_or_else(|| "light".into()),
        font: source(&game.brand.font),
        title_font: source(&game.brand.title_font),
        icon: game.end_card.icon.clone(),
        backdrop: game.end_card.backdrop.clone(),
        video: game.brand.video.as_ref().map(|v| VideoLook {
            gold: v.gold.clone(),
            accent: v.accent.clone(),
            ink: v.ink.clone(),
            parchment: v.parchment.clone(),
            shade: v.shade.clone(),
            font: source(&v.font),
            title_font: source(&v.title_font),
            title_scale: v.title_scale,
            text_scale: v.text_scale,
        }),
    }
}

fn split<T>(result: Result<T>) -> (Option<T>, Option<String>) {
    match result {
        Ok(v) => (Some(v), None),
        Err(e) => (None, Some(format!("{e:#}"))),
    }
}

pub fn load(ws: &Workspace, project: &str) -> Result<Identity> {
    let game = config::load_game(ws, project)?;
    let (preview, preview_error) = split(preview(ws, &game));
    Ok(Identity {
        look: look_of(&game),
        default_shade: DEFAULT_SHADE,
        end_title: game.end_card.title.clone(),
        end_lines: game.end_card.lines.clone(),
        fonts: fonts::choices(ws, &game),
        preview,
        preview_error,
        charter: charter::of(&game),
        default_handle: charter::default_handle(&game),
    })
}

/// L'aperçu des diapositives, posts et stories avec des réglages pas encore enregistrés.
pub fn samples(ws: &Workspace, project: &str, look: &Look, charter: &Charter, asset_base: &str) -> Result<Samples> {
    let game = config::load_game(ws, project)?;
    Ok(samples::build(ws, &game, look, charter, asset_base))
}

/// Les couleurs d'un visuel de la médiathèque, rangées par usage.
pub fn palette(ws: &Workspace, project: &str, image: &str) -> Result<Palette> {
    let game = config::load_game(ws, project)?;
    let path = crate::engine::carousel::render::image_file(ws, &game, image).with_context(|| format!("Visuel introuvable : {image}"))?;
    palette::from_file(&path)
}

/// « #ABC », « abc123 » → « #aabbcc », « #abc123 ».
fn color(label: &str, value: &str) -> Result<String> {
    let v = value.trim().to_ascii_lowercase();
    let hex = v.strip_prefix('#').unwrap_or(&v);
    let ok = hex.chars().all(|c| c.is_ascii_hexdigit());
    match (ok, hex.len()) {
        (true, 6) => Ok(format!("#{hex}")),
        (true, 3) => Ok(format!("#{}", hex.chars().flat_map(|c| [c, c]).collect::<String>())),
        _ => bail!("{label} : couleur invalide « {} » (format #rrggbb)", value.trim()),
    }
}

/// Le nom publié d'une police (data/assets/<projet>/fonts/…) : celui qu'elle a déjà, sinon son nom de fichier.
fn published(existing: &BTreeMap<String, String>, chosen: &BTreeMap<String, String>, source: &str) -> String {
    if let Some((key, _)) = chosen.iter().chain(existing).find(|(_, s)| s.as_str() == source) {
        return key.clone();
    }
    let file = source.rsplit('/').next().unwrap_or(source);
    let (stem, ext) = file.rsplit_once('.').unwrap_or((file, "ttf"));
    let mut key = format!("fonts/{file}");
    let mut n = 2;
    while existing.contains_key(&key) || chosen.contains_key(&key) {
        key = format!("fonts/{stem}-{n}.{ext}");
        n += 1;
    }
    key
}

/// Enregistre l'identité dans game.json (refusée si le projet ne se charge plus) et refait l'aperçu.
pub fn save(ws: &Workspace, project: &str, look: &Look) -> Result<Saved> {
    let game = config::load_game(ws, project)?;
    let gold = color("Couleur vive", &look.gold)?;
    let accent = color("Mise en avant", &look.accent)?;
    let ink = color("Encre", &look.ink)?;
    let parchment = color("Papier", &look.parchment)?;
    let shade = look.shade.as_deref().filter(|s| !s.trim().is_empty()).map(|s| color("Fond sombre", s)).transpose()?;
    if !["light", "dark"].contains(&look.card_style.as_str()) {
        bail!("Style des cartes inconnu : {}", look.card_style);
    }
    for (label, id) in [("Logo", &look.icon), ("Fond de l'écran de fin", &look.backdrop)] {
        if let Some(id) = id.as_deref() {
            match game.images.get(id) {
                None => bail!("{label} : le visuel « {id} » n'est pas dans la médiathèque"),
                Some(def) if def.video.is_some() => bail!("{label} : « {id} » est un clip vidéo ; choisis une image"),
                Some(_) => {}
            }
        }
    }
    let mut sources = vec![("Police des textes", &look.font), ("Police du titre", &look.title_font)];
    if let Some(v) = &look.video {
        sources.extend([("Police des textes des vidéos", &v.font), ("Police des titres des vidéos", &v.title_font)]);
    }
    for (label, source) in sources {
        let path = config::font_path(ws, &game, source);
        if !path.is_file() || !fonts::is_font(&path) {
            bail!("{label} : fichier introuvable ({})", path.display());
        }
    }
    // Les tailles propres aux vidéos restent écrites, même normales : absentes, elles reprendraient celles des diapositives.
    let scale = |v: Option<f32>| v.map(|x| (x.clamp(0.6, 1.6) * 100.0).round() / 100.0);
    let video = match &look.video {
        Some(v) => Some((
            color("Couleur vive des vidéos", &v.gold)?,
            color("Mise en avant des vidéos", &v.accent)?,
            color("Encre des vidéos", &v.ink)?,
            color("Papier des vidéos", &v.parchment)?,
            v.shade.as_deref().filter(|s| !s.trim().is_empty()).map(|s| color("Fond sombre des vidéos", s)).transpose()?,
        )),
        None => None,
    };

    let path = ws.game_dir(project).join("game.json");
    let before = fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()))?;
    let mut g: Value = serde_json::from_str(&before)?;
    let existing: BTreeMap<String, String> = serde_json::from_value(g["assets"]["fonts"].clone()).unwrap_or_default();
    let mut chosen = BTreeMap::new();
    let font = published(&existing, &chosen, &look.font);
    chosen.insert(font.clone(), look.font.clone());
    let title_font = published(&existing, &chosen, &look.title_font);
    chosen.insert(title_font.clone(), look.title_font.clone());
    let video_fonts = look.video.as_ref().map(|v| {
        let font = published(&existing, &chosen, &v.font);
        chosen.insert(font.clone(), v.font.clone());
        let title = published(&existing, &chosen, &v.title_font);
        chosen.insert(title.clone(), v.title_font.clone());
        (font, title)
    });

    let brand = &mut g["brand"];
    brand["gold"] = json!(gold);
    brand["accent"] = json!(accent);
    brand["ink"] = json!(ink);
    brand["parchment"] = json!(parchment);
    brand["cardStyle"] = json!(look.card_style);
    brand["font"] = json!(font);
    brand["titleFont"] = json!(title_font);
    match &shade {
        Some(s) => brand["shade"] = json!(s),
        None => {
            if let Some(o) = brand.as_object_mut() {
                o.remove("shade");
            }
        }
    }
    match (video, video_fonts, &look.video) {
        (Some((gold, accent, ink, parchment, shade)), Some((font, title_font)), Some(v)) => {
            brand["video"] = json!(config::VideoBrand { ink, accent, parchment, gold, shade, font, title_font, title_scale: scale(v.title_scale), text_scale: scale(v.text_scale) });
        }
        _ => {
            if let Some(o) = brand.as_object_mut() {
                o.remove("video");
            }
        }
    }
    // Seules les polices choisies restent : sync_game ne copie qu'elles. Un nom publié qui change
    // de fichier perd sa copie, sinon sync_game la croirait à jour.
    for (key, source) in &chosen {
        if existing.get(key) != Some(source) {
            forget_copies(ws, project, key);
        }
    }
    g["assets"]["fonts"] = json!(chosen);
    g["endCard"]["icon"] = json!(look.icon);
    g["endCard"]["backdrop"] = json!(look.backdrop);

    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&g)? + "\n")?;
    fs::rename(&tmp, &path)?;
    let game = match config::load_game(ws, project) {
        Ok(game) => game,
        Err(e) => {
            fs::write(&path, before)?;
            bail!("Identité refusée : {e:#}");
        }
    };
    let (preview, preview_error) = split(preview(ws, &game));
    Ok(Saved { look: look_of(&game), preview, preview_error })
}

/// Supprime la copie publiée d'une police dans data/assets/<projet>/ et data/assets/<projet>@<langue>/.
fn forget_copies(ws: &Workspace, project: &str, key: &str) {
    for entry in fs::read_dir(ws.assets()).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name == project || name.starts_with(&format!("{project}@")) {
            let _ = fs::remove_file(entry.path().join(key));
        }
    }
}

/// Une image grise unie, pour montrer l'identité d'un projet sans visuel.
fn placeholder(ws: &Workspace, game: &mut Game, manifest: &mut Manifest) -> Result<()> {
    let rel = format!("{}/img/{PLACEHOLDER}.jpg", game.unit());
    let dest = ws.assets().join(&rel);
    if !dest.is_file() {
        if let Some(dir) = dest.parent() {
            fs::create_dir_all(dir)?;
        }
        image::RgbImage::from_fn(1080, 1920, |_, y| {
            let v = (78.0 - 50.0 * y as f32 / 1919.0) as u8;
            image::Rgb([v, v, v.saturating_add(10)])
        })
        .save(&dest)?;
    }
    manifest.insert(PLACEHOLDER.into(), AssetEntry { path: rel, width: 1080, height: 1920, poster: None, duration: None });
    let zones = BTreeMap::from([("ensemble".to_string(), Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None })]);
    game.images.insert(
        PLACEHOLDER.into(),
        ImageDef { file: String::new(), description: String::new(), zones, spoilers: vec![], kind: None, usable: None, video: None },
    );
    Ok(())
}

/// Les images du projet les plus utilisées par ses vidéos (au plus `n`), pour une vidéo d'exemple.
pub fn sample_images(ws: &Workspace, game: &Game, manifest: &Manifest, n: usize) -> Vec<String> {
    let posts = config::load_posts(ws, &game.id).unwrap_or_default();
    let mut usable: Vec<(String, usize)> = game
        .images
        .iter()
        .filter(|(id, def)| def.is_usable() && def.video.is_none() && manifest.contains_key(*id))
        .map(|(id, _)| (id.clone(), posts.iter().filter(|p| p.scenes.iter().any(|s| &s.image == id)).count()))
        .collect();
    usable.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    usable.into_iter().take(n).map(|(id, _)| id).collect()
}

/// Une courte vidéo d'exemple avec les visuels du projet : accroche, carte en haut, carte en bas, écran de fin.
fn preview(ws: &Workspace, game: &Game) -> Result<Preview> {
    let mut manifest = assets::sync_game(ws, game).unwrap_or_else(|_| assets::read_manifest(ws, &game.unit()));
    let mut game = game.clone();
    let mut images = sample_images(ws, &game, &manifest, 3);
    if images.is_empty() {
        placeholder(ws, &mut game, &mut manifest)?;
        images.push(PLACEHOLDER.into());
    }
    let pick = |i: usize| images[i % images.len()].clone();
    let post: Post = serde_json::from_value(json!({
        "id": "apercu-identite",
        "pillar": "apercu",
        "hook": "Ton accroche, avec *un mot* en couleur",
        "scenes": [
            { "image": pick(0), "seconds": 2.4 },
            { "image": pick(1), "text": "Une carte de texte, *l'essentiel* en couleur", "position": "top", "seconds": 2.6 },
            { "image": pick(2), "text": "Elle peut aussi se placer *en bas*", "position": "bottom", "seconds": 2.6 },
        ],
        "caption": "",
        "hashtags": [],
        "youtubeTitle": "",
    }))?;
    Preview::of(ws, render::build_job(ws, &game, &post, &manifest)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colors_are_normalised() {
        assert_eq!(color("x", "#ABC").unwrap(), "#aabbcc");
        assert_eq!(color("x", " 3fb6a8 ").unwrap(), "#3fb6a8");
        assert!(color("x", "#12345").is_err());
        assert!(color("x", "rouge").is_err());
    }

    #[test]
    fn font_names_stay_unique() {
        let existing = BTreeMap::from([("fonts/Fredoka-Bold.ttf".to_string(), "@studio/fonts/Fredoka-Bold.ttf".to_string())]);
        let none = BTreeMap::new();
        assert_eq!(published(&existing, &none, "@studio/fonts/Fredoka-Bold.ttf"), "fonts/Fredoka-Bold.ttf");
        assert_eq!(published(&existing, &none, "art/fonts/Fredoka-Bold.ttf"), "fonts/Fredoka-Bold-2.ttf");
        assert_eq!(published(&existing, &none, "@fonts/Titre.otf"), "fonts/Titre.otf");
    }

    #[test]
    fn videos_can_have_their_own_identity() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-identite-video-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        // Les polices fournies avec l'app.
        fs::create_dir_all(tmp.join("config/defaults/fonts")).unwrap();
        for f in fs::read_dir(real.config().join("defaults/fonts")).unwrap().flatten() {
            fs::copy(f.path(), tmp.join("config/defaults/fonts").join(f.file_name())).unwrap();
        }
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::editor::blank_form();
        form.name = "Livres".into();
        form.kind = "perso".into();
        form.formats = vec!["video".into(), "carousel".into()];
        let project = super::super::editor::save(&ws, &form).unwrap();
        let mut look = look_of(&config::load_game(&ws, &project).unwrap());
        assert!(look.video.is_none());
        look.video = Some(VideoLook {
            gold: "#FC3".into(),
            accent: "#d9434b".into(),
            ink: look.ink.clone(),
            parchment: "#fff4d6".into(),
            shade: Some("#0d0a18".into()),
            font: look.font.clone(),
            title_font: look.title_font.clone(),
            title_scale: Some(1.25),
            text_scale: Some(1.0),
        });
        // L'enregistrement refait l'aperçu vidéo, qui peut manquer ici : seule l'identité compte.
        let _ = save(&ws, &project, &look);
        let game = config::load_game(&ws, &project).unwrap();
        let v = game.brand.video.clone().expect("identité des vidéos enregistrée");
        assert_eq!((v.gold.as_str(), v.title_scale, v.text_scale), ("#ffcc33", Some(1.25), Some(1.0)));
        let shown = game.for_video();
        assert_eq!((shown.brand.gold.as_str(), shown.brand.accent.as_str(), shown.brand.title_scale), ("#ffcc33", "#d9434b", Some(1.25)));
        assert_ne!(game.brand.gold, "#ffcc33", "les carrousels gardent la leur");
        assert_eq!(look_of(&game).video.unwrap().font, look.font);
        // Revenir à la même identité que les carrousels.
        look.video = None;
        let _ = save(&ws, &project, &look);
        assert!(config::load_game(&ws, &project).unwrap().brand.video.is_none());
        let _ = fs::remove_dir_all(&tmp);
    }
}
