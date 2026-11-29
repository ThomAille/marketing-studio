//! Édition des projets et des réglages du studio depuis l'app.
//! game.json et studio.json sont modifiés champ par champ : ce que le formulaire ne connaît pas est conservé.

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

use super::config::{self, Site, Social, AUTO_PLATFORMS, MANUAL_PLATFORMS};
use super::workspace::Workspace;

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
    /// Dossier du jeu (dépôt), absolu.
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
    pub end_icon: Option<String>,
    pub end_backdrop: Option<String>,
    pub subreddits: Vec<String>,
    pub socials: Vec<Social>,
    /// Lecture seule : présence des secrets, images disponibles pour l'écran de fin.
    #[serde(default)]
    pub discord_webhook_set: bool,
    #[serde(default)]
    pub site_passwords_set: Vec<String>,
    #[serde(default)]
    pub images: Vec<String>,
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
        end_icon: None,
        end_backdrop: None,
        subreddits: Vec::new(),
        socials: Vec::new(),
        discord_webhook_set: false,
        site_passwords_set: Vec::new(),
        images: Vec::new(),
    }
}

pub fn load_form(ws: &Workspace, id: &str) -> Result<ProjectForm> {
    let studio = config::load_studio(ws)?;
    let game = config::load_game(ws, id)?;
    let raw = read_value(&ws.game_dir(id).join("game.json"))?;
    let source = absolute(ws, &game.assets.source);
    let slot = game.slots.first();
    Ok(ProjectForm {
        id: game.id.clone(),
        is_new: false,
        name: game.name.clone(),
        status: game.status.clone(),
        color: game.color.clone().unwrap_or_else(|| game.brand.gold.clone()),
        language: game.language.clone(),
        active: game.active,
        source: source.to_string_lossy().into_owned(),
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
        end_icon: game.end_card.icon.clone(),
        end_backdrop: game.end_card.backdrop.clone(),
        subreddits: str_list(&raw["subreddits"]),
        socials: game.socials.clone(),
        discord_webhook_set: config::secret(ws, &config::discord_secret(id)).is_some(),
        site_passwords_set: game
            .sites
            .iter()
            .filter(|s| config::secret(ws, &config::site_secret(id, &s.id)).is_some())
            .map(|s| s.id.clone())
            .collect(),
        images: game.images.keys().cloned().collect(),
    })
}

