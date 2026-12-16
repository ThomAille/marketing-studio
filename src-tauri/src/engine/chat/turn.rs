//! Un tour de conversation : Claude lancé avec les droits du mode (`--permission-prompt-tool
//! stdio`), ses événements lus, ses demandes montrées à l'utilisateur et les réponses renvoyées
//! sur son entrée standard, qui reste ouverte jusqu'au résultat. Une modification qui casse la
//! configuration est annulée à la fin du tour.

use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::PathBuf;
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{ChildStdin, Command};
use tokio::sync::mpsc;

use super::super::config::{self, Studio};
use super::super::pipeline::load_ctx;
use super::super::workspace::Workspace;
use super::super::{atelier, bins, carousel, costs, skills, strategy, toolbox};
use super::claude::{
    allow, claude_args, control_response, deny, detail, questions_of, short, target, user_message, Setup, PLAN_ANSWER, PLAN_TOOL, QUESTION_TOOL,
};
use super::rights::{self, Decision, Mode};
use super::{check_context, media, project_of, prompt, set_mode, update_store, Author, ChatAnswer, ChatEvent, Item, Live, Question, QuestionAnswer};

/// Copie des fichiers que l'assistant modifie le plus souvent, pour annuler ce qui casse la configuration.
fn snapshot(ws: &Workspace, studio: &Studio) -> BTreeMap<PathBuf, String> {
    let mut files = BTreeMap::new();
    let mut add = |path: PathBuf| {
        if let Ok(text) = fs::read_to_string(&path) {
            files.insert(path, text);
        }
    };
    add(ws.config().join("studio.json"));
    for id in &studio.games {
        let dir = ws.game_dir(id);
        for sub in [strategy::dir(&dir), dir.join("drafts")] {
            for entry in fs::read_dir(&sub).into_iter().flatten().flatten() {
                add(entry.path());
            }
        }
        for name in ["game.json", "posts.json", "media.json", "product.md"] {
            add(dir.join(name));
        }
    }
    files
}

enum Pending {
    Permission { tool: String, target: String, input: Value },
    Question { questions: Vec<Question>, input: Value },
}

/// Un tour en cours : la conversation où il écrit, et l'entrée standard de Claude.
struct Turn<'a, E: Fn(ChatEvent)> {
    ws: &'a Workspace,
    live: &'a Live,
    context: &'a str,
    emit: &'a E,
    stdin: Option<ChildStdin>,
    mode: Mode,
    interactive: bool,
    pending: HashMap<String, Pending>,
    /// Projets du contexte, et médias de leurs dossiers `generated/` déjà montrés (avec leur date).
    games: Vec<String>,
    seen: BTreeMap<PathBuf, u64>,
}

