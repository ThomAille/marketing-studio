//! Écriture de nouveaux posts par Claude (CLI `claude -p`) quand la réserve s'épuise.

use anyhow::{anyhow, bail, Context, Result};
use chrono::Utc;
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use super::bins;
use super::config::{self, Game, Post, Studio};
use super::costs::Spend;
use super::journal::Logger;
use super::validate::validate_post;
use super::workspace::Workspace;

const TIMEOUT: Duration = Duration::from_secs(15 * 60);

/// Exemple de format quand le jeu n'a encore aucun post.
const EXAMPLE_FALLBACK: &str = r##"{
  "id": "exemple-id",
  "pillar": "gameplay",
  "hook": "Accroche courte avec *un mot* coloré",
  "scenes": [
    { "image": "<id d'une capture>", "zone": "<zone de cette capture>", "seconds": 2.6 },
    { "image": "<id d'une capture>", "zone": "<zone>", "text": "Texte court de la scène", "seconds": 3 },
    { "image": "<id d'une capture>", "zone": "<zone>", "text": "Chute ou *appel*", "seconds": 2.6 }
  ],
  "caption": "Deux à quatre phrases qui donnent envie.",
  "question": "Une question qui fait commenter ?",
  "hashtags": ["#nichea", "#nicheb"],
  "youtubeTitle": "Titre YouTube Shorts sans hashtag"
}"##;

pub(super) fn skills_instruction(skills: &[String]) -> String {
    if skills.is_empty() {
        return String::new();
    }
    let list = skills.iter().map(|s| format!("`{s}`")).collect::<Vec<_>>().join(", ");
    format!(
        "## Méthode\nAvant d'écrire, charge avec l'outil Skill les skills marketing OpenClaudia {list}, \
         et applique leurs règles pour TikTok, Instagram Reels et YouTube Shorts (accroche dans les \
         3 premières secondes, appel au commentaire, hashtags de niche, équilibre des types de contenu). \
         Ces skills servent seulement à bien écrire : ne publie rien, n'appelle aucune API, et ignore leurs \
         consignes de format de livrable. Ta réponse finale suit uniquement le format JSON demandé plus bas.\n\n"
    )
}

/// Les dossiers de la médiathèque et leur note, avant la liste des visuels (vide sans dossier).
pub fn folders_note(game: &Game) -> String {
    if game.folders.is_empty() {
        return String::new();
    }
    let lines: Vec<String> =
        game.folders.iter().map(|f| if f.note.is_empty() { format!("- « {} »", f.name) } else { format!("- « {} » : {}", f.name, f.note) }).collect();
    format!("Dossiers de la médiathèque (rangés par l'utilisateur ; un post sur l'un d'eux prend ses visuels) :\n{}\n\n", lines.join("\n"))
}

