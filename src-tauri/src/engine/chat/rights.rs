//! Les droits de l'assistant, repris de nakiros-app : le mode de la conversation, ce que l'app
//! autorise seule quand Claude demande un outil, et les accords « Toujours » de l'utilisateur
//! pour les commandes (`npm *`). Tout le reste attend la réponse de l'utilisateur.

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Component, Path, PathBuf};

use super::super::workspace::Workspace;
use super::guard;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    /// Lit et conseille ; ne modifie rien.
    Read,
    /// Explore et propose un plan ; ne touche à rien avant que l'utilisateur l'approuve.
    Plan,
    /// Demande avant chaque modification et chaque commande.
    Manual,
    /// Modifie la configuration des projets sans demander ; demande pour le reste.
    #[default]
    EditAuto,
    /// Avance sans rien demander, sauf pour les secrets, les commandes risquées et le code de l'app.
    Auto,
}

impl Mode {
    pub fn label(self) -> &'static str {
        match self {
            Mode::Read => "Lecture",
            Mode::Plan => "Plan",
            Mode::Manual => "Manuel",
            Mode::EditAuto => "Édition auto",
            Mode::Auto => "Auto",
        }
    }

    /// Ce que Claude lit de son mode, après les règles de l'assistant.
    pub fn rules(self) -> &'static str {
        match self {
            Mode::Read => {
                "\n\nLa conversation est en mode Lecture : tu lis et tu conseilles, tu ne modifies aucun fichier. \
                Donne les textes prêts à copier."
            }
            Mode::Plan => {
                "\n\nLa conversation est en mode Plan : explore ce qu'il te faut, puis propose ton plan avec \
                ExitPlanMode, sans rien modifier. L'app montre le plan à l'utilisateur, qui l'approuve en choisissant \
                comment tu le mets en œuvre, ou te dit quoi changer."
            }
            Mode::Manual => {
                "\n\nL'utilisateur a choisi de valider chaque modification et chaque commande : elles lui \
                arrivent comme des demandes d'autorisation."
            }
            Mode::EditAuto => "",
            Mode::Auto => {
                "\n\nLa conversation est en mode Auto : l'app autorise seule tes modifications et tes commandes. \
                Avance sans attendre de feu vert ; l'utilisateur n'est sollicité que pour le fichier des secrets, \
                les commandes risquées (suppression récursive, git push, sudo…) et le code de l'app elle-même."
            }
        }
    }

    /// Les outils d'écriture sont proposés à Claude. En Plan, Claude Code ne le laisse écrire que
    /// son fichier de plan (~/.claude/plans), qu'il envoie ensuite à l'app.
    pub fn writes(self) -> bool {
        self != Mode::Read
    }
}

/// Ce que l'app répond seule à une demande de Claude.
#[derive(Debug, Clone, PartialEq)]
pub enum Decision {
    Allow,
    /// Jamais : la réponse dit à Claude quoi faire à la place.
    Refuse(&'static str),
    /// À l'utilisateur ; `warning` s'affiche sur la demande, `suggestion` est l'accord proposé.
    Ask {
        warning: Option<String>,
        suggestion: Option<String>,
    },
}

const FILE_TOOLS: &[&str] = &["Edit", "Write", "MultiEdit", "NotebookEdit"];

/// Fichiers que l'Édition auto modifie sans demander (relatifs au dossier de travail).
const EDITABLE_DIR: &str = "config/games";
const EDITABLE_FILE: &str = "config/studio.json";

pub fn is_file_tool(tool: &str) -> bool {
    FILE_TOOLS.contains(&tool)
}

fn text<'a>(input: &'a Value, key: &str) -> &'a str {
    input[key].as_str().unwrap_or_default()
}

/// La demande touche au fichier des secrets (.env : clés API, jetons).
pub fn touches_secrets(tool: &str, input: &Value) -> bool {
    let fields = ["file_path", "path", "pattern", "command", "notebook_path"];
    let mentions = |s: &str| s.split(|c: char| c.is_whitespace() || c == '/' || c == '"' || c == '\'').any(|w| w.starts_with(".env"));
    tool != "WebFetch" && tool != "WebSearch" && fields.iter().any(|k| mentions(text(input, k)))
}

