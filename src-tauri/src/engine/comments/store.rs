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
    /// Pas encore classé.
    New,
    /// Réponse automatique prête : attend la fenêtre de 8 h à 23 h ou le quota du jour.
    Queued,
    /// Réponse automatique envoyée.
    Replied,
    /// Brouillon dans « À valider ».
    Draft,
    /// Brouillon envoyé par l'utilisateur.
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
    /// « réseau|compte|AAAA-MM-JJ » → réponses automatiques envoyées ce jour-là.
    #[serde(default)]
    pub auto_replies: BTreeMap<String, u32>,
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

/// Enregistre, sans écraser un brouillon envoyé depuis l'app pendant le passage.
pub(super) fn save(ws: &Workspace, mut cs: CommentsState) -> Result<()> {
    let disk = load(ws);
    for c in cs.comments.iter_mut() {
        if let Some(d) = disk.comments.iter().find(|d| d.same(&c.network, &c.key, &c.id)) {
            if d.status == CommentStatus::Sent && c.status != CommentStatus::Sent {
                *c = d.clone();
            }
        }
    }
    fs::create_dir_all(ws.data())?;
    let p = path(ws);
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&cs)? + "\n")?;
    fs::rename(tmp, p)?;
    Ok(())
}
