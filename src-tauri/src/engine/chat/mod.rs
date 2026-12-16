//! Assistant marketing de l'app : Claude Code (`claude -p`) avec les skills OpenClaudia, comme
//! les discussions de nakiros-app. Claude demande l'accord de l'utilisateur pour ce que son mode
//! ne laisse pas passer, pose ses questions à choix et propose ses plans ; l'app les montre et
//! renvoie les réponses sur l'entrée standard de Claude. Une conversation par contexte (« studio »,
//! un projet et ses autres conversations `projet#id`, un contenu), reprise d'un message à l'autre
//! (`--resume`).

mod claude;
mod defaults;
pub mod files;
mod guard;
mod knowledge;
pub mod media;
mod prompt;
pub mod rights;
pub mod threads;
mod turn;

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tokio::sync::mpsc::UnboundedSender;
use tokio::sync::Notify;

use super::workspace::Workspace;
use super::{atelier, carousel, config, creation};
pub use defaults::{defaults, save_defaults, studio_model, with_defaults, Defaults};
pub use rights::Mode;
pub use turn::send;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Author {
    Human,
    Claude,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub question: String,
    pub header: String,
    pub options: Vec<QuestionOption>,
    pub multi_select: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuestionOption {
    pub label: String,
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuestionAnswer {
    pub question: String,
    pub answer: Option<String>,
}

/// Un élément de la conversation, dans l'ordre où il arrive.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Item {
    Text {
        author: Author,
        text: String,
        at: DateTime<Utc>,
        /// La méthode OpenClaudia lancée avec ce message.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        skill: Option<String>,
        /// Fichiers joints par l'utilisateur (copies dans data/chat/files).
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        files: Vec<String>,
    },
    /// Ce que Claude a fait : lu, cherché, modifié, lancé…
    Tool {
        action: String,
        target: String,
    },
    /// La réponse de l'utilisateur à une demande d'autorisation.
    Permission {
        tool: String,
        target: String,
        allowed: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        note: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        always: Option<String>,
    },
    Questions {
        questions: Vec<Question>,
    },
    Answers {
        answers: Vec<QuestionAnswer>,
    },
    /// Le plan proposé en mode Plan ; ouvert tant que rien n'a été dit depuis.
    Plan {
        plan: String,
    },
    /// Images, vidéos et sons arrivés dans un dossier `generated/` pendant le tour (le nom date des
    /// seules images de Codex : les conversations gardées l'utilisent).
    Images {
        files: Vec<String>,
    },
    Notice {
        text: String,
        #[serde(default)]
        error: bool,
    },
    /// Ce que le tour aurait coûté au prix de l'API Claude (voir costs.rs).
    Cost {
        usd: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        model: Option<String>,
        tokens: u64,
    },
}

impl Item {
    pub fn notice(text: impl Into<String>, error: bool) -> Self {
        Item::Notice { text: text.into(), error }
    }
}

/// Ce que l'app montre en direct pendant un tour.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ChatEvent {
    Delta {
        text: String,
    },
    Item {
        item: Item,
    },
    /// Claude demande à utiliser un outil : l'utilisateur autorise ou refuse.
    Permission {
        request_id: String,
        tool: String,
        target: String,
        /// Ce que Claude dit vouloir faire.
        description: Option<String>,
        /// Pour une modification : le texte remplacé et le nouveau, ou le début du fichier écrit.
        detail: Option<String>,
        warning: Option<String>,
        /// L'accord « Toujours » proposé pour une commande.
        suggestion: Option<String>,
        /// Une modification de fichier, que « Passer en Édition auto » laisserait passer.
        edit: bool,
        /// Une demande que « Passer en Auto » laisserait passer.
        auto: bool,
    },
    Question {
        request_id: String,
        questions: Vec<Question>,
    },
    /// Le mode a changé pendant le tour (« Passer en Édition auto »).
    Mode {
        mode: Mode,
    },
    Done {
        edited: bool,
    },
    Error {
        message: String,
    },
}

/// La réponse de l'utilisateur à une demande.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ChatAnswer {
    Permission {
        request_id: String,
        allowed: bool,
        note: Option<String>,
        /// Un accord « Toujours » à garder (commandes).
        always: Option<String>,
        /// « Passer en Édition auto » : autorise et change le mode de la conversation.
        #[serde(default)]
        switch_mode: Option<Mode>,
    },
    Question {
        request_id: String,
        answers: Option<Vec<String>>,
    },
}

