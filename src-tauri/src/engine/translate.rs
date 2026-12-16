//! Transcréation des posts dans les autres langues d'un projet, par Claude (`claude -p`) :
//! même vidéo, mêmes captures (celles de la langue), textes réécrits pour ce public. Une
//! traduction n'est enregistrée que si elle passe les mêmes contrôles que les posts.

use anyhow::{anyhow, bail, Context, Result};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use std::collections::{BTreeMap, HashSet};
use std::fs;

use super::config::{self, Game, Post, Studio};
use super::costs::Spend;
use super::generate::{ask_claude, json_array, skills_instruction};
use super::journal::Logger;
use super::locale::{block_texts, fingerprint, language_name, language_rule, localize_post, Localized, Translation};
use super::pipeline::{load_ctx, Ctx};
use super::strategy;
use super::validate::validate_post;
use super::workspace::Workspace;

/// Posts traduits au plus par appel.
pub const BATCH: usize = 14;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Reply {
    id: String,
    hook: String,
    #[serde(default)]
    texts: Vec<Option<String>>,
    #[serde(default)]
    blocks: Vec<Vec<String>>,
    caption: String,
    #[serde(default)]
    question: Option<String>,
    #[serde(default)]
    hashtags: Vec<String>,
    youtube_title: String,
}

fn source_json(post: &Post) -> serde_json::Value {
    let mut out = json!({
        "id": post.id,
        "pillar": post.pillar,
        "after": post.after,
        "hook": post.hook,
        "scenes": post.scenes.iter().map(|s| json!({ "image": s.image, "zone": s.zone, "text": s.text })).collect::<Vec<_>>(),
        "caption": post.caption,
        "question": post.question,
        "hashtags": post.hashtags,
        "youtubeTitle": post.youtube_title,
    });
    let blocks = block_texts(post);
    if !blocks.is_empty() {
        out["blocks"] = json!(blocks);
    }
    out
}

fn build_prompt(ws: &Workspace, studio: &Studio, unit: &Game, posts: &[&Post]) -> Result<String> {
    let template = fs::read_to_string(ws.config().join("prompts/translate-posts.md")).context("Lecture de config/prompts/translate-posts.md")?;
    let lang = unit.language.as_str();
    let used: HashSet<&str> = posts.iter().flat_map(|p| p.scenes.iter().map(|s| s.image.as_str())).collect();
    let images =
        unit.images.iter().filter(|(id, _)| used.contains(id.as_str())).map(|(id, d)| format!("- `{id}` — {}", d.description)).collect::<Vec<_>>().join("\n");
    let rules = unit.rules.iter().map(|r| format!("- {r}")).collect::<Vec<_>>().join("\n");
    let strategy = strategy::brief(&strategy::for_lang(&strategy::load(ws, &unit.id), Some(lang)));
    let sources = serde_json::to_string_pretty(&posts.iter().map(|p| source_json(p)).collect::<Vec<_>>())?;
    Ok(template
        .replace("{{SKILLS}}", &skills_instruction(&studio.generation_skills))
        .replace("{{GAME_NAME}}", &unit.name)
        .replace("{{SOURCE_LANGUAGE}}", language_name(&unit.main_language))
        .replace("{{LANGUAGE}}", &language_rule(lang))
        .replace("{{PRODUCT}}", &config::product_md(ws, &unit.id).unwrap_or_else(|| "(pas de fiche produit)".into()))
        .replace("{{STRATEGY}}", if strategy.is_empty() { "(pas de positionnement)" } else { &strategy })
        .replace("{{TONE}}", &unit.tone_text())
        .replace("{{RULES}}", if rules.is_empty() { "- (aucune règle propre à cette langue)" } else { &rules })
        .replace("{{BRAND_TAGS}}", &unit.hashtags.core.join(" "))
        .replace("{{IMAGES}}", &images)
        .replace("{{POSTS}}", &sources)
        .replace("{{COUNT}}", &posts.len().to_string()))
}

/// Vérifie une réponse de Claude ; renvoie la traduction à enregistrer.
fn accept(unit: &Game, source: &Post, reply: Reply, known: &HashSet<String>) -> Result<Translation, String> {
    let t = Translation {
        hook: reply.hook,
        texts: reply.texts,
        // Un post sans bloc n'en reçoit pas, même si la réponse en met une liste vide par scène.
        blocks: if block_texts(source).is_empty() { Vec::new() } else { reply.blocks },
        caption: reply.caption,
        question: reply.question.filter(|q| !q.trim().is_empty()),
        hashtags: reply.hashtags,
        youtube_title: reply.youtube_title,
        from: Some(fingerprint(source)),
        created_at: Some(Utc::now().to_rfc3339()),
    };
    let mut candidate = source.clone();
    candidate.translations.insert(unit.language.clone(), t.clone());
    match localize_post(&candidate, &unit.language) {
        Localized::Ready(p) => {
            let mut others = known.clone();
            others.remove(&p.id);
            let errors = validate_post(unit, &p, &others);
            if errors.is_empty() {
                Ok(t)
            } else {
                Err(errors.join(" ; "))
            }
        }
        Localized::Invalid(e) => Err(format!("{} : {e}", source.id)),
        _ => Err(format!("{} : traduction illisible", source.id)),
    }
}

