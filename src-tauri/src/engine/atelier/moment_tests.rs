use super::super::content::tests::{edit, project, sent};
use super::super::{detail, list};
use super::*;
use crate::engine::{drafts, journal::Logger, publish, settle, stock, textposts, time::parse_tz, unlinked};
use std::fs;

/// Le projet d'essai (un créneau par jour à 18:00, la vidéo « duel »), réglé sur cette validation.
fn validating(name: &str, validation: &str, networks: &[&str]) -> (std::path::PathBuf, Workspace, String, Tz) {
    let (tmp, ws, project) = project(name);
    let file = ws.game_dir(&project).join("game.json");
    let mut game: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
    game["validation"] = validation.into();
    game["formats"] = serde_json::json!(["video", "carousel", "image", "story"]);
    game["platforms"] = serde_json::json!(networks);
    fs::write(&file, game.to_string()).unwrap();
    let tz = parse_tz(&config::load_studio(&ws).unwrap().timezone).unwrap();
    (tmp, ws, project, tz)
}

fn add_video(ws: &Workspace, project: &str, id: &str) {
    let mut posts = config::load_posts(ws, project).unwrap();
    let mut p = posts[0].clone();
    p.id = id.into();
    posts.push(p);
    config::save_posts(ws, project, &posts).unwrap();
}

fn status(ws: &Workspace, project: &str, id: &str) -> String {
    list(ws, project).unwrap().calendar.into_iter().find(|c| c.id == id).unwrap().status
}

fn draft(ws: &Workspace, project: &str, id: &str) -> drafts::Draft {
    drafts::list(ws).unwrap().into_iter().find(|d| d.game_id == project && d.id == id).unwrap()
}

/// Ses vidéos et ses posts prennent chacun leur créneau, et un contenu validé n'en pousse jamais un autre.
#[tokio::test]
async fn every_content_takes_its_own_free_slot() {
    let (tmp, ws, project, _) = validating("libre", "hand", &["instagram"]);
    add_video(&ws, &project, "suite");
    drafts::create(&ws, &project, "story", &[("channel", "instagram"), ("format", "story"), ("status", "draft")], "").unwrap();

    // « suite » d'abord : elle prend le premier créneau, et le garde quand « duel », écrite avant elle, est validée.
    let first = moment::set(&ws, &project, "suite", Some("libre"), true).await.unwrap().at.unwrap();
    let second = moment::set(&ws, &project, "duel", Some("libre"), true).await.unwrap().at.unwrap();
    assert_eq!(second - first, Duration::days(1));
    let l = list(&ws, &project).unwrap();
    let of = |id: &str| l.calendar.iter().find(|c| c.id == id).and_then(|c| c.planned);
    assert_eq!((of("suite"), of("duel")), (Some(first), Some(second)));

    // La story prend le créneau d'après ; validée, elle le garde, et une vidéo n'y va plus.
    let d = draft(&ws, &project, "story");
    assert!(d.planned && d.free == d.slot);
    let third = moment::set(&ws, &project, "story", Some("libre"), true).await.unwrap().at.unwrap();
    assert_eq!(third - second, Duration::days(1));
    add_video(&ws, &project, "encore");
    let fourth = moment::set(&ws, &project, "encore", Some("libre"), true).await.unwrap().at.unwrap();
    assert_eq!(fourth - third, Duration::days(1));

    // Retouchée puis validée à nouveau, une vidéo garde sa date.
    edit(&ws, &project, "duel", "Nouvelle légende");
    assert_eq!(detail(&ws, &project, "duel").unwrap().when, Some(When::At(second)));
    assert_eq!(moment::set(&ws, &project, "duel", None, true).await.unwrap().at, Some(second));
    let _ = fs::remove_dir_all(&tmp);
}

