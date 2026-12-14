//! Page « Langues » d'un projet : chaque langue a son nom, son compte, ses réseaux, ses horaires,
//! ses liens, ses textes de vidéo et ses règles. La langue principale s'écrit à la racine de
//! game.json, les autres dans `locales.<lang>` ; ce que la page ne connaît pas (visuels propres à
//! une langue, champs futurs) est conservé.

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::fs;
use std::path::Path;

use super::config::{self, Game, Site, Slot, Social, AUTO_PLATFORMS};
use super::editor::{cta_defaults, slug};
use super::locale::{language_name, valid_code};
use super::workspace::Workspace;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageForm {
    pub lang: String,
    pub main: bool,
    pub name: String,
    pub active: bool,
    pub own_account: bool,
    pub profile: Option<String>,
    /// Réseaux publiés automatiquement (TikTok, Instagram, YouTube, X) dans cette langue.
    pub platforms: Vec<String>,
    pub socials: Vec<Social>,
    /// Horaires propres ; `None` : comme la langue principale (ou la stratégie de contenu).
    pub slots: Option<Vec<Slot>>,
    pub sites: Vec<Site>,
    pub cta_instagram: String,
    pub cta_links: String,
    pub end_title: String,
    pub end_lines: Vec<String>,
    /// Les hashtags fixes, puis la réserve.
    pub hashtags: Vec<String>,
    /// Combien des premiers sont fixes (`hashtags.core`).
    pub fixed_tags: usize,
    pub rules: Vec<String>,
    /// Lecture seule : créneaux de la stratégie de contenu (ils priment pour la langue principale).
    #[serde(default)]
    pub strategy_slots: Vec<Slot>,
    /// Lecture seule : ce que suit une langue sans horaires propres.
    #[serde(default)]
    pub inherited_slots: Vec<Slot>,
    /// Lecture seule : captures de cette langue trouvées, et fichiers manquants.
    #[serde(default)]
    pub captures: usize,
    #[serde(default)]
    pub missing: Vec<String>,
    #[serde(default)]
    pub studio_profile: Option<String>,
    #[serde(default)]
    pub site_passwords_set: Vec<String>,
}

fn game_path(ws: &Workspace, id: &str) -> std::path::PathBuf {
    ws.game_dir(id).join("game.json")
}

fn read(path: &Path) -> Result<Value> {
    let text = fs::read_to_string(path).with_context(|| format!("Lecture de {}", path.display()))?;
    serde_json::from_str(&text).with_context(|| format!("JSON invalide : {}", path.display()))
}