/// Traduit dans la langue de `unit` les posts `ids` de la réserve `sources` (langue principale),
/// dans l'ordre de la réserve, `BATCH` au plus. Renvoie le nombre de traductions enregistrées.
pub async fn translate(ws: &Workspace, studio: &Studio, unit: &Game, sources: &[Post], ids: &[String], log: &mut Logger) -> Result<usize> {
    let lang = unit.language.clone();
    if unit.locale.is_none() {
        bail!("{} : la langue principale ne se traduit pas", unit.name);
    }
    let todo: Vec<&Post> = sources.iter().filter(|p| ids.contains(&p.id)).take(BATCH).collect();
    if todo.is_empty() {
        return Ok(0);
    }
    log.info(format!("{} : transcréation de {} post(s) en {} par Iris…", unit.name, todo.len(), language_name(&lang)));
    let spend = Spend::new(ws, "translation").project(&unit.id).units(todo.len());
    let answer = ask_claude(spend, studio, &build_prompt(ws, studio, unit, &todo)?).await?;
    let replies: Vec<Reply> = json_array(&answer)?;
    let known: HashSet<String> = sources.iter().map(|p| p.id.clone()).collect();
    let mut accepted: BTreeMap<String, Translation> = BTreeMap::new();
    for reply in replies {
        let Some(source) = todo.iter().find(|p| p.id == reply.id) else {
            log.error(format!("Traduction ignorée : post « {} » pas demandé", reply.id));
            continue;
        };
        match accept(unit, source, reply, &known) {
            Ok(t) => {
                accepted.insert(source.id.clone(), t);
            }
            Err(e) => log.error(format!("Traduction ({lang}) écartée : {e}")),
        }
    }
    if accepted.is_empty() {
        bail!("aucune traduction valide");
    }
    // Relu juste avant d'écrire : l'assistant a pu modifier la réserve pendant ce temps.
    let mut all = config::load_posts(ws, &unit.id)?;
    let mut saved = 0;
    for post in all.iter_mut() {
        if let Some(t) = accepted.remove(&post.id) {
            // Texte source modifié entre-temps : la traduction est déjà dépassée.
            if t.from.as_deref() == Some(fingerprint(post).as_str()) {
                post.translations.insert(lang.clone(), t);
                saved += 1;
            }
        }
    }
    config::save_posts(ws, &unit.id, &all)?;
    Ok(saved)
}

/// Passage quotidien : traduit ce qui manque dans chaque langue active. Renvoie vrai si la
/// réserve a changé. Seulement les posts prêts : dans un projet où l'utilisateur valide chaque
/// post, une proposition qu'il n'a pas validée ne se traduit pas (chaque traduction se paie).
pub async fn fill(ws: &Workspace, ctx: &Ctx, log: &mut Logger) -> bool {
    let mut changed = false;
    let st = super::state::load(ws).unwrap_or_default();
    for (unit, _) in ctx.games.iter().filter(|(g, _)| g.locale.is_some() && g.active) {
        let Some((main, sources)) = ctx.unit(&unit.id) else {
            continue;
        };
        let Some(ids) = ctx.coverage.get(&unit.unit()).map(|c| ready(main, &st, sources, c.to_translate())).filter(|ids| !ids.is_empty()) else {
            continue;
        };
        match translate(ws, &ctx.studio, unit, sources, &ids, log).await {
            Ok(n) => {
                changed |= n > 0;
                log.info(format!("{} : {n} traduction(s) en {} ajoutée(s)", unit.name, language_name(&unit.language)));
            }
            Err(e) => log.error(format!("{} : traduction en {} impossible — {e:#}", unit.name, language_name(&unit.language))),
        }
    }
    changed
}

/// Les posts à traduire que l'utilisateur a validés (tous, dans un projet qui publie seul).
fn ready(main: &Game, st: &super::state::State, sources: &[Post], ids: Vec<String>) -> Vec<String> {
    ids.into_iter().filter(|id| sources.iter().find(|p| &p.id == id).is_some_and(|p| !super::approval::awaits(main, st, p))).collect()
}