fn template(form: &ProjectForm, id: &str) -> Value {
    let en = form.language == "en";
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
            "instagram": if en { "Link in bio" } else { "Lien en bio" },
            "links": if en { "Play now" } else { "Joue maintenant" },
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
    if !(form.language == "fr" || form.language == "en") {
        bail!("Langue des vidéos : fr ou en");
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
    if !Path::new(&form.source).is_dir() {
        bail!("Dossier du jeu introuvable : {}", form.source);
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
    let source = Path::new(&form.source).canonicalize().unwrap_or_else(|_| PathBuf::from(&form.source));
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
    let tags = clean(&form.hashtags)
        .into_iter()
        .map(|t| if t.starts_with('#') { t } else { format!("#{t}") })
        .map(|t| t.replace(['-', ' '], ""))
        .collect::<Vec<_>>();
    let (core, pool) = tags.split_at(tags.len().min(3));

    g["name"] = json!(form.name.trim());
    g["status"] = json!(form.status);
    g["color"] = json!(form.color);
    g["language"] = json!(form.language);
    g["active"] = json!(form.active);
    g["uploadPostProfile"] = if form.own_account { json!(form.profile.as_deref().map(str::trim)) } else { Value::Null };
    g["platforms"] = json!(form.platforms);
    let mut slots = g["slots"].as_array().cloned().unwrap_or_default();
    let slot = json!({ "days": form.days, "time": form.time.trim() });
    if slots.is_empty() {
        slots.push(slot);
    } else {
        slots[0] = slot;
    }
    g["slots"] = json!(slots);
    g["sites"] = json!(sites);
    g.as_object_mut().map(|o| o.remove("stores"));
    g["assets"]["source"] = json!(relative_to(&ws.root, &source.to_string_lossy()));
    g["media"] = json!(clean(&form.media_folders)
        .iter()
        .map(|p| json!({ "path": relative_to(&source, p) }))
        .collect::<Vec<_>>());
    g["chatContext"] = json!(clean(&form.chat_context).iter().map(|p| relative_to(&source, p)).collect::<Vec<_>>());
    g["pitch"] = json!(form.pitch.trim());
    g["audience"] = json!(form.audience.trim());
    g["tone"] = json!(form.tone.trim());
    g["features"] = json!(clean(&form.features));
    g["rules"] = json!(clean(&form.rules));
    g["hashtags"]["core"] = json!(core);
    g["hashtags"]["pool"] = json!(pool);
    g["ctaLines"]["instagram"] = json!(form.cta_instagram.trim());
    g["ctaLines"]["links"] = json!(form.cta_links.trim());
    g["endCard"]["title"] = json!(if form.end_title.trim().is_empty() { form.name.trim() } else { form.end_title.trim() });
    g["endCard"]["lines"] = json!(clean(&form.end_lines));
    g["endCard"]["icon"] = json!(form.end_icon.as_deref().filter(|s| !s.is_empty()));
    g["endCard"]["backdrop"] = json!(form.end_backdrop.as_deref().filter(|s| !s.is_empty()));
    g["socials"] = json!(form
        .socials
        .iter()
        .filter(|s| !s.profile.trim().is_empty())
        .map(|s| Social { platform: s.platform.clone(), profile: s.profile.trim().to_string() })
        .collect::<Vec<_>>());
    g["subreddits"] = json!(clean(&form.subreddits)
        .into_iter()
        .map(|s| s.trim_start_matches("r/").to_string())
        .collect::<Vec<_>>());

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioForm {
    pub studio: String,
    pub timezone: String,
    pub daily_run_time: String,
    pub schedule_ahead_days: i64,
    pub platforms: Vec<String>,
    pub generation_skills: Vec<String>,
    pub studio_profile: Option<String>,
    pub studio_pillars: Vec<String>,
}

pub fn load_studio_form(ws: &Workspace) -> Result<StudioForm> {
    let s = config::load_studio(ws)?;
    Ok(StudioForm {
        studio: s.studio,
        timezone: s.timezone,
        daily_run_time: s.daily_run_time,
        schedule_ahead_days: s.schedule_ahead_days,
        platforms: s.platforms,
        generation_skills: s.generation_skills,
        studio_profile: s.studio_profile,
        studio_pillars: s.studio_pillars,
    })
}

pub fn save_studio_form(ws: &Workspace, form: &StudioForm) -> Result<()> {
    super::time::parse_tz(&form.timezone)?;
    config::time_ok(&form.daily_run_time)?;
    if !(1..=14).contains(&form.schedule_ahead_days) {
        bail!("Programmation à l'avance : de 1 à 14 jours");
    }
    let path = ws.config().join("studio.json");
    let mut s = read_value(&path)?;
    s["studio"] = json!(form.studio.trim());
    s["timezone"] = json!(form.timezone.trim());
    s["dailyRunTime"] = json!(form.daily_run_time.trim());
    s["scheduleAheadDays"] = json!(form.schedule_ahead_days);
    s["platforms"] = json!(form.platforms);
    s["generationSkills"] = json!(form.generation_skills);
    s["studioProfile"] = json!(form.studio_profile.as_deref().map(str::trim).filter(|p| !p.is_empty()));
    s["studioPillars"] = json!(form.studio_pillars);
    write_value(&path, &s)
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

    /// Ouvrir puis enregistrer le formulaire d'un vrai projet ne perd ni ne change rien d'important.
    #[test]
    fn form_round_trip_keeps_the_project() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-editor-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        copy_dir(&real.config(), &tmp.join("config"));
        let ws = Workspace::at(&tmp).unwrap();
        // Les projets de l'utilisateur ne sont pas dans le dépôt : sur un clone, rien à vérifier.
        let ids: Vec<String> = config::load_studio(&real)
            .unwrap()
            .games
            .into_iter()
            .filter(|id| real.game_dir(id).join("game.json").exists())
            .collect();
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
        }
        let _ = fs::remove_dir_all(&tmp);
    }
}
