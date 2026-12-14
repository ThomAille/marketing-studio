//! Édition des projets et des réglages du studio depuis l'app.
//! game.json et studio.json sont modifiés champ par champ : ce que le formulaire ne connaît pas est conservé.

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

use super::config::{self, Site, Social, AUTO_PLATFORMS, FORMATS, KINDS, MANUAL_PLATFORMS};
use super::workspace::Workspace;

mod studio;
pub use studio::{load_studio_form, save_studio_form, StudioForm};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectForm {
    /// Vide pour un nouveau projet : déduit du nom.
    pub id: String,
    pub is_new: bool,
    pub name: String,
    pub status: Option<String>,
    pub color: String,
    pub language: String,
    pub active: bool,
    /// Dossier du code (dépôt), absolu ; vide pour un projet sans code (marque perso, activité…).
    pub source: String,
    pub own_account: bool,
    pub profile: Option<String>,
    pub platforms: Vec<String>,
    pub days: Vec<u32>,
    pub time: String,
    pub sites: Vec<Site>,
    pub media_folders: Vec<String>,
    pub chat_context: Vec<String>,
    pub pitch: String,
    pub audience: String,
    pub tone: String,
    pub features: Vec<String>,
    pub rules: Vec<String>,
    pub hashtags: Vec<String>,
    pub cta_instagram: String,
    pub cta_links: String,
    pub end_title: String,
    pub end_lines: Vec<String>,
    pub subreddits: Vec<String>,
    pub socials: Vec<Social>,
    /// Lecture seule : présence des secrets.
    #[serde(default)]
    pub discord_webhook_set: bool,
    #[serde(default)]
    pub site_passwords_set: Vec<String>,
    /// Réponses automatiques aux commentaires simples.
    #[serde(default)]
    pub auto_replies: bool,
    /// Iris trie les commentaires (coûte des tokens ; les réponses automatiques le demandent).
    #[serde(default)]
    pub comment_triage: bool,
    /// Ce qu'est le projet (`config::KINDS`).
    #[serde(default = "default_kind")]
    pub kind: String,
    /// Formats publiés (`config::FORMATS`).
    #[serde(default = "default_formats")]
    pub formats: Vec<String>,
    /// « auto » : l'app publie seule ; « me » : chaque post attend ton accord.
    #[serde(default = "default_validation")]
    pub validation: String,
    #[serde(default)]
    pub objective: String,
    /// Autres projets que Claude lit pour écrire celui-ci.
    #[serde(default)]
    pub related: Vec<String>,
}

fn default_kind() -> String {
    "jeu".into()
}

fn default_formats() -> Vec<String> {
    vec!["video".into()]
}

fn default_validation() -> String {
    "auto".into()
}

pub fn slug(s: &str) -> String {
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
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').chars().take(40).collect()
}

fn read_value(path: &Path) -> Result<Value> {
    let text = fs::read_to_string(path).with_context(|| format!("Lecture de {}", path.display()))?;
    serde_json::from_str(&text).with_context(|| format!("JSON invalide : {}", path.display()))
}

fn write_value(path: &Path, value: &Value) -> Result<()> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(value)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

fn str_list(v: &Value) -> Vec<String> {
    v.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect()
}

/// Chemin stocké dans game.json → chemin absolu.
fn absolute(ws: &Workspace, p: &str) -> PathBuf {
    let path = ws.root.join(p);
    path.canonicalize().unwrap_or(path)
}

/// Dossier choisi → chemin relatif au dossier du jeu quand il est dedans.
fn relative_to(base: &Path, p: &str) -> String {
    let path = Path::new(p);
    let path = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    match path.strip_prefix(base) {
        Ok(rel) if !rel.as_os_str().is_empty() => rel.to_string_lossy().into_owned(),
        _ => path.to_string_lossy().into_owned(),
    }
}

pub fn blank_form() -> ProjectForm {
    ProjectForm {
        id: String::new(),
        is_new: true,
        name: String::new(),
        status: Some("dev".into()),
        color: "#3fb6a8".into(),
        language: "fr".into(),
        active: true,
        source: String::new(),
        own_account: false,
        profile: None,
        platforms: Vec::new(),
        days: vec![2, 5],
        time: "18:30".into(),
        sites: Vec::new(),
        media_folders: Vec::new(),
        chat_context: Vec::new(),
        pitch: String::new(),
        audience: String::new(),
        tone: "Tutoiement, phrases courtes et concrètes. Jamais de fausse promesse ni de chiffre inventé.".into(),
        features: Vec::new(),
        rules: Vec::new(),
        hashtags: Vec::new(),
        cta_instagram: String::new(),
        cta_links: String::new(),
        end_title: String::new(),
        end_lines: Vec::new(),
        subreddits: Vec::new(),
        socials: Vec::new(),
        discord_webhook_set: false,
        site_passwords_set: Vec::new(),
        auto_replies: false,
        comment_triage: false,
        kind: default_kind(),
        formats: default_formats(),
        validation: default_validation(),
        objective: String::new(),
        related: Vec::new(),
    }
}

