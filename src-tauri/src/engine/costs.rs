//! Compteur du coût de Claude. Chaque appel de l'app (conversations, posts écrits chaque jour,
//! traductions, commentaires, médiathèque, musique, Chrome) est noté dans data/costs.jsonl avec ses
//! jetons et ce qu'il coûterait au prix de l'API. Avec un abonnement Claude, rien n'est facturé en
//! plus : le compteur dit ce que coûterait chaque contenu si l'app payait Claude à l'usage.
//!
//! Un tour de conversation se compte sur ses propres jetons (`usage` du résultat), au prix de son
//! modèle : le total en dollars que donne Claude Code reprend parfois les tours précédents d'une
//! conversation reprise (`--resume`). Un appel unique garde ce total, exact pour lui.

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;

use super::chat::threads;
use super::workspace::Workspace;
use super::{atelier, carousel, config, creation, drafts};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Tokens {
    pub input: u64,
    pub output: u64,
    pub cache_read: u64,
    /// Écrits en cache pour 5 minutes, et pour une heure.
    pub cache_write: u64,
    pub cache_write_long: u64,
}

impl Tokens {
    pub fn total(&self) -> u64 {
        self.input + self.output + self.cache_read + self.cache_write + self.cache_write_long
    }

    /// Les jetons d'un `usage` de `claude -p`.
    pub fn of_usage(u: &Value) -> Self {
        let n = |v: &Value| v.as_u64().unwrap_or(0);
        let detail = &u["cache_creation"];
        let (short, long) = match (detail["ephemeral_5m_input_tokens"].as_u64(), detail["ephemeral_1h_input_tokens"].as_u64()) {
            // Sans détail : Claude Code écrit son cache pour une heure.
            (None, None) => (0, n(&u["cache_creation_input_tokens"])),
            (s, l) => (s.unwrap_or(0), l.unwrap_or(0)),
        };
        Tokens {
            input: n(&u["input_tokens"]),
            output: n(&u["output_tokens"]),
            cache_read: n(&u["cache_read_input_tokens"]),
            cache_write: short,
            cache_write_long: long,
        }
    }
}

/// Prix de l'API Claude en dollars par million de jetons. Écrire en cache coûte 1,25 fois le prix
/// d'entrée pour 5 minutes, 2 fois pour une heure.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Price {
    input: f64,
    output: f64,
    cache_read: f64,
}

impl Price {
    pub fn cost(&self, t: &Tokens) -> f64 {
        let per = |n: u64, p: f64| n as f64 * p;
        (per(t.input, self.input)
            + per(t.output, self.output)
            + per(t.cache_read, self.cache_read)
            + per(t.cache_write, self.input * 1.25)
            + per(t.cache_write_long, self.input * 2.0))
            / 1e6
    }
}

const fn price(input: f64, output: f64, cache_read: f64) -> Price {
    Price { input, output, cache_read }
}

pub const SONNET: Price = price(2.0, 10.0, 0.10);
pub const HAIKU: Price = price(0.10, 0.50, 0.01);

/// Le plus précis d'abord : « opus-5-5 » avant « opus-5 ».
const PRICES: &[(&str, Price)] = &[
    ("fable-5-2", price(8.0, 40.0, 0.20)),
    ("mythos-5-2", price(8.0, 40.0, 0.20)),
    ("opus-5-5", price(4.0, 20.0, 0.20)),
    ("sonnet-5-5", SONNET),
    ("haiku-5-5", HAIKU),
    ("opus-5", price(5.0, 25.0, 0.50)),
    ("opus-4", price(5.0, 25.0, 0.50)),
    ("sonnet-5", price(2.0, 10.0, 0.20)),
    ("sonnet-4", price(3.0, 15.0, 0.30)),
    ("haiku-4", price(1.0, 5.0, 0.10)),
];

pub fn price_of(model: &str) -> Option<Price> {
    let model = model.to_lowercase();
    PRICES.iter().find(|(key, _)| model.contains(key)).map(|(_, p)| *p)
}

