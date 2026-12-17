//! Instagram sans compte connecté, ou projet que l'utilisateur publie lui-même (sur tous ses réseaux) : l'app
//! programme quand même la vidéo, « à la main ». Le jour J, la vidéo part dans Photos (manual.rs) et Planning › À publier
//! aujourd'hui propose de télécharger la vidéo, de copier la légende et de dire « C'est publié ».
//! L'app n'appelle pas l'API Instagram pour ces posts (due.rs, settle.rs, commentaires) tant que
//! le compte n'est pas connecté. Une fois connecté, elle retrouve leur Reel (légende, lien) pour
//! leurs chiffres et leurs commentaires (`readable`).

use anyhow::{anyhow, bail, Context, Result};
use chrono::{DateTime, Utc};
use chrono_tz::Tz;
use std::fs;
use std::path::PathBuf;

use super::config::{self, Game, Post, Studio};
use super::connections;
use super::journal::Logger;
use super::publish::{label, local, Publishers};
use super::state::{self, Direct, DirectState, PlatformResult, PostState, Status};
use super::workspace::Workspace;

pub const NETWORK: &str = "instagram";
/// Les réseaux où une vidéo se publie (à la main, dans un projet publié à la main).
pub const VIDEO_NETWORKS: &[&str] = &["instagram", "tiktok", "youtube"];
/// Phrase du journal, pour la programmation comme pour le rattrapage.
pub const ROUTE: &str = "Instagram à publier à la main (compte pas connecté)";

/// L'app peut lire ce post par l'API Instagram : il a été programmé avec le compte connecté, ou à
/// la main avant que le compte ne le soit.
pub fn readable(ws: &Workspace, d: &Direct) -> bool {
    !d.unlinked || connections::get(ws, NETWORK, &d.account).is_some()
}

/// Entrée d'un Reel à publier soi-même : attend le jour J, sans appel à l'API.
pub fn entry(account: &str) -> Direct {
    Direct::new(DirectState::Waiting, account, None).manual(true).unlinked(true)
}

/// Un projet publie sur Instagram, ou publie tout à la main : il y a peut-être des vidéos à publier soi-même.
pub fn possible(studio: &Studio, games: &[(Game, Vec<Post>)]) -> bool {
    games.iter().any(|(g, _)| g.publishes_by_hand() && g.makes_videos() || config::auto_platforms(studio, g).iter().any(|p| p == NETWORK))
}

/// Les réseaux où l'utilisateur publie lui-même les vidéos de ce projet.
pub fn by_hand(studio: &Studio, game: &Game) -> Vec<String> {
    config::auto_platforms(studio, game).into_iter().filter(|p| VIDEO_NETWORKS.contains(&p.as_str())).collect()
}

/// Publiée seulement par l'utilisateur : l'app ne peut pas savoir qu'elle est partie.
pub fn only_by_hand(e: &PostState) -> bool {
    !e.direct.is_empty() && e.direct.values().all(|d| d.unlinked)
}

/// L'utilisateur l'a programmée lui-même dans l'app de ses réseaux (stock.rs).
pub fn is_outside(e: &PostState) -> bool {
    only_by_hand(e) && e.status == Some(Status::Scheduled) && e.direct.values().any(|d| d.state == DirectState::Scheduled)
}

/// Le projet publie sur Instagram, mais son compte n'est pas connecté.
pub fn needed(ws: &Workspace, studio: &Studio, game: &Game, post: &Post) -> bool {
    config::auto_platforms(studio, game).iter().any(|p| p == NETWORK) && connections::get(ws, NETWORK, &config::account_for(studio, game, post)).is_none()
}

fn find<'a>(games: &'a [(Game, Vec<Post>)], k: &str) -> Option<(&'a Game, &'a Post)> {
    let (unit, post_id) = k.split_once('/')?;
    let (game, posts) = games.iter().find(|(g, _)| g.unit() == unit)?;
    Some((game, posts.iter().find(|p| p.id == post_id)?))
}

