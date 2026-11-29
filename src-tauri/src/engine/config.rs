use anyhow::{Context, Result};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use super::workspace::Workspace;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Studio {
    pub studio: String,
    pub timezone: String,
    pub platforms: Vec<String>,
    pub schedule_ahead_days: i64,
    pub min_bank_days: i64,
    pub generate_batch: usize,
    pub daily_run_time: String,
    #[serde(default)]
    pub claude_model: Option<String>,
    /// Skills (OpenClaudia, dans ~/.claude/skills) que Claude charge avant d'écrire des posts.
    #[serde(default)]
    pub generation_skills: Vec<String>,
    /// Profil Upload-Post du compte studio (jeux sans compte propre, coulisses).
    #[serde(default)]
    pub studio_profile: Option<String>,
    /// Piliers publiés sur le compte studio plutôt que sur celui du jeu.
    #[serde(default)]
    pub studio_pillars: Vec<String>,
    pub games: Vec<String>,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct Slot {
    /// 1 = lundi … 7 = dimanche
    pub days: Vec<u32>,
    /// "HH:MM", heure locale du studio
    pub time: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Stores {
    pub ios: Option<String>,
    pub android: Option<String>,
    /// Lien pour jouer hors stores (jeu web, beta).
    #[serde(default)]
    pub site: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CtaLines {
    pub instagram: String,
    pub links: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EndCard {
    pub title: String,
    pub lines: Vec<String>,
    /// Images de la médiathèque ; sans elles, l'écran de fin est un dégradé aux couleurs du projet.
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub backdrop: Option<String>,
}

/// Lien d'un projet : store, site, Discord, blog…
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Site {
    pub id: String,
    pub label: String,
    pub url: String,
    /// store-ios, store-android, jeu, site, blog, discord, steam, presse, autre
    pub kind: String,
    /// Identifiant WordPress pour publier des articles (le mot de passe d'application est dans .env).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user: Option<String>,
}

/// Compte d'un projet sur un réseau : identifiant (@nom) ou adresse du profil.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct Social {
    pub platform: String,
    pub profile: String,
}

/// Adresse du profil à partir d'un identifiant ou d'une URL.
pub fn social_url(s: &Social) -> Option<String> {
    let p = s.profile.trim();
    if p.is_empty() {
        return None;
    }
    if p.starts_with("http://") || p.starts_with("https://") {
        return Some(p.to_string());
    }
    let h = p.trim_start_matches('@');
    Some(match s.platform.as_str() {
        "tiktok" => format!("https://www.tiktok.com/@{h}"),
        "instagram" => format!("https://www.instagram.com/{h}"),
        "youtube" => format!("https://www.youtube.com/@{h}"),
        "x" => format!("https://x.com/{h}"),
        "reddit" => format!("https://www.reddit.com/user/{h}"),
        "facebook" => format!("https://www.facebook.com/{h}"),
        "linkedin" => format!("https://www.linkedin.com/company/{h}"),
        "threads" => format!("https://www.threads.net/@{h}"),
        "bluesky" => format!("https://bsky.app/profile/{h}"),
        _ => return None,
    })
}

/// Réseaux publiés automatiquement (en direct pour YouTube et TikTok s'ils sont connectés, sinon via Upload-Post).
pub const AUTO_PLATFORMS: &[&str] = &["tiktok", "instagram", "youtube", "x", "facebook", "linkedin", "threads", "bluesky"];
/// Réseaux où l'app prépare un brouillon que l'utilisateur valide.
pub const MANUAL_PLATFORMS: &[&str] = &["discord", "reddit"];

#[derive(Debug, Clone, Deserialize)]
pub struct Hashtags {
    pub core: Vec<String>,
    #[serde(default)]
    pub pool: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Brand {
    pub ink: String,
    pub accent: String,
    pub parchment: String,
    pub gold: String,
    pub font: String,
    pub title_font: String,
    /// "light" (carte claire, par défaut) ou "dark" (carte sombre, texte clair).
    #[serde(default)]
    pub card_style: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Assets {
    /// Dossier source des fichiers du jeu, relatif au dossier de travail.
    pub source: String,
    /// chemin publié (dans data/assets/<jeu>/) → chemin source
    #[serde(default)]
    pub fonts: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Zone {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
    /// "cover" (plein cadre, par défaut) ou "contain" (image entière sur fond flouté, pour le 16:9).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fit: Option<String>,
}

/// Rectangle en coordonnées relatives de l'image (0–1).
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ImageDef {
    pub file: String,
    pub description: String,
    #[serde(default)]
    pub zones: BTreeMap<String, Zone>,
    /// Parties qui donnent une réponse : floutées sauf si la scène demande `reveal`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub spoilers: Vec<Rect>,
    /// capture, maquette, illustration, asset, marketing (classement de la médiathèque).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
    /// false : ne doit pas apparaître dans une vidéo.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usable: Option<bool>,
}

impl ImageDef {
    pub fn is_usable(&self) -> bool {
        self.usable != Some(false) && !self.zones.is_empty()
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct MediaFolder {
    /// Relatif à assets.source.
    pub path: String,
}

/// config/games/<jeu>/media.json : visuels décrits par Claude et exclusions.
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct MediaFile {
    #[serde(default)]
    pub images: BTreeMap<String, ImageDef>,
    #[serde(default)]
    pub excluded: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    pub name: String,
    pub language: String,
    pub active: bool,
    /// Profil Upload-Post du jeu ; absent = compte studio.
    #[serde(default)]
    pub upload_post_profile: Option<String>,
    /// « sorti », « beta », « en développement »…
    #[serde(default)]
    pub status: Option<String>,
    /// Couleur du projet dans l'app.
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub facebook_page_id: Option<String>,
    pub slots: Vec<Slot>,
    pub pitch: String,
    #[serde(default)]
    pub features: Vec<String>,
    pub audience: String,
    pub tone: String,
    /// Ancien format des liens, converti en `sites` au chargement.
    #[serde(default)]
    pub stores: Option<Stores>,
    #[serde(default)]
    pub sites: Vec<Site>,
    /// Réseaux de ce projet ; absent = ceux du studio.
    #[serde(default)]
    pub platforms: Option<Vec<String>>,
    /// Communautés Reddit visées par les brouillons (sans « r/ »).
    #[serde(default)]
    pub subreddits: Vec<String>,
    /// Comptes du projet sur chaque réseau (identifiant ou URL).
    #[serde(default)]
    pub socials: Vec<Social>,
    pub cta_lines: CtaLines,
    pub end_card: EndCard,
    pub hashtags: Hashtags,
    pub brand: Brand,
    pub assets: Assets,
    pub images: BTreeMap<String, ImageDef>,
    /// Dossiers (relatifs à assets.source) que l'assistant peut lire : fiche store, docs.
    #[serde(default)]
    pub chat_context: Vec<String>,
    /// Dossiers de visuels à faire analyser par Claude (médiathèque).
    #[serde(default)]
    pub media: Vec<MediaFolder>,
    /// Répartition des types de posts propre au jeu (remplace celle par défaut).
    #[serde(default)]
    pub pillar_guide: Option<String>,
    /// Règles de publication propres au jeu.
    #[serde(default)]
    pub rules: Vec<String>,
    /// Piliers définis par la stratégie de contenu (strategy/content.json).
    #[serde(skip)]
    pub pillar_ids: Vec<String>,
}

pub fn time_ok(s: &str) -> Result<()> {
    super::time::parse_hhmm(s).map(|_| ())
}

/// Réseaux automatiques de ce projet (les siens, sinon ceux du studio).
pub fn auto_platforms(studio: &Studio, game: &Game) -> Vec<String> {
    game.platforms
        .clone()
        .unwrap_or_else(|| studio.platforms.clone())
        .into_iter()
        .filter(|p| AUTO_PLATFORMS.contains(&p.as_str()))
        .collect()
}

pub fn has_platform(studio: &Studio, game: &Game, platform: &str) -> bool {
    game.platforms.as_ref().unwrap_or(&studio.platforms).iter().any(|p| p == platform)
}

/// Compte où publier ce post : celui du jeu, ou le compte studio (jeu sans compte, coulisses).
pub fn profile_for(studio: &Studio, game: &Game, post: &Post) -> Option<String> {
    if studio.studio_pillars.iter().any(|p| p == &post.pillar) {
        if let Some(p) = &studio.studio_profile {
            return Some(p.clone());
        }
    }
    game.upload_post_profile.clone().or_else(|| studio.studio_profile.clone())
}

/// Compte qui publie ce post, pour les connexions directes (YouTube, TikTok) : le même que chez
/// Upload-Post, sinon l'identifiant du jeu.
pub fn account_for(studio: &Studio, game: &Game, post: &Post) -> String {
    profile_for(studio, game, post).unwrap_or_else(|| game.id.clone())
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Scene {
    pub image: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub zone: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seconds: Option<f64>,
    /// Montre les `spoilers` de l'image (pour une solution).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reveal: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Post {
    pub id: String,
    pub pillar: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub days: Option<Vec<u32>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub after: Option<String>,
    pub hook: String,
    pub scenes: Vec<Scene>,
    pub caption: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub question: Option<String>,
    #[serde(default)]
    pub hashtags: Vec<String>,
    pub youtube_title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    let text = fs::read_to_string(path).with_context(|| format!("Lecture de {}", path.display()))?;
    serde_json::from_str(&text).with_context(|| format!("JSON invalide dans {}", path.display()))
}

pub fn load_studio(ws: &Workspace) -> Result<Studio> {
    read_json(&ws.config().join("studio.json"))
}

pub fn load_media(ws: &Workspace, id: &str) -> MediaFile {
    let path = ws.game_dir(id).join("media.json");
    if !path.exists() {
        return MediaFile::default();
    }
    read_json(&path).unwrap_or_default()
}

pub fn save_media(ws: &Workspace, id: &str, media: &MediaFile) -> Result<()> {
    let path = ws.game_dir(id).join("media.json");
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(media)? + "\n")?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

/// game.json, complété par les visuels de media.json (game.json est prioritaire).
pub fn load_game(ws: &Workspace, id: &str) -> Result<Game> {
    let mut game: Game = read_json(&ws.game_dir(id).join("game.json"))?;
    let media = load_media(ws, id);
    for (image_id, def) in media.images {
        game.images.entry(image_id).or_insert(def);
    }
    for image_id in &media.excluded {
        if let Some(def) = game.images.get_mut(image_id) {
            def.usable = Some(false);
        }
    }
    // La stratégie de contenu (méthode content-calendar) fixe les piliers et les créneaux vidéo.
    if let Some(content) = super::strategy::content_of(&ws.game_dir(id)) {
        game.pillar_ids = content.pillars.iter().map(|p| p.id.clone()).collect();
        if !content.video_slots.is_empty() {
            game.slots = content.video_slots;
        }
    }
    if game.sites.is_empty() {
        if let Some(stores) = game.stores.take() {
            let mut add = |id: &str, label: &str, kind: &str, url: Option<String>| {
                if let Some(url) = url {
                    game.sites.push(Site { id: id.into(), label: label.into(), url, kind: kind.into(), user: None });
                }
            };
            add("app-store", "App Store", "store-ios", stores.ios);
            add("google-play", "Google Play", "store-android", stores.android);
            add("jouer", "Jouer", "jeu", stores.site);
        }
    }
    Ok(game)
}

/// Préfixe des images générées (Codex) : rangées dans config/games/<jeu>/generated/.
pub const GENERATED: &str = "@generated/";

/// Dossier des images générées d'un projet.
pub fn generated_dir(ws: &Workspace, id: &str) -> std::path::PathBuf {
    ws.game_dir(id).join("generated")
}

/// Fichier d'une image du jeu : relatif au dossier du jeu, ou `@generated/…` pour une image générée.
pub fn image_path(ws: &Workspace, game: &Game, file: &str) -> std::path::PathBuf {
    match file.strip_prefix(GENERATED) {
        Some(name) => generated_dir(ws, &game.id).join(name),
        None => ws.root.join(&game.assets.source).join(file),
    }
}

/// Fiche produit du projet (config/games/<jeu>/product.md).
pub fn product_md(ws: &Workspace, id: &str) -> Option<String> {
    fs::read_to_string(ws.game_dir(id).join("product.md")).ok()
}

pub fn load_posts(ws: &Workspace, id: &str) -> Result<Vec<Post>> {
    let path = ws.game_dir(id).join("posts.json");
    if !path.exists() {
        return Ok(Vec::new());
    }
    read_json(&path)
}

pub fn save_posts(ws: &Workspace, id: &str, posts: &[Post]) -> Result<()> {
    let path = ws.game_dir(id).join("posts.json");
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(posts)? + "\n")?;
    fs::rename(&tmp, &path)?;
    Ok(())
}

const API_KEY_VAR: &str = "UPLOAD_POST_API_KEY";

fn read_env_file(ws: &Workspace) -> Vec<(String, String)> {
    let Ok(text) = fs::read_to_string(ws.env_file()) else {
        return Vec::new();
    };
    text.lines()
        .filter_map(|line| {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                return None;
            }
            let (k, v) = line.split_once('=')?;
            Some((k.trim().to_string(), v.trim().trim_matches('"').to_string()))
        })
        .collect()
}

/// Secret : variable d'environnement, sinon fichier .env du dossier de travail (jamais dans config/).
pub fn secret(ws: &Workspace, name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .or_else(|| read_env_file(ws).into_iter().find(|(k, _)| k == name).map(|(_, v)| v))
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Enregistre (ou efface, si vide) un secret dans .env, lisible par l'utilisateur seul.
pub fn save_secret(ws: &Workspace, name: &str, value: &str) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let mut entries: Vec<(String, String)> = read_env_file(ws).into_iter().filter(|(k, _)| k != name).collect();
    if !value.trim().is_empty() {
        entries.push((name.to_string(), value.trim().to_string()));
    }
    let body: String = entries.iter().map(|(k, v)| format!("{k}={v}\n")).collect();
    let path = ws.env_file();
    fs::write(&path, body)?;
    fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
    Ok(())
}

pub fn env_part(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_uppercase() } else { '_' }).collect()
}

pub fn discord_secret(game_id: &str) -> String {
    format!("DISCORD_WEBHOOK_{}", env_part(game_id))
}

pub fn site_secret(game_id: &str, site_id: &str) -> String {
    format!("SITE_{}_{}_PASSWORD", env_part(game_id), env_part(site_id))
}

/// Clé API Upload-Post.
pub fn api_key(ws: &Workspace) -> Option<String> {
    secret(ws, API_KEY_VAR)
}

pub fn save_api_key(ws: &Workspace, key: &str) -> Result<()> {
    save_secret(ws, API_KEY_VAR, key)
}