/// Ce qu'a coûté un appel.
#[derive(Debug, Clone, PartialEq)]
pub struct Measure {
    pub usd: f64,
    pub model: Option<String>,
    pub tokens: Tokens,
}

/// Le modèle qui a le plus coûté dans `modelUsage` (les autres font les petites tâches de Claude Code).
fn main_model(result: &Value) -> Option<String> {
    let usage = result["modelUsage"].as_object()?;
    usage.iter().max_by(|a, b| a.1["costUSD"].as_f64().unwrap_or(0.0).total_cmp(&b.1["costUSD"].as_f64().unwrap_or(0.0))).map(|(m, _)| m.clone())
}

/// Un tour de conversation : ses jetons au prix de son modèle (`model`, lu au début du tour).
/// Sans prix connu pour ce modèle, le total de Claude Code.
pub fn of_turn(result: &Value, model: Option<&str>) -> Option<Measure> {
    let tokens = Tokens::of_usage(&result["usage"]);
    let model = model.map(String::from).or_else(|| main_model(result));
    let usd = match model.as_deref().and_then(price_of) {
        Some(p) if tokens.total() > 0 => p.cost(&tokens),
        _ => result["total_cost_usd"].as_f64()?,
    };
    Some(Measure { usd, model, tokens })
}

/// Un appel unique (`claude -p` sans conversation) : le total de Claude Code.
pub fn of_run(result: &Value) -> Option<Measure> {
    let usd = result["total_cost_usd"].as_f64()?;
    Some(Measure { usd, model: main_model(result), tokens: Tokens::of_usage(&result["usage"]) })
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub at: DateTime<Utc>,
    /// Ce qui a appelé Claude : voir `source_label`.
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    /// La conversation, pour un tour de conversation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub context: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    pub usd: f64,
    #[serde(default)]
    pub tokens: Tokens,
    /// Ce qui était demandé à l'appel : posts à écrire, commentaires à classer, médias à décrire…
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub units: Option<u32>,
}

fn file(ws: &Workspace) -> PathBuf {
    ws.data().join("costs.jsonl")
}

/// Ajoute une ligne au compteur (une ligne par appel : l'app et ses tâches de fond y écrivent ensemble).
pub fn record(ws: &Workspace, entry: &Entry) -> Result<()> {
    fs::create_dir_all(ws.data())?;
    let mut f = OpenOptions::new().create(true).append(true).open(file(ws))?;
    f.write_all(format!("{}\n", serde_json::to_string(entry)?).as_bytes())?;
    Ok(())
}

pub fn load(ws: &Workspace) -> Vec<Entry> {
    fs::read_to_string(file(ws)).unwrap_or_default().lines().filter_map(|l| serde_json::from_str(l).ok()).collect()
}

/// Qui appelle Claude, pour un appel unique.
#[derive(Clone, Copy)]
pub struct Spend<'a> {
    pub ws: &'a Workspace,
    pub source: &'static str,
    pub project: Option<&'a str>,
    pub units: Option<u32>,
}

impl<'a> Spend<'a> {
    pub fn new(ws: &'a Workspace, source: &'static str) -> Self {
        Spend { ws, source, project: None, units: None }
    }

    pub fn project(self, project: &'a str) -> Self {
        Spend { project: Some(project), ..self }
    }

    pub fn units(self, n: usize) -> Self {
        Spend { units: Some(n as u32), ..self }
    }

    /// Note le coût d'un résultat JSON de `claude -p` ; un résultat sans coût ne compte pas.
    pub fn note(&self, result: &Value) {
        if let Some(m) = of_run(result) {
            let entry = Entry {
                at: Utc::now(),
                source: self.source.into(),
                project: self.project.map(String::from),
                context: None,
                model: m.model,
                usd: m.usd,
                tokens: m.tokens,
                units: self.units,
            };
            let _ = record(self.ws, &entry);
        }
    }
}