fn build_prompt(ws: &Workspace, studio: &Studio, game: &Game, posts: &[Post], count: usize) -> Result<String> {
    let template = fs::read_to_string(ws.config().join("prompts/generate-posts.md")).context("Lecture de config/prompts/generate-posts.md")?;
    let images = game
        .images
        .iter()
        .filter(|(_, d)| d.is_usable())
        .map(|(id, d)| {
            let zones: Vec<&str> = d.zones.keys().map(String::as_str).collect();
            let kind = d.kind.as_deref().map(|k| format!(" [{k}]")).unwrap_or_default();
            let place = super::media::library::label(&game.folders, game.cards.get(id));
            let line = format!("- `{id}`{kind}{place} — zones : {} — {}", zones.join(", "), d.description);
            match &d.video {
                Some(v) => format!("{line}\n  {}", super::media::clip_summary(v)),
                None => line,
            }
        })
        .collect::<Vec<_>>()
        .join("\n");
    let images = folders_note(game) + &images;
    let recent =
        posts.iter().rev().take(30).map(|p| format!("- [{}] {} — {}", p.pillar, p.hook.replace('*', ""), p.youtube_title)).collect::<Vec<_>>().join("\n");
    let example = posts
        .iter()
        .find(|p| p.after.is_none() && p.days.is_none())
        .map(serde_json::to_string_pretty)
        .transpose()?
        .unwrap_or_else(|| EXAMPLE_FALLBACK.to_string());
    let ids = posts.iter().map(|p| p.id.as_str()).collect::<Vec<_>>().join(", ");
    let features = game.features.iter().map(|f| format!("- {f}")).collect::<Vec<_>>().join("\n");
    let language = super::locale::language_rule(&game.language);
    let rules = game.rules.iter().map(|r| format!("- {r}")).collect::<Vec<_>>().join("\n");
    let strategy = super::strategy::load(ws, &game.id);
    let from_strategy = strategy.content.as_ref().filter(|c| !c.pillars.is_empty()).map(|c| {
        let pillars: Vec<String> = c
            .pillars
            .iter()
            .map(|p| {
                let formats = if p.formats.is_empty() { String::new() } else { format!(" [modèles : {}]", p.formats.join(", ")) };
                let to = super::strategy::audiences::of_pillar(p);
                format!("`{}` {} ({} %{}{to}) : {}{formats}", p.id, p.name, p.share, if p.promotional { ", promotion" } else { "" }, p.description)
            })
            .collect();
        format!(
            "celle de la stratégie de contenu (méthode content-calendar) — {} ; mix {} % valeur / {} % promotion",
            pillars.join(" ; "),
            c.mix.value,
            c.mix.promo
        )
    });
    let pillar_ids = if game.pillar_ids.is_empty() { super::validate::PILLARS.join(", ") } else { game.pillar_ids.join(", ") };
    let pillar_guide = from_strategy.or_else(|| game.pillar_guide.clone()).unwrap_or_else(|| {
        "environ 30 % gameplay ou fonctionnalité, 25 % énigme (suivie de sa solution), 20 % humour ou POV, \
         15 % défi communauté, 10 % coulisses du développement indé"
            .to_string()
    });
    let product = config::product_md(ws, &game.id).unwrap_or_else(|| "(pas de fiche produit)".into());
    Ok(template
        .replace("{{LANGUAGE}}", &language)
        .replace("{{PRODUCT}}", &product)
        .replace("{{RULES}}", if rules.is_empty() { "- (aucune règle propre au jeu)" } else { &rules })
        .replace("{{PILLAR_GUIDE}}", &pillar_guide)
        .replace("{{PILLARS}}", &pillar_ids)
        .replace("{{STRATEGY}}", &{
            let b = super::strategy::brief(&strategy);
            if b.is_empty() {
                "(sections pas encore construites)".to_string()
            } else {
                b
            }
        })
        .replace("{{SKILLS}}", &skills_instruction(&studio.generation_skills))
        .replace("{{GAME_NAME}}", &game.name)
        .replace("{{PITCH}}", &game.pitch)
        .replace("{{FEATURES}}", &features)
        .replace("{{AUDIENCE}}", &game.audience)
        .replace("{{TONE}}", &game.tone_text())
        .replace("{{IMAGES}}", &images)
        .replace("{{RECENT}}", &recent)
        .replace("{{EXAMPLE}}", &example)
        .replace("{{TEMPLATES}}", &super::templates::guide())
        .replace("{{IDS}}", &ids)
        .replace("{{COUNT}}", &count.to_string()))
}

/// Lance `claude -p` sans conversation, avec seulement les outils donnés, et renvoie sa réponse.
/// Son coût va au compteur (`spend`).
pub async fn run_claude(spend: Spend<'_>, studio: &Studio, prompt: &str, tools: &str, allowed: &[String]) -> Result<String> {
    run_with(spend, studio, prompt, tools, allowed, None).await
}