fn write(path: &Path, v: &Value) -> Result<()> {
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(v)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

fn main_language(raw: &Value) -> String {
    raw["language"].as_str().unwrap_or("fr").to_string()
}

fn slots_of(v: Option<&Value>) -> Option<Vec<Slot>> {
    v.and_then(|s| serde_json::from_value(s.clone()).ok())
}

/// Captures utilisables de la langue (et celles de l'écran de fin) : trouvées, et fichiers manquants.
fn captures(ws: &Workspace, g: &Game) -> (usize, Vec<String>) {
    let end: Vec<&String> = [&g.end_card.icon, &g.end_card.backdrop].into_iter().flatten().collect();
    let mut found = 0;
    let mut missing = Vec::new();
    for (id, def) in &g.images {
        if !(def.is_usable() || end.contains(&id)) {
            continue;
        }
        if config::image_path(ws, g, &def.file).is_file() {
            found += 1;
        } else {
            missing.push(def.file.clone());
        }
    }
    (found, missing)
}

pub fn load(ws: &Workspace, id: &str, lang: &str) -> Result<LanguageForm> {
    let raw = read(&game_path(ws, id))?;
    let main = main_language(&raw);
    let is_main = lang == main;
    if !is_main && raw.pointer(&format!("/locales/{lang}")).is_none() {
        bail!("{} n'est pas une langue de ce projet", language_name(lang));
    }
    let g = if is_main { config::load_game(ws, id)? } else { config::load_locale(ws, id, lang)? };
    let studio = config::load_studio(ws)?;
    let strategy_slots = super::strategy::content_of(&ws.game_dir(id)).map(|c| c.video_slots).unwrap_or_default();
    let main_slots = slots_of(raw.get("slots")).unwrap_or_default();
    let (found, missing) = captures(ws, &g);
    Ok(LanguageForm {
        lang: lang.to_string(),
        main: is_main,
        name: g.name.clone(),
        active: g.active,
        own_account: g.upload_post_profile.is_some(),
        profile: g.upload_post_profile.clone(),
        platforms: g.platforms.clone().unwrap_or_else(|| studio.platforms.clone()).into_iter().filter(|p| AUTO_PLATFORMS.contains(&p.as_str())).collect(),
        socials: g.socials.clone(),
        // Langue principale : les horaires en vigueur, ceux de la stratégie s'il y en a (ils se règlent ici aussi).
        slots: if is_main {
            Some(if strategy_slots.is_empty() { main_slots.clone() } else { strategy_slots.clone() })
        } else {
            slots_of(raw.pointer(&format!("/locales/{lang}/slots")))
        },
        sites: g.sites.clone(),
        cta_instagram: g.cta_lines.instagram.clone(),
        cta_links: g.cta_lines.links.clone(),
        end_title: g.end_card.title.clone(),
        end_lines: g.end_card.lines.clone(),
        hashtags: g.hashtags.core.iter().chain(&g.hashtags.pool).cloned().collect(),
        fixed_tags: fixed_tags(&g.hashtags),
        rules: g.rules.clone(),
        inherited_slots: if strategy_slots.is_empty() { main_slots } else { strategy_slots.clone() },
        strategy_slots,
        captures: found,
        missing,
        studio_profile: studio.studio_profile,
        site_passwords_set: g.sites.iter().filter(|s| config::secret(ws, &config::site_secret(id, &s.id)).is_some()).map(|s| s.id.clone()).collect(),
    })
}

fn check(form: &LanguageForm) -> Result<()> {
    if !valid_code(&form.lang) {
        bail!("Code de langue invalide : {}", form.lang);
    }
    if form.name.trim().is_empty() {
        bail!("Donne un nom affiché à cette langue");
    }
    if form.own_account {
        let p = form.profile.as_deref().unwrap_or("").trim();
        if p.is_empty() || !p.chars().all(|c| c.is_ascii_alphanumeric() || "_@-".contains(c)) {
            bail!("Nom du compte : lettres, chiffres, _ @ - seulement");
        }
    }
    for p in &form.platforms {
        if !AUTO_PLATFORMS.contains(&p.as_str()) {
            bail!("Réseau inconnu : {p}");
        }
    }
    for s in form.slots.iter().flatten() {
        config::time_ok(&s.time)?;
        if s.days.is_empty() || s.days.iter().any(|d| !(1..=7).contains(d)) {
            bail!("Choisis au moins un jour pour chaque horaire");
        }
    }
    for s in &form.sites {
        if !(s.url.starts_with("https://") || s.url.starts_with("http://")) {
            bail!("Lien invalide pour « {} » : il doit commencer par https://", s.label);
        }
    }
    Ok(())
}

/// Nombre de hashtags fixes : celui du projet (la page Identité en accepte autant qu'on veut), 3 tant que la liste n'est pas faite.
fn fixed_tags(h: &config::Hashtags) -> usize {
    match h.core.is_empty() || h.pool.is_empty() {
        true => h.core.len().max(3),
        false => h.core.len(),
    }
}

fn clean(v: &[String]) -> Vec<String> {
    v.iter().map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect()
}

fn clean_sites(sites: &[Site]) -> Vec<Site> {
    let mut out: Vec<Site> = Vec::new();
    for s in sites.iter().filter(|s| !s.url.trim().is_empty()) {
        let mut site = s.clone();
        site.label = site.label.trim().to_string();
        site.url = site.url.trim().to_string();
        site.user = site.user.filter(|u| !u.trim().is_empty());
        if site.id.trim().is_empty() {
            site.id = slug(&site.label);
        }
        if out.iter().any(|x| x.id == site.id) {
            site.id = format!("{}-{}", site.id, out.len() + 1);
        }
        out.push(site);
    }
    out
}

/// Enregistre la page d'une langue (racine de game.json pour la langue principale).
pub fn save(ws: &Workspace, id: &str, form: &LanguageForm) -> Result<()> {
    check(form)?;
    let path = game_path(ws, id);
    let before = fs::read_to_string(&path)?;
    let mut raw: Value = serde_json::from_str(&before)?;
    let is_main = form.lang == main_language(&raw);
    let end = raw["endCard"].clone();
    let manual: Vec<Value> =
        raw["platforms"].as_array().into_iter().flatten().filter(|p| p.as_str().is_some_and(|p| !AUTO_PLATFORMS.contains(&p))).cloned().collect();
    let tags: Vec<String> =
        clean(&form.hashtags).into_iter().map(|t| if t.starts_with('#') { t } else { format!("#{t}") }).map(|t| t.replace(['-', ' '], "")).collect();
    let (core, pool) = tags.split_at(tags.len().min(form.fixed_tags));
    let t: &mut Value =
        if is_main { &mut raw } else { raw.pointer_mut(&format!("/locales/{}", form.lang)).ok_or_else(|| anyhow!("Langue absente du projet"))? };
    t["name"] = json!(form.name.trim());
    t["active"] = json!(form.active);
    t["uploadPostProfile"] = if form.own_account { json!(form.profile.as_deref().map(str::trim)) } else { Value::Null };
    let mut platforms: Vec<Value> = form.platforms.iter().map(|p| json!(p)).collect();
    if is_main {
        platforms.extend(manual);
    }
    t["platforms"] = json!(platforms);
    t["socials"] = json!(form
        .socials
        .iter()
        .filter(|s| !s.profile.trim().is_empty())
        .map(|s| Social { platform: s.platform.clone(), profile: s.profile.trim().to_string() })
        .collect::<Vec<_>>());
    match (&form.slots, is_main) {
        (Some(s), _) => t["slots"] = json!(s),
        (None, false) => {
            t.as_object_mut().map(|o| o.remove("slots"));
        }
        (None, true) => {}
    }
    t["sites"] = json!(clean_sites(&form.sites));
    t["ctaLines"] = json!({ "instagram": form.cta_instagram.trim(), "links": form.cta_links.trim() });
    t["endCard"] = json!({
        "title": if form.end_title.trim().is_empty() { form.name.trim() } else { form.end_title.trim() },
        "lines": clean(&form.end_lines),
        "icon": end["icon"],
        "backdrop": end["backdrop"],
    });
    t["hashtags"] = json!({ "core": core, "pool": pool });
    t["rules"] = json!(clean(&form.rules));
    write(&path, &raw)?;
    let loaded = if is_main { config::load_game(ws, id) } else { config::load_locale(ws, id, &form.lang) };
    if let Err(e) = loaded {
        fs::write(&path, before)?;
        bail!("Configuration refusée : {e:#}");
    }
    if let (true, Some(slots)) = (is_main, &form.slots) {
        if let Err(e) = strategy_follows(ws, id, slots) {
            fs::write(&path, before)?;
            bail!("Horaires des vidéos : {e:#}");
        }
    }
    Ok(())
}

/// Les horaires des vidéos se règlent dans le projet : la stratégie de contenu, qui les fixe quand
/// elle en a (config.rs), reprend ceux de l'utilisateur. Claude ne les change pas sans lui (prompt.rs).
fn strategy_follows(ws: &Workspace, id: &str, slots: &[Slot]) -> Result<()> {
    let path = ws.game_dir(id).join("strategy/content.json");
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(());
    };
    let mut content: Value = serde_json::from_str(&text)?;
    let has_slots = content["videoSlots"].as_array().is_some_and(|a| !a.is_empty());
    if !has_slots || content["videoSlots"] == json!(slots) {
        return Ok(());
    }
    content["videoSlots"] = json!(slots);
    write(&path, &content)
}