impl<E: Fn(ChatEvent)> Turn<'_, E> {
    fn push(&self, item: Item) {
        let _ = update_store(self.ws, self.context, |s| s.items.push(item.clone()));
        (self.emit)(ChatEvent::Item { item });
    }

    /// Montre les images, vidéos et sons arrivés dans un dossier `generated/` depuis la dernière fois.
    fn new_media(&mut self, last: bool) {
        let files = media::fresh(self.ws, &self.games, &mut self.seen, last);
        if !files.is_empty() {
            self.push(Item::Images { files });
        }
    }

    async fn write(&mut self, line: String) {
        if let Some(stdin) = self.stdin.as_mut() {
            let ok = stdin.write_all(line.as_bytes()).await.is_ok() && stdin.write_all(b"\n").await.is_ok();
            if !ok || stdin.flush().await.is_err() {
                self.stdin = None;
            }
        }
    }

    async fn request(&mut self, v: &Value) {
        let Some(id) = v["request_id"].as_str().map(String::from) else {
            return;
        };
        let request = &v["request"];
        let tool = request["tool_name"].as_str().unwrap_or_default().to_string();
        let input = request["input"].clone();
        if tool == PLAN_TOOL {
            let mut plan = input["plan"].as_str().unwrap_or_default().trim().to_string();
            if plan.is_empty() {
                if let Some(path) = input["planFilePath"].as_str() {
                    plan = fs::read_to_string(path).unwrap_or_default().trim().to_string();
                }
            }
            if plan.is_empty() {
                plan = "_Iris n'a pas détaillé son plan : il est dans son dernier message._".into();
            }
            self.push(Item::Plan { plan });
            return self.write(control_response(&id, deny(PLAN_ANSWER))).await;
        }
        if tool == QUESTION_TOOL {
            if let Some(questions) = questions_of(&input).filter(|_| self.interactive) {
                // Ce sur quoi porte la question doit être sous les yeux de l'utilisateur.
                self.new_media(true);
                self.push(Item::Questions { questions: questions.clone() });
                let event = ChatEvent::Question { request_id: id.clone(), questions: questions.clone() };
                self.live.add_pending(event.clone());
                (self.emit)(event);
                self.pending.insert(id, Pending::Question { questions, input });
                return;
            }
            return self.write(control_response(&id, deny("Personne ne peut répondre à cette question ici."))).await;
        }
        let decision = rights::decide(self.mode, &tool, &input, &self.ws.root, &rights::patterns(self.ws));
        let (warning, suggestion) = match decision {
            Decision::Allow => return self.write(control_response(&id, allow(&input))).await,
            Decision::Refuse(why) => return self.write(control_response(&id, deny(why))).await,
            Decision::Ask { warning, suggestion } => (warning, suggestion),
        };
        if !self.interactive {
            let refusal = "Personne ne peut valider ici (ligne de commande) : propose le changement en texte.";
            return self.write(control_response(&id, deny(refusal))).await;
        }
        let (_, target) = target(&tool, &input, &self.ws.root);
        let description = request["description"].as_str().or_else(|| input["description"].as_str()).map(String::from);
        let edit = rights::is_file_tool(&tool) && self.mode == Mode::Manual && rights::edits_config(&input, &self.ws.root);
        let auto = self.mode != Mode::Auto
            && rights::decide(Mode::Auto, &tool, &input, &self.ws.root, &rights::patterns(self.ws)) == Decision::Allow;
        let event = ChatEvent::Permission {
            request_id: id.clone(),
            tool: tool.clone(),
            target: target.clone(),
            description,
            detail: detail(&tool, &input),
            warning,
            suggestion,
            edit,
            auto,
        };
        self.live.add_pending(event.clone());
        (self.emit)(event);
        self.pending.insert(id, Pending::Permission { tool, target, input });
    }

    async fn answer(&mut self, answer: ChatAnswer) {
        match answer {
            ChatAnswer::Permission { request_id, allowed, note, always, switch_mode } => {
                let Some(Pending::Permission { tool, target, input }) = self.pending.remove(&request_id) else {
                    return;
                };
                self.live.remove_pending(&request_id);
                let note = note.map(|n| n.trim().to_string()).filter(|n| !n.is_empty());
                let mut kept = None;
                if allowed && tool == "Bash" {
                    if let Some(pattern) = always.filter(|p| !p.trim().is_empty()) {
                        match rights::add_agreement(self.ws, &pattern) {
                            Ok(p) => kept = Some(p),
                            Err(e) => self.push(Item::notice(format!("{e:#}"), true)),
                        }
                    }
                }
                if let Some(mode) = switch_mode.filter(|_| allowed) {
                    self.mode = mode;
                    let _ = set_mode(self.ws, self.context, mode);
                    (self.emit)(ChatEvent::Mode { mode });
                }
                let decision = if allowed {
                    allow(&input)
                } else {
                    deny(&match &note {
                        Some(n) => format!("L'utilisateur a refusé, et dit : {n}"),
                        None => "L'utilisateur a refusé.".into(),
                    })
                };
                self.write(control_response(&request_id, decision)).await;
                self.push(Item::Permission { tool, target, allowed, note, always: kept });
            }
            ChatAnswer::Question { request_id, answers } => {
                let Some(Pending::Question { questions, mut input }) = self.pending.remove(&request_id) else {
                    return;
                };
                self.live.remove_pending(&request_id);
                let pairs: Vec<QuestionAnswer> = questions
                    .iter()
                    .enumerate()
                    .map(|(i, q)| QuestionAnswer { question: q.question.clone(), answer: answers.as_ref().and_then(|a| a.get(i).cloned()) })
                    .collect();
                let decision = match &answers {
                    Some(_) => {
                        let named: serde_json::Map<String, Value> =
                            pairs.iter().map(|p| (p.question.clone(), Value::String(p.answer.clone().unwrap_or_default()))).collect();
                        input["answers"] = Value::Object(named);
                        allow(&input)
                    }
                    None => deny("L'utilisateur n'a pas répondu."),
                };
                self.write(control_response(&request_id, decision)).await;
                self.push(Item::Answers { answers: pairs });
            }
        }
    }
}