/// Traduction demandée depuis l'app (aussi pour une langue en pause).
pub async fn run_one(ws: &Workspace, game_id: &str, lang: &str, log: &mut Logger) -> Result<usize> {
    let ctx = load_ctx(ws)?;
    let unit_id = super::locale::unit_id(game_id, Some(lang));
    let (unit, _) = ctx.unit(&unit_id).ok_or_else(|| anyhow!("Langue « {lang} » inconnue pour {game_id}"))?;
    let ids = ctx.coverage.get(&unit_id).map(|c| c.to_translate()).unwrap_or_default();
    if ids.is_empty() {
        return Ok(0);
    }
    let (_, sources) = ctx.unit(game_id).ok_or_else(|| anyhow!("Projet inconnu : {game_id}"))?;
    translate(ws, &ctx.studio, unit, sources, &ids, log).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::{ImageDef, Scene, Zone};
    use crate::engine::plan::tests::{game, post};

    fn unit() -> Game {
        let mut g = game();
        g.language = "en".into();
        g.locale = Some("en".into());
        let mut zones = BTreeMap::new();
        zones.insert("z".to_string(), Zone { x: 0.5, y: 0.5, zoom: 1.0, fit: None });
        g.images.insert(
            "jeu".into(),
            ImageDef { file: "a.png".into(), description: String::new(), zones, spoilers: vec![], kind: None, usable: None, video: None },
        );
        g
    }

    fn reply(id: &str, hook: &str, texts: Vec<Option<&str>>) -> Reply {
        Reply {
            id: id.into(),
            hook: hook.into(),
            texts: texts.into_iter().map(|t| t.map(String::from)).collect(),
            blocks: vec![],
            caption: "Caption".into(),
            question: Some(" ".into()),
            hashtags: vec!["#logic".into()],
            youtube_title: "Title".into(),
        }
    }

    #[test]
    fn keeps_only_translations_that_pass_the_checks() {
        let mut source = post("a");
        source.scenes.push(Scene {
            image: "jeu".into(),
            zone: None,
            text: Some("Texte".into()),
            position: None,
            seconds: None,
            reveal: None,
            ..Default::default()
        });
        let known: HashSet<String> = ["a".to_string()].into();
        let t = accept(&unit(), &source, reply("a", "A sudoku… with *a murder*", vec![None, Some("Read the clues")]), &known).unwrap();
        assert_eq!(t.from.as_deref(), Some(fingerprint(&source).as_str()));
        assert_eq!(t.question, None);
        assert!(accept(&unit(), &source, reply("a", &"x".repeat(90), vec![None, Some("t")]), &known).is_err());
        assert!(accept(&unit(), &source, reply("a", "Hook", vec![None]), &known).is_err());
        assert!(accept(&unit(), &source, reply("a", "Hook", vec![Some("pas ici"), Some("t")]), &known).is_err());
    }

    #[test]
    fn prompt_fills_every_placeholder() {
        let ws = Workspace::locate().unwrap();
        let studio = Studio {
            studio: "S".into(),
            timezone: "Europe/Paris".into(),
            platforms: vec![],
            schedule_ahead_days: 3,
            min_bank_days: 10,
            generate_batch: 7,
            daily_run_time: "09:00".into(),
            claude_model: None,
            claude_mode: None,
            claude_effort: None,
            generation_skills: vec![],
            studio_profile: None,
            studio_pillars: vec![],
            games: vec![],
            publish_modes: BTreeMap::new(),
            draft_session_time: "18:00".into(),
        };
        let mut u = unit();
        u.main_language = "fr".into();
        let p = post("a");
        let prompt = build_prompt(&ws, &studio, &u, &[&p]).unwrap();
        assert!(!prompt.contains("{{"), "{prompt}");
        assert!(prompt.contains("anglais (English)") && prompt.contains("\"id\": \"a\""));
    }

    #[test]
    fn reads_replies_from_a_noisy_answer() {
        let text = r#"Voici : [{"id":"a","hook":"H","texts":[null,"T"],"caption":"C","youtubeTitle":"Y"}]"#;
        let r: Vec<Reply> = json_array(text).unwrap();
        assert_eq!(r[0].texts, vec![None, Some("T".to_string())]);
    }

    #[test]
    fn only_validated_posts_are_translated() {
        use crate::engine::state::{key, PostState, State};
        let mut g = game();
        let p = post("a");
        let mut st = State::default();
        assert_eq!(ready(&g, &st, std::slice::from_ref(&p), vec!["a".into()]), vec!["a".to_string()], "projet qui publie seul");
        g.validation = Some("me".into());
        assert!(ready(&g, &st, std::slice::from_ref(&p), vec!["a".into()]).is_empty(), "proposition pas validée : rien ne se paie");
        st.posts.insert(key(&g.id, "a"), PostState { approved: Some(crate::engine::approval::mark(&p)), ..Default::default() });
        assert_eq!(ready(&g, &st, std::slice::from_ref(&p), vec!["a".into()]), vec!["a".to_string()]);
    }
}