impl ChatAnswer {
    fn request_id(&self) -> &str {
        match self {
            ChatAnswer::Permission { request_id, .. } | ChatAnswer::Question { request_id, .. } => request_id,
        }
    }
}

/// Ancien format (avant les demandes d'autorisation).
#[derive(Debug, Clone, Deserialize)]
struct LegacyMessage {
    role: String,
    text: String,
    at: DateTime<Utc>,
    #[serde(default)]
    tools: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStore {
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default, deserialize_with = "known_items")]
    pub items: Vec<Item>,
    /// Mode, modèle et réflexion choisis pour cette conversation.
    #[serde(default)]
    pub mode: Option<Mode>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
    #[serde(default, skip_serializing)]
    messages: Vec<LegacyMessage>,
}

/// Fichier de la conversation : data/chat/<contexte>.json, data/chat/conversations/<projet>/<id>.json
/// pour les suivantes d'un projet, data/chat/atelier/<projet>/<id>.json pour une vidéo de l'atelier,
/// data/chat/posts/<projet>/<id>.json pour un carrousel ou un post, data/chat/creer/<projet>.json
/// pour la conversation de création.
pub fn store_file(ws: &Workspace, context: &str) -> PathBuf {
    if let Some((project, id)) = threads::split(context) {
        return threads::file(ws, project, id);
    }
    if let Some(project) = creation::split_context(context) {
        return ws.data().join("chat").join("creer").join(format!("{project}.json"));
    }
    if let Some((project, id)) = carousel::split_context(context) {
        return ws.data().join("chat").join("posts").join(project).join(format!("{id}.json"));
    }
    match atelier::split_context(context) {
        Some((project, id)) => ws.data().join("chat").join("atelier").join(project).join(format!("{id}.json")),
        None => ws.data().join("chat").join(format!("{context}.json")),
    }
}

/// Le projet d'un contexte : « studio », un projet, ou le projet d'une conversation, d'une vidéo ou
/// d'un carrousel de l'atelier.
pub fn project_of(context: &str) -> &str {
    if let Some((project, _)) = threads::split(context) {
        return project;
    }
    if let Some(project) = creation::split_context(context) {
        return project;
    }
    if let Some((project, _)) = carousel::split_context(context) {
        return project;
    }
    atelier::split_context(context).map_or(context, |(project, _)| project)
}

pub fn check_context(ws: &Workspace, context: &str) -> Result<()> {
    if let Some(project) = creation::split_context(context) {
        if config::load_studio(ws)?.games.iter().any(|g| g == project) {
            return Ok(());
        }
        bail!("Projet inconnu : {project}");
    }
    if let Some((project, id)) = carousel::split_context(context) {
        if config::load_studio(ws)?.games.iter().any(|g| g == project) && carousel::exists(ws, project, id) {
            return Ok(());
        }
        bail!("Carrousel inconnu : {context}");
    }
    if let Some((project, id)) = atelier::split_context(context) {
        if config::load_studio(ws)?.games.iter().any(|g| g == project) && atelier::exists(ws, project, id) {
            return Ok(());
        }
        bail!("Vidéo inconnue : {context}");
    }
    let project = threads::split(context).map_or(context, |(project, _)| project);
    if project == "studio" || config::load_studio(ws)?.games.iter().any(|g| g == project) {
        Ok(())
    } else {
        bail!("Projet inconnu : {project}")
    }
}

fn convert(old: Vec<LegacyMessage>) -> Vec<Item> {
    let mut items = Vec::new();
    for m in old {
        match m.role.as_str() {
            "user" => items.push(Item::Text { author: Author::Human, text: m.text, at: m.at, skill: None, files: vec![] }),
            "assistant" => {
                items.extend(m.tools.into_iter().map(|t| Item::Tool { action: "other".into(), target: t }));
                items.push(Item::Text { author: Author::Claude, text: m.text, at: m.at, skill: None, files: vec![] });
            }
            _ => items.push(Item::notice(m.text, false)),
        }
    }
    items
}

/// Un élément qu'une autre version de l'app a écrit et que celle-ci ne connaît pas est laissé de côté :
/// le reste de la conversation se relit.
fn known_items<'de, D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Vec<Item>, D::Error> {
    let raw: Vec<serde_json::Value> = Vec::deserialize(d)?;
    Ok(raw.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect())
}