pub fn load_form(ws: &Workspace, id: &str) -> Result<ProjectForm> {
    let studio = config::load_studio(ws)?;
    let game = config::load_game(ws, id)?;
    let raw = read_value(&ws.game_dir(id).join("game.json"))?;
    let source = if game.assets.source.trim().is_empty() { String::new() } else { absolute(ws, &game.assets.source).to_string_lossy().into_owned() };
    let slot = game.slots.first();
    Ok(ProjectForm {
        id: game.id.clone(),
        is_new: false,
        name: game.name.clone(),
        status: game.status.clone(),
        color: game.color.clone().unwrap_or_else(|| game.brand.gold.clone()),
        language: game.language.clone(),
        active: game.active,
        source,
        own_account: game.upload_post_profile.is_some(),
        profile: game.upload_post_profile.clone(),
        platforms: game.platforms.clone().unwrap_or_else(|| studio.platforms.clone()),
        days: slot.map(|s| s.days.clone()).unwrap_or_default(),
        time: slot.map(|s| s.time.clone()).unwrap_or_else(|| "18:30".into()),
        sites: game.sites.clone(),
        media_folders: game.media.iter().map(|m| m.path.clone()).collect(),
        chat_context: game.chat_context.clone(),
        pitch: game.pitch.clone(),
        audience: game.audience.clone(),
        tone: game.tone.clone(),
        features: game.features.clone(),
        rules: game.rules.clone(),
        hashtags: game.hashtags.core.iter().chain(&game.hashtags.pool).cloned().collect(),
        cta_instagram: game.cta_lines.instagram.clone(),
        cta_links: game.cta_lines.links.clone(),
        end_title: game.end_card.title.clone(),
        end_lines: game.end_card.lines.clone(),
        subreddits: str_list(&raw["subreddits"]),
        socials: game.socials.clone(),
        discord_webhook_set: config::secret(ws, &config::discord_secret(id)).is_some(),
        site_passwords_set: game.sites.iter().filter(|s| config::secret(ws, &config::site_secret(id, &s.id)).is_some()).map(|s| s.id.clone()).collect(),
        auto_replies: game.auto_replies,
        comment_triage: game.comment_triage,
        kind: game.kind().to_string(),
        formats: if game.formats.is_empty() { default_formats() } else { game.formats.clone() },
        validation: game.validation.clone().unwrap_or_else(default_validation),
        objective: game.objective.clone().unwrap_or_default(),
        related: game.related.clone(),
    })
}

/// Phrases d'appel par défaut d'une langue : (Instagram, avant les liens).
/// (Claude les réécrit en ajoutant une langue ; sans traduction connue, l'anglais.)
pub fn cta_defaults(lang: &str) -> (&'static str, &'static str) {
    match lang.split('-').next().unwrap_or(lang) {
        "fr" => ("Lien en bio", "Joue maintenant"),
        "es" => ("Enlace en la bio", "Juega ahora"),
        "de" => ("Link in der Bio", "Jetzt spielen"),
        "it" => ("Link in bio", "Gioca ora"),
        "pt" => ("Link na bio", "Joga agora"),
        "nl" => ("Link in bio", "Speel nu"),
        _ => ("Link in bio", "Play now"),
    }
}

fn template(form: &ProjectForm, id: &str) -> Value {
    let (bio, play) = cta_defaults(&form.language);
    json!({
        "id": id,
        "name": form.name,
        "language": form.language,
        "active": true,
        "slots": [],
        "pitch": "",
        "audience": "",
        "tone": "",
        "ctaLines": {
            "instagram": bio,
            "links": play,
        },
        "endCard": { "title": form.name, "lines": [] },
        "hashtags": { "core": [format!("#{}", slug(&form.name).replace('-', ""))], "pool": [] },
        "brand": {
            "ink": "#1d1b24",
            "accent": form.color,
            "parchment": "#f6f3ec",
            "gold": form.color,
            "font": "fonts/Fredoka-Bold.ttf",
            "titleFont": "fonts/Fredoka-Bold.ttf"
        },
        "assets": { "source": "", "fonts": { "fonts/Fredoka-Bold.ttf": "@studio/fonts/Fredoka-Bold.ttf" } },
        "images": {}
    })
}

