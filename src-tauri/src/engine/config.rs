use anyhow::{Context, Result};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use super::workspace::Workspace;

mod charter;
mod images;
mod paths;
pub use charter::{ToneRules, VisualStyle, LOGO_PLACES};
pub use images::{Card, ImageDef, LibraryFolder, MediaFile, MediaFolder, Moment, Rect, VideoDef, Zone};
pub use paths::{font_path, generated_dir, image_path, imports_dir, GENERATED, IMPORTED, PROJECT_FONT, STUDIO_FONT};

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
    /// Ce que Claude peut faire et sa réflexion, pour les conversations qui n'en ont pas choisi (Réglages › Claude).
    #[serde(default)]
    pub claude_mode: Option<crate::engine::chat::rights::Mode>,
    #[serde(default)]
    pub claude_effort: Option<String>,
    /// Skills (OpenClaudia, dans ~/.claude/skills) que Claude charge avant d'écrire des posts.
    #[serde(default)]
    pub generation_skills: Vec<String>,
    /// Compte du studio (jeux sans compte propre, coulisses) : ses connexions sont rangées sous ce nom.
    #[serde(default)]
    pub studio_profile: Option<String>,
    /// Piliers publiés sur le compte studio plutôt que sur celui du jeu.
    #[serde(default)]
    pub studio_pillars: Vec<String>,
    pub games: Vec<String>,
    /// Mode de publication par réseau (youtube, instagram) : "auto" ou "draft" (voir manual.rs).
    #[serde(default)]
    pub publish_modes: BTreeMap<String, String>,
    /// Heure de la notification des brouillons du jour (HH:MM).
    #[serde(default = "default_session_time")]
    pub draft_session_time: String,
}

fn default_session_time() -> String {
    "18:00".into()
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

/// Réseaux que l'app sert elle-même : par l'API du réseau quand son compte est relié, sinon à publier à la main.
pub const AUTO_PLATFORMS: &[&str] = &["tiktok", "instagram", "youtube", "x", "facebook", "linkedin", "threads", "bluesky"];
/// Réseaux où l'app prépare un brouillon que l'utilisateur valide.
pub const MANUAL_PLATFORMS: &[&str] = &["discord", "reddit"];
/// Ce que peut être un projet : un jeu, une app ou un logiciel, une marque perso, une activité, une page.
pub const KINDS: &[&str] = &["jeu", "logiciel", "perso", "activite", "page"];
/// Formats de posts : vidéo 9:16 montée par l'app, post texte, carrousel, photo.
pub const FORMATS: &[&str] = &["video", "text", "carousel", "photo", "story"];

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
    /// Fond sombre : voile derrière l'accroche, fond des images et de l'écran de fin.
    /// Absent : le violet nuit d'origine des vidéos.
    #[serde(default)]
    pub shade: Option<String>,
    /// Signature en bas des diapositives ; absente : le compte du projet sur le réseau.
    #[serde(default)]
    pub handle: Option<String>,
    /// Où va le logo (voir `LOGO_PLACES`) ; absent : dernière diapositive et écran de fin.
    #[serde(default)]
    pub logo_on: Option<Vec<String>>,
    #[serde(default)]
    pub style: Option<VisualStyle>,
    /// Taille des titres et des textes des visuels, en proportion (1 : celle des mises en page).
    #[serde(default)]
    pub title_scale: Option<f32>,
    #[serde(default)]
    pub text_scale: Option<f32>,
    /// Les fonds des visuels (photos, fonds composés, couleurs avec effet), et celui des diapositives par défaut.
    #[serde(default)]
    pub backgrounds: Vec<crate::engine::carousel::backdrop::Backdrop>,
    #[serde(default)]
    pub background: Option<String>,
    /// L'identité propre aux vidéos (couleurs, polices, tailles) ; absente : celle des carrousels, images et stories.
    #[serde(default)]
    pub video: Option<VideoBrand>,
}

