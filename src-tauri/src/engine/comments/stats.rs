//! Ce que les commentaires apprennent au bilan d'un projet, et les connexions à refaire pour les lire.

use anyhow::Result;
use serde::Serialize;
use std::collections::BTreeMap;

use super::{load, Comment, CommentStatus, Kind};
use crate::engine::connections;
use crate::engine::workspace::Workspace;

/// Connexions faites avant la lecture des commentaires : à refaire pour les lire et y répondre.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentSettings {
    pub reconnect: Vec<Reconnect>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reconnect {
    pub network: String,
    pub account: String,
    pub name: String,
}

pub fn settings(ws: &Workspace) -> Result<CommentSettings> {
    let mut reconnect = Vec::new();
    for (network, accounts) in connections::status(ws).connections {
        for (account, conn) in accounts {
            if connections::needs_reconnect(&network, &conn) {
                reconnect.push(Reconnect { network: network.clone(), account, name: conn.name });
            }
        }
    }
    Ok(CommentSettings { reconnect })
}

/// Ce que les commentaires apprennent au bilan d'un projet.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentStats {
    pub total: usize,
    pub by_kind: Vec<(String, usize)>,
    /// Réponses parties (validées, ou automatiques avant la 0.5.4).
    pub replied: usize,
    pub to_validate: usize,
    /// Commentaires qu'Iris n'a pas encore lus (« Analyser les commentaires »).
    pub to_analyze: usize,
    /// Dernier bilan écrit par Iris.
    pub report: Option<super::report::Report>,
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
        replied: mine.iter().filter(|c| matches!(c.status, CommentStatus::Replied | CommentStatus::Sent)).count(),
        to_validate: mine.iter().filter(|c| c.status == CommentStatus::Draft).count(),
        to_analyze: super::analyze::pending(ws, game_id),
        report: super::report::load(ws, game_id),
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
        assert_eq!((s.replied, s.to_validate, s.to_analyze), (2, 1, 0));
        assert!(s.report.is_none());
        let _ = fs::remove_dir_all(root);
    }
}