fn check(form: &ProjectForm) -> Result<()> {
    if form.name.trim().is_empty() {
        bail!("Donne un nom au projet");
    }
    if !super::locale::valid_code(&form.language) {
        bail!("Langue principale : un code de langue (fr, en, de, pt-BR…)");
    }
    let hex = form.color.strip_prefix('#').unwrap_or("");
    if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        bail!("Couleur au format #rrggbb");
    }
    config::time_ok(&form.time)?;
    if form.days.iter().any(|d| !(1..=7).contains(d)) {
        bail!("Jours de publication invalides");
    }
    for p in &form.platforms {
        if !AUTO_PLATFORMS.contains(&p.as_str()) && !MANUAL_PLATFORMS.contains(&p.as_str()) {
            bail!("Réseau inconnu : {p}");
        }
    }
    if form.own_account {
        let profile = form.profile.as_deref().unwrap_or("").trim();
        if profile.is_empty() || !profile.chars().all(|c| c.is_ascii_alphanumeric() || "_@-".contains(c)) {
            bail!("Nom du compte Upload-Post : lettres, chiffres, _ @ - seulement");
        }
    }
    for s in &form.sites {
        if !(s.url.starts_with("https://") || s.url.starts_with("http://")) {
            bail!("Lien invalide pour « {} » : il doit commencer par https://", s.label);
        }
    }
    if !form.source.trim().is_empty() && !Path::new(&form.source).is_dir() {
        bail!("Dossier introuvable : {}", form.source);
    }
    if !KINDS.contains(&form.kind.as_str()) {
        bail!("Type de projet inconnu : {}", form.kind);
    }
    if form.formats.is_empty() {
        bail!("Choisis au moins un format de post");
    }
    if let Some(f) = form.formats.iter().find(|f| !FORMATS.contains(&f.as_str())) {
        bail!("Format inconnu : {f}");
    }
    if !["auto", "me", "hand"].contains(&form.validation.as_str()) {
        bail!("Publication : « auto », « me » ou « hand »");
    }
    Ok(())
}