/// Ajoute une langue, en pause, sur un compte à elle (rien ne part sur le compte principal), à partir
/// des réglages de la langue principale.
pub fn add(ws: &Workspace, id: &str, lang: &str) -> Result<()> {
    if !valid_code(lang) {
        bail!("Code de langue invalide : « {lang} » (par exemple de, pt ou pt-BR)");
    }
    let path = game_path(ws, id);
    let mut raw = read(&path)?;
    if main_language(&raw) == lang || raw.pointer(&format!("/locales/{lang}")).is_some() {
        bail!("Le projet est déjà en {}", language_name(lang));
    }
    let g = config::load_game(ws, id)?;
    let studio = config::load_studio(ws)?;
    let (bio, play) = cta_defaults(lang);
    let locale = json!({
        "name": g.name,
        "active": false,
        "uploadPostProfile": format!("{id}-{lang}"),
        "platforms": config::auto_platforms(&studio, &g),
        "socials": [],
        "sites": g.sites.iter().map(|s| Site { url: any_country(&s.url), ..s.clone() }).collect::<Vec<_>>(),
        "ctaLines": { "instagram": bio, "links": play },
        "endCard": { "title": g.name, "lines": [], "icon": g.end_card.icon, "backdrop": g.end_card.backdrop },
        "hashtags": { "core": g.hashtags.core.iter().take(1).collect::<Vec<_>>(), "pool": [] },
        "rules": [],
    });
    if !raw["locales"].is_object() {
        raw["locales"] = Value::Object(Map::new());
    }
    raw["locales"][lang] = locale;
    write(&path, &raw)
}

