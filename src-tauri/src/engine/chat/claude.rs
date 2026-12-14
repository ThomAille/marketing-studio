//! La ligne de commande de Claude et ce qu'il écrit : arguments selon le mode, messages et
//! réponses sur son entrée standard (stream-json), et ce que font ses outils, en quelques mots.

use serde_json::{json, Value};
use std::path::{Path, PathBuf};

use super::rights::Mode;
use super::{Question, QuestionOption};

const TOOLS: &str = "Skill,WebSearch,WebFetch,Read,Glob,Grep,Edit,Write,Bash,AskUserQuestion,ExitPlanMode,TodoWrite";
const SECRETS: &str = "Read(./.env),Edit(./.env),Write(./.env)";
const WRITING: &str = "Edit,Write,NotebookEdit";
/// Les fichiers de l'app, remplacés à chaque lancement (install.rs) : un montage propre à un projet va dans
/// config/games/<projet>/montages/.
const APP_CODE: &str = "Edit(./src/**),Write(./src/**),Edit(./scripts/**),Write(./scripts/**),Edit(./config/prompts/**),Write(./config/prompts/**),\
Edit(./config/methods/**),Write(./config/methods/**),Edit(./config/defaults/**),Write(./config/defaults/**)";
/// Toute commande et toute écriture passent par l'app (`rights::decide`) : sans cette règle, une méthode dont l'en-tête
/// contient `allowed-tools: Bash` lancerait des commandes sans l'accord de l'utilisateur.
const ASK: &str = r#"{"permissions":{"ask":["Bash","Edit","Write","NotebookEdit"]}}"#;
pub const PLAN_TOOL: &str = "ExitPlanMode";
pub const QUESTION_TOOL: &str = "AskUserQuestion";
pub const PLAN_ANSWER: &str = "L'app a montré ton plan à l'utilisateur. Il l'approuve en choisissant comment tu le mets en \
    œuvre : ce sera ton prochain tour. Arrête-toi ici : termine ce tour par une phrase courte, sans rien faire d'autre.";

/// Ce avec quoi Claude travaille pendant un tour, en plus de son message.
pub struct Setup<'a> {
    pub mode: Mode,
    pub readable: &'a [PathBuf],
    /// Les méthodes marketing livrées avec l'app (skills.rs).
    pub methods: &'a Path,
    pub model: Option<&'a str>,
    pub effort: Option<&'a str>,
    pub instructions: &'a str,
    pub resume: Option<&'a str>,
}

/// Les arguments de `claude`.
pub fn claude_args(s: &Setup) -> Vec<String> {
    let mut allowed: Vec<String> = ["Skill", "WebSearch", "WebFetch", "Read", "Glob", "Grep", "TodoWrite"].map(String::from).to_vec();
    allowed.extend(s.readable.iter().map(|d| format!("Read(/{}/**)", d.display())));
    if matches!(s.mode, Mode::EditAuto | Mode::Auto) {
        allowed.extend(["Edit(./config/games/**)", "Write(./config/games/**)", "Edit(./config/studio.json)"].map(String::from));
    }
    let disallowed = if s.mode.writes() { format!("{SECRETS},{APP_CODE}") } else { format!("{WRITING},{SECRETS}") };
    let mut args: Vec<String> = [
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--permission-prompt-tool",
        "stdio",
        "--tools",
        TOOLS,
    ]
    .map(String::from)
    .to_vec();
    args.extend(["--allowedTools".into(), allowed.join(","), "--disallowedTools".into(), disallowed]);
    args.extend(["--settings".into(), ASK.into()]);
    args.extend(["--add-dir".into(), s.methods.display().to_string()]);
    args.extend(["--permission-mode".into(), if s.mode == Mode::Plan { "plan" } else { "manual" }.into()]);
    if let Some(m) = s.model {
        args.extend(["--model".into(), m.into()]);
    }
    if let Some(e) = s.effort {
        args.extend(["--effort".into(), e.into()]);
    }
    args.extend(["--append-system-prompt".into(), s.instructions.into()]);
    if let Some(id) = s.resume {
        args.extend(["--resume".into(), id.into()]);
    }
    args
}

pub fn user_message(text: &str) -> String {
    json!({ "type": "user", "message": { "role": "user", "content": [{ "type": "text", "text": text }] } }).to_string()
}

pub fn control_response(request_id: &str, decision: Value) -> String {
    json!({ "type": "control_response", "response": { "subtype": "success", "request_id": request_id, "response": decision } }).to_string()
}

pub fn allow(input: &Value) -> Value {
    json!({ "behavior": "allow", "updatedInput": input })
}

pub fn deny(message: &str) -> Value {
    json!({ "behavior": "deny", "message": message })
}

pub fn short(s: &str, max: usize) -> String {
    let s = s.trim();
    if s.chars().count() <= max {
        s.to_string()
    } else {
        format!("{}…", s.chars().take(max).collect::<String>())
    }
}

fn relative(text: &str, root: &Path) -> String {
    text.replace(&format!("{}/", root.display()), "")
}