fn source_label(source: &str) -> &str {
    match source {
        "conversation" => "Conversations avec Claude",
        "posts" => "Posts écrits chaque jour",
        "translation" => "Traductions",
        "language" => "Textes d'une nouvelle langue",
        "comments" => "Commentaires classés",
        "media" => "Médias décrits (médiathèque)",
        "music" => "Musique proposée",
        "chrome" => "Claude dans Chrome (X, TikTok)",
        other => other,
    }
}

const KINDS: &[(&str, &str)] = &[
    ("text", "Post texte"),
    ("image", "Image"),
    ("carousel", "Carrousel"),
    ("story", "Story"),
    ("video", "Vidéo"),
    ("gone", "Contenu supprimé"),
    ("creation", "Créer un contenu"),
    ("conversation", "Conversation (stratégie, idées…)"),
];

fn kind_label(kind: &str) -> &str {
    KINDS.iter().find(|(k, _)| *k == kind).map_or(kind, |(_, l)| l)
}

/// Le contenu d'une conversation : (sorte, titre).
fn content_of(ws: &Workspace, context: &str) -> (String, String) {
    if creation::split_context(context).is_some() {
        return ("creation".into(), "Créer un contenu".into());
    }
    if let Some((project, id)) = carousel::split_context(context) {
        return match drafts::one(ws, project, id) {
            Ok(d) => (if d.format.is_empty() { "carousel".into() } else { d.format }, d.title),
            Err(_) => ("gone".into(), id.to_string()),
        };
    }
    if let Some((project, id)) = atelier::split_context(context) {
        let title = atelier::work_post(ws, project, id).map(|p| p.hook).ok().filter(|h| !h.trim().is_empty());
        return ("video".into(), title.unwrap_or_else(|| format!("Vidéo {id}")));
    }
    let title = threads::split(context).and_then(|(project, _)| threads::list(ws, project).into_iter().find(|c| c.context == context)).map(|c| c.title);
    ("conversation".into(), title.unwrap_or_else(|| "Première conversation".into()))
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Period {
    pub label: String,
    pub usd: f64,
    /// Les mêmes jetons au prix de Sonnet 5.5 et de Haiku 5.5.
    pub sonnet: f64,
    pub haiku: f64,
    pub calls: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub id: String,
    pub label: String,
    pub usd: f64,
    pub calls: u32,
    pub units: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Kind {
    pub kind: String,
    pub label: String,
    pub contents: u32,
    pub average: f64,
    pub max: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Content {
    pub context: String,
    pub project: String,
    pub project_name: String,
    pub kind: String,
    pub label: String,
    pub title: String,
    pub usd: f64,
    pub turns: u32,
    pub last: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub since: Option<DateTime<Utc>>,
    pub periods: Vec<Period>,
    /// Les 30 derniers jours.
    pub sources: Vec<Line>,
    pub projects: Vec<Line>,
    /// Depuis le début : coût moyen d'un contenu, par sorte.
    pub kinds: Vec<Kind>,
    /// Les contenus et conversations qui ont le plus coûté.
    pub contents: Vec<Content>,
}

const TOP: usize = 12;

fn by_usd<T>(v: &mut [T], usd: impl Fn(&T) -> f64) {
    v.sort_by(|a, b| usd(b).total_cmp(&usd(a)));
}

pub fn summary(ws: &Workspace) -> Summary {
    summarize(ws, &load(ws), Utc::now())
}

fn summarize(ws: &Workspace, entries: &[Entry], now: DateTime<Utc>) -> Summary {
    let today = now.date_naive().and_hms_opt(0, 0, 0).map(|d| d.and_utc()).unwrap_or(now);
    let windows =
        [("Aujourd'hui", Some(today)), ("7 jours", Some(now - Duration::days(7))), ("30 jours", Some(now - Duration::days(30))), ("Depuis le début", None)];
    let periods = windows
        .iter()
        .map(|(label, from)| {
            let mut p = Period { label: label.to_string(), ..Period::default() };
            for e in entries.iter().filter(|e| from.is_none_or(|f| e.at >= f)) {
                let at = |price: Price| if e.tokens.total() > 0 { price.cost(&e.tokens) } else { e.usd };
                p.usd += e.usd;
                p.sonnet += at(SONNET);
                p.haiku += at(HAIKU);
                p.calls += 1;
            }
            p
        })
        .collect();

    let month = now - Duration::days(30);
    let recent: Vec<&Entry> = entries.iter().filter(|e| e.at >= month).collect();
    let group = |key: &dyn Fn(&Entry) -> String, label: &dyn Fn(&str) -> String| {
        let mut sums: BTreeMap<String, (f64, u32, u32)> = BTreeMap::new();
        for e in &recent {
            let s = sums.entry(key(e)).or_default();
            s.0 += e.usd;
            s.1 += 1;
            s.2 += e.units.unwrap_or(0);
        }
        let mut lines: Vec<Line> = sums.into_iter().map(|(id, (usd, calls, units))| Line { label: label(&id), id, usd, calls, units }).collect();
        by_usd(&mut lines, |l| l.usd);
        lines
    };
    let name = |p: &str| match p {
        "studio" | "" => "Tout le studio".to_string(),
        id => config::load_game(ws, id).map(|g| g.name).unwrap_or_else(|_| id.to_string()),
    };
    let sources = group(&|e| e.source.clone(), &|s| source_label(s).to_string());
    let projects = group(&|e| e.project.clone().unwrap_or_else(|| "studio".into()), &|p| name(p));

    let mut turns: BTreeMap<&str, (String, f64, u32, DateTime<Utc>)> = BTreeMap::new();
    for e in entries.iter().filter(|e| e.source == "conversation") {
        let Some(context) = e.context.as_deref() else { continue };
        let t = turns.entry(context).or_insert_with(|| (e.project.clone().unwrap_or_default(), 0.0, 0, e.at));
        t.1 += e.usd;
        t.2 += 1;
        t.3 = t.3.max(e.at);
    }
    let mut contents: Vec<Content> = turns
        .into_iter()
        .map(|(context, (project, usd, turns, last))| {
            let (kind, title) = content_of(ws, context);
            Content { context: context.into(), project_name: name(&project), project, label: kind_label(&kind).into(), kind, title, usd, turns, last }
        })
        .collect();
    let mut kinds: Vec<Kind> = KINDS
        .iter()
        .filter_map(|(kind, label)| {
            let costs: Vec<f64> = contents.iter().filter(|c| c.kind == *kind).map(|c| c.usd).collect();
            (!costs.is_empty()).then(|| Kind {
                kind: kind.to_string(),
                label: label.to_string(),
                contents: costs.len() as u32,
                average: costs.iter().sum::<f64>() / costs.len() as f64,
                max: costs.iter().copied().fold(0.0, f64::max),
            })
        })
        .collect();
    by_usd(&mut kinds, |k| k.average);
    by_usd(&mut contents, |c| c.usd);
    contents.truncate(TOP);
    Summary { since: entries.iter().map(|e| e.at).min(), periods, sources, projects, kinds, contents }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn ws() -> Workspace {
        let root = std::env::temp_dir().join(format!("studio-costs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        Workspace { root }
    }

    #[test]
    fn prices_match_what_claude_code_reported() {
        // Relevés du 12 déc. 2026 : un premier message, tout écrit en cache pour une heure.
        let sonnet = Tokens { input: 2, output: 4, cache_write_long: 48172, ..Tokens::default() };
        assert!((price_of("claude-sonnet-5-5").unwrap().cost(&sonnet) - 0.19273).abs() < 1e-5);
        let opus = Tokens { input: 2, output: 4, cache_write_long: 53336, ..Tokens::default() };
        assert!((price_of("claude-opus-5-5[1m]").unwrap().cost(&opus) - 0.42678).abs() < 1e-5);
        assert_eq!(price_of("claude-opus-5"), Some(price(5.0, 25.0, 0.50)));
        assert!(price_of("gpt-5").is_none());
    }

    #[test]
    fn a_turn_counts_its_own_tokens_not_the_resumed_total() {
        // Conversation reprise : total_cost_usd et modelUsage reprennent le tour d'avant, usage non.
        let result = json!({
            "total_cost_usd": 0.0104,
            "usage": {"input_tokens": 2, "output_tokens": 4, "cache_read_input_tokens": 48740, "cache_creation_input_tokens": 77,
                      "cache_creation": {"ephemeral_5m_input_tokens": 0, "ephemeral_1h_input_tokens": 77}},
            "modelUsage": {"claude-haiku-5-5": {"costUSD": 0.0104}}
        });
        let m = of_turn(&result, Some("claude-haiku-5-5")).unwrap();
        assert_eq!(m.tokens.cache_read, 48740);
        assert!(m.usd < 0.001, "{}", m.usd);
        // Modèle inconnu : le total donné par Claude Code.
        assert_eq!(of_turn(&result, Some("autre")).unwrap().usd, 0.0104);
        // Sans modèle donné : celui qui a le plus coûté.
        assert_eq!(of_turn(&result, None).unwrap().model.as_deref(), Some("claude-haiku-5-5"));
        assert!(of_turn(&json!({"result": "x"}), None).is_none());
    }

    #[test]
    fn a_single_run_keeps_claude_codes_total() {
        let result = json!({"total_cost_usd": 0.19, "usage": {"output_tokens": 4, "cache_creation_input_tokens": 100},
            "modelUsage": {"claude-haiku-5-5": {"costUSD": 0.0001}, "claude-sonnet-5-5": {"costUSD": 0.19}}});
        let m = of_run(&result).unwrap();
        assert_eq!((m.usd, m.model.as_deref(), m.tokens.cache_write_long), (0.19, Some("claude-sonnet-5-5"), 100));
    }

    #[test]
    fn entries_add_up_by_period_source_and_content() {
        let ws = ws();
        let now = Utc::now();
        let entry = |days: i64, source: &str, context: Option<&str>, usd: f64| Entry {
            at: now - Duration::days(days),
            source: source.into(),
            project: Some("jeu".into()),
            context: context.map(String::from),
            model: Some("claude-opus-5-5".into()),
            usd,
            tokens: Tokens { output: 1000, ..Tokens::default() },
            units: (source == "posts").then_some(5),
        };
        for e in [
            entry(0, "conversation", Some("jeu/post/a"), 1.0),
            entry(0, "conversation", Some("jeu/post/a"), 0.5),
            entry(3, "conversation", Some("jeu/video1"), 2.0),
            entry(10, "posts", None, 0.25),
            entry(40, "conversation", Some("jeu#x1"), 4.0),
        ] {
            record(&ws, &e).unwrap();
        }
        fs::write(file(&ws), fs::read_to_string(file(&ws)).unwrap() + "ligne abîmée\n").unwrap();
        let s = summary(&ws);
        let usd: Vec<f64> = s.periods.iter().map(|p| p.usd).collect();
        assert_eq!(usd, vec![1.5, 3.5, 3.75, 7.75]);
        // Les mêmes 1000 jetons écrits par Sonnet 5.5 : 0,01 $ par appel.
        assert!((s.periods[3].sonnet - 0.05).abs() < 1e-9);
        assert_eq!(s.sources[0].label, "Conversations avec Claude");
        assert_eq!((s.sources[1].calls, s.sources[1].units), (1, 5));
        // Brouillon et vidéo disparus : comptés quand même, sous leur sorte.
        let a = s.contents.iter().find(|c| c.context == "jeu/post/a").unwrap();
        assert_eq!((a.kind.as_str(), a.turns, a.usd), ("gone", 2, 1.5));
        assert_eq!(s.contents.iter().find(|c| c.context == "jeu/video1").unwrap().kind, "video");
        assert_eq!(s.contents[0].context, "jeu#x1");
        assert_eq!(s.since.unwrap(), now - Duration::days(40));
        let video = s.kinds.iter().find(|k| k.kind == "video").unwrap();
        assert_eq!((video.contents, video.average), (1, 2.0));
    }
}