/// Lien App Store valable dans tous les pays : https://apps.apple.com/fr/app/nom/id123 →
/// https://apps.apple.com/app/id123 (Apple ouvre la fiche du pays de chacun).
pub fn any_country(url: &str) -> String {
    let Some(rest) = url.strip_prefix("https://apps.apple.com/") else {
        return url.to_string();
    };
    match rest.split('/').find(|p| p.starts_with("id") && p[2..].chars().all(|c| c.is_ascii_digit()) && p.len() > 2) {
        Some(id) => format!("https://apps.apple.com/app/{}", id.split('?').next().unwrap_or(id)),
        None => url.to_string(),
    }
}

/// Retire une langue (ses traductions restent dans posts.json).
pub fn remove(ws: &Workspace, id: &str, lang: &str) -> Result<()> {
    let path = game_path(ws, id);
    let mut raw = read(&path)?;
    let Some(locales) = raw["locales"].as_object_mut() else { bail!("Pas d'autre langue dans ce projet") };
    if locales.remove(lang).is_none() {
        bail!("{} n'est pas une langue de ce projet", language_name(lang));
    }
    if locales.is_empty() {
        raw.as_object_mut().map(|o| o.remove("locales"));
    }
    write(&path, &raw)
}

/// Choisit le mode d'un réseau pour ce projet (YouTube, Instagram : « auto » ou « draft »).
pub fn set_publish_mode(ws: &Workspace, id: &str, network: &str, mode: &str) -> Result<()> {
    if !super::manual::DRAFTABLE.contains(&network) {
        bail!("Ce réseau n'a qu'un mode de publication : {network}");
    }
    if !["auto", "draft"].contains(&mode) {
        bail!("Mode inconnu : {mode}");
    }
    let path = game_path(ws, id);
    let mut raw = read(&path)?;
    if !raw["publishModes"].is_object() {
        raw["publishModes"] = Value::Object(Map::new());
    }
    raw["publishModes"][network] = json!(mode);
    write(&path, &raw)
}