/// Les couleurs, polices et tailles des vidéos quand elles ont leur propre identité.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VideoBrand {
    pub ink: String,
    pub accent: String,
    pub parchment: String,
    pub gold: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shade: Option<String>,
    pub font: String,
    pub title_font: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title_scale: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_scale: Option<f32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Assets {
    /// Dossier source des fichiers du jeu, relatif au dossier de travail.
    pub source: String,
    /// chemin publié (dans data/assets/<jeu>/) → chemin source
    #[serde(default)]
    pub fonts: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    pub name: String,
    pub language: String,
    pub active: bool,
    /// Compte du jeu (ses connexions sont rangées sous ce nom ; clé gardée telle quelle dans game.json) ; absent = compte studio.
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
    #[serde(default)]
    pub tone_rules: Option<ToneRules>,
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
    /// Ce qu'est le projet (voir `KINDS`) ; absent : un jeu.
    #[serde(default)]
    pub kind: Option<String>,
    /// Voix off des vidéos (une voix de l’app, dite par VoxCPM2), dans la langue de cette vue du projet.
    #[serde(default)]
    pub voice: Option<super::voice::VoiceDef>,
    /// Formats que le projet publie (voir `FORMATS`) ; vide : la vidéo seule.
    #[serde(default)]
    pub formats: Vec<String>,
    /// Qui publie : « auto » (l'app publie seule, par défaut), « me » (l'utilisateur valide, l'app publie)
    /// ou « hand » (l'utilisateur publie lui-même, en copiant-collant : l'app n'envoie rien).
    #[serde(default)]
    pub validation: Option<String>,
    /// Ce que le projet cherche à obtenir : téléchargements, abonnés, demandes…
    #[serde(default)]
    pub objective: Option<String>,
    /// Autres projets que Claude lit pour écrire celui-ci (bilans, nouveautés, chiffres).
    #[serde(default)]
    pub related: Vec<String>,
    /// Mode choisi pour ce projet, par réseau (« auto » ou « draft ») ; absent : celui des Réglages.
    #[serde(default)]
    pub publish_modes: BTreeMap<String, String>,
    /// Montage propre au projet (montage.rs) : config/games/<projet>/montages/<montage>.tsx ; absent : celui de l'app.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub montage: Option<String>,
    /// Piliers définis par la stratégie de contenu (strategy/content.json).
    #[serde(skip)]
    pub pillar_ids: Vec<String>,
    /// Autres langues du projet : ce qui change dans chacune (voir locale.rs).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub locales: BTreeMap<String, serde_json::Value>,
    /// Langue de cette vue du jeu quand ce n'est pas la langue principale.
    #[serde(skip)]
    pub locale: Option<String>,
    /// Langue principale du projet (celle de posts.json).
    #[serde(skip)]
    pub main_language: String,
    /// Rangement de la médiathèque (media.json) : ses dossiers et les fiches des visuels.
    #[serde(skip)]
    pub folders: Vec<LibraryFolder>,
    #[serde(skip)]
    pub cards: BTreeMap<String, Card>,
    /// Créneaux déjà pris par ses carrousels, images, stories et posts validés (moment.rs) : ses vidéos n'y vont pas.
    #[serde(skip)]
    pub held: Vec<chrono::DateTime<chrono::Utc>>,
}

impl Game {
    /// Le projet tel que ses vidéos le dessinent : avec l'identité propre aux vidéos, s'il en a une.
    pub fn for_video(&self) -> Game {
        let Some(v) = self.brand.video.clone() else {
            return self.clone();
        };
        let mut g = self.clone();
        let b = &mut g.brand;
        (b.ink, b.accent, b.parchment, b.gold, b.font, b.title_font) = (v.ink, v.accent, v.parchment, v.gold, v.font, v.title_font);
        b.shade = v.shade.or(b.shade.take());
        b.title_scale = v.title_scale.or(b.title_scale);
        b.text_scale = v.text_scale.or(b.text_scale);
        b.video = None;
        g
    }

    /// Ce qu'est le projet : « jeu » quand game.json ne le dit pas.
    pub fn kind(&self) -> &str {
        self.kind.as_deref().unwrap_or("jeu")
    }

    /// Le projet publie des vidéos montées par l'app (tous les projets d'avant les formats).
    pub fn makes_videos(&self) -> bool {
        self.formats.is_empty() || self.formats.iter().any(|f| f == "video")
    }

    /// Chaque post attend l'accord de l'utilisateur avant de partir (ou qu'il le publie lui-même).
    pub fn validated_by_hand(&self) -> bool {
        matches!(self.validation.as_deref(), Some("me" | "hand"))
    }

    /// L'utilisateur publie lui-même chaque post, en copiant-collant : l'app ne publie rien pour ce
    /// projet, même sur un réseau relié (les vidéos se préparent, comme sans compte connecté).
    pub fn publishes_by_hand(&self) -> bool {
        self.validation.as_deref() == Some("hand")
    }

    /// Identifiant de l'unité (jeu, langue) : `jeu` en langue principale, `jeu@lang` sinon.
    pub fn unit(&self) -> String {
        super::locale::unit_id(&self.id, self.locale.as_deref())
    }
}

pub fn time_ok(s: &str) -> Result<()> {
    super::time::parse_hhmm(s).map(|_| ())
}

/// Réseaux automatiques de ce projet (les siens, sinon ceux du studio).
pub fn auto_platforms(studio: &Studio, game: &Game) -> Vec<String> {
    game.platforms.clone().unwrap_or_else(|| studio.platforms.clone()).into_iter().filter(|p| AUTO_PLATFORMS.contains(&p.as_str())).collect()
}

pub fn has_platform(studio: &Studio, game: &Game, platform: &str) -> bool {
    game.platforms.as_ref().unwrap_or(&studio.platforms).iter().any(|p| p == platform)
}

