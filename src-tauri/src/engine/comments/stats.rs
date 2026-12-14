//! Ce que les commentaires apprennent au bilan, et les réglages des réponses automatiques.

use anyhow::{Context, Result};
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;

use super::{load, Comment, CommentStatus, Kind};
use crate::engine::config;
use crate::engine::connections;
use crate::engine::workspace::Workspace;

/// Réglages des commentaires : interrupteur par projet et connexions à refaire.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentSettings {
    pub projects: Vec<ProjectReplies>,
    /// Connexions faites avant les commentaires : à refaire pour lire et répondre.
    pub reconnect: Vec<Reconnect>,
    /// Chrome est ouvert (TikTok passe par Claude dans Chrome).
    pub chrome: bool,
    pub daily_max: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectReplies {
    pub id: String,
    pub name: String,
    pub color: String,
    pub auto_replies: bool,
    pub comment_triage: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reconnect {
    pub network: String,
    pub account: String,
    pub name: String,
}

pub fn settings(ws: &Workspace) -> Result<CommentSettings> {
    let studio = config::load_studio(ws)?;
    let projects = studio
        .games
        .iter()
        .filter_map(|id| config::load_game(ws, id).ok())
        .map(|g| ProjectReplies {
            color: g.color.clone().unwrap_or_else(|| g.brand.gold.clone()),
            id: g.id,
            name: g.name,
            auto_replies: g.auto_replies,
            comment_triage: g.comment_triage,
        })
        .collect();
    let mut reconnect = Vec::new();
    for (network, accounts) in connections::status(ws).connections {
        for (account, conn) in accounts {
            if connections::needs_reconnect(&network, &conn) {
                reconnect.push(Reconnect { network: network.clone(), account, name: conn.name });
            }
        }
    }
    Ok(CommentSettings { projects, reconnect, chrome: super::chrome::available(), daily_max: super::DAILY_AUTO_MAX })
}

/// Interrupteur « réponses automatiques » d'un projet (game.json › autoReplies).
/// Réponses automatiques : elles demandent le tri, qui s'allume avec elles.
pub fn set_auto_replies(ws: &Workspace, game_id: &str, on: bool) -> Result<()> {
    if on {
        write_flags(ws, game_id, &[("autoReplies", true), ("commentTriage", true)])
    } else {
        write_flags(ws, game_id, &[("autoReplies", false)])
    }
}

/// Tri des commentaires par Iris : le couper coupe aussi les réponses automatiques.
pub fn set_comment_triage(ws: &Workspace, game_id: &str, on: bool) -> Result<()> {
    if on {
        write_flags(ws, game_id, &[("commentTriage", true)])
    } else {
        write_flags(ws, game_id, &[("commentTriage", false), ("autoReplies", false)])
    }
}

fn write_flags(ws: &Workspace, game_id: &str, flags: &[(&str, bool)]) -> Result<()> {
    let path = ws.game_dir(game_id).join("game.json");
    let text = fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()))?;
    let mut v: serde_json::Value = serde_json::from_str(&text)?;
    for (k, on) in flags {
        v[*k] = serde_json::Value::Bool(*on);
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&v)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

/// Ce que les commentaires apprennent au bilan d'un projet.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentStats {
    pub total: usize,
    pub by_kind: Vec<(String, usize)>,
    pub auto_replied: usize,
    pub to_validate: usize,
    pub riddles: Vec<RiddleStat>,
    /// Questions posées (les plus récentes d'abord).
    pub questions: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RiddleStat {
    pub post: String,
    pub found: usize,
    pub missed: usize,
    pub pending: usize,
}

pub fn stats(ws: &Workspace, game_id: &str) -> CommentStats {
    let cs = load(ws);
    let mine: Vec<&Comment> = cs.comments.iter().filter(|c| c.game_id() == game_id).collect();
    let mut kinds: BTreeMap<Kind, usize> = BTreeMap::new();
    let mut riddles: BTreeMap<String, RiddleStat> = BTreeMap::new();
    for c in &mine {
        if let Some(k) = c.kind {
            *kinds.entry(k).or_default() += 1;
        }
        if c.kind == Some(Kind::RiddleAnswer) {
            let post = c.key.split_once('/').map_or(c.key.clone(), |(_, p)| p.to_string());
            let r = riddles.entry(post.clone()).or_insert(RiddleStat { post, found: 0, missed: 0, pending: 0 });
            match c.correct {
                Some(true) => r.found += 1,
                Some(false) => r.missed += 1,
                None => r.pending += 1,
            }
        }
    }
    let mut questions: Vec<&Comment> = mine.iter().copied().filter(|c| matches!(c.kind, Some(Kind::QuestionKnown | Kind::QuestionUnknown))).collect();
    questions.sort_by_key(|q| std::cmp::Reverse(q.seen_at));
    CommentStats {
        total: mine.len(),
        by_kind: kinds.into_iter().map(|(k, n)| (k.label().to_string(), n)).collect(),
        auto_replied: mine.iter().filter(|c| c.status == CommentStatus::Replied).count(),
        to_validate: mine.iter().filter(|c| c.status == CommentStatus::Draft).count(),
        riddles: riddles.into_values().collect(),
        questions: questions.into_iter().take(12).map(|c| c.text.chars().take(200).collect()).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::super::{store::save, CommentsState};
    use super::*;
    use chrono::Utc;
    use std::fs;

    #[test]
    fn stats_count_riddles_and_questions() {
        let root = std::env::temp_dir().join(format!("comments-test-{}", std::process::id()));
        fs::create_dir_all(root.join("data")).unwrap();
        let ws = Workspace { root: root.clone() };
        let mk = |id: &str, key: &str, kind: Kind, correct: Option<bool>, status: CommentStatus| Comment {
            key: key.into(),
            network: "youtube".into(),
            account: "a".into(),
            id: id.into(),
            author: "@x".into(),
            text: format!("texte {id}"),
            at: None,
            seen_at: Utc::now(),
            video: None,
            answered: false,
            status,
            kind: Some(kind),
            language: None,
            correct,
            reply: None,
            reply_id: None,
            replied_at: None,
            note: None,
            attempts: 0,
            draft: None,
        };
        let cs = CommentsState {
            comments: vec![
                mk("1", "jeu/enigme", Kind::RiddleAnswer, Some(true), CommentStatus::Replied),
                mk("2", "jeu@en/enigme", Kind::RiddleAnswer, Some(false), CommentStatus::Replied),
                mk("3", "jeu/enigme", Kind::RiddleAnswer, None, CommentStatus::Queued),
                mk("4", "jeu/autre", Kind::QuestionUnknown, None, CommentStatus::Draft),
                mk("5", "jeu2/autre", Kind::Thanks, None, CommentStatus::Replied),
            ],
            ..Default::default()
        };
        save(&ws, cs).unwrap();
        let s = stats(&ws, "jeu");
        assert_eq!(s.total, 4);
        assert_eq!((s.riddles[0].found, s.riddles[0].missed, s.riddles[0].pending), (1, 1, 1));
        assert_eq!(s.questions, vec!["texte 4".to_string()]);
        assert_eq!((s.auto_replied, s.to_validate), (2, 1));
        let _ = fs::remove_dir_all(root);
    }
}
