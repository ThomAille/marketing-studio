//! Méthodes marketing proposées dans l'assistant : les skills OpenClaudia livrés avec l'app
//! (config/methods, que Claude reçoit avec `--add-dir`) et ceux que la personne a installés dans
//! ~/.claude/skills. À nom égal, Claude prend celui de la personne.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

use super::workspace::Workspace;

/// Les méthodes dont l'app se sert, livrées avec elle (voir config/methods/SOURCE.md).
const SHIPPED: &[&str] = &[
    "product-marketing",
    "icp-builder",
    "content-calendar",
    "social-content",
    "launch-strategy",
    "growth-strategy",
    "marketing-ideas",
    "linkedin-content",
    "copywriting",
    "reddit-marketing",
    "thread-writer",
];

/// Les 78 skills du dépôt OpenClaudia/openclaudia-skills.
const OPENCLAUDIA: &[&str] = &[
    "seo-audit",
    "keyword-research",
    "serp-analyzer",
    "backlink-audit",
    "schema-markup",
    "programmatic-seo",
    "ahrefs-research",
    "geo-query-finder",
    "geo-difficulty",
    "write-blog",
    "publish-article",
    "write-landing",
    "copywriting",
    "copy-editing",
    "content-strategy",
    "seo-content-brief",
    "content-gap-analysis",
    "content-repurposing",
    "email-sequence",
    "email-subject-lines",
    "social-content",
    "thread-writer",
    "content-calendar",
    "linkedin-content",
    "bluesky",
    "reddit-marketing",
    "google-ads",
    "facebook-ads",
    "linkedin-ads",
    "page-cro",
    "ab-test-setup",
    "video-ad-analysis",
    "semrush-research",
    "glasser-research",
    "brand-monitor",
    "brand-research",
    "google-analytics",
    "search-console",
    "gsc-portfolio-audit",
    "google-ads-report",
    "google-reviews",
    "youtube-analytics",
    "github-stars",
    "similarweb-traffic",
    "competitor-traffic-report",
    "ai-citations-report",
    "geo-analysis",
    "marketing-ideas",
    "competitor-analysis",
    "pricing-strategy",
    "launch-strategy",
    "icp-builder",
    "growth-strategy",
    "product-marketing",
    "demand-gen",
    "discord-bot",
    "slack-bot",
    "telegram-bot",
    "feishu-lark",
    "task-banner",
    "stock-images",
    "ai-image-gen",
    "marketing-slides",
    "i18n",
    "referral-program",
    "lead-magnet",
    "signup-flow-cro",
    "onboarding-cro",
    "affiliate-marketing",
    "newsletter",
    "podcast-marketing",
    "podcast-edit",
    "stripe-dispute",
    "organize-skills",
    "wechat-moments",
    "hubspot",
    "apollo-outreach",
    "domain-research",
];

/// Les plus utiles pour un studio de jeux, en tête de liste.
const FEATURED: &[&str] = &[
    "marketing-ideas",
    "launch-strategy",
    "social-content",
    "content-calendar",
    "reddit-marketing",
    "copywriting",
    "write-blog",
    "publish-article",
    "discord-bot",
    "competitor-analysis",
    "growth-strategy",
    "product-marketing",
    "pricing-strategy",
    "ab-test-setup",
    "youtube-analytics",
    "newsletter",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillInfo {
    pub name: String,
    pub description: String,
    pub featured: bool,
}

/// Le dossier à donner à Claude (`--add-dir`) : il y lit `.claude/skills`.
pub fn shipped_dir(ws: &Workspace) -> PathBuf {
    ws.config().join("methods")
}

fn personal_dir() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default().join(".claude/skills")
}

fn read(dir: &Path, name: &str) -> Option<String> {
    fs::read_to_string(dir.join(name).join("SKILL.md")).ok()
}

/// Ce que Réglages › Installation en dit.
#[derive(Debug, Clone, Serialize)]
pub struct MethodsStatus {
    /// Livrées avec l'app et bien présentes.
    pub shipped: usize,
    /// Livrées avec l'app, d'après la liste.
    pub expected: usize,
    /// Autres méthodes OpenClaudia installées par la personne.
    pub others: usize,
}

pub fn status(ws: &Workspace) -> MethodsStatus {
    let dir = shipped_dir(ws).join(".claude/skills");
    MethodsStatus {
        shipped: SHIPPED.iter().filter(|n| read(&dir, n).is_some()).count(),
        expected: SHIPPED.len(),
        others: installed(ws).iter().filter(|s| !SHIPPED.contains(&s.name.as_str())).count(),
    }
}