#[tokio::test]
async fn the_stock_waits_and_a_moment_can_change() {
    let (tmp, ws, project, _) = validating("stock", "hand", &["instagram"]);
    // Un souhait, avant de valider : rien n'est validé.
    let s = moment::set(&ws, &project, "duel", Some("stock"), false).await.unwrap();
    assert!(!s.validated && status(&ws, &project, "duel") == "pending");
    assert_eq!(detail(&ws, &project, "duel").unwrap().when, Some(When::Stock));
    // Valider garde le souhait.
    let s = moment::set(&ws, &project, "duel", None, true).await.unwrap();
    assert!(s.validated && s.stock && s.at.is_none());
    assert_eq!(status(&ws, &project, "duel"), "stock");
    let d = detail(&ws, &project, "duel").unwrap();
    assert!(d.slot.is_none() && d.free.is_some() && d.last.is_none());
    // Validée, elle change de moment sans repasser à valider.
    let at = (Utc::now() + Duration::days(3)).with_timezone(&chrono_tz::Europe::Paris).format("%Y-%m-%dT10:15").to_string();
    assert!(moment::set(&ws, &project, "duel", Some(&at), false).await.unwrap().at.is_some());
    assert_eq!(status(&ws, &project, "duel"), "planned");
    let now = moment::set(&ws, &project, "duel", Some("maintenant"), false).await.unwrap().at.unwrap();
    assert!((Utc::now() - now).num_seconds() < 60);
    // Repasser à valider : elle ne part plus.
    moment::unvalidate(&ws, &project, "duel").await.unwrap();
    assert_eq!(status(&ws, &project, "duel"), "pending");
    assert!(detail(&ws, &project, "duel").unwrap().when.is_none());
    // Une date manquée la ramène en stock.
    moment::set(&ws, &project, "duel", Some("maintenant"), true).await.unwrap();
    let old = chrono::SubsecRound::trunc_subsecs(Utc::now() - Duration::hours(8), 0);
    state::update_post(&ws, &state::key(&project, "duel"), |e| e.when = Some(When::At(old))).unwrap();
    let l = list(&ws, &project).unwrap();
    assert_eq!((l.calendar[0].status.as_str(), l.calendar[0].missed), ("stock", Some(old)));
    assert_eq!(detail(&ws, &project, "duel").unwrap().missed, Some(old));
    let _ = fs::remove_dir_all(&tmp);
}

/// Les posts suivent la même règle que les vidéos.
#[tokio::test]
async fn posts_share_the_same_moments() {
    let (tmp, ws, project, tz) = validating("posts", "hand", &["instagram"]);
    drafts::create(&ws, &project, "story", &[("channel", "instagram"), ("format", "story"), ("status", "draft")], "").unwrap();
    moment::set(&ws, &project, "story", Some("stock"), false).await.unwrap();
    let d = draft(&ws, &project, "story");
    assert_eq!((d.status.as_str(), d.when.as_deref(), d.slot.is_none()), ("draft", Some("stock"), true));
    assert!(d.free.is_some(), "elle peut encore prendre un créneau");
    assert!(moment::set(&ws, &project, "story", None, true).await.unwrap().stock);
    let d = draft(&ws, &project, "story");
    assert_eq!((d.status.as_str(), d.when.as_deref(), d.slot.is_none()), ("ready", Some("stock"), true));
    // Du stock à maintenant.
    assert!(moment::set(&ws, &project, "story", Some("maintenant"), false).await.unwrap().at.is_some());
    let d = draft(&ws, &project, "story");
    assert_eq!((d.status.as_str(), d.when.is_none(), d.auto), ("ready", true, false));
    assert!(textposts::parse_slot(tz, d.slot.as_deref().unwrap()).unwrap() <= Utc::now());
    // Programmée par elle-même dans Instagram : l'app la montre à sa date, puis la compte publiée.
    stock::outside(&ws, &project, "story", "2099-01-02T10:00").await.unwrap();
    let d = draft(&ws, &project, "story");
    assert_eq!((d.status.as_str(), d.outside, d.local_date.as_deref()), ("ready", true, Some("2099-01-02")));
    stock::outside(&ws, &project, "story", "2026-01-02T10:00").await.unwrap();
    assert_eq!(draft(&ws, &project, "story").status, "done");
    let _ = fs::remove_dir_all(&tmp);
}

/// Un projet publié à la main : ses vidéos ont une date sur chaque réseau, et attendent « C'est publié ».
#[tokio::test]
async fn a_by_hand_project_says_when_it_is_published() {
    let (tmp, ws, project, tz) = validating("hand", "hand", &["instagram", "tiktok", "linkedin"]);
    moment::set(&ws, &project, "duel", Some("maintenant"), true).await.unwrap();
    let studio = config::load_studio(&ws).unwrap();
    let game = config::load_game(&ws, &project).unwrap();
    let posts = config::load_posts(&ws, &project).unwrap();
    let k = state::key(&project, "duel");
    let slot = Utc::now() - Duration::minutes(10);
    let mut pubs = publish::Publishers::new(&ws).unwrap();
    let mut log = Logger::new(&ws);
    publish::schedule(&mut pubs, &studio, tz, &game, &posts[0], slot, &tmp.join("v.mp4"), &mut log).await.unwrap();
    let get = || state::load(&ws).unwrap().posts[&k].clone();
    assert_eq!(get().direct.keys().collect::<Vec<_>>(), ["instagram", "tiktok"]);
    assert!(get().direct.values().all(|d| d.unlinked && d.state == DirectState::Waiting));
    // Son heure est passée : l'app n'invente pas qu'elle est en ligne.
    settle::settle(&mut pubs, &[(game, posts)], tz, &mut log).await.unwrap();
    assert_eq!((get().status, get().results.len()), (Some(Status::Scheduled), 0));
    unlinked::mark_published(&ws, &project, "duel", "instagram", None).unwrap();
    assert_eq!(get().status, Some(Status::Scheduled));
    assert!(moment::set(&ws, &project, "duel", Some("stock"), false).await.unwrap_err().to_string().contains("déjà sur Instagram"));
    unlinked::mark_published(&ws, &project, "duel", "tiktok", Some("https://www.tiktok.com/@x/video/1")).unwrap();
    assert_eq!(get().status, Some(Status::Published));
    assert!(moment::set(&ws, &project, "duel", Some("maintenant"), true).await.is_err(), "déjà publiée");
    let _ = fs::remove_dir_all(&tmp);
}