/// Enregistre le formulaire ; renvoie l'id du projet.
pub fn save(ws: &Workspace, form: &ProjectForm) -> Result<String> {
    check(form)?;
    let mut studio = read_value(&ws.config().join("studio.json"))?;
    let id = if form.is_new { slug(&form.name) } else { form.id.clone() };
    if id.is_empty() {
        bail!("Ce nom ne donne pas d'identifiant utilisable");
    }
    let dir = ws.game_dir(&id);
    let path = dir.join("game.json");
    let mut g = if form.is_new {
        if dir.exists() {
            bail!("Un projet « {id} » existe déjà");
        }
        template(form, &id)
    } else {
        read_value(&path)?
    };
    // Sans dossier de code, les dossiers choisis sont gardés en absolu (relatifs au dossier de travail sinon).
    let has_source = !form.source.trim().is_empty();
    let source = if has_source {
        Path::new(&form.source).canonicalize().unwrap_or_else(|_| PathBuf::from(&form.source))
    } else {
        ws.root.canonicalize().unwrap_or_else(|_| ws.root.clone())
    };
    let clean = |v: &[String]| v.iter().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect::<Vec<_>>();
    let mut sites = Vec::new();
    for s in &form.sites {
        let mut site = s.clone();
        site.label = site.label.trim().to_string();
        site.url = site.url.trim().to_string();
        if site.id.trim().is_empty() {
            site.id = slug(&site.label);
        }
        if sites.iter().any(|x: &Site| x.id == site.id) {
            site.id = format!("{}-{}", site.id, sites.len() + 1);
        }
        sites.push(site);
    }
    let tags =
        clean(&form.hashtags).into_iter().map(|t| if t.starts_with('#') { t } else { format!("#{t}") }).map(|t| t.replace(['-', ' '], "")).collect::<Vec<_>>();
    let (core, pool) = tags.split_at(tags.len().min(3));

    // Ce qui change d'une langue à l'autre se règle dans la page Langues (languages.rs) :
    // ici, seulement à la création du projet.
    if form.is_new {
        g["name"] = json!(form.name.trim());
        g["language"] = json!(form.language);
        g["active"] = json!(form.active);
        g["uploadPostProfile"] = if form.own_account { json!(form.profile.as_deref().map(str::trim)) } else { Value::Null };
        g["platforms"] = json!(form.platforms);
        g["slots"] = json!([{ "days": form.days, "time": form.time.trim() }]);
        g["sites"] = json!(sites);
        g["rules"] = json!(clean(&form.rules));
        // Ensuite, le ton se règle dans la page Identité (charter.rs) : le formulaire ne le montre pas.
        g["tone"] = json!(form.tone.trim());
        g["hashtags"]["core"] = json!(core);
        g["hashtags"]["pool"] = json!(pool);
        g["ctaLines"]["instagram"] = json!(form.cta_instagram.trim());
        g["ctaLines"]["links"] = json!(form.cta_links.trim());
        g["endCard"]["title"] = json!(if form.end_title.trim().is_empty() { form.name.trim() } else { form.end_title.trim() });
        g["endCard"]["lines"] = json!(clean(&form.end_lines));
        g["socials"] = json!(form
            .socials
            .iter()
            .filter(|s| !s.profile.trim().is_empty())
            .map(|s| Social { platform: s.platform.clone(), profile: s.profile.trim().to_string() })
            .collect::<Vec<_>>());
    } else {
        // Réseaux : les automatiques viennent de la page Langues, Discord et Reddit d'ici.
        let mut platforms: Vec<Value> =
            g["platforms"].as_array().into_iter().flatten().filter(|p| p.as_str().is_some_and(|p| AUTO_PLATFORMS.contains(&p))).cloned().collect();
        platforms.extend(form.platforms.iter().filter(|p| MANUAL_PLATFORMS.contains(&p.as_str())).map(|p| json!(p)));
        g["platforms"] = json!(platforms);
        g["autoReplies"] = json!(form.auto_replies);
        // Pas de réponse automatique sans tri : la cocher allume le tri.
        g["commentTriage"] = json!(form.comment_triage || form.auto_replies);
    }
    g["status"] = json!(form.status);
    g["color"] = json!(form.color);
    g.as_object_mut().map(|o| o.remove("stores"));
    g["assets"]["source"] = json!(if has_source { relative_to(&ws.root, &source.to_string_lossy()) } else { String::new() });
    g["media"] = json!(clean(&form.media_folders).iter().map(|p| json!({ "path": relative_to(&source, p) })).collect::<Vec<_>>());
    g["chatContext"] = json!(clean(&form.chat_context).iter().map(|p| relative_to(&source, p)).collect::<Vec<_>>());
    g["pitch"] = json!(form.pitch.trim());
    g["audience"] = json!(form.audience.trim());
    g["features"] = json!(clean(&form.features));
    g["subreddits"] = json!(clean(&form.subreddits).into_iter().map(|s| s.trim_start_matches("r/").to_string()).collect::<Vec<_>>());
    g["kind"] = json!(form.kind);
    g["formats"] = json!(form.formats);
    g["validation"] = json!(form.validation);
    g["objective"] = if form.objective.trim().is_empty() { Value::Null } else { json!(form.objective.trim()) };
    let known = str_list(&studio["games"]);
    g["related"] = json!(form.related.iter().filter(|r| **r != id && known.contains(r)).collect::<Vec<_>>());

    fs::create_dir_all(&dir)?;
    let before = fs::read_to_string(&path).ok();
    write_value(&path, &g)?;
    if let Err(e) = config::load_game(ws, &id) {
        match before {
            Some(text) => fs::write(&path, text)?,
            None => {
                let _ = fs::remove_dir_all(&dir);
            }
        }
        bail!("Configuration refusée : {e:#}");
    }
    if form.is_new {
        fs::write(dir.join("posts.json"), "[]\n")?;
        let games = studio["games"].as_array_mut().ok_or_else(|| anyhow!("studio.json sans liste games"))?;
        games.push(json!(id));
        write_value(&ws.config().join("studio.json"), &studio)?;
    }
    Ok(id)
}

/// Supprime le projet de l'app : son dossier part dans data/trash/ (récupérable).
pub fn delete(ws: &Workspace, id: &str) -> Result<()> {
    let mut studio = read_value(&ws.config().join("studio.json"))?;
    if let Some(games) = studio["games"].as_array_mut() {
        games.retain(|g| g.as_str() != Some(id));
    }
    let dir = ws.game_dir(id);
    if dir.exists() {
        let trash = ws.data().join("trash");
        fs::create_dir_all(&trash)?;
        fs::rename(&dir, trash.join(format!("{id}-{}", chrono::Utc::now().format("%Y%m%d-%H%M%S"))))?;
    }
    write_value(&ws.config().join("studio.json"), &studio)
}