/// Chemin sans `.` ni `..` ; `None` s'il remonte au-dessus de sa racine.
fn normal(path: &Path) -> Option<PathBuf> {
    let mut parts: Vec<Component> = Vec::new();
    for c in path.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                if !matches!(parts.pop()?, Component::Normal(_)) {
                    return None;
                }
            }
            other => parts.push(other),
        }
    }
    Some(parts.iter().collect())
}

/// `path` avec les liens de son dossier existant le plus proche résolus (le fichier peut ne pas exister).
fn resolved(path: &Path) -> PathBuf {
    let mut rest = Vec::new();
    let mut existing = path;
    loop {
        if let Ok(real) = existing.canonicalize() {
            return rest.iter().rev().fold(real, |p, part| p.join(part));
        }
        match (existing.parent(), existing.file_name()) {
            (Some(parent), Some(name)) => {
                rest.push(name.to_os_string());
                existing = parent;
            }
            _ => return path.to_path_buf(),
        }
    }
}

/// La modification ne touche que la configuration des projets.
pub fn edits_config(input: &Value, root: &Path) -> bool {
    let raw = text(input, "file_path");
    let raw = if raw.is_empty() { text(input, "notebook_path") } else { raw };
    let path = Path::new(raw);
    if !path.is_absolute() {
        return false;
    }
    let Some(path) = normal(path) else {
        return false;
    };
    let root = resolved(root);
    let path = resolved(&path);
    path.starts_with(root.join(EDITABLE_DIR)) || path == root.join(EDITABLE_FILE)
}

/// Ce que l'app fait d'une demande de Claude, avant de la montrer.
pub fn decide(mode: Mode, tool: &str, input: &Value, root: &Path, agreements: &[String]) -> Decision {
    let ask = |suggestion: Option<String>| Decision::Ask { warning: None, suggestion };
    if touches_secrets(tool, input) {
        return Decision::Ask {
            warning: Some("Cette demande touche au fichier des secrets (.env) : clés API et jetons de connexion.".into()),
            suggestion: None,
        };
    }
    if is_file_tool(tool) {
        if mode == Mode::Auto {
            return if edits_tracking(input, root) {
                Decision::Ask { warning: Some("Ce fichier est le suivi de l'app : ce qui est validé, programmé, publié, et les versions gardées.".into()), suggestion: None }
            } else if edits_app(input, root) {
                Decision::Ask {
                    warning: Some("Ce fichier fait partie du code de l'app : le modifier la redémarre et coupe cette conversation.".into()),
                    suggestion: None,
                }
            } else {
                Decision::Allow
            };
        }
        return if mode == Mode::EditAuto && edits_config(input, root) { Decision::Allow } else { ask(None) };
    }
    if tool == "Bash" {
        let command = text(input, "command");
        if guard::removes_content(command) {
            return Decision::Refuse(guard::REFUSAL);
        }
        if UNSANDBOXED.iter().any(|flag| command.contains(flag)) {
            return Decision::Ask {
                warning: Some("Cette commande lance un agent sans bac à sable : il pourrait modifier n'importe quel fichier de ton Mac.".into()),
                suggestion: None,
            };
        }
        if let Some(why) = risky(command) {
            return Decision::Ask { warning: Some(why.into()), suggestion: None };
        }
        if mode == Mode::Auto || covered(command, agreements) {
            return Decision::Allow;
        }
        return ask(suggestion(command, agreements));
    }
    if mode == Mode::Auto {
        return Decision::Allow;
    }
    ask(None)
}

/// Fichiers du code de l'app, relatifs au dossier de travail : les modifier relance `tauri dev`.
const APP_CODE: &[&str] = &["src", "src-tauri", "index.html", "package.json", "package-lock.json", "vite.config.ts", "tsconfig.json"];

/// Ce que l'app note elle-même, et que l'assistant n'a pas à écrire.
const TRACKING: &[&str] = &["data/state.json", "data/atelier", "data/carousels"];

/// La modification touche au suivi des contenus.
fn edits_tracking(input: &Value, root: &Path) -> bool {
    edits(input, root, TRACKING)
}

/// La modification touche au code de l'app.
fn edits_app(input: &Value, root: &Path) -> bool {
    edits(input, root, APP_CODE)
}