/// Compte qui publie ce post (ses connexions sont rangées sous ce nom) : le compte studio pour les
/// piliers qui y partent (coulisses), sinon celui du jeu, sinon le compte studio, sinon l'identifiant du jeu.
pub fn account_for(studio: &Studio, game: &Game, post: &Post) -> String {
    if studio.studio_pillars.iter().any(|p| p == &post.pillar) {
        if let Some(p) = &studio.studio_profile {
            return p.clone();
        }
    }
    game.upload_post_profile.clone().or_else(|| studio.studio_profile.clone()).unwrap_or_else(|| game.id.clone())
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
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
    /// Clip vidéo : le passage joué (voir `VideoDef::moments`)…
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub moment: Option<String>,
    /// … ou le début du passage, en secondes (prime sur `moment`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<f64>,
    /// Clip vidéo : garde son son d'origine (coupé sinon).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sound: Option<bool>,
    /// Voix off : la phrase dite sur cette scène, quand ce n'est pas son texte (l'accroche sur la première).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub say: Option<String>,
    /// Clip vidéo : sa vitesse (1 : la sienne, 2 : deux fois plus vite, 0,5 : au ralenti). `seconds` reste la durée à l'écran.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
    /// Le cadrage fait à la main pour cette scène ; il prime sur `zone`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crop: Option<Zone>,
    /// Les blocs de texte de cette scène seulement, en plus de son texte, par-dessus le montage quel qu'il soit :
    /// des éléments libres comme ceux d'une diapositive (carousel/element.rs), posés en % de l'écran.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub blocks: Vec<super::carousel::element::Element>,
    /// Comment cette scène arrive après la précédente (templates::TRANSITIONS) ; absente : comme le veut le modèle.
    /// Sans effet sur la première scène.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transition: Option<String>,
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
    /// Modèle de montage (voir engine::templates) ; absent : le classique.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub template: Option<String>,
    /// Voix off (voir engine::voice) ; absent : selon le modèle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice: Option<bool>,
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
    /// Traductions par langue (transcréation), pour les autres langues du projet.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub translations: BTreeMap<String, super::locale::Translation>,
    /// Style vidéo (voir engine::video_style) ; absent : celui du projet, sinon le modèle.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<String>,
    /// Les retouches de la mise en page de cette vidéo (video_style::PostLayout).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub layout: Option<super::video_style::PostLayout>,
    /// La couverture du Reel (video_style::Cover) ; absente : celle du projet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover: Option<super::video_style::Cover>,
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

/// game.json en langue principale, complété par les visuels de media.json (game.json est prioritaire).
pub fn load_game(ws: &Workspace, id: &str) -> Result<Game> {
    load_unit(ws, id, None)
}

/// Le jeu vu dans une langue : la langue principale, ou `locales.<lang>` appliqué par-dessus.
pub fn load_locale(ws: &Workspace, id: &str, lang: &str) -> Result<Game> {
    load_unit(ws, id, Some(lang))
}

fn load_unit(ws: &Workspace, id: &str, lang: Option<&str>) -> Result<Game> {
    let path = ws.game_dir(id).join("game.json");
    let raw: serde_json::Value = read_json(&path)?;
    let main = raw["language"].as_str().unwrap_or("fr").to_string();
    let lang = lang.filter(|l| *l != main);
    let merged = super::locale::merge(&raw, lang).with_context(|| format!("{}", path.display()))?;
    let mut game: Game = serde_json::from_value(merged).with_context(|| match lang {
        Some(l) => format!("JSON invalide dans {} (langue {l})", path.display()),
        None => format!("JSON invalide dans {}", path.display()),
    })?;
    game.main_language = main;
    game.locale = lang.map(String::from);
    let own_slots = lang.is_some_and(|l| raw.pointer(&format!("/locales/{l}/slots")).is_some());
    let mut media = load_media(ws, id);
    for (image_id, def) in std::mem::take(&mut media.images) {
        game.images.entry(image_id).or_insert(def);
    }
    for image_id in &media.excluded {
        if let Some(def) = game.images.get_mut(image_id) {
            def.usable = Some(false);
        }
    }
    game.images.retain(|id, def| !media.removed.contains(id) && !media.removed.contains(&def.file));
    game.cards = media.apply_cards(&mut game.images);
    game.folders = media.folders;
    // La stratégie de contenu (méthode content-calendar) fixe les piliers et les créneaux vidéo,
    // sauf pour une langue qui a ses propres créneaux.
    if let Some(content) = super::strategy::content_of(&ws.game_dir(id)) {
        game.pillar_ids = content.pillars.iter().map(|p| p.id.clone()).collect();
        if !content.video_slots.is_empty() && !own_slots {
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

/// Ce que Claude lit pour savoir ce qu'est le projet : sa fiche (product.md) quand elle existe. Un projet n'en a
/// pas toujours (un profil perso créé avec l'assistant de projet) : il ne la cherche pas, il s'appuie sur
/// game.json et sur ce que l'utilisateur lui dit.
pub fn about(ws: &Workspace, id: &str) -> String {
    if ws.game_dir(id).join("product.md").is_file() {
        format!("config/games/{id}/product.md (la fiche du projet)")
    } else {
        format!(
            "config/games/{id}/game.json (ce projet n'a pas de fiche product.md, et c'est normal : ne la cherche pas et ne la signale pas \
comme un manque ; si une information te manque vraiment, demande-la, ou propose d'écrire la fiche ensemble)"
        )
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

// Secrets (.env) : voir secrets.rs.
pub use super::secrets::{discord_secret, env_part, save_secret, secret, site_secret};