/// `methods` : le dossier des méthodes marketing livrées avec l'app, quand Claude doit en charger.
async fn run_with(spend: Spend<'_>, studio: &Studio, prompt: &str, tools: &str, allowed: &[String], methods: Option<&Path>) -> Result<String> {
    let claude = bins::claude().ok_or_else(|| anyhow!("CLI « claude » introuvable (définis CLAUDE_BINARY)"))?;
    let mut cmd = Command::new(claude);
    cmd.args(["-p", "--output-format", "json", "--no-session-persistence", "--tools", tools]);
    if !allowed.is_empty() {
        cmd.args(["--allowedTools", &allowed.join(",")]);
    }
    if let Some(model) = &studio.claude_model {
        cmd.args(["--model", model]);
    }
    if let Some(dir) = methods {
        cmd.arg("--add-dir").arg(dir);
    }
    // Dossier neutre : pas de CLAUDE.md de projet qui viendrait parasiter la consigne.
    let mut child = cmd
        .current_dir(std::env::temp_dir())
        .env("PATH", bins::tool_path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("Lancement de claude")?;
    let mut stdin = child.stdin.take().context("stdin de claude")?;
    stdin.write_all(prompt.as_bytes()).await?;
    drop(stdin);
    let output = tokio::time::timeout(TIMEOUT, child.wait_with_output()).await.map_err(|_| anyhow!("claude n'a pas répondu en 15 minutes"))??;
    // Une ligne JSON : la réponse de Claude (`result`) et ce qu'elle a coûté.
    let stdout = String::from_utf8_lossy(&output.stdout);
    let v: Value = serde_json::from_str(stdout.trim()).unwrap_or(Value::Null);
    spend.note(&v);
    let answer = v["result"].as_str().map(String::from);
    if !output.status.success() || v["is_error"] == true {
        let err = answer.filter(|a| !a.trim().is_empty()).unwrap_or_else(|| String::from_utf8_lossy(&output.stderr).into_owned());
        bail!("claude a échoué ({}) : {}", output.status, err.chars().take(400).collect::<String>());
    }
    Ok(answer.unwrap_or_else(|| stdout.into_owned()))
}

pub(super) async fn ask_claude(spend: Spend<'_>, studio: &Studio, prompt: &str) -> Result<String> {
    // Seul outil autorisé : Skill, pour charger les skills OpenClaudia demandés.
    if studio.generation_skills.is_empty() {
        run_claude(spend, studio, prompt, "", &[]).await
    } else {
        run_with(spend, studio, prompt, "Skill", &["Skill".to_string()], Some(&super::skills::shipped_dir(spend.ws))).await
    }
}

/// Premier tableau JSON d'une réponse (Claude ajoute parfois une phrase autour).
pub fn json_array<T: serde::de::DeserializeOwned>(text: &str) -> Result<Vec<T>> {
    let start = text.find('[').ok_or_else(|| anyhow!("pas de tableau JSON dans la réponse"))?;
    let end = text.rfind(']').ok_or_else(|| anyhow!("tableau JSON non fermé"))?;
    if end <= start {
        bail!("réponse JSON incohérente");
    }
    serde_json::from_str(&text[start..=end]).context("JSON renvoyé par Claude invalide")
}

/// Demande `count` posts à Claude, garde ceux qui passent la validation.
pub async fn generate_posts(ws: &Workspace, studio: &Studio, game: &Game, posts: &[Post], count: usize, log: &mut Logger) -> Result<Vec<Post>> {
    let prompt = build_prompt(ws, studio, game, posts, count)?;
    log.info(format!("{} : écriture de {count} nouveaux posts par Claude…", game.name));
    let answer = ask_claude(Spend::new(ws, "posts").project(&game.id).units(count), studio, &prompt).await?;
    let candidates: Vec<Post> = json_array(&answer)?;
    let mut known: HashSet<String> = posts.iter().map(|p| p.id.clone()).collect();
    let mut accepted = Vec::new();
    for mut post in candidates {
        let errors = validate_post(game, &post, &known);
        if !errors.is_empty() {
            log.error(format!("Post généré écarté : {}", errors.join(" ; ")));
            continue;
        }
        post.source = Some("generated".into());
        post.created_at = Some(Utc::now().to_rfc3339());
        known.insert(post.id.clone());
        accepted.push(post);
    }
    if accepted.is_empty() {
        bail!("aucun des posts générés n'est valide");
    }
    Ok(accepted)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_array_from_noisy_answer() {
        let text = "Voici :\n[{\"id\":\"a\",\"pillar\":\"humour\",\"hook\":\"h\",\"scenes\":[],\"caption\":\"c\",\"youtubeTitle\":\"t\"}]\nBonne journée";
        let posts: Vec<Post> = json_array(text).unwrap();
        assert_eq!(posts.len(), 1);
        assert_eq!(posts[0].youtube_title, "t");
    }

    /// Appelle vraiment Claude (Haiku) : `cargo test --lib live_run_claude -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn live_run_claude_answers_and_notes_its_cost() {
        let mut studio = config::load_studio(&Workspace::locate().unwrap()).unwrap();
        studio.claude_model = Some("haiku".into());
        let root = std::env::temp_dir().join(format!("studio-live-cost-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let ws = Workspace { root };
        let answer = run_claude(Spend::new(&ws, "posts").project("jeu").units(1), &studio, "Réponds seulement : bonjour", "", &[]).await.unwrap();
        assert!(answer.to_lowercase().contains("bonjour"), "{answer}");
        let entries = super::super::costs::load(&ws);
        assert_eq!(entries.len(), 1);
        let e = &entries[0];
        assert!(e.usd > 0.0 && e.tokens.total() > 0, "{e:?}");
        assert_eq!((e.source.as_str(), e.project.as_deref(), e.units), ("posts", Some("jeu"), Some(1)));
        assert!(e.model.as_deref().is_some_and(|m| m.contains("haiku")), "{e:?}");
        let _ = fs::remove_dir_all(&ws.root);
    }
}