/// Ce sur quoi agit un outil, en quelques mots : (action, cible).
pub fn target(tool: &str, input: &Value, root: &Path) -> (String, String) {
    let field = |k: &str| input[k].as_str().unwrap_or_default().to_string();
    let path = |k: &str| relative(&field(k), root);
    let (action, target) = match tool {
        "Read" => ("read", path("file_path")),
        "Grep" => {
            let place = path("path");
            ("search", if place.is_empty() { field("pattern") } else { format!("{} · {place}", field("pattern")) })
        }
        "Glob" => ("search", field("pattern")),
        "Bash" => ("command", relative(&field("command"), root)),
        "WebFetch" => ("web", field("url")),
        "WebSearch" => ("web", field("query")),
        "Skill" => ("skill", field("skill")),
        "Edit" | "Write" | "MultiEdit" => ("edit", path("file_path")),
        "NotebookEdit" => ("edit", path("notebook_path")),
        "Task" | "Agent" => ("task", field("description")),
        other => ("other", other.to_string()),
    };
    (action.to_string(), target)
}

/// Pour une modification : ce qui est remplacé et par quoi, ou le début du fichier écrit.
pub fn detail(tool: &str, input: &Value) -> Option<String> {
    let field = |k: &str| input[k].as_str().unwrap_or_default();
    match tool {
        "Edit" => Some(format!("− {}\n+ {}", short(field("old_string"), 700), short(field("new_string"), 700))),
        "Write" => Some(short(field("content"), 1200)),
        _ => None,
    }
}

pub fn questions_of(input: &Value) -> Option<Vec<Question>> {
    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    let questions: Vec<Question> = input["questions"]
        .as_array()?
        .iter()
        .map(|q| Question {
            question: text(&q["question"]),
            header: text(&q["header"]),
            options: q["options"]
                .as_array()
                .map(|os| os.iter().map(|o| QuestionOption { label: text(&o["label"]), description: text(&o["description"]) }).collect())
                .unwrap_or_default(),
            multi_select: q["multiSelect"] == true,
        })
        .filter(|q| !q.question.is_empty())
        .collect();
    (!questions.is_empty()).then_some(questions)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(mode: Mode) -> String {
        claude_args(&Setup { mode, readable: &[], methods: Path::new("/w/config/methods"), model: Some("opus"), effort: None, instructions: "R", resume: Some("s") }).join(" ")
    }

    #[test]
    fn each_mode_sets_what_passes_without_asking() {
        let edit_auto = args(Mode::EditAuto);
        assert!(edit_auto.contains("--permission-prompt-tool stdio"));
        assert!(edit_auto.contains("Edit(./config/games/**)"));
        assert!(edit_auto.contains("--disallowedTools Read(./.env)"));
        assert!(edit_auto.contains("--add-dir /w/config/methods --permission-mode manual"));
        assert!(edit_auto.ends_with("--model opus --append-system-prompt R --resume s"));
        let manual = args(Mode::Manual);
        assert!(!manual.contains("Edit(./config/games/**)"));
        // Le code de l'app est remplacé à chaque lancement : Claude n'y écrit jamais, même avec l'accord.
        for mode in [Mode::Manual, Mode::EditAuto, Mode::Auto] {
            let disallowed = args(mode).split("--disallowedTools ").nth(1).unwrap().split(' ').next().unwrap().to_string();
            assert!(disallowed.contains("Edit(./src/**)") && disallowed.contains("Write(./scripts/**)"), "{disallowed}");
        }
        assert!(args(Mode::Read).contains("--disallowedTools Edit,Write,NotebookEdit,Read(./.env)"));
        assert!(args(Mode::Plan).contains("--permission-mode plan"));
        // Quel que soit le mode, une méthode ne s'autorise rien elle-même.
        for mode in [Mode::Read, Mode::Plan, Mode::Manual, Mode::EditAuto, Mode::Auto] {
            assert!(args(mode).contains(&format!("--settings {ASK}")));
        }
        assert!(serde_json::from_str::<Value>(ASK).unwrap()["permissions"]["ask"].as_array().unwrap().contains(&json!("Bash")));
        // Les demandes et les plans doivent passer par l'app : jamais autorisés d'avance.
        let allowed = edit_auto.split("--allowedTools ").nth(1).unwrap().split(' ').next().unwrap();
        assert!(!allowed.contains("AskUserQuestion") && !allowed.contains("ExitPlanMode") && !allowed.contains("Bash"));
    }

    #[test]
    fn tool_targets_are_short_and_relative() {
        let root = Path::new("/w");
        assert_eq!(target("Read", &json!({"file_path": "/w/config/games/a/product.md"}), root).1, "config/games/a/product.md");
        assert_eq!(target("Bash", &json!({"command": "ls /w/data"}), root), ("command".into(), "ls data".into()));
        assert_eq!(target("Skill", &json!({"skill": "social-content"}), root).0, "skill");
        let d = detail("Edit", &json!({"old_string": "a", "new_string": "b"})).unwrap();
        assert_eq!(d, "− a\n+ b");
    }

    #[test]
    fn questions_are_read_from_the_tool_input() {
        let input = json!({"questions": [{"question": "Thé ou café ?", "header": "Boisson", "multiSelect": false,
            "options": [{"label": "Thé", "description": ""}, {"label": "Café", "description": "fort"}]}]});
        let q = questions_of(&input).unwrap();
        assert_eq!(q[0].options[1].description, "fort");
        assert!(questions_of(&json!({"questions": []})).is_none());
    }
}
