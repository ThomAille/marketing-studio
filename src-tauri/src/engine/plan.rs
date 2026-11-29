use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

use super::config::{Game, Post};
use super::state::{key, State, Status};
use super::time::{local_weekday, slot_instants};

/// Délai minimal avant un créneau pour pouvoir encore le programmer.
pub const LEAD_MINUTES: i64 = 20;
/// Écart minimal entre une énigme et sa solution.
pub const AFTER_GAP_HOURS: i64 = 12;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PlanStatus {
    /// Pas encore envoyé : prendra ce créneau si rien ne change.
    Planned,
    Scheduled,
    Published,
    Failed,
}

#[derive(Debug, Clone)]
pub struct PlannedItem {
    pub game_id: String,
    pub post_id: String,
    pub slot: DateTime<Utc>,
    pub status: PlanStatus,
}

#[derive(Debug, Default)]
pub struct Plan {
    pub items: Vec<PlannedItem>,
    /// Créneaux sans post disponible (réserve vide ou contraintes impossibles).
    pub empty_slots: Vec<(String, DateTime<Utc>)>,
}

/// Les posts déjà envoyés gardent leur créneau ; les autres remplissent les créneaux libres
/// dans l'ordre de la réserve, en respectant `days` et `after`.
pub fn build_plan(
    tz: Tz,
    games: &[(Game, Vec<Post>)],
    state: &State,
    now: DateTime<Utc>,
    until: DateTime<Utc>,
) -> Result<Plan> {
    let mut plan = Plan::default();
    for (game, posts) in games {
        let mut placed: HashMap<&str, DateTime<Utc>> = HashMap::new();
        let mut taken: HashSet<DateTime<Utc>> = HashSet::new();
        let mut used: HashSet<&str> = HashSet::new();
        for post in posts {
            let Some(ps) = state.posts.get(&key(&game.id, &post.id)) else { continue };
            let status = match ps.status {
                None => continue,
                Some(Status::Skipped) => {
                    used.insert(&post.id);
                    continue;
                }
                Some(Status::Scheduled) => PlanStatus::Scheduled,
                Some(Status::Published) => PlanStatus::Published,
                Some(Status::Failed) => PlanStatus::Failed,
            };
            let Some(slot) = ps.slot else { continue };
            used.insert(&post.id);
            placed.insert(&post.id, slot);
            taken.insert(slot);
            plan.items.push(PlannedItem {
                game_id: game.id.clone(),
                post_id: post.id.clone(),
                slot,
                status,
            });
        }
        if !game.active {
            continue;
        }
        let mut queue: Vec<&Post> = posts.iter().filter(|p| !used.contains(p.id.as_str())).collect();
        let start = now + Duration::minutes(LEAD_MINUTES);
        for slot in slot_instants(tz, &game.slots, start, until)? {
            if taken.contains(&slot) {
                continue;
            }
            let weekday = local_weekday(tz, slot);
            let pick = queue.iter().position(|p| {
                let day_ok = p.days.as_ref().is_none_or(|d| d.contains(&weekday));
                let after_ok = p.after.as_deref().is_none_or(|dep| {
                    placed
                        .get(dep)
                        .is_some_and(|t| *t <= slot - Duration::hours(AFTER_GAP_HOURS))
                });
                day_ok && after_ok
            });
            match pick {
                Some(i) => {
                    let post = queue.remove(i);
                    placed.insert(&post.id, slot);
                    plan.items.push(PlannedItem {
                        game_id: game.id.clone(),
                        post_id: post.id.clone(),
                        slot,
                        status: PlanStatus::Planned,
                    });
                }
                None => plan.empty_slots.push((game.id.clone(), slot)),
            }
        }
    }
    plan.items.sort_by_key(|i| i.slot);
    Ok(plan)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::engine::config::{Assets, Brand, CtaLines, EndCard, Hashtags, Scene, Site, Slot};
    use crate::engine::state::PostState;
    use crate::engine::time::parse_tz;
    use chrono::TimeZone;
    use std::collections::BTreeMap;

    pub fn game() -> Game {
        Game {
            id: "jeu".into(),
            name: "Jeu".into(),
            language: "fr".into(),
            active: true,
            upload_post_profile: Some("jeu".into()),
            status: None,
            color: None,
            facebook_page_id: None,
            slots: vec![Slot { days: vec![1, 2, 3, 4, 5, 6, 7], time: "18:30".into() }],
            pitch: String::new(),
            features: vec![],
            audience: String::new(),
            tone: String::new(),
            stores: None,
            sites: vec![Site { id: "app-store".into(), label: "App Store".into(), url: "https://apps.apple.com/app/id1".into(), kind: "store-ios".into(), user: None }],
            platforms: None,
            subreddits: vec![],
            socials: vec![],
            cta_lines: CtaLines { instagram: "Lien en bio".into(), links: "Gratuit".into() },
            end_card: EndCard { title: "Jeu".into(), lines: vec![], icon: Some("icone".into()), backdrop: Some("fond".into()) },
            hashtags: Hashtags { core: vec!["#jeu".into(), "#mobile".into()], pool: vec!["#a".into(), "#b".into(), "#c".into()] },
            brand: Brand {
                ink: "#000".into(),
                accent: "#f00".into(),
                parchment: "#fff".into(),
                gold: "#fc0".into(),
                font: "f.ttf".into(),
                title_font: "t.ttf".into(),
                card_style: None,
            },
            assets: Assets { source: ".".into(), fonts: BTreeMap::new() },
            images: BTreeMap::new(),
            chat_context: vec![],
            media: vec![],
            pillar_guide: None,
            rules: vec![],
            pillar_ids: vec![],
        }
    }

    pub fn post(id: &str) -> Post {
        Post {
            id: id.into(),
            pillar: "gameplay".into(),
            days: None,
            after: None,
            hook: "Accroche".into(),
            scenes: vec![Scene { image: "jeu".into(), zone: None, text: None, position: None, seconds: None, reveal: None }],
            caption: "Légende".into(),
            question: None,
            hashtags: vec![],
            youtube_title: "Titre".into(),
            source: None,
            created_at: None,
        }
    }

    fn ids(plan: &Plan) -> Vec<&str> {
        plan.items.iter().map(|i| i.post_id.as_str()).collect()
    }

    // Samedi 28 nov. 2026, 12:00 UTC
    fn now() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 11, 28, 12, 0, 0).unwrap()
    }

    #[test]
    fn fills_daily_slots_in_bank_order() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let games = vec![(game(), vec![post("a"), post("b"), post("c")])];
        let plan = build_plan(tz, &games, &State::default(), now(), now() + Duration::days(4)).unwrap();
        assert_eq!(ids(&plan), vec!["a", "b", "c"]);
        assert_eq!(plan.empty_slots.len(), 1);
    }

    #[test]
    fn respects_weekday_and_dependency() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let mut sunday = post("dimanche");
        sunday.days = Some(vec![7]);
        let mut answer = post("reponse");
        answer.after = Some("enigme".into());
        // Ordre de la réserve : la solution et le post du dimanche sont devant l'énigme.
        let games = vec![(game(), vec![answer, sunday, post("enigme"), post("x")])];
        let plan = build_plan(tz, &games, &State::default(), now(), now() + Duration::days(3)).unwrap();
        // sam. 28 : l'énigme (la solution attend, le post du dimanche aussi)
        // dim. 29 : la solution passe en premier (énigme placée 24 h avant)
        // lun. 30 : le post du dimanche ne peut pas, c'est « x »
        assert_eq!(ids(&plan), vec!["enigme", "reponse", "x"]);
    }

    #[test]
    fn keeps_sent_posts_and_drops_skipped() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let games = vec![(game(), vec![post("a"), post("b"), post("c")])];
        let mut state = State::default();
        let first_slot = Utc.with_ymd_and_hms(2026, 11, 28, 17, 30, 0).unwrap();
        state.posts.insert(
            key("jeu", "b"),
            PostState { status: Some(Status::Scheduled), slot: Some(first_slot), ..Default::default() },
        );
        state.posts.insert(key("jeu", "a"), PostState { status: Some(Status::Skipped), ..Default::default() });
        let plan = build_plan(tz, &games, &state, now(), now() + Duration::days(2)).unwrap();
        assert_eq!(ids(&plan), vec!["b", "c"]);
        assert_eq!(plan.items[0].status, PlanStatus::Scheduled);
        assert_eq!(plan.items[1].status, PlanStatus::Planned);
    }
}