pub fn load_store(ws: &Workspace, context: &str) -> ChatStore {
    let path = store_file(ws, context);
    let Ok(text) = fs::read_to_string(&path) else {
        return ChatStore::default();
    };
    let mut store: ChatStore = match serde_json::from_str(&text) {
        Ok(store) => store,
        Err(e) => {
            // Illisible : mise de côté (<id>.json.illisible), pas écrasée par la prochaine sauvegarde.
            let aside = path.with_extension("json.illisible");
            let _ = fs::rename(&path, &aside);
            eprintln!("Conversation illisible, mise de côté : {} ({e})", aside.display());
            ChatStore::default()
        }
    };
    if store.items.is_empty() && !store.messages.is_empty() {
        store.items = convert(std::mem::take(&mut store.messages));
    }
    store
}

pub(crate) fn save_store(ws: &Workspace, context: &str, store: &ChatStore) -> Result<()> {
    let path = store_file(ws, context);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(store)?)?;
    fs::rename(tmp, path)?;
    Ok(())
}

fn update_store(ws: &Workspace, context: &str, f: impl FnOnce(&mut ChatStore)) -> Result<ChatStore> {
    let mut store = load_store(ws, context);
    f(&mut store);
    save_store(ws, context, &store)?;
    Ok(store)
}

/// La conversation `from` devient celle de `to` (un contenu tout juste créé), qui la reprend avec ses
/// propres consignes ; `from` repart de zéro. Rien ne bouge si `from` est vide ou `to` déjà commencée.
pub fn adopt(ws: &Workspace, from: &str, to: &str) -> Result<bool> {
    let store = load_store(ws, from);
    if store.items.is_empty() || store_file(ws, to).exists() {
        return Ok(false);
    }
    save_store(ws, to, &store)?;
    reset(ws, from)?;
    Ok(true)
}

/// Nouvelle conversation : l'historique repart de zéro, les choix (mode, modèle) restent.
pub fn reset(ws: &Workspace, context: &str) -> Result<()> {
    update_store(ws, context, |s| {
        s.session_id = None;
        s.items.clear();
    })
    .map(|_| ())
}

pub fn set_mode(ws: &Workspace, context: &str, mode: Mode) -> Result<()> {
    check_context(ws, context)?;
    update_store(ws, context, |s| s.mode = Some(mode)).map(|_| ())
}

/// Un modèle comme la ligne de commande le prend (`opus`, `claude-opus-5-5`), une réflexion en minuscules.
pub(crate) fn valid_choice(value: &Option<String>, effort: bool) -> bool {
    value.as_deref().is_none_or(|v| {
        !v.is_empty()
            && v.len() <= 100
            && !v.starts_with('-')
            && v.chars().all(|c| if effort { c.is_ascii_lowercase() } else { c.is_ascii_alphanumeric() || "-_.:[]".contains(c) })
    })
}

pub fn set_choice(ws: &Workspace, context: &str, model: Option<String>, effort: Option<String>) -> Result<()> {
    check_context(ws, context)?;
    if !valid_choice(&model, false) || !valid_choice(&effort, true) {
        bail!("Modèle ou réflexion invalide");
    }
    update_store(ws, context, |s| {
        s.model = model;
        s.effort = effort;
    })
    .map(|_| ())
}

/// Le tour en cours, partagé entre la commande qui l'a lancé et celles qui y répondent.
#[derive(Default)]
pub struct Live {
    busy: AtomicBool,
    pub cancel: Notify,
    inner: Mutex<LiveInner>,
}

#[derive(Default)]
struct LiveInner {
    context: Option<String>,
    answers: Option<UnboundedSender<ChatAnswer>>,
    pending: Vec<ChatEvent>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveStatus {
    pub busy: bool,
    pub context: Option<String>,
    /// Les demandes qui attendent l'utilisateur (à remontrer après un rechargement).
    pub pending: Vec<ChatEvent>,
}

impl Live {
    /// Réserve l'assistant pour un tour ; faux s'il répond déjà.
    pub fn try_start(&self) -> bool {
        !self.busy.swap(true, Ordering::SeqCst)
    }

