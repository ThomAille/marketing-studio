//! Commentaires connus et leur sort : data/comments.json.

use anyhow::Result;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;

use crate::engine::workspace::Workspace;

/// Commentaire racine lu sur un réseau.
#[derive(Debug, Clone, PartialEq)]
pub struct RemoteComment {
    pub id: String,
    pub author: String,
    pub text: String,
    pub at: Option<DateTime<Utc>>,
    /// Le compte a déjà répondu dans ce fil.
    pub answered: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    RiddleAnswer,
    Thanks,
    QuestionKnown,
    QuestionUnknown,
    Bug,
    Criticism,
    Sensitive,
    Spam,
    Insult,
    Other,
}

impl Kind {
    pub fn label(self) -> &'static str {
        match self {
            Kind::RiddleAnswer => "réponse à l'énigme",
            Kind::Thanks => "merci ou compliment",
            Kind::QuestionKnown => "question (réponse dans la fiche)",
            Kind::QuestionUnknown => "question sans réponse connue",
            Kind::Bug => "bug",
            Kind::Criticism => "critique",
            Kind::Sensitive => "sujet sensible",
            Kind::Spam => "spam",
            Kind::Insult => "insulte",
            Kind::Other => "autre",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CommentStatus {
    /// Tout juste lu : son brouillon « À valider » s'écrit dans le même passage.
    New,
    /// Ancienne réponse automatique en attente (avant la 0.5.4) : devient une réponse proposée.
    Queued,
    /// Ancienne réponse automatique envoyée (avant la 0.5.4).
    Replied,
    /// Brouillon dans « À valider » : tel quel, ou avec la réponse proposée par Iris.
    Draft,
    /// Réponse validée et envoyée par l'utilisateur.
    Sent,
    /// Spam, insulte, fil déjà répondu : rien à faire.
    Ignored,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Comment {
    /// Clé d'état du post : `jeu/post` ou `jeu@lang/post`.
    pub key: String,
    pub network: String,
    /// Compte connecté qui a publié la vidéo.
    pub account: String,
    pub id: String,
    pub author: String,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<DateTime<Utc>>,
    pub seen_at: DateTime<Utc>,
    /// TikTok : adresse de la vidéo (pour répondre dans Chrome).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub video: Option<String>,
    #[serde(default)]
    pub answered: bool,
    pub status: CommentStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<Kind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    /// Réponse à une énigme : trouvée ou ratée (connu une fois la solution publiée).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub correct: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replied_at: Option<DateTime<Utc>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default)]
    pub attempts: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draft: Option<String>,
}

impl Comment {
    pub(super) fn same(&self, network: &str, key: &str, id: &str) -> bool {
        self.network == network && self.key == key && self.id == id
    }

    pub fn game_id(&self) -> &str {
        crate::engine::locale::split_unit(self.key.split_once('/').map_or(self.key.as_str(), |(u, _)| u)).0
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentsState {
    #[serde(default)]
    pub comments: Vec<Comment>,
    /// « réseau|clé » → dernière lecture.
    #[serde(default)]
    pub checks: BTreeMap<String, DateTime<Utc>>,
    /// TikTok : clé du post → nombre de commentaires (API) lors de la dernière lecture dans Chrome.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub tiktok_counts: BTreeMap<String, u64>,
}

pub(super) fn path(ws: &Workspace) -> std::path::PathBuf {
    ws.data().join("comments.json")
}

pub fn load(ws: &Workspace) -> CommentsState {
    fs::read_to_string(path(ws)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Où en est un commentaire : d'une copie à l'autre, la plus avancée l'emporte.
fn progress(c: &Comment) -> u8 {
    match c.status {
        CommentStatus::Sent | CommentStatus::Replied => 4,
        CommentStatus::Ignored => 3,
        CommentStatus::Draft | CommentStatus::Queued if c.kind.is_some() => 3,
        CommentStatus::Draft | CommentStatus::Queued => 2,
        CommentStatus::New => 1,
    }
}

/// Réunit la copie de ce passage et celle du disque : un passage de 15 minutes et une analyse
/// peuvent tourner en même temps, aucun n'efface ce que l'autre a lu, classé ou envoyé.
fn merge(mine: CommentsState, disk: CommentsState) -> CommentsState {
    let mut out = mine;
    for d in disk.comments {
        match out.comments.iter_mut().find(|c| c.same(&d.network, &d.key, &d.id)) {
            Some(c) => {
                let answered = c.answered || d.answered;
                let correct = c.correct.or(d.correct);
                if progress(&d) > progress(c) {
                    *c = d;
                }
                c.answered = answered;
                c.correct = correct;
            }
            None => out.comments.push(d),
        }
    }
    for (k, at) in disk.checks {
        let e = out.checks.entry(k).or_insert(at);
        *e = (*e).max(at);
    }
    for (k, n) in disk.tiktok_counts {
        out.tiktok_counts.entry(k).or_insert(n);
    }
    out
}

/// Enregistre, réuni avec ce qu'un autre passage a écrit entre-temps.
pub(super) fn save(ws: &Workspace, cs: CommentsState) -> Result<()> {
    let cs = merge(cs, load(ws));
    fs::create_dir_all(ws.data())?;
    let p = path(ws);
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&cs)? + "\n")?;
    fs::rename(tmp, p)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(id: &str, status: CommentStatus) -> Comment {
        crate::engine::comments::tests::comment(id, "texte", status)
    }

    #[test]
    fn merging_keeps_the_most_advanced_copy_and_both_sides_comments() {
        let mut classified = c("1", CommentStatus::Draft);
        classified.kind = Some(Kind::Thanks);
        classified.reply = Some("Merci !".into());
        let mine = CommentsState { comments: vec![classified, c("2", CommentStatus::Draft)], ..Default::default() };
        let mut sent = c("2", CommentStatus::Sent);
        sent.answered = true;
        let disk = CommentsState { comments: vec![c("1", CommentStatus::Draft), sent, c("3", CommentStatus::Draft)], ..Default::default() };
        let out = merge(mine, disk);
        assert_eq!(out.comments.len(), 3, "le commentaire lu par l'autre passage reste");
        assert_eq!(out.comments[0].kind, Some(Kind::Thanks), "le classement d'Iris n'est pas écrasé par une copie plus ancienne");
        assert_eq!(out.comments[1].status, CommentStatus::Sent, "une réponse envoyée l'emporte");
        assert!(out.comments[1].answered);
    }
}