fn edits(input: &Value, root: &Path, parts: &[&str]) -> bool {
    let raw = text(input, "file_path");
    let raw = if raw.is_empty() { text(input, "notebook_path") } else { raw };
    let path = Path::new(raw);
    let path = if path.is_absolute() { path.to_path_buf() } else { root.join(path) };
    let Some(path) = normal(&path) else {
        return true;
    };
    let (root, path) = (resolved(root), resolved(&path));
    parts.iter().any(|part| path.starts_with(root.join(part)))
}

/// Une commande qui détruit, publie ou sort du cadre : demandée même en Auto (et même couverte
/// par un accord). Renvoie l'avertissement affiché.
pub fn risky(command: &str) -> Option<&'static str> {
    let words: Vec<String> = command
        .split(|c: char| c.is_whitespace() || matches!(c, ';' | '&' | '|' | '(' | ')' | '`'))
        .filter(|w| !w.is_empty())
        .map(|w| w.trim_matches(|c| c == '"' || c == '\'').to_string())
        .collect();
    let has = |w: &str| words.iter().any(|x| x == w);
    let after = |first: &str, second: &str| words.windows(2).any(|p| p[0] == first && p[1] == second);
    let short = |w: &str| w.starts_with('-') && !w.starts_with("--") && w.contains(['r', 'R', 'f']);
    let rm_force = words.windows(2).any(|p| p[0] == "rm" && short(&p[1]))
        || words.iter().any(|w| w == "--recursive" || w == "--force") && has("rm");
    if has("sudo") {
        Some("Cette commande demande les droits d'administrateur (sudo).")
    } else if after("studio", "retirer") {
        Some("Cette commande retire un contenu de tes projets. Il part à la corbeille de l'app (data/trash), avec ses versions.")
    } else if guard::rewrites_state(command) {
        Some("Cette commande réécrit ce que l'app a noté : ce qui est validé, programmé, publié (data/state.json).")
    } else if rm_force {
        Some("Cette commande supprime des fichiers sans retour possible (rm -r / -f).")
    } else if after("git", "push") || after("git", "clean") || (after("git", "reset") && has("--hard")) {
        Some("Cette commande publie ou efface du travail dans git (push, reset --hard, clean).")
    } else if has("launchctl") || has("osascript") || has("crontab") {
        Some("Cette commande touche aux tâches ou aux réglages du Mac (launchctl, osascript, crontab).")
    } else if (has("curl") || has("wget")) && (has("sh") || has("bash") || has("zsh")) {
        Some("Cette commande télécharge un script et l'exécute.")
    } else {
        None
    }
}

/// Options qui lèvent le bac à sable d'un agent (Codex) : jamais couvertes par un accord.
const UNSANDBOXED: &[&str] = &["--dangerously-bypass-approvals-and-sandbox", "danger-full-access", "--yolo", "--full-auto"];

/// Les morceaux d'une commande (séparés par `&&`, `||`, `;`, `|`), ou `None` quand elle contient ce
/// que l'app ne sait pas lire sans risque : sous-commande, redirection, arrière-plan, saut de ligne.
pub fn pieces(command: &str) -> Option<Vec<String>> {
    let chars: Vec<char> = command.chars().collect();
    let mut out = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut i = 0;
    let push = |current: &mut String, out: &mut Vec<String>| {
        let piece = current.split_whitespace().collect::<Vec<_>>().join(" ");
        if !piece.is_empty() {
            out.push(piece);
        }
        current.clear();
    };
    while i < chars.len() {
        let c = chars[i];
        let next = chars.get(i + 1).copied();
        match quote {
            Some(q) => {
                if c == q {
                    quote = None;
                } else if q == '"' && (c == '`' || (c == '$' && next == Some('('))) {
                    return None;
                }
                current.push(c);
            }
            None => match c {
                '\'' | '"' => {
                    quote = Some(c);
                    current.push(c);
                }
                '`' | '\n' | '>' | '<' => return None,
                '$' if next == Some('(') => return None,
                '&' if next == Some('&') => {
                    push(&mut current, &mut out);
                    i += 1;
                }
                '&' => return None,
                '|' => {
                    if next == Some('|') {
                        i += 1;
                    }
                    push(&mut current, &mut out);
                }
                ';' => push(&mut current, &mut out),
                _ => current.push(c),
            },
        }
        i += 1;
    }
    if quote.is_some() {
        return None;
    }
    push(&mut current, &mut out);
    (!out.is_empty()).then_some(out)
}