/// Posts déjà programmés (créneau à venir) sans Instagram alors que leur projet en a un : ils
/// reçoivent leur Reel à publier à la main. Leurs autres réseaux et leur créneau ne bougent
/// pas, et rien n'est envoyé. Renvoie le nombre de posts complétés.
pub async fn catch_up(pubs: &mut Publishers<'_>, studio: &Studio, tz: Tz, games: &[(Game, Vec<Post>)], log: &mut Logger) -> Result<usize> {
    let ws = pubs.ws;
    let snapshot = state::load(ws)?;
    let now = Utc::now();
    let mut added = 0;
    for (k, e) in &snapshot.posts {
        let Some(slot) = e.slot.filter(|t| *t > now) else {
            continue;
        };
        // Déjà sur Instagram : rien à faire.
        if e.status != Some(Status::Scheduled) || e.direct.contains_key(NETWORK) || e.platforms.iter().any(|p| p == NETWORK) {
            continue;
        }
        let Some((game, post)) = find(games, k) else {
            continue;
        };
        if !needed(ws, studio, game, post) {
            continue;
        }
        let account = config::account_for(studio, game, post);
        let mut done = false;
        state::update(ws, |s| {
            // Relu sous le verrou : un autre passage a pu changer le post entre-temps.
            let Some(e) = s.posts.get_mut(k) else { return };
            if e.status != Some(Status::Scheduled) || e.direct.contains_key(NETWORK) || e.platforms.iter().any(|p| p == NETWORK) {
                return;
            }
            e.direct.insert(NETWORK.into(), entry(&account));
            e.platforms.push(NETWORK.into());
            e.updated_at = Some(Utc::now());
            done = true;
        })?;
        if done {
            added += 1;
            log.info(format!("{k} : {ROUTE}, le {}", local(tz, slot)));
        }
    }
    Ok(added)
}

/// Adresse d'un Reel collée par l'utilisateur, vérifiée (instagram.com seulement).
fn reel_url(raw: &str) -> Result<String> {
    let u = raw.trim();
    let u = if u.starts_with("instagram.com") || u.starts_with("www.instagram.com") { format!("https://{u}") } else { u.to_string() };
    let rest = u.strip_prefix("https://").or_else(|| u.strip_prefix("http://")).unwrap_or("");
    let host = rest.split(['/', '?', '#']).next().unwrap_or("").to_ascii_lowercase();
    if !(host == "instagram.com" || host.ends_with(".instagram.com")) || u.chars().any(char::is_whitespace) {
        bail!("Colle l'adresse du Reel, du type https://www.instagram.com/reel/…");
    }
    Ok(u)
}

/// Adresse d'un post collée par l'utilisateur, pour un réseau.
fn post_url(net: &str, raw: &str) -> Result<String> {
    if net == NETWORK {
        return reel_url(raw);
    }
    let u = raw.trim();
    if !(u.starts_with("https://") || u.starts_with("http://")) || u.chars().any(char::is_whitespace) {
        bail!("Colle l'adresse du post sur {} : elle commence par https://", label(net));
    }
    Ok(u.to_string())
}

/// « C'est publié » : la vidéo est en ligne sur ce réseau. L'adresse, facultative, sert de lien dans l'app.
/// Une fois publiée sur tous les réseaux où l'utilisateur la publie lui-même, la vidéo passe dans « Publiés ».
pub fn mark_published(ws: &Workspace, unit: &str, post_id: &str, net: &str, url: Option<&str>) -> Result<()> {
    let url = url.filter(|u| !u.trim().is_empty()).map(|u| post_url(net, u)).transpose()?;
    let k = state::key(unit, post_id);
    let found = state::update(ws, |s| {
        let Some(e) = s.posts.get_mut(&k) else {
            return false;
        };
        let Some(d) = e.direct.get_mut(net).filter(|d| d.unlinked && matches!(d.state, DirectState::Waiting | DirectState::Draft | DirectState::Scheduled)) else {
            return false;
        };
        d.state = DirectState::Published;
        d.url = url.clone();
        d.message = None;
        e.results.insert(net.into(), PlatformResult { success: true, url: url.clone(), message: None });
        let now = Utc::now();
        if only_by_hand(e) && e.direct.values().all(|d| d.state == DirectState::Published) {
            e.status = Some(Status::Published);
            // Publiée avant sa date : elle est sortie maintenant.
            e.slot = e.slot.map(|t| t.min(now)).or(Some(now));
        }
        e.updated_at = Some(now);
        true
    })?;
    if !found {
        bail!("Cette vidéo n'attend pas de publication à la main sur {}", label(net));
    }
    Ok(())
}

/// Les vidéos que l'utilisateur a programmées dans l'app de ses réseaux, une fois leur heure passée : en ligne.
pub fn settle_outside(ws: &Workspace) -> Result<usize> {
    let now = Utc::now();
    let due = |e: &PostState| is_outside(e) && e.slot.is_some_and(|t| t <= now);
    if !state::load(ws)?.posts.values().any(due) {
        return Ok(0);
    }
    state::update(ws, |s| {
        let mut done = 0;
        for e in s.posts.values_mut().filter(|e| due(e)) {
            for (net, d) in e.direct.iter_mut().filter(|(_, d)| d.state == DirectState::Scheduled) {
                d.state = DirectState::Published;
                e.results.insert(net.clone(), PlatformResult { success: true, url: d.url.clone(), message: None });
            }
            if e.direct.values().all(|d| d.state == DirectState::Published) {
                e.status = Some(Status::Published);
            }
            e.updated_at = Some(now);
            done += 1;
        }
        done
    })
}