#[tokio::test]
async fn a_video_scheduled_in_the_network_app_is_shown_and_never_sent() {
    let (tmp, ws, project, _) = validating("dehors", "hand", &["instagram"]);
    assert!(stock::outside(&ws, &project, "duel", "2099-01-02T10:00").await.is_err(), "pas encore validée");
    moment::set(&ws, &project, "duel", Some("stock"), true).await.unwrap();
    stock::outside(&ws, &project, "duel", "2099-01-02T10:00").await.unwrap();
    let l = list(&ws, &project).unwrap();
    assert_eq!((l.calendar[0].status.as_str(), l.calendar[0].outside), ("scheduled", true));
    // Changer d'avis : elle revient en stock.
    moment::set(&ws, &project, "duel", Some("stock"), false).await.unwrap();
    assert_eq!(status(&ws, &project, "duel"), "stock");
    stock::outside(&ws, &project, "duel", "2026-01-02T10:00").await.unwrap();
    assert_eq!(status(&ws, &project, "duel"), "published");
    let _ = fs::remove_dir_all(&tmp);
}

#[tokio::test]
async fn published_from_the_stock() {
    let (tmp, ws, project, _) = validating("sortie", "hand", &["instagram"]);
    moment::set(&ws, &project, "duel", Some("stock"), true).await.unwrap();
    stock::published(&ws, &project, "duel").await.unwrap();
    assert_eq!(status(&ws, &project, "duel"), "published");
    // Retouchée, elle est de nouveau un contenu à valider, avec son propre créneau.
    edit(&ws, &project, "duel", "Suite");
    let d = detail(&ws, &project, "duel").unwrap();
    assert!(d.when.is_none() && d.free.is_some());
    assert!(moment::set(&ws, &project, "duel", None, true).await.unwrap().at.is_some());
    assert_eq!(status(&ws, &project, "duel-v2"), "planned");
    let _ = fs::remove_dir_all(&tmp);
}

/// Là où l'app publie seule, la file garde son ordre : en tête, à la fin, ou hors de la file.
#[tokio::test]
async fn an_automatic_project_keeps_its_queue() {
    let (tmp, ws, project, _) = validating("auto", "auto", &["instagram"]);
    for id in ["b", "c"] {
        add_video(&ws, &project, id);
    }
    let order = || {
        let mut l: Vec<_> = list(&ws, &project).unwrap().calendar.into_iter().filter_map(|c| c.planned.map(|t| (t, c.id))).collect();
        l.sort();
        l.into_iter().map(|(_, id)| id).collect::<Vec<_>>()
    };
    assert_eq!(order(), ["duel", "b", "c"]);
    let s = moment::set(&ws, &project, "c", Some("libre"), false).await.unwrap();
    assert!(s.validated && s.at.is_none());
    assert_eq!(order(), ["c", "duel", "b"]);
    moment::set(&ws, &project, "c", Some("suite"), false).await.unwrap();
    assert_eq!(order(), ["duel", "b", "c"]);
    moment::set(&ws, &project, "duel", Some("stock"), false).await.unwrap();
    assert_eq!(order(), ["b", "c"]);
    let d = detail(&ws, &project, "duel").unwrap();
    assert!(d.status.as_deref() == Some("stock") && d.free < d.last);
    assert!(moment::unvalidate(&ws, &project, "duel").await.is_err());
    sent(&ws, &project, "b");
    assert!(moment::set(&ws, &project, "b", Some("maintenant"), false).await.is_err());
    let _ = fs::remove_dir_all(&tmp);
}