/// Programmes dont le deuxième mot dit ce qu'ils font : `npm run`, `git status`.
const RUNNERS: &[&str] = &["npx", "pnpm", "npm", "yarn", "bun", "cargo", "make", "git", "uv", "python3", "node", "codex"];

/// Chaque morceau de la commande est couvert par un accord.
pub fn covered(command: &str, agreements: &[String]) -> bool {
    pieces(command).is_some_and(|ps| ps.iter().all(|p| agreements.iter().any(|a| covers(a, p))))
}

/// L'accord à proposer : le programme du premier morceau non couvert, puis `*`. `None` quand la
/// commande ne se lit pas, ou change de dossier.
pub fn suggestion(command: &str, agreements: &[String]) -> Option<String> {
    let pieces = pieces(command)?;
    let piece = pieces.iter().find(|p| !agreements.iter().any(|a| covers(a, p)))?;
    let words: Vec<&str> = piece.split_whitespace().collect();
    let first = *words.first()?;
    if first == "cd" || first.contains(['$', '=', '/', '{', '}']) {
        return None;
    }
    let mut kept = vec![first];
    if RUNNERS.contains(&first) {
        if let Some(second) = words.get(1).filter(|w| !w.starts_with('-')) {
            kept.push(second);
        }
    }
    Some(format!("{} *", kept.join(" ")))
}

/// `pattern` couvre un morceau : `*` vaut n'importe quel texte ; un ` *` final vaut aussi rien
/// (`npm run *` couvre `npm run`).
pub fn covers(pattern: &str, piece: &str) -> bool {
    let pattern = pattern.trim();
    glob(pattern, piece) || pattern.strip_suffix(" *").is_some_and(|bare| glob(bare, piece))
}

fn glob(pattern: &str, piece: &str) -> bool {
    let parts: Vec<&str> = pattern.split('*').collect();
    if parts.len() == 1 {
        return parts[0] == piece;
    }
    let (first, last) = (parts[0], parts[parts.len() - 1]);
    if !piece.starts_with(first) || piece.len() < first.len() + last.len() {
        return false;
    }
    let mut rest = &piece[first.len()..];
    for middle in &parts[1..parts.len() - 1] {
        match rest.find(middle) {
            Some(at) => rest = &rest[at + middle.len()..],
            None => return false,
        }
    }
    rest.ends_with(last)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Agreement {
    pub pattern: String,
    pub at: DateTime<Utc>,
}

fn agreements_path(ws: &Workspace) -> PathBuf {
    ws.data().join("chat").join("agreements.json")
}

pub fn agreements(ws: &Workspace) -> Vec<Agreement> {
    fs::read_to_string(agreements_path(ws)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

pub fn patterns(ws: &Workspace) -> Vec<String> {
    agreements(ws).into_iter().map(|a| a.pattern).collect()
}

fn write_agreements(ws: &Workspace, all: &[Agreement]) -> Result<()> {
    fs::create_dir_all(ws.data().join("chat"))?;
    let path = agreements_path(ws);
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(all)? + "\n")?;
    fs::rename(tmp, path)?;
    Ok(())
}

/// Garde un accord « Toujours ». Il doit commencer par un programme : `*` seul autoriserait tout.
pub fn add_agreement(ws: &Workspace, pattern: &str) -> Result<String> {
    let pattern = pattern.split_whitespace().collect::<Vec<_>>().join(" ");
    let first = pattern.split_whitespace().next().unwrap_or_default();
    if first.is_empty() || first.contains('*') || pattern.len() > 200 {
        bail!("Un accord commence par le nom d'un programme, par exemple « npm run * »");
    }
    if pattern.contains(".env") {
        bail!("Pas d'accord sur le fichier des secrets (.env)");
    }
    let mut all = agreements(ws);
    if !all.iter().any(|a| a.pattern == pattern) {
        all.push(Agreement { pattern: pattern.clone(), at: Utc::now() });
        write_agreements(ws, &all)?;
    }
    Ok(pattern)
}

pub fn remove_agreement(ws: &Workspace, pattern: &str) -> Result<()> {
    let mut all = agreements(ws);
    all.retain(|a| a.pattern != pattern);
    write_agreements(ws, &all)
}

#[cfg(test)]
#[path = "rights_tests.rs"]
mod tests;