pub(crate) fn downloads_dir() -> Result<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from).ok_or_else(|| anyhow!("Dossier personnel introuvable (HOME)"))?;
    Ok(home.join("Downloads"))
}

/// Nom lisible : <aaaa-mm-jj>-<hhmm>-<jeu>-<post>.mp4, à l'heure du studio.
fn file_name(tz: Tz, when: DateTime<Utc>, unit: &str, post_id: &str) -> String {
    let safe = |s: &str| -> String { s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect() };
    format!("{}-{}-{}.mp4", when.with_timezone(&tz).format("%Y-%m-%d-%H%M"), safe(unit), safe(post_id))
}

/// Copie le rendu du post dans ~/Downloads ; renvoie le chemin du fichier. L'heure du nom est
/// celle du créneau programmé, sinon celle que l'interface affiche, sinon celle du rendu.
pub fn download(ws: &Workspace, tz: Tz, unit: &str, post_id: &str, shown_slot: Option<DateTime<Utc>>) -> Result<PathBuf> {
    let st = state::load(ws)?;
    let entry = st.posts.get(&state::key(unit, post_id));
    let not_yet = || anyhow!("Vidéo pas encore rendue : clique « Générer l'aperçu » dans le post");
    let render = entry.and_then(|e| e.render.as_ref()).ok_or_else(not_yet)?;
    let src = ws.data().join(&render.video);
    if !src.is_file() {
        return Err(not_yet());
    }
    let when = entry.and_then(|e| e.slot).or(shown_slot).unwrap_or(render.at);
    let dir = downloads_dir()?;
    fs::create_dir_all(&dir)?;
    let dest = dir.join(file_name(tz, when, unit, post_id));
    fs::copy(&src, &dest).with_context(|| format!("Copie de la vidéo dans {}", dir.display()))?;
    // La couverture du Reel (video_style.rs) l'accompagne, pour « Modifier la couverture » sur instagram.com.
    if let Some(cover) = render.cover.as_ref().map(|c| ws.data().join(c)).filter(|c| c.is_file()) {
        let _ = fs::copy(cover, dest.with_extension("").with_extension("couverture.jpg"));
    }
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{Duration, TimeZone};
    use serde_json::json;

    use crate::engine::manual::tests::studio;
    use crate::engine::plan::tests::{game, post};
    use crate::engine::publish;

    struct Temp(PathBuf);
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn workspace(name: &str) -> (Workspace, Temp) {
        let root = std::env::temp_dir().join(format!("unlinked-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("data")).unwrap();
        (Workspace { root: root.clone() }, Temp(root))
    }

    /// Compte Instagram connecté dans l'app (identifiants et jeton factices, dans le dossier de test).
    fn connect_instagram(ws: &Workspace, account: &str) {
        let token = connections::token_var("instagram", account);
        fs::write(ws.env_file(), format!("INSTAGRAM_APP_ID=app\nINSTAGRAM_APP_SECRET=secret\n{token}=jeton\n")).unwrap();
        let conn = json!({ "instagram": { account: { "name": "@compte", "at": Utc::now() } } });
        fs::write(ws.data().join("connections.json"), conn.to_string()).unwrap();
    }

    fn instagram_only() -> (Studio, Game, Post) {
        let mut g = game();
        g.platforms = Some(vec!["instagram".into()]);
        (studio(&[]), g, post("reel"))
    }

    async fn schedule(ws: &Workspace, studio: &Studio, game: &Game, post: &Post) -> state::PostState {
        let video = ws.data().join("reel.mp4");
        fs::write(&video, b"mp4").unwrap();
        let mut pubs = Publishers::new(ws).unwrap();
        let mut log = Logger::new(ws);
        let slot = Utc::now() + Duration::days(2);
        publish::schedule(&mut pubs, studio, chrono_tz::Europe::Paris, game, post, slot, &video, &mut log).await.unwrap();
        state::load(ws).unwrap().posts[&state::key(&game.unit(), &post.id)].clone()
    }

    #[tokio::test]
    async fn instagram_not_connected_is_scheduled_by_hand() {
        let (ws, _t) = workspace("off");
        let (studio, game, post) = instagram_only();
        let e = schedule(&ws, &studio, &game, &post).await;
        assert_eq!(e.status, Some(Status::Scheduled));
        assert_eq!(e.platforms, vec!["instagram".to_string()]);
        let d = &e.direct["instagram"];
        assert_eq!((d.state, d.manual, d.unlinked), (DirectState::Waiting, true, true));
        assert!(e.last_error.is_none(), "{:?}", e.last_error);
    }

    #[tokio::test]
    async fn instagram_connected_keeps_its_path() {
        let (ws, _t) = workspace("on");
        let (studio, game, post) = instagram_only();
        connect_instagram(&ws, &config::account_for(&studio, &game, &post));
        let d = schedule(&ws, &studio, &game, &post).await.direct["instagram"].clone();
        assert_eq!((d.state, d.manual, d.unlinked), (DirectState::Waiting, false, false));
        // Mode brouillon : toujours la connexion, pas la publication à la main.
        let drafts = crate::engine::manual::tests::studio(&[("instagram", "draft")]);
        let d = schedule(&ws, &drafts, &game, &post).await.direct["instagram"].clone();
        assert_eq!((d.manual, d.unlinked), (true, false));
    }

    #[tokio::test]
    async fn catch_up_adds_instagram_once_and_touches_nothing_else() {
        let (ws, _t) = workspace("catch");
        let (studio, game, _) = instagram_only();
        let mut game = game;
        game.platforms = Some(vec!["tiktok".into(), "youtube".into(), "instagram".into()]);
        let games = vec![(game.clone(), vec![post("a"), post("past"), post("deja")])];
        let soon = Utc::now() + Duration::days(1);
        let state = json!({ "posts": {
            "jeu/a": { "status": "scheduled", "slot": soon, "platforms": ["tiktok", "youtube"], "direct": {
                "tiktok": { "state": "waiting", "account": "jeu", "manual": true },
                "youtube": { "state": "scheduled", "account": "jeu", "id": "yt1" } } },
            "jeu/past": { "status": "scheduled", "slot": Utc::now() - Duration::hours(1), "platforms": ["tiktok"],
                "direct": { "tiktok": { "state": "draft", "account": "jeu", "id": "t1" } } },
            "jeu/deja": { "status": "scheduled", "slot": soon, "platforms": ["instagram"] },
        }});
        fs::write(ws.state_file(), state.to_string()).unwrap();
        let before = state::load(&ws).unwrap();
        let mut pubs = Publishers::new(&ws).unwrap();
        let mut log = Logger::new(&ws);
        let tz = chrono_tz::Europe::Paris;
        assert_eq!(catch_up(&mut pubs, &studio, tz, &games, &mut log).await.unwrap(), 1);
        let after = state::load(&ws).unwrap();
        let (a, was) = (&after.posts["jeu/a"], &before.posts["jeu/a"]);
        assert_eq!(a.direct["tiktok"], was.direct["tiktok"]);
        assert_eq!(a.direct["youtube"], was.direct["youtube"]);
        assert_eq!(a.slot, was.slot);
        assert_eq!(a.direct["instagram"], entry(&config::account_for(&studio, &game, &post("a"))));
        assert_eq!(a.platforms, vec!["tiktok", "youtube", "instagram"]);
        assert!(!after.posts["jeu/past"].direct.contains_key("instagram"));
        assert!(after.posts["jeu/deja"].direct.is_empty());
        // Deuxième passage : rien de plus, rien d'envoyé deux fois.
        assert_eq!(catch_up(&mut pubs, &studio, tz, &games, &mut log).await.unwrap(), 0);
        assert_eq!(state::load(&ws).unwrap().posts["jeu/a"].direct, a.direct);
    }

    #[test]
    fn published_by_hand_keeps_the_reel_url() {
        let (ws, _t) = workspace("done");
        let state = json!({ "posts": { "jeu/a": { "status": "published", "slot": Utc::now(), "platforms": ["instagram"],
            "direct": { "instagram": { "state": "draft", "account": "jeu", "manual": true, "unlinked": true } } } } });
        fs::write(ws.state_file(), state.to_string()).unwrap();
        assert!(mark_published(&ws, "jeu", "a", NETWORK, Some("https://exemple.com/reel/1")).is_err());
        mark_published(&ws, "jeu", "a", NETWORK, Some(" www.instagram.com/reel/abc/ ")).unwrap();
        let e = state::load(&ws).unwrap().posts["jeu/a"].clone();
        assert_eq!(e.direct["instagram"].state, DirectState::Published);
        assert_eq!(e.results["instagram"].url.as_deref(), Some("https://www.instagram.com/reel/abc/"));
        assert!(mark_published(&ws, "jeu", "a", NETWORK, None).is_err(), "déjà publié");
        assert!(mark_published(&ws, "jeu", "inconnu", NETWORK, None).is_err());
        assert!(!state::load(&ws).unwrap().posts.contains_key("jeu/inconnu"));
    }

    #[test]
    fn download_name_is_readable() {
        let when = Utc.with_ymd_and_hms(2026, 12, 1, 17, 0, 0).unwrap();
        assert_eq!(file_name(chrono_tz::Europe::Paris, when, "qui-a-tue-le-roi@en", "enigme_1"), "2026-12-01-1800-qui-a-tue-le-roi-en-enigme_1.mp4");
    }
}