pub fn save_product(ws: &Workspace, id: &str, markdown: &str) -> Result<()> {
    fs::write(ws.game_dir(id).join("product.md"), markdown.trim_end().to_string() + "\n")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn copy_dir(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for e in fs::read_dir(from).unwrap().flatten() {
            let p = e.path();
            if p.is_dir() {
                copy_dir(&p, &to.join(e.file_name()));
            } else {
                fs::copy(&p, to.join(e.file_name())).unwrap();
            }
        }
    }

    #[test]
    fn any_language_code_is_accepted_with_its_calls() {
        let dir = std::env::temp_dir().join(format!("tm-editor-es-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let mut form = blank_form();
        form.name = "Mi juego".into();
        form.source = dir.to_string_lossy().into_owned();
        form.language = "es".into();
        check(&form).unwrap();
        let g = template(&form, "mi-juego");
        assert_eq!(g["ctaLines"]["instagram"], "Enlace en la bio");
        assert_eq!(g["ctaLines"]["links"], "Juega ahora");
        form.language = "de".into();
        check(&form).unwrap();
        form.language = "de_DE".into();
        assert!(check(&form).is_err(), "code de langue mal formé");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Ouvrir puis enregistrer le formulaire d'un vrai projet ne perd ni ne change rien d'important.
    #[test]
    fn form_round_trip_keeps_the_project() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-editor-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        copy_dir(&real.config(), &tmp.join("config"));
        let ws = Workspace::at(&tmp).unwrap();
        // Les projets de l'utilisateur ne sont pas dans le dépôt : sur un clone, rien à vérifier.
        let ids: Vec<String> = config::load_studio(&real).unwrap().games.into_iter().filter(|id| real.game_dir(id).join("game.json").exists()).collect();
        for id in &ids {
            // La copie est ailleurs : les chemins relatifs vers les jeux deviennent absolus.
            let path = ws.game_dir(id).join("game.json");
            let mut raw = read_value(&path).unwrap();
            let src = real.root.join(raw["assets"]["source"].as_str().unwrap()).canonicalize().unwrap();
            raw["assets"]["source"] = json!(src.to_string_lossy());
            write_value(&path, &raw).unwrap();
        }
        for id in &ids {
            let before = config::load_game(&ws, id).unwrap();
            let form = load_form(&ws, id).unwrap();
            save(&ws, &form).unwrap();
            let after = config::load_game(&ws, id).unwrap();
            assert_eq!(before.name, after.name);
            assert_eq!(before.images.len(), after.images.len(), "{id} : images");
            assert_eq!(before.rules, after.rules);
            assert_eq!(before.sites, after.sites);
            assert_eq!(before.brand.font, after.brand.font);
            assert_eq!(before.end_card.icon, after.end_card.icon);
            assert_eq!(before.slots.len(), after.slots.len());
            assert_eq!(before.hashtags.core, after.hashtags.core);
            assert!(ws.root.join(&after.assets.source).is_dir(), "{id} : dossier du jeu");
            assert_eq!(before.kind(), after.kind(), "{id} : type");
            assert_eq!(before.makes_videos(), after.makes_videos(), "{id} : vidéos");
            assert_eq!(before.validated_by_hand(), after.validated_by_hand(), "{id} : validation");
        }
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn a_project_without_code_or_video() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-editor-perso-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = blank_form();
        form.name = "Ma marque perso".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into(), "carousel".into()];
        form.validation = "me".into();
        form.platforms = vec!["linkedin".into()];
        form.related = vec!["inconnu".into()];
        let id = save(&ws, &form).unwrap();
        let game = config::load_game(&ws, &id).unwrap();
        assert_eq!(game.kind(), "perso");
        assert!(!game.makes_videos());
        assert!(game.validated_by_hand());
        assert_eq!(game.assets.source, "");
        assert!(game.related.is_empty(), "un projet inconnu n'est pas gardé");
        let back = load_form(&ws, &id).unwrap();
        assert_eq!(back.source, "");
        assert_eq!(back.formats, form.formats);
        form.formats.clear();
        assert!(check(&form).is_err());
        form.formats = vec!["text".into()];
        form.validation = "hand".into();
        assert!(check(&form).is_ok(), "je publie moi-même");
        form.validation = "jamais".into();
        assert!(check(&form).is_err());
        let _ = fs::remove_dir_all(&tmp);
    }
}
