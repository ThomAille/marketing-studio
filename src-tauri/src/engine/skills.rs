//! Skills OpenClaudia installés dans ~/.claude/skills, proposés dans l'assistant.

use serde::Serialize;
use std::fs;
use std::path::PathBuf;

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

fn skills_dir() -> PathBuf {
    std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default().join(".claude/skills")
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

pub fn installed() -> Vec<SkillInfo> {
    let dir = skills_dir();
    let mut out: Vec<SkillInfo> = OPENCLAUDIA
        .iter()
        .filter_map(|name| {
            let text = fs::read_to_string(dir.join(name).join("SKILL.md")).ok()?;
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
}