/// Les méthodes à citer à l'assistant : seulement celles qu'il peut charger.
pub fn suggested(ws: &Workspace) -> String {
    let names: Vec<String> = installed(ws).into_iter().filter(|s| s.featured || SHIPPED.contains(&s.name.as_str())).map(|s| s.name).collect();
    names.join(", ")
}

/// Description courte tirée de l'en-tête du SKILL.md (forme « description: … » ou bloc « > »).
fn description(text: &str) -> String {
    let mut lines = text.lines().skip_while(|l| !l.starts_with("description:"));
    let Some(first) = lines.next() else {
        return String::new();
    };
    let value = first.trim_start_matches("description:").trim();
    let mut out = if value == ">" || value == "|" || value.is_empty() {
        lines.take_while(|l| l.starts_with(' ') || l.starts_with('\t')).map(str::trim).collect::<Vec<_>>().join(" ")
    } else {
        value.trim_matches('"').to_string()
    };
    if let Some(cut) = out.find(". ") {
        out.truncate(cut + 1);
    }
    out.chars().take(160).collect()
}

pub fn installed(ws: &Workspace) -> Vec<SkillInfo> {
    list(&personal_dir(), &shipped_dir(ws).join(".claude/skills"))
}

fn list(personal: &Path, shipped: &Path) -> Vec<SkillInfo> {
    let mut out: Vec<SkillInfo> = OPENCLAUDIA
        .iter()
        .filter_map(|name| {
            let text = read(personal, name).or_else(|| read(shipped, name))?;
            Some(SkillInfo { name: name.to_string(), description: description(&text), featured: FEATURED.contains(name) })
        })
        .collect();
    out.sort_by_key(|s| (!s.featured, FEATURED.iter().position(|f| *f == s.name).unwrap_or(usize::MAX), s.name.clone()));
    out
}

pub fn is_known(name: &str) -> bool {
    OPENCLAUDIA.contains(&name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_folded_and_inline_descriptions() {
        let folded = "---\nname: x\ndescription: >\n  Plan and schedule content. Monthly planning.\n  More.\n---";
        assert_eq!(description(folded), "Plan and schedule content.");
        assert_eq!(description("description: Write copy for pages"), "Write copy for pages");
    }

    /// Les méthodes livrées sont toutes là, et aucune ne lance de commande ni ne s'en donne le droit.
    #[test]
    fn shipped_methods_are_complete_and_only_text() {
        let methods = Path::new(env!("CARGO_MANIFEST_DIR")).join("../config/methods");
        assert!(fs::read_to_string(methods.join("LICENSE")).unwrap().contains("MIT License"));
        let dir = methods.join(".claude/skills");
        let mut found: Vec<String> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).filter(|n| !n.starts_with('.')).collect();
        let mut expected: Vec<&str> = SHIPPED.to_vec();
        found.sort();
        expected.sort();
        assert_eq!(found, expected);
        for name in SHIPPED {
            assert!(is_known(name), "{name}");
            let text = read(&dir, name).unwrap();
            assert!(text.contains(&format!("name: {name}\n")), "{name}");
            for banned in ["allowed-tools", "```bash", "curl ", "npx ", "_TOKEN", "_API_KEY"] {
                assert!(!text.contains(banned), "{name} contient « {banned} »");
            }
        }
    }

    /// Les méthodes que l'app cite par défaut sont livrées avec elle.
    #[test]
    fn default_methods_are_shipped() {
        let studio = fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../config/studio.example.json")).unwrap();
        let studio: serde_json::Value = serde_json::from_str(&studio).unwrap();
        for s in studio["generationSkills"].as_array().unwrap() {
            assert!(SHIPPED.contains(&s.as_str().unwrap()), "{s}");
        }
    }

    #[test]
    fn a_mac_without_openclaudia_has_the_shipped_methods() {
        let shipped = Path::new(env!("CARGO_MANIFEST_DIR")).join("../config/methods/.claude/skills");
        let names: Vec<String> = list(Path::new("/nulle-part"), &shipped).into_iter().map(|s| s.name).collect();
        assert_eq!(names.len(), SHIPPED.len());
        assert!(names.contains(&"icp-builder".to_string()));
    }
}