/// Envoie un message à l'assistant et suit le tour jusqu'au bout. `interactive` : un utilisateur
/// répond aux demandes ; sinon (ligne de commande), elles sont refusées.
pub async fn send(
    ws: &Workspace,
    live: &Live,
    context: &str,
    skill: Option<&str>,
    text: &str,
    files: &[String],
    interactive: bool,
    emit: impl Fn(ChatEvent) + Send + Sync,
) -> Result<()> {
    let result = run(ws, live, context, skill, text, files, interactive, &emit).await;
    live.finish();
    result
}

async fn run(
    ws: &Workspace,
    live: &Live,
    context: &str,
    skill: Option<&str>,
    text: &str,
    files: &[String],
    interactive: bool,
    emit: &(impl Fn(ChatEvent) + Send + Sync),
) -> Result<()> {
    check_context(ws, context)?;
    let files = super::files::attach(ws, context, files)?;
    let skill = skill.filter(|s| skills::is_known(s));
    let studio = config::load_studio(ws)?;
    let human = Item::Text { author: Author::Human, text: text.to_string(), at: Utc::now(), skill: skill.map(String::from), files: files.clone() };
    let store = update_store(ws, context, |s| s.items.push(human))?;
    let mode = store.mode.or(studio.claude_mode).unwrap_or_default();
    let before = snapshot(ws, &studio);
    let project = project_of(context);
    for id in studio.games.iter().filter(|g| project == "studio" || *g == project) {
        let _ = fs::create_dir_all(config::generated_dir(ws, id));
    }
    let readable = prompt::readable_dirs(ws, &studio, context);
    let instructions = format!("{}{}", prompt::system_prompt(ws, &studio, &readable, context, skill), mode.rules());
    let model = store.model.clone().unwrap_or_else(|| super::studio_model(&studio).to_string());
    let args = claude_args(&Setup {
        mode,
        readable: &readable,
        methods: &skills::shipped_dir(ws),
        model: Some(&model),
        effort: store.effort.as_deref().or(studio.claude_effort.as_deref()),
        instructions: &instructions,
        resume: store.session_id.as_deref(),
    });
    let claude = bins::claude().ok_or_else(|| anyhow!("CLI « claude » introuvable (définis CLAUDE_BINARY)"))?;
    // La commande `studio` (musique, voix, clip, montage), dans le PATH de Claude.
    let _ = toolbox::install(ws);
    let mut child = Command::new(claude)
        .args(&args)
        .current_dir(&ws.root)
        .env("PATH", toolbox::path(ws))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("Lancement de claude")?;
    let stdout = child.stdout.take().context("stdout de claude")?;
    let stderr = child.stderr.take().context("stderr de claude")?;
    let stderr_task = tokio::spawn(async move {
        let mut out = String::new();
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            out.push_str(&line);
            out.push('\n');
        }
        out
    });
    let (tx, mut rx) = mpsc::unbounded_channel();
    live.begin(context, tx);
    let games: Vec<String> = studio.games.iter().filter(|g| project == "studio" || *g == project).cloned().collect();
    let seen = media::made(ws, &games);
    let mut turn = Turn { ws, live, context, emit, stdin: child.stdin.take(), mode, interactive, pending: HashMap::new(), games, seen };
    turn.write(user_message(&format!("{text}{}", super::files::mention(&files)).trim_start())).await;

    let mut lines = BufReader::new(stdout).lines();
    let mut session = store.session_id.clone();
    let (mut said, mut is_error, mut cancelled) = (false, false, false);
    let mut result_text: Option<String> = None;
    // Le modèle du tour (lu au début) et ce que le tour a coûté.
    let mut model: Option<String> = None;
    let mut cost: Option<costs::Measure> = None;
    loop {
        tokio::select! {
            line = lines.next_line() => {
                let Some(line) = line? else { break };
                let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
                match v["type"].as_str() {
                    Some("system") if v["subtype"] == "init" => {
                        if let Some(id) = v["session_id"].as_str() { session = Some(id.to_string()); }
                        if let Some(m) = v["model"].as_str() { model = Some(m.to_string()); }
                    }
                    Some("stream_event") => {
                        let d = &v["event"]["delta"];
                        if d["type"] == "text_delta" {
                            if let Some(t) = d["text"].as_str() { emit(ChatEvent::Delta { text: t.to_string() }); }
                        }
                    }
                    Some("assistant") => {
                        for block in v["message"]["content"].as_array().into_iter().flatten() {
                            match block["type"].as_str() {
                                Some("text") => {
                                    let t = block["text"].as_str().unwrap_or_default().trim();
                                    if !t.is_empty() {
                                        said = true;
                                        turn.push(Item::Text { author: Author::Claude, text: t.to_string(), at: Utc::now(), skill: None, files: vec![] });
                                    }
                                }
                                Some("tool_use") => {
                                    let name = block["name"].as_str().unwrap_or_default();
                                    // Le fichier où Claude écrit son plan est le sien : le plan s'affiche à part.
                                    let plan_file = block["input"]["file_path"].as_str().is_some_and(|p| p.contains("/.claude/plans/"));
                                    if !["TodoWrite", QUESTION_TOOL, PLAN_TOOL].contains(&name) && !plan_file {
                                        let (action, target) = target(name, &block["input"], &ws.root);
                                        turn.push(Item::Tool { action, target });
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                    Some("control_request") if v["request"]["subtype"] == "can_use_tool" => turn.request(&v).await,
                    // Résultat d'un outil : une commande a pu déposer une image, une vidéo ou un son.
                    Some("user") => turn.new_media(false),
                    Some("result") => {
                        is_error = v["is_error"] == true;
                        result_text = v["result"].as_str().map(String::from);
                        cost = costs::of_turn(&v, model.as_deref());
                        if let Some(id) = v["session_id"].as_str() { session = Some(id.to_string()); }
                        // Fin du tour : Claude s'arrête quand son entrée se ferme.
                        turn.stdin = None;
                    }
                    _ => {}
                }
            }
            Some(answer) = rx.recv() => turn.answer(answer).await,
            _ = live.cancel.notified() => {
                let _ = child.kill().await;
                cancelled = true;
                break;
            }
        }
    }
    turn.stdin = None;
    let status = child.wait().await.ok();
    turn.new_media(true);
    let err_out = stderr_task.await.unwrap_or_default();
    if cancelled {
        turn.push(Item::notice("Interrompu.", false));
    } else if is_error || !said {
        match result_text.filter(|t| !t.trim().is_empty()) {
            Some(t) if !is_error => turn.push(Item::Text { author: Author::Claude, text: t, at: Utc::now(), skill: None, files: vec![] }),
            Some(t) => turn.push(Item::notice(t, true)),
            None => {
                let code = status.map(|s| s.to_string()).unwrap_or_default();
                turn.push(Item::notice(format!("Iris n'a pas répondu ({code}). {}", short(&err_out, 400)), true));
            }
        }
    }
    if let Some(m) = cost {
        let entry = costs::Entry {
            at: Utc::now(),
            source: "conversation".into(),
            project: Some(project.to_string()),
            context: Some(context.to_string()),
            model: m.model.clone(),
            usd: m.usd,
            tokens: m.tokens,
            units: None,
        };
        let _ = costs::record(ws, &entry);
        turn.push(Item::Cost { usd: m.usd, model: m.model, tokens: m.tokens.total() });
    }

    let after = snapshot(ws, &studio);
    let mut edited = before != after;
    if edited {
        let sections_ok = studio.games.iter().try_for_each(|g| strategy::check(ws, g));
        if let Err(e) = load_ctx(ws).and(sections_ok) {
            for (path, text) in &before {
                let _ = fs::write(path, text);
            }
            edited = false;
            turn.push(Item::notice(format!("Modification annulée : la configuration ne se chargeait plus ({e:#})."), true));
        }
    }
    // Vidéo de l'atelier : la nouvelle version est gardée, ou la précédente remise.
    if let Some(problem) = atelier::after_turn(ws, context) {
        turn.push(Item::notice(problem, true));
    }
    // Carrousel : la maquette écrite est remise au propre et gardée, ou la précédente remise.
    if let Some(problem) = carousel::after_turn(ws, context) {
        turn.push(Item::notice(problem, true));
    }
    update_store(ws, context, |s| s.session_id = session)?;
    emit(ChatEvent::Done { edited });
    Ok(())
}