    pub fn is_busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst)
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, LiveInner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn begin(&self, context: &str, answers: UnboundedSender<ChatAnswer>) {
        let mut inner = self.lock();
        inner.context = Some(context.to_string());
        inner.answers = Some(answers);
        inner.pending.clear();
    }

    pub fn finish(&self) {
        let mut inner = self.lock();
        inner.context = None;
        inner.answers = None;
        inner.pending.clear();
        self.busy.store(false, Ordering::SeqCst);
    }

    fn add_pending(&self, event: ChatEvent) {
        self.lock().pending.push(event);
    }

    fn remove_pending(&self, id: &str) {
        self.lock().pending.retain(|e| {
            !matches!(e,
            ChatEvent::Permission { request_id, .. } | ChatEvent::Question { request_id, .. } if request_id == id)
        });
    }

    /// Transmet la réponse de l'utilisateur au tour en cours.
    pub fn answer(&self, answer: ChatAnswer) -> Result<()> {
        let inner = self.lock();
        let known = inner.pending.iter().any(|e| {
            matches!(e,
            ChatEvent::Permission { request_id, .. } | ChatEvent::Question { request_id, .. } if request_id == answer.request_id())
        });
        if !known {
            bail!("Cette demande n'attend plus de réponse");
        }
        inner.answers.as_ref().ok_or_else(|| anyhow!("Aucune réponse en cours"))?.send(answer).map_err(|_| anyhow!("La réponse est terminée"))
    }

    pub fn status(&self) -> LiveStatus {
        let inner = self.lock();
        LiveStatus { busy: self.is_busy(), context: inner.context.clone(), pending: inner.pending.clone() }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_conversations_become_items() {
        let json = r#"{"sessionId":"s","messages":[
            {"role":"user","text":"Bonjour","at":"2026-11-28T10:00:00Z"},
            {"role":"assistant","text":"Salut","at":"2026-11-28T10:00:05Z","tools":["Lecture de product.md"]}]}"#;
        let mut store: ChatStore = serde_json::from_str(json).unwrap();
        store.items = convert(std::mem::take(&mut store.messages));
        assert_eq!(store.items.len(), 3);
        assert!(matches!(&store.items[1], Item::Tool { target, .. } if target == "Lecture de product.md"));
        let saved = serde_json::to_value(&store).unwrap();
        assert!(saved.get("messages").is_none());
        assert_eq!(saved["items"][0]["kind"], "text");
        assert_eq!(saved["items"][0]["author"], "human");
    }

    #[test]
    fn answers_are_read_as_the_app_sends_them() {
        let a: ChatAnswer =
            serde_json::from_str(r#"{"kind":"permission","requestId":"r1","allowed":true,"note":null,"always":"npm *","switchMode":"editAuto"}"#).unwrap();
        assert!(matches!(a, ChatAnswer::Permission { switch_mode: Some(Mode::EditAuto), .. }));
        let event = serde_json::to_value(ChatEvent::Question { request_id: "q".into(), questions: vec![] }).unwrap();
        assert_eq!(event["requestId"], "q");
        assert!(!valid_choice(&Some("--bad".into()), false));
        assert!(valid_choice(&Some("claude-opus-5-5[1m]".into()), false));
    }

    #[test]
    fn a_conversation_is_never_wiped_by_what_it_cannot_read() {
        let ws = Workspace { root: std::env::temp_dir().join(format!("studio-chat-store-{}", std::process::id())) };
        let path = store_file(&ws, "studio");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        // Un élément d'une autre version : le reste se relit.
        fs::write(
            &path,
            r#"{"sessionId":"s","items":[
            {"kind":"text","author":"human","text":"Bonjour","at":"2026-12-12T10:00:00Z"},
            {"kind":"futur","what":1},
            {"kind":"notice","text":"ok"}]}"#,
        )
        .unwrap();
        let store = load_store(&ws, "studio");
        assert_eq!(store.session_id.as_deref(), Some("s"));
        assert_eq!(store.items.len(), 2);
        // Illisible : mis de côté, pas écrasé.
        fs::write(&path, "{ pas du json").unwrap();
        assert!(load_store(&ws, "studio").items.is_empty());
        assert_eq!(fs::read_to_string(path.with_extension("json.illisible")).unwrap(), "{ pas du json");
        assert!(!path.exists());
        let _ = fs::remove_dir_all(&ws.root);
    }
}
