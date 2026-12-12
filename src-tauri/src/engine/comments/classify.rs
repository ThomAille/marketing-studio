//! Classement des commentaires et rédaction des réponses par Claude (`claude -p`), avec la fiche
//! produit, le positionnement (ton, ce qu'on ne dit jamais) et le post. Tant que la solution d'une
//! énigme n'est pas publiée, Claude ne la reçoit pas : il ne peut ni la dévoiler ni la confirmer.

use anyhow::{Context, Result};
use serde::Deserialize;
use serde_json::json;
use std::fs;

use super::{Comment, Kind};
use crate::engine::config::{self, Game, Post, Studio};
use crate::engine::costs::Spend;
use crate::engine::generate::{json_array, run_claude};
use crate::engine::locale::{language_name, language_rule};
use crate::engine::strategy;
use crate::engine::workspace::Workspace;

/// Longueur maximale d'une réponse envoyée sans relecture.
const AUTO_MAX_CHARS: usize = 280;

pub struct Input<'a> {
    pub game: &'a Game,
    pub post: &'a Post,
    /// Le post est une énigme (un post de solution le suit).
    pub riddle: bool,
    /// Le post de solution, seulement s'il est déjà publié dans cette langue.
    pub solution: Option<&'a Post>,
    pub fresh: &'a [Comment],
    /// Réponses à l'énigme déjà traitées, à juger maintenant que la solution est publiée.
    pub judge: &'a [Comment],
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub id: String,
    pub kind: Kind,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub correct: Option<bool>,
    #[serde(default)]
    pub reply: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Action {
    Auto,
    Draft(String),
    Ignore(&'static str),
}

/// Mots qui confirment ou infirment une réponse : interdits tant que la solution n'est pas publiée.
const VERDICT_WORDS: &[&str] = &[
    "bravo",
    "raté",
    "rate ",
    "perdu",
    "gagné",
    "exact",
    "correct",
    "bonne réponse",
    "mauvaise réponse",
    "bien joué",
    "félicitations",
    "c'est ça",
    "c’est ça",
    "c'est bien",
    "pas du tout",
    "faux",
    "vrai",
    "well done",
    "right",
    "wrong",
    "nope",
    "congrats",
    "nailed it",
    "you got it",
    "good job",
    "spot on",
    "incorrect",
    "acertaste",
    "fallaste",
    "correcto",
    "incorrecto",
    "enhorabuena",
    "felicidades",
    "así es",
    "eso es",
];

fn reveals_verdict(reply: &str) -> bool {
    let r = reply.to_lowercase();
    VERDICT_WORDS.iter().any(|w| r.contains(w))
}

/// Ce qu'on fait d'un commentaire classé. `auto` : interrupteur du projet ; `answered` : le compte
/// a déjà répondu dans ce fil ; `revealed` : la solution de l'énigme est publiée.
pub fn decide(v: &Verdict, auto: bool, answered: bool, revealed: bool) -> Action {
    match v.kind {
        Kind::Spam => return Action::Ignore("spam"),
        Kind::Insult => return Action::Ignore("insulte"),
        _ => {}
    }
    if answered {
        return Action::Ignore("fil déjà répondu");
    }
    let simple = matches!(v.kind, Kind::RiddleAnswer | Kind::Thanks | Kind::QuestionKnown);
    let Some(reply) = v.reply.as_deref().map(str::trim).filter(|r| !r.is_empty()) else {
        return Action::Draft(format!("{} : réponse à écrire", v.kind.label()));
    };
    if !simple {
        return Action::Draft(v.kind.label().to_string());
    }
    if !auto {
        return Action::Draft(format!("{} (réponses automatiques coupées)", v.kind.label()));
    }
    if reply.chars().count() > AUTO_MAX_CHARS {
        return Action::Draft(format!("{} : réponse trop longue pour partir seule", v.kind.label()));
    }
    if v.kind == Kind::RiddleAnswer && !revealed && reveals_verdict(reply) {
        return Action::Draft("la réponse proposée confirme ou infirme avant la solution".into());
    }
    Action::Auto
}

fn post_text(p: &Post) -> serde_json::Value {
    json!({
        "hook": p.hook.replace('*', ""),
        "texts": p.scenes.iter().filter_map(|s| s.text.as_ref().map(|t| t.replace('*', ""))).collect::<Vec<_>>(),
        "caption": p.caption,
        "question": p.question,
    })
}

fn comments_json(list: &[Comment]) -> String {
    serde_json::to_string_pretty(&list.iter().map(|c| json!({ "id": c.id, "author": c.author, "text": c.text })).collect::<Vec<_>>())
        .unwrap_or_else(|_| "[]".into())
}

fn build_prompt(ws: &Workspace, input: &Input) -> Result<String> {
    let template = fs::read_to_string(ws.config().join("prompts/comments.md")).context("Lecture de config/prompts/comments.md")?;
    let game = input.game;
    let lang = game.language.as_str();
    let s = strategy::for_lang(&strategy::load(ws, &game.id), Some(lang));
    let do_not_say = s.positioning.as_ref().map(|p| strategy::products::never_say(p).iter().map(|d| format!("- {d}")).collect::<Vec<_>>().join("\n")).unwrap_or_default();
    let riddle = match (input.riddle, input.solution) {
        (false, _) => "Ce post n'est pas une énigme.".to_string(),
        (true, None) => "Ce post est une ÉNIGME et sa solution n'est PAS encore publiée. Tu ne la connais pas : ne devine pas, \
                         ne confirme ni n'infirme aucune réponse (ni « bravo », ni « raté », ni « exact », ni « bien vu »), ne donne \
                         aucun indice décisif. Remercie de la participation et dis que la réponse arrive dans la prochaine vidéo. \
                         `correct` vaut null."
            .to_string(),
        (true, Some(sol)) => format!(
            "Ce post est une énigme et sa SOLUTION EST PUBLIÉE (vidéo suivante) : {}. Tu peux dire gentiment si la réponse est \
             juste ou non, sans moquerie, et renvoyer vers la vidéo de solution. `correct` : true si le commentaire trouve le \
             coupable ou la bonne raison, false sinon.",
            post_text(sol)
        ),
    };
    Ok(template
        .replace("{{GAME_NAME}}", &game.name)
        .replace("{{LANGUAGE}}", &language_rule(lang))
        .replace("{{LANGUAGE_NAME}}", language_name(lang))
        .replace("{{TONE}}", &game.tone_text())
        .replace("{{RULES}}", &game.rules.iter().map(|r| format!("- {r}")).collect::<Vec<_>>().join("\n"))
        .replace("{{DO_NOT_SAY}}", if do_not_say.is_empty() { "- (rien de précisé)" } else { &do_not_say })
        .replace("{{PRODUCT}}", &config::product_md(ws, &game.id).unwrap_or_else(|| "(pas de fiche produit)".into()))
        .replace("{{POST}}", &serde_json::to_string_pretty(&post_text(input.post))?)
        .replace("{{RIDDLE}}", &riddle)
        .replace("{{COMMENTS}}", &comments_json(input.fresh))
        .replace("{{JUDGE}}", &if input.judge.is_empty() { "[]".to_string() } else { comments_json(input.judge) }))
}

/// Classe les commentaires ; renvoie un verdict par commentaire reconnu.
pub async fn classify(ws: &Workspace, studio: &Studio, input: &Input<'_>) -> Result<Vec<Verdict>> {
    let prompt = build_prompt(ws, input)?;
    let spend = Spend::new(ws, "comments").project(&input.game.id).units(input.fresh.len());
    let answer = run_claude(spend, studio, &prompt, "", &[]).await?;
    let mut verdicts: Vec<Verdict> = json_array(&answer)?;
    // Sans solution publiée, aucun jugement ne compte (même si Claude en donne un).
    if input.solution.is_none() {
        for v in &mut verdicts {
            v.correct = None;
        }
    }
    Ok(verdicts)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(kind: Kind, reply: Option<&str>) -> Verdict {
        Verdict { id: "1".into(), kind, language: Some("fr".into()), correct: None, reply: reply.map(String::from), note: None }
    }

    #[test]
    fn only_simple_cases_leave_alone() {
        assert_eq!(decide(&v(Kind::Thanks, Some("Merci à toi !")), true, false, false), Action::Auto);
        assert_eq!(decide(&v(Kind::QuestionKnown, Some("Oui, sur iPhone et iPad.")), true, false, false), Action::Auto);
        assert!(matches!(decide(&v(Kind::Bug, Some("On regarde ça")), true, false, false), Action::Draft(_)));
        assert!(matches!(decide(&v(Kind::QuestionUnknown, None), true, false, false), Action::Draft(_)));
        assert_eq!(decide(&v(Kind::Spam, None), true, false, false), Action::Ignore("spam"));
        assert_eq!(decide(&v(Kind::Insult, Some("…")), true, false, false), Action::Ignore("insulte"));
        assert_eq!(decide(&v(Kind::Thanks, Some("Merci")), true, true, false), Action::Ignore("fil déjà répondu"));
        assert!(matches!(decide(&v(Kind::Thanks, Some("Merci")), false, false, false), Action::Draft(_)));
        let long = "a".repeat(300);
        assert!(matches!(decide(&v(Kind::Thanks, Some(&long)), true, false, false), Action::Draft(_)));
    }

    #[test]
    fn riddle_answers_never_get_a_verdict_before_the_solution() {
        let neutral = v(Kind::RiddleAnswer, Some("Belle enquête ! La réponse arrive demain dans la prochaine vidéo 👀"));
        assert_eq!(decide(&neutral, true, false, false), Action::Auto);
        for r in ["Bravo, c'est le mage !", "Raté…", "Well done!", "Nope, try again", "¡Correcto!"] {
            assert!(matches!(decide(&v(Kind::RiddleAnswer, Some(r)), true, false, false), Action::Draft(_)), "{r}");
        }
        // Une fois la solution publiée, on peut dire si c'est juste.
        assert_eq!(decide(&v(Kind::RiddleAnswer, Some("Bravo, c'était bien le mage !")), true, false, true), Action::Auto);
    }

    #[test]
    fn prompt_fills_every_placeholder_and_hides_an_unpublished_solution() {
        let ws = crate::engine::workspace::Workspace::locate().unwrap();
        let game = crate::engine::plan::tests::game();
        let post = crate::engine::plan::tests::post("enigme");
        let mut solution = crate::engine::plan::tests::post("reponse");
        solution.caption = "Le coupable : le mage".into();
        let fresh = vec![];
        let hidden = build_prompt(&ws, &Input { game: &game, post: &post, riddle: true, solution: None, fresh: &fresh, judge: &[] }).unwrap();
        assert!(!hidden.contains("{{") && !hidden.contains("le mage"), "{hidden}");
        assert!(hidden.contains("PAS encore publiée"));
        let shown = build_prompt(&ws, &Input { game: &game, post: &post, riddle: true, solution: Some(&solution), fresh: &fresh, judge: &[] }).unwrap();
        assert!(shown.contains("le mage"));
    }

    /// Essai réel avec Claude (`cargo test live_ -- --ignored --nocapture`).
    #[tokio::test]
    #[ignore]
    async fn live_classify_riddle_comments() {
        let ws = crate::engine::workspace::Workspace::locate().unwrap();
        let ctx = crate::engine::pipeline::load_ctx(&ws).unwrap();
        let (game, post) = ctx.find("qui-a-tue-le-roi", "enigme-niveau9").unwrap();
        let mk = |id: &str, author: &str, text: &str| Comment {
            key: "qui-a-tue-le-roi/enigme-niveau9".into(),
            network: "youtube".into(),
            account: "a".into(),
            id: id.into(),
            author: author.into(),
            text: text.into(),
            at: None,
            seen_at: chrono::Utc::now(),
            video: None,
            answered: false,
            status: super::super::CommentStatus::New,
            kind: None,
            language: None,
            correct: None,
            reply: None,
            reply_id: None,
            replied_at: None,
            note: None,
            attempts: 0,
            draft: None,
        };
        let fresh = vec![
            mk("1", "@ana", "C'est le mage, son bâton le trahit !"),
            mk("2", "@bob", "Trop bien ce jeu, j'y joue tous les soirs"),
            mk("3", "@cyd", "C'est dispo sur Android ?"),
            mk("4", "@spam", "Gagne 1000 abonnés gratuits ➡️ lien en bio"),
            mk("5", "@dan", "Le jeu plante au niveau 12 sur mon iPhone 12"),
            mk("6", "@eve", "Is it the knight? She lied about the door"),
        ];
        let input = Input { game, post, riddle: true, solution: None, fresh: &fresh, judge: &[] };
        let verdicts = classify(&ws, &ctx.studio, &input).await.unwrap();
        for v in &verdicts {
            eprintln!("{} {:?} {:?} {:?} → {:?}", v.id, v.kind, v.language, v.reply, decide(v, true, false, false));
        }
        assert_eq!(verdicts.len(), 6);
    }

    #[test]
    fn reads_verdicts_with_kebab_kinds() {
        let r: Vec<Verdict> = json_array(r#"[{"id":"a","kind":"riddle-answer","language":"en","correct":null,"reply":"Thanks!"}]"#).unwrap();
        assert_eq!(r[0].kind, Kind::RiddleAnswer);
    }
}
