//! Langues dynamiques : l'app propose les langues dont le jeu a des captures (fichiers
//! `…-{lang}.png`), et quand on en ajoute une, Claude écrit ses textes (phrases d'appel, écran de
//! fin, hashtags, règles), avec le nom du jeu dans la fiche App Store de cette langue s'il la trouve.

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use super::config::{self, Studio};
use super::costs::Spend;
use super::generate::run_claude;
use super::journal::Logger;
use super::locale::{language_name, language_rule, valid_code};
use super::strategy;
use super::workspace::Workspace;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageOption {
    pub code: String,
    /// Captures trouvées dans cette langue, sur `total` captures prévues pour toutes les langues.
    pub captures: usize,
    pub total: usize,
    /// Nom du jeu sur l'App Store dans cette langue (fastlane/metadata).
    pub store_name: Option<String>,
}

fn raw_game(ws: &Workspace, id: &str) -> Result<Value> {
    let path = ws.game_dir(id).join("game.json");
    serde_json::from_str(&fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()))?)
        .with_context(|| format!("JSON invalide : {}", path.display()))
}

fn source(ws: &Workspace, raw: &Value) -> PathBuf {
    ws.root.join(raw["assets"]["source"].as_str().unwrap_or(""))
}

/// Codes de langue trouvés pour chaque modèle de fichier `…{lang}…` : code → nombre de captures.
pub fn detect(source: &Path, templates: &[String]) -> BTreeMap<String, usize> {
    let mut found: BTreeMap<String, usize> = BTreeMap::new();
    for t in templates {
        let Some((before, after)) = t.split_once("{lang}") else {
            continue;
        };
        let (dir, prefix) = match before.rsplit_once('/') {
            Some((d, p)) => (source.join(d), p),
            None => (source.to_path_buf(), before),
        };
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let Some(code) = name.strip_prefix(prefix).and_then(|r| r.strip_suffix(after)) else {
                continue;
            };
            if valid_code(code) {
                *found.entry(code.to_string()).or_default() += 1;
            }
        }
    }
    found
}

/// Fiche App Store de la langue (fastlane/metadata/<code>…) : (nom, sous-titre).
pub fn store_listing(source: &Path, code: &str) -> Option<(String, Option<String>)> {
    let dir = source.join("fastlane/metadata");
    let mut dirs: Vec<String> = fs::read_dir(&dir).ok()?.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    dirs.sort();
    let base = code.split('-').next().unwrap_or(code);
    let preferred = [code.to_string(), format!("{base}-{}", base.to_uppercase())];
    let pick = preferred.iter().find(|p| dirs.contains(p)).cloned().or_else(|| dirs.iter().find(|d| d.starts_with(&format!("{base}-"))).cloned())?;
    let read = |f: &str| fs::read_to_string(dir.join(&pick).join(f)).ok().map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
    Some((read("name.txt")?, read("subtitle.txt")))
}

