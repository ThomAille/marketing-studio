use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

use super::approval;
use super::config::{Game, Post};
use super::moment::{self, When};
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
    /// Unité (jeu, langue) : `jeu` ou `jeu@lang`.
    pub unit: String,
    pub post_id: String,
    pub slot: DateTime<Utc>,
    pub status: PlanStatus,
}

#[derive(Debug, Default)]
pub struct Plan {
    pub items: Vec<PlannedItem>,
    /// Créneaux sans post disponible (réserve vide ou contraintes impossibles), par unité.
    pub empty_slots: Vec<(String, DateTime<Utc>)>,
}

/// Les posts déjà envoyés gardent leur créneau ; les autres remplissent les créneaux libres
/// dans l'ordre de la réserve, en respectant `days` et `after`. Chaque langue d'un projet
/// (unité) a ses créneaux, sa file et ses clés d'état. Une vidéo qui a sa date (moment.rs) part ce jour-là,
/// sans prendre la place d'une autre ; une vidéo en stock ne part pas.
pub fn build_plan(tz: Tz, games: &[(Game, Vec<Post>)], state: &State, now: DateTime<Utc>, until: DateTime<Utc>) -> Result<Plan> {
    let mut plan = Plan::default();
    for (game, posts) in games {
        let unit = game.unit();
        let mut placed: HashMap<&str, DateTime<Utc>> = HashMap::new();
        let mut taken: HashSet<DateTime<Utc>> = game.held.iter().copied().collect();
        let mut used: HashSet<&str> = HashSet::new();
        for post in posts {
            let Some(ps) = state.posts.get(&key(&unit, &post.id)) else {
                continue;
            };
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
            plan.items.push(PlannedItem { unit: unit.clone(), post_id: post.id.clone(), slot, status });
        }
        // Les créneaux ne se remplissent que de vidéos : un projet sans vidéo (posts texte,
        // carrousels) n'en réclame pas, ses posts vivent dans ses brouillons.
        if !game.active || !game.makes_videos() {
            continue;
        }
        // Projet où l'utilisateur valide chaque post : une vidéo écrite par Claude attend son accord
        // (approval.rs) avant de prendre un créneau. L'accord porte sur la langue principale.
        let main_posts = games.iter().find(|(g, _)| g.id == game.id && g.locale.is_none()).map(|(_, p)| p);
        let waits = |post: &Post| {
            approval::needed(game) && main_posts.and_then(|ps| ps.iter().find(|p| p.id == post.id)).is_none_or(|p| approval::awaits(game, state, p))
        };
        let mut queue: Vec<&Post> = Vec::new();
        for post in posts.iter().filter(|p| !used.contains(p.id.as_str()) && !waits(p)) {
            match state.posts.get(&key(&game.id, &post.id)).and_then(|e| e.when) {
                None => queue.push(post),
                // Date passée sans que rien parte (Mac éteint) : elle revient en stock. Une autre langue, traduite
                // après coup, prend son prochain créneau libre.
                Some(When::At(t)) if moment::late(t, now) => queue.extend(game.locale.as_ref().map(|_| post)),
                Some(When::At(t)) => {
                    placed.insert(&post.id, t);
                    taken.insert(t);
                    if t <= until {
                        plan.items.push(PlannedItem { unit: unit.clone(), post_id: post.id.clone(), slot: t, status: PlanStatus::Planned });
                    }
                }
                Some(When::Stock | When::Now) => {}
            }
        }
        let start = now + Duration::minutes(LEAD_MINUTES);
        for slot in slot_instants(tz, &game.slots, start, until)? {
            if taken.contains(&slot) {
                continue;
            }
            let weekday = local_weekday(tz, slot);
            let pick = queue.iter().position(|p| {
                let day_ok = p.days.as_ref().is_none_or(|d| d.contains(&weekday));
                let after_ok = p.after.as_deref().is_none_or(|dep| placed.get(dep).is_some_and(|t| *t <= slot - Duration::hours(AFTER_GAP_HOURS)));
                day_ok && after_ok
            });
            match pick {
                Some(i) => {
                    let post = queue.remove(i);
                    placed.insert(&post.id, slot);
                    plan.items.push(PlannedItem { unit: unit.clone(), post_id: post.id.clone(), slot, status: PlanStatus::Planned });
                }
                None => plan.empty_slots.push((unit.clone(), slot)),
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
            tone_rules: None,
            stores: None,
            sites: vec![Site {
                id: "app-store".into(),
                label: "App Store".into(),
                url: "https://apps.apple.com/app/id1".into(),
                kind: "store-ios".into(),
                user: None,
            }],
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
                shade: None,
                handle: None,
                logo_on: None,
                style: None,
                title_scale: None,
                text_scale: None,
                backgrounds: vec![],
                background: None,
                video: None,
            },
            assets: Assets { source: ".".into(), fonts: BTreeMap::new() },
            images: BTreeMap::new(),
            chat_context: vec![],
            media: vec![],
            pillar_guide: None,
            rules: vec![],
            kind: None,
            voice: None,
            formats: vec![],
            validation: None,
            objective: None,
            related: vec![],
            publish_modes: BTreeMap::new(),
            montage: None,
            pillar_ids: vec![],
            locales: BTreeMap::new(),
            locale: None,
            main_language: "fr".into(),
            folders: Vec::new(),
            cards: BTreeMap::new(),
            held: Vec::new(),
        }
    }

    pub fn post(id: &str) -> Post {
        Post {
            id: id.into(),
            pillar: "gameplay".into(),
            days: None,
            after: None,
            template: None,
            voice: None,
            hook: "Accroche".into(),
            scenes: vec![Scene { image: "jeu".into(), zone: None, text: None, position: None, seconds: None, reveal: None, ..Default::default() }],
            caption: "Légende".into(),
            question: None,
            hashtags: vec![],
            youtube_title: "Titre".into(),
            source: None,
            created_at: None,
            translations: BTreeMap::new(),
            style: None,
            layout: None,
            cover: None,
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
    fn a_project_without_video_asks_for_none() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let mut text = game();
        text.formats = vec!["text".into(), "carousel".into()];
        let plan = build_plan(tz, &[(text, vec![post("a")])], &State::default(), now(), now() + Duration::days(4)).unwrap();
        assert!(plan.items.is_empty());
        assert!(plan.empty_slots.is_empty());
        // Sans formats (projets d'avant), c'est un projet vidéo.
        let mut video = game();
        video.formats = vec!["video".into(), "text".into()];
        assert!(video.makes_videos() && game().makes_videos());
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
    fn each_language_has_its_own_queue_and_state_keys() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let mut en = game();
        en.locale = Some("en".into());
        en.language = "en".into();
        en.slots = vec![Slot { days: vec![7], time: "17:00".into() }];
        let games = vec![(game(), vec![post("a"), post("b")]), (en, vec![post("a"), post("b")])];
        let mut state = State::default();
        // « a » est déjà publié en français : il reste à publier en anglais.
        let past = Utc.with_ymd_and_hms(2026, 11, 27, 17, 30, 0).unwrap();
        state.posts.insert(key("jeu", "a"), PostState { status: Some(Status::Published), slot: Some(past), ..Default::default() });
        let plan = build_plan(tz, &games, &state, now(), now() + Duration::days(2)).unwrap();
        let got: Vec<(&str, &str, PlanStatus)> = plan.items.iter().map(|i| (i.unit.as_str(), i.post_id.as_str(), i.status)).collect();
        assert_eq!(got, vec![("jeu", "a", PlanStatus::Published), ("jeu", "b", PlanStatus::Planned), ("jeu@en", "a", PlanStatus::Planned),]);
        assert!(plan.empty_slots.iter().all(|(u, _)| u == "jeu"));
    }

    #[test]
    fn a_project_that_validates_only_plans_approved_videos() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let mut me = game();
        me.validation = Some("me".into());
        let mut en = me.clone();
        en.locale = Some("en".into());
        en.language = "en".into();
        let (a, b) = (post("a"), post("b"));
        let mut state = State::default();
        state.posts.insert(key("jeu", "b"), PostState { approved: Some(approval::mark(&b)), ..Default::default() });
        let games = vec![(me, vec![a.clone(), b.clone()]), (en, vec![a, b])];
        let plan = build_plan(tz, &games, &state, now(), now() + Duration::days(2)).unwrap();
        // « a », écrite par Claude, attend son accord : seule « b » prend un créneau, dans chaque langue.
        let got: Vec<(&str, &str)> = plan.items.iter().map(|i| (i.unit.as_str(), i.post_id.as_str())).collect();
        assert_eq!(got, vec![("jeu", "b"), ("jeu@en", "b")]);
    }

    #[test]
    fn a_chosen_date_is_kept_and_the_stock_never_leaves() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let mut en = game();
        en.locale = Some("en".into());
        en.language = "en".into();
        let posts = || vec![post("a"), post("b"), post("c"), post("d")];
        let choose = |when| PostState { when: Some(when), ..Default::default() };
        let mut state = State::default();
        // « a » en stock, « b » dimanche à 18:30 (un créneau du projet), « c » maintenant, « d » à son tour.
        let sunday = Utc.with_ymd_and_hms(2026, 11, 29, 17, 30, 0).unwrap();
        state.posts.insert(key("jeu", "a"), choose(When::Stock));
        state.posts.insert(key("jeu", "b"), choose(When::At(sunday)));
        state.posts.insert(key("jeu", "c"), choose(When::At(now())));
        let mut main = game();
        // Le créneau de samedi est pris par un carrousel validé.
        main.held = vec![Utc.with_ymd_and_hms(2026, 11, 28, 17, 30, 0).unwrap()];
        let plan = build_plan(tz, &[(main.clone(), posts())], &state, now(), now() + Duration::days(4)).unwrap();
        let got: Vec<(&str, DateTime<Utc>)> = plan.items.iter().map(|i| (i.post_id.as_str(), i.slot)).collect();
        assert_eq!(got, vec![("c", now()), ("b", sunday), ("d", sunday + Duration::days(1))]);
        // Le choix vaut pour les autres langues. Une date manquée revient en stock dans la langue principale ;
        // une autre langue, traduite après coup, prend son prochain créneau.
        let later = now() + Duration::hours(7);
        let plan = build_plan(tz, &[(main, posts()), (en, posts())], &state, later, later + Duration::days(3)).unwrap();
        let of = |unit: &str| plan.items.iter().filter(|i| i.unit == unit).map(|i| i.post_id.as_str()).collect::<Vec<_>>();
        assert_eq!(of("jeu"), vec!["b", "d"]);
        assert_eq!(of("jeu@en"), vec!["b", "c", "d"]);
    }

    #[test]
    fn keeps_sent_posts_and_drops_skipped() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let games = vec![(game(), vec![post("a"), post("b"), post("c")])];
        let mut state = State::default();
        let first_slot = Utc.with_ymd_and_hms(2026, 11, 28, 17, 30, 0).unwrap();
        state.posts.insert(key("jeu", "b"), PostState { status: Some(Status::Scheduled), slot: Some(first_slot), ..Default::default() });
        state.posts.insert(key("jeu", "a"), PostState { status: Some(Status::Skipped), ..Default::default() });
        let plan = build_plan(tz, &games, &state, now(), now() + Duration::days(2)).unwrap();
        assert_eq!(ids(&plan), vec!["b", "c"]);
        assert_eq!(plan.items[0].status, PlanStatus::Scheduled);
        assert_eq!(plan.items[1].status, PlanStatus::Planned);
    }
}