/// Active ou met en pause une langue (la langue principale : tout le projet).
pub fn set_active(ws: &Workspace, id: &str, lang: &str, on: bool) -> Result<()> {
    let path = game_path(ws, id);
    let mut raw = read(&path)?;
    if main_language(&raw) == lang {
        raw["active"] = json!(on);
    } else {
        let l = raw.pointer_mut(&format!("/locales/{lang}")).ok_or_else(|| anyhow!("{} n'est pas une langue de ce projet", language_name(lang)))?;
        l["active"] = json!(on);
    }
    write(&path, &raw)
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
    fn a_project_keeps_its_number_of_fixed_hashtags() {
        let tags = |core: usize, pool: usize| config::Hashtags { core: vec!["#a".into(); core], pool: vec!["#b".into(); pool] };
        assert_eq!([fixed_tags(&tags(4, 10)), fixed_tags(&tags(2, 5)), fixed_tags(&tags(1, 0)), fixed_tags(&tags(0, 0))], [4, 2, 3, 3]);
    }

    #[test]
    fn app_store_links_open_in_every_country() {
        assert_eq!(any_country("https://apps.apple.com/fr/app/qui-a-tu%C3%A9-le-roi/id6831931708"), "https://apps.apple.com/app/id6831931708");
        assert_eq!(any_country("https://apps.apple.com/app/id6831931708"), "https://apps.apple.com/app/id6831931708");
        assert_eq!(any_country("https://labs.ailleaume.com/x/"), "https://labs.ailleaume.com/x/");
    }

    /// Sur une copie des vrais projets : ouvrir et enregistrer chaque langue ne change rien
    /// d'important ; ajouter, activer et retirer une langue marche.
    #[test]
    fn language_pages_round_trip_on_the_real_projects() {
        let real = Workspace::locate().unwrap();
        let Ok(studio) = config::load_studio(&real) else {
            return;
        };
        let tmp = std::env::temp_dir().join(format!("tm-languages-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        copy_dir(&real.config(), &tmp.join("config"));
        let ws = Workspace::at(&tmp).unwrap();
        for id in studio.games.iter().filter(|id| real.game_dir(id).join("game.json").exists()) {
            let path = ws.game_dir(id).join("game.json");
            let mut raw = read(&path).unwrap();
            let src = real.root.join(raw["assets"]["source"].as_str().unwrap()).canonicalize().unwrap();
            raw["assets"]["source"] = json!(src.to_string_lossy());
            write(&path, &raw).unwrap();
            let main = config::load_game(&ws, id).unwrap();
            let mut langs = vec![main.language.clone()];
            langs.extend(main.locales.keys().cloned());
            for lang in &langs {
                let before = if *lang == main.language { config::load_game(&ws, id) } else { config::load_locale(&ws, id, lang) }.unwrap();
                save(&ws, id, &load(&ws, id, lang).unwrap()).unwrap();
                let after = if *lang == main.language { config::load_game(&ws, id) } else { config::load_locale(&ws, id, lang) }.unwrap();
                assert_eq!(before.name, after.name, "{id} {lang}");
                assert_eq!(before.upload_post_profile, after.upload_post_profile, "{id} {lang}");
                assert_eq!(before.slots.len(), after.slots.len(), "{id} {lang} : créneaux");
                assert_eq!(before.sites, after.sites, "{id} {lang}");
                assert_eq!(before.hashtags.core, after.hashtags.core, "{id} {lang}");
                assert_eq!(before.rules, after.rules, "{id} {lang}");
                assert_eq!(before.images.len(), after.images.len(), "{id} {lang} : visuels");
                assert_eq!(before.end_card.icon, after.end_card.icon, "{id} {lang}");
                assert_eq!(before.active, after.active, "{id} {lang}");
            }
            let new = ["de", "it", "es"].into_iter().find(|l| !langs.contains(&l.to_string())).unwrap();
            add(&ws, id, new).unwrap();
            let added = config::load_locale(&ws, id, new).unwrap();
            assert!(!added.active, "une langue ajoutée démarre en pause");
            assert_eq!(added.upload_post_profile.as_deref(), Some(format!("{id}-{new}").as_str()));
            assert!(add(&ws, id, new).is_err());
            set_active(&ws, id, new, true).unwrap();
            assert!(config::load_locale(&ws, id, new).unwrap().active);
            remove(&ws, id, new).unwrap();
            assert!(config::load_locale(&ws, id, new).is_err());
        }
        let _ = fs::remove_dir_all(&tmp);
    }
}