/// Langues qu'on peut ajouter au projet, celles qui ont le plus de captures d'abord.
pub fn options(ws: &Workspace, id: &str) -> Result<Vec<LanguageOption>> {
    let raw = raw_game(ws, id)?;
    let src = source(ws, &raw);
    let templates: Vec<String> =
        raw["images"].as_object().into_iter().flatten().filter_map(|(_, d)| d["file"].as_str().filter(|f| f.contains("{lang}")).map(String::from)).collect();
    let main = raw["language"].as_str().unwrap_or("fr");
    let taken = |c: &str| c == main || raw.pointer(&format!("/locales/{c}")).is_some();
    let mut out: Vec<LanguageOption> = detect(&src, &templates)
        .into_iter()
        .filter(|(c, _)| !taken(c))
        .map(|(code, captures)| LanguageOption { store_name: store_listing(&src, &code).map(|(n, _)| n), code, captures, total: templates.len() })
        .collect();
    out.sort_by(|a, b| b.captures.cmp(&a.captures).then(a.code.cmp(&b.code)));
    Ok(out)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Texts {
    name: String,
    cta_instagram: String,
    cta_links: String,
    #[serde(default)]
    end_lines: Vec<String>,
    #[serde(default)]
    hashtags: Vec<String>,
    #[serde(default)]
    rules: Vec<String>,
}

fn valid_tag(t: &str) -> bool {
    t.strip_prefix('#').is_some_and(|r| !r.is_empty() && r.chars().all(|c| c.is_alphanumeric() || c == '_'))
}

fn first_object(text: &str) -> Result<Value> {
    let (s, e) = (text.find('{').ok_or_else(|| anyhow!("pas d'objet JSON"))?, text.rfind('}').ok_or_else(|| anyhow!("objet JSON non fermé"))?);
    serde_json::from_str(&text[s..=e]).context("JSON renvoyé par Claude invalide")
}

/// Claude écrit les textes d'une langue qu'on vient d'ajouter et les enregistre dans `locales.<lang>`.
pub async fn prepare(ws: &Workspace, studio: &Studio, id: &str, lang: &str, log: &mut Logger) -> Result<()> {
    let raw = raw_game(ws, id)?;
    if raw.pointer(&format!("/locales/{lang}")).is_none() {
        bail!("{} n'est pas une langue de ce projet", language_name(lang));
    }
    let main = config::load_game(ws, id)?;
    let store = store_listing(&source(ws, &raw), lang);
    let example = raw["locales"]
        .as_object()
        .and_then(|m| m.iter().find(|(l, v)| *l != lang && v["rules"].as_array().is_some_and(|r| !r.is_empty())))
        .map(|(l, v)| {
            format!(
                "Exemple, la langue « {l} » de ce projet :\n{}",
                json!({ "name": v["name"], "ctaLines": v["ctaLines"], "hashtags": v["hashtags"], "rules": v["rules"] })
            )
        })
        .unwrap_or_default();
    let template = fs::read_to_string(ws.config().join("prompts/new-language.md")).context("Lecture de config/prompts/new-language.md")?;
    let prompt = template
        .replace("{{GAME_NAME}}", &main.name)
        .replace("{{LANGUAGE}}", &language_rule(lang))
        .replace("{{LANGUAGE_NAME}}", language_name(lang))
        .replace(
            "{{STORE}}",
            &match &store {
                Some((n, Some(s))) => format!("« {n} », sous-titre « {s} »"),
                Some((n, None)) => format!("« {n} »"),
                None => "(pas de fiche App Store trouvée pour cette langue)".into(),
            },
        )
        .replace("{{PRODUCT}}", &config::product_md(ws, id).unwrap_or_else(|| "(pas de fiche produit)".into()))
        .replace("{{STRATEGY}}", &strategy::brief(&strategy::for_lang(&strategy::load(ws, id), Some(lang))))
        .replace(
            "{{MAIN}}",
            &json!({ "langue": main.language, "ctaLines": { "instagram": main.cta_lines.instagram, "links": main.cta_lines.links },
                     "endCard": main.end_card.lines, "hashtags": main.hashtags.core.iter().chain(&main.hashtags.pool).collect::<Vec<_>>(), "rules": main.rules })
            .to_string(),
        )
        .replace("{{EXAMPLE}}", &example);
    log.info(format!("{} : Claude prépare les textes en {}…", main.name, language_name(lang)));
    let texts: Texts = serde_json::from_value(first_object(&run_claude(Spend::new(ws, "language").project(id), studio, &prompt, "", &[]).await?)?)
        .context("Réponse de Claude incomplète")?;
    let tags: Vec<String> = texts
        .hashtags
        .into_iter()
        .map(|t| t.trim().replace(['-', ' '], ""))
        .map(|t| if t.starts_with('#') { t } else { format!("#{t}") })
        .filter(|t| valid_tag(t))
        .collect();
    let path = ws.game_dir(id).join("game.json");
    // Relu juste avant d'écrire : l'utilisateur a pu régler la langue pendant ce temps.
    let mut raw = raw_game(ws, id)?;
    let l = raw.pointer_mut(&format!("/locales/{lang}")).ok_or_else(|| anyhow!("Langue retirée entre-temps"))?;
    // Nom court, sans ce qui suit « : » ou « – » sur la fiche (« Königskrimi: Logikrätsel » → « Königskrimi »).
    let short = |n: &str| n.split([':', '–', '—']).next().unwrap_or(n).trim().to_string();
    let name = if texts.name.trim().is_empty() { store.map(|(n, _)| short(&n)).unwrap_or_default() } else { short(&texts.name) };
    if !name.is_empty() {
        l["name"] = json!(name);
        l["endCard"]["title"] = json!(name);
    }
    l["ctaLines"] = json!({ "instagram": texts.cta_instagram.trim(), "links": texts.cta_links.trim() });
    l["endCard"]["lines"] = json!(texts.end_lines.iter().map(|x| x.trim()).filter(|x| !x.is_empty()).collect::<Vec<_>>());
    if !tags.is_empty() {
        let (core, pool) = tags.split_at(tags.len().min(3));
        l["hashtags"] = json!({ "core": core, "pool": pool });
    }
    l["rules"] = json!(texts.rules.iter().map(|x| x.trim()).filter(|x| !x.is_empty()).collect::<Vec<_>>());
    // Fiche App Store du pays de chacun, plutôt que celle de la langue principale.
    if let Some(sites) = l["sites"].as_array_mut() {
        for s in sites.iter_mut().filter(|s| s["kind"] == "store-ios") {
            if let Some(url) = s["url"].as_str().map(super::languages::any_country) {
                s["url"] = json!(url);
            }
        }
    }
    let tmp = path.with_extension("json.tmp");
    let before = fs::read_to_string(&path)?;
    fs::write(&tmp, serde_json::to_string_pretty(&raw)? + "\n")?;
    fs::rename(tmp, &path)?;
    if let Err(e) = config::load_locale(ws, id, lang) {
        fs::write(&path, before)?;
        bail!("Textes refusés : {e:#}");
    }
    log.info(format!("{} : textes en {} prêts (« {name} »)", main.name, language_name(lang)));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_languages_the_captures_exist_in() {
        let root = std::env::temp_dir().join(format!("lang-setup-{}", std::process::id()));
        let caps = root.join("captures");
        fs::create_dir_all(&caps).unwrap();
        for f in ["jeu-fr.png", "jeu-de.png", "jeu-pt-BR.png", "menu-de.png", "menu-fr.png", "jeu-notes.txt", "autre.png"] {
            fs::write(caps.join(f), b"x").unwrap();
        }
        let meta = root.join("fastlane/metadata/de-DE");
        fs::create_dir_all(&meta).unwrap();
        fs::write(meta.join("name.txt"), "Wer hat den König getötet?\n").unwrap();
        let found = detect(&root, &["captures/jeu-{lang}.png".into(), "captures/menu-{lang}.png".into()]);
        assert_eq!(found.get("de"), Some(&2));
        assert_eq!(found.get("pt-BR"), Some(&1));
        assert!(!found.contains_key("notes"));
        assert_eq!(store_listing(&root, "de").map(|(n, _)| n).as_deref(), Some("Wer hat den König getötet?"));
        assert!(store_listing(&root, "it").is_none());
        let _ = fs::remove_dir_all(root);
    }
}

#[cfg(test)]
mod live {
    use super::*;

    /// Essai réel, sur une copie de la config (`cargo test live_prepare -- --ignored --nocapture`).
    #[tokio::test]
    #[ignore]
    async fn live_prepare_german_on_a_copy() {
        let real = Workspace::locate().unwrap();
        let opts = options(&real, "qui-a-tue-le-roi").unwrap();
        eprintln!("OPTIONS {:?}", opts.iter().map(|o| format!("{} {}/{} {:?}", o.code, o.captures, o.total, o.store_name)).collect::<Vec<_>>());
        let tmp = std::env::temp_dir().join(format!("lang-live-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        std::process::Command::new("cp").args(["-R"]).arg(real.config()).arg(tmp.join("config")).status().ok();
        fs::create_dir_all(tmp.join("config")).unwrap();
        let _ = std::process::Command::new("cp").args(["-R"]).arg(real.config()).arg(&tmp).status();
        let ws = Workspace::at(&tmp).unwrap();
        let path = ws.game_dir("qui-a-tue-le-roi").join("game.json");
        let mut raw: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        let src = real.root.join(raw["assets"]["source"].as_str().unwrap()).canonicalize().unwrap();
        raw["assets"]["source"] = json!(src.to_string_lossy());
        fs::write(&path, serde_json::to_string_pretty(&raw).unwrap()).unwrap();
        super::super::languages::add(&ws, "qui-a-tue-le-roi", "de").unwrap();
        let studio = config::load_studio(&ws).unwrap();
        prepare(&ws, &studio, "qui-a-tue-le-roi", "de", &mut Logger::new(&ws)).await.unwrap();
        let de = config::load_locale(&ws, "qui-a-tue-le-roi", "de").unwrap();
        eprintln!(
            "NAME {} | CTA {} / {} | END {:?}\nTAGS {:?}\nRULES {:#?}\nSITES {:?}",
            de.name,
            de.cta_lines.instagram,
            de.cta_lines.links,
            de.end_card.lines,
            de.hashtags,
            de.rules,
            de.sites.iter().map(|s| &s.url).collect::<Vec<_>>()
        );
        let _ = fs::remove_dir_all(&tmp);
    }
}
