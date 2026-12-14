//! Commentaires des vidéos publiées : lus sur YouTube et Instagram (API) et sur TikTok (Claude
//! dans Chrome), classés par Claude, puis réponse automatique pour les cas simples (réponse à une
//! énigme sans rien dévoiler avant la solution, merci, question à laquelle la fiche produit répond)
//! ou brouillon dans « À valider » pour tout le reste. Spam et insultes : ignorés, notés au journal.
//!
//! Rythme : toutes les 30 minutes pendant 48 h après la publication, puis une fois par jour
//! jusqu'à J+14, dans le passage `--publish-due`. État dans data/comments.json.

pub mod chrome;
pub mod classify;
pub mod stats;
mod store;

use store::save;
pub use store::{load, Comment, CommentStatus, CommentsState, Kind, RemoteComment};

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Duration, Timelike, Utc};
use chrono_tz::Tz;

use std::collections::{BTreeMap, HashSet};
use std::fs;

use super::config::Game;
use super::connections;
use super::drafts;
use super::journal::Logger;
use super::pipeline::Ctx;
use super::publish::{label, Publishers};
use super::state::{self, key, DirectState, State, Status};
use super::time::local_date;
use super::workspace::Workspace;

/// Réseaux dont on lit les commentaires.
pub const NETWORKS: &[&str] = &["youtube", "instagram", "tiktok"];
/// Réponses automatiques au plus, par compte et par jour.
pub const DAILY_AUTO_MAX: u32 = 20;
/// Pas de réponse automatique de 23 h à 8 h (heure du studio).
const QUIET_FROM: u32 = 23;
const QUIET_UNTIL: u32 = 8;
/// Après trois échecs d'envoi, la réponse passe en brouillon.
const MAX_ATTEMPTS: u32 = 3;

/// Faut-il relire les commentaires d'une vidéo publiée à `slot` ?
pub fn due(slot: DateTime<Utc>, last: Option<DateTime<Utc>>, now: DateTime<Utc>) -> bool {
    let age = now - slot;
    if age < Duration::zero() || age > Duration::days(14) {
        return false;
    }
    // Le passage tourne toutes les 15 minutes : une minute de marge.
    let every = if age < Duration::hours(48) { Duration::minutes(29) } else { Duration::hours(23) };
    last.is_none_or(|l| now - l >= every)
}

/// Heures calmes : aucune réponse automatique.
pub fn quiet(tz: Tz, now: DateTime<Utc>) -> bool {
    let h = now.with_timezone(&tz).hour();
    !(QUIET_UNTIL..QUIET_FROM).contains(&h)
}

fn quota_key(tz: Tz, network: &str, account: &str, now: DateTime<Utc>) -> String {
    format!("{network}|{account}|{}", local_date(tz, now))
}

/// Post de solution lié à cette énigme (`after`), et s'il est publié dans cette langue.
fn solution<'a>(ctx: &'a Ctx, st: &State, unit: &str, post_id: &str) -> Option<(&'a super::config::Post, bool)> {
    let (_, posts) = ctx.unit(unit)?;
    let s = posts.iter().find(|p| p.after.as_deref() == Some(post_id))?;
    let published =
        st.posts.get(&key(unit, &s.id)).is_some_and(|e| e.status == Some(Status::Published) || e.direct.values().any(|d| d.state == DirectState::Published));
    Some((s, published))
}

fn handle(ws: &Workspace, network: &str, account: &str) -> Option<String> {
    connections::get(ws, network, account).and_then(|c| c.handle.or(Some(c.name))).map(|h| h.trim_start_matches('@').to_string())
}

/// Commentaires lus pour un post : clé, réseau, compte, adresse de la vidéo (TikTok), commentaires.
type Found = (String, String, String, Option<String>, Vec<RemoteComment>);

/// Lit les nouveaux commentaires des vidéos à suivre ; renvoie le nombre de nouveaux.
async fn fetch(pubs: &mut Publishers<'_>, ctx: &Ctx, st: &State, cs: &mut CommentsState, now: DateTime<Utc>, log: &mut Logger) -> usize {
    let ws = pubs.ws;
    let mut found: Vec<Found> = Vec::new();
    let mut tiktok: BTreeMap<String, Vec<(String, String)>> = BTreeMap::new();
    for (k, entry) in &st.posts {
        let Some(slot) = entry.slot else { continue };
        // Compte pas connecté (Instagram publié à la main) : pas d'API pour lire ses commentaires.
        for (net, d) in entry.direct.iter().filter(|(n, d)| NETWORKS.contains(&n.as_str()) && d.state == DirectState::Published && !d.unlinked) {
            let check = format!("{net}|{k}");
            if !due(slot, cs.checks.get(&check).copied(), now) {
                continue;
            }
            let got = match net.as_str() {
                "youtube" => {
                    let Some(id) = &d.id else { continue };
                    let channel = connections::get(ws, "youtube", &d.account).and_then(|c| c.id);
                    match pubs.youtube(&d.account).await {
                        Ok(c) => c.comments(id, channel.as_deref()).await.map_err(|e| format!("{e:#}")),
                        Err(e) => Err(e),
                    }
                }
                "instagram" => {
                    let Some(id) = &d.id else { continue };
                    let own = handle(ws, "instagram", &d.account);
                    match pubs.instagram(&d.account).await {
                        Ok(c) => c.comments(id, own.as_deref()).await.map_err(|e| format!("{e:#}")),
                        Err(e) => Err(e),
                    }
                }
                _ => {
                    // TikTok se lit par Claude dans Chrome : seulement si le projet a demandé le tri.
                    let sorts = k.split_once('/').and_then(|(u, _)| ctx.unit(u)).is_some_and(|(g, _)| g.comment_triage);
                    if let (Some(url), true) = (&d.url, sorts) {
                        tiktok.entry(d.account.clone()).or_default().push((k.clone(), url.clone()));
                    }
                    continue;
                }
            };
            cs.checks.insert(check, now);
            match got {
                Ok(list) => found.push((k.clone(), net.clone(), d.account.clone(), None, list)),
                Err(e) => log.error(format!("Commentaires {}, {k} : {e}", label(net))),
            }
        }
    }
    // TikTok : un seul passage dans Chrome par compte, seulement si Chrome est ouvert et pour les
    // vidéos dont l'API annonce de nouveaux commentaires.
    for (account, videos) in tiktok {
        let videos = with_new_comments(pubs, cs, &account, videos, now).await;
        if videos.is_empty() || !chrome::available() {
            continue;
        }
        let urls: Vec<(String, String)> = videos.iter().map(|(k, url, _)| (k.clone(), url.clone())).collect();
        match chrome::fetch(ws, handle(ws, "tiktok", &account).as_deref(), &urls).await {
            Ok(by_video) => {
                for (k, url, count) in videos {
                    cs.checks.insert(format!("tiktok|{k}"), now);
                    if let Some(n) = count {
                        cs.tiktok_counts.insert(k.clone(), n);
                    }
                    let list = by_video.get(&url).cloned().unwrap_or_default();
                    found.push((k, "tiktok".into(), account.clone(), Some(url), list));
                }
            }
            Err(e) => {
                // Comme pour YouTube et Instagram : nouvel essai au prochain créneau de relève,
                // pas à chaque passage de 15 minutes.
                for (k, _, _) in &videos {
                    cs.checks.insert(format!("tiktok|{k}"), now);
                }
                log.error(format!("Commentaires TikTok ({account}) : {e:#}"))
            }
        }
    }
    let mut new = 0;
    for (k, net, account, video, list) in found {
        for rc in list {
            if let Some(c) = cs.comments.iter_mut().find(|c| c.same(&net, &k, &rc.id)) {
                c.answered |= rc.answered;
                continue;
            }
            new += 1;
            cs.comments.push(Comment {
                key: k.clone(),
                network: net.clone(),
                account: account.clone(),
                id: rc.id,
                author: rc.author,
                text: rc.text,
                at: rc.at,
                seen_at: now,
                video: video.clone(),
                answered: rc.answered,
                status: CommentStatus::New,
                kind: None,
                language: None,
                correct: None,
                reply: None,
                reply_id: None,
                replied_at: None,
                note: None,
                attempts: 0,
                draft: None,
            });
        }
    }
    new
}

/// Faut-il ouvrir Chrome ? Oui si l'API ne dit rien, ou si elle annonce plus de commentaires
/// qu'à la dernière lecture (aucune lecture : plus de zéro).
fn needs_chrome(count: Option<u64>, seen: Option<u64>) -> bool {
    count.is_none_or(|n| n > seen.unwrap_or(0))
}

/// Vidéo TikTok à lire dans Chrome : clé du post, adresse, nombre de commentaires annoncé par l'API.
type TikTokVideo = (String, String, Option<u64>);

/// Garde les vidéos TikTok dont le nombre de commentaires (API, comme les statistiques) a augmenté
/// depuis la dernière lecture dans Chrome ; les autres sont notées lues sans ouvrir Chrome. Sans
/// l'API (scope video.list absent, erreur), toutes passent par Chrome comme avant.
async fn with_new_comments(
    pubs: &mut Publishers<'_>,
    cs: &mut CommentsState,
    account: &str,
    videos: Vec<(String, String)>,
    now: DateTime<Utc>,
) -> Vec<TikTokVideo> {
    let ids: Vec<String> = videos.iter().filter_map(|(_, url)| super::tiktok::post_id(url).map(String::from)).collect();
    let mut counts = BTreeMap::new();
    let usable = match pubs.tiktok(account).await {
        Ok(c) if c.can_list() && !ids.is_empty() => {
            let mut ok = true;
            for chunk in ids.chunks(20) {
                match c.statistics(chunk).await {
                    Ok(m) => counts.extend(m),
                    Err(_) => ok = false,
                }
            }
            ok
        }
        _ => false,
    };
    if !usable {
        return videos.into_iter().map(|(k, url)| (k, url, None)).collect();
    }
    let mut keep = Vec::new();
    for (k, url) in videos {
        let count = super::tiktok::post_id(&url).and_then(|id| counts.get(id)).and_then(|c| c.comments);
        if needs_chrome(count, cs.tiktok_counts.get(&k).copied()) {
            keep.push((k, url, count));
        } else {
            cs.checks.insert(format!("tiktok|{k}"), now);
        }
    }
    keep
}

fn game_of<'a>(ctx: &'a Ctx, c: &Comment) -> Option<&'a Game> {
    ctx.unit(c.game_id()).map(|(g, _)| g)
}

/// Écrit le brouillon « À valider » d'un commentaire.
fn to_draft(ws: &Workspace, ctx: &Ctx, c: &mut Comment, why: &str, log: &mut Logger) {
    let hook = c.key.split_once('/').and_then(|(u, p)| ctx.find(u, p)).map(|(_, p)| p.hook.replace('*', "")).unwrap_or_default();
    match drafts::create_comment(ws, c, &hook) {
        Ok(id) => {
            c.status = CommentStatus::Draft;
            c.draft = Some(id);
            c.note = Some(why.to_string());
            log.info(format!("Commentaire {} de {} ({}) : à valider — {why}", label(&c.network), c.author, c.key));
        }
        Err(e) => log.error(format!("Brouillon de commentaire impossible : {e:#}")),
    }
}

/// Note d'un commentaire qu'Iris n'a pas trié (tri coupé dans le projet).
const UNSORTED: &str = "à lire et à répondre : Iris ne trie pas les commentaires de ce projet (Réglages)";

/// Classe les nouveaux commentaires, post par post, et décide de leur sort.
async fn triage(ws: &Workspace, ctx: &Ctx, st: &State, cs: &mut CommentsState, log: &mut Logger) {
    let keys: Vec<String> = {
        let mut seen = HashSet::new();
        cs.comments
            .iter()
            .filter(|c| c.status == CommentStatus::New || c.correct.is_none() && c.kind == Some(Kind::RiddleAnswer))
            .map(|c| c.key.clone())
            .filter(|k| seen.insert(k.clone()))
            .collect()
    };
    for k in keys {
        let Some((unit, post_id)) = k.split_once('/') else {
            continue;
        };
        let Some((game, post)) = ctx.find(unit, post_id) else {
            for c in cs.comments.iter_mut().filter(|c| c.key == k && c.status == CommentStatus::New) {
                c.status = CommentStatus::Ignored;
                c.note = Some("post introuvable dans la réserve".into());
            }
            continue;
        };
        // Projet sans tri : rien ne part chez Claude, chaque commentaire attend l'utilisateur tel quel.
        if !game.comment_triage {
            for c in cs.comments.iter_mut().filter(|c| c.key == k && c.status == CommentStatus::New) {
                to_draft(ws, ctx, c, UNSORTED, log);
            }
            continue;
        }
        let sol = solution(ctx, st, unit, post_id);
        let revealed = sol.filter(|(_, published)| *published).map(|(s, _)| s);
        let fresh: Vec<Comment> = cs.comments.iter().filter(|c| c.key == k && c.status == CommentStatus::New).cloned().collect();
        let judge: Vec<Comment> = match revealed {
            Some(_) => cs.comments.iter().filter(|c| c.key == k && c.kind == Some(Kind::RiddleAnswer) && c.correct.is_none()).cloned().collect(),
            None => Vec::new(),
        };
        if fresh.is_empty() && judge.is_empty() {
            continue;
        }
        let input = classify::Input { game, post, riddle: sol.is_some(), solution: revealed, fresh: &fresh, judge: &judge };
        let verdicts = match classify::classify(ws, &ctx.studio, &input).await {
            Ok(v) => v,
            Err(e) => {
                log.error(format!("Classement des commentaires de {k} : {e:#}"));
                for c in cs.comments.iter_mut().filter(|c| c.key == k && c.status == CommentStatus::New) {
                    c.attempts += 1;
                    if c.attempts >= MAX_ATTEMPTS {
                        c.attempts = 0;
                        to_draft(ws, ctx, c, "Claude n'a pas pu le classer", log);
                    }
                }
                continue;
            }
        };
        for v in verdicts {
            let Some(c) = cs.comments.iter_mut().find(|c| c.key == k && c.id == v.id) else {
                continue;
            };
            if c.status != CommentStatus::New {
                // Énigme jugée après la publication de la solution, pour le bilan.
                c.correct = v.correct.or(c.correct);
                continue;
            }
            c.kind = Some(v.kind);
            c.language = v.language.clone();
            c.correct = if revealed.is_some() { v.correct } else { None };
            c.reply = v.reply.clone();
            c.attempts = 0;
            match classify::decide(&v, game.auto_replies, c.answered, revealed.is_some()) {
                classify::Action::Ignore(why) => {
                    c.status = CommentStatus::Ignored;
                    c.note = Some(why.to_string());
                    log.info(format!("Commentaire {} de {} ignoré ({why}) : {}", label(&c.network), c.author, c.text.chars().take(80).collect::<String>()));
                }
                classify::Action::Auto => {
                    c.status = CommentStatus::Queued;
                    c.note = v.note.clone();
                }
                classify::Action::Draft(why) => to_draft(ws, ctx, c, &why, log),
            }
        }
    }
}

/// Envoie une réponse sur le réseau du commentaire ; renvoie l'identifiant de la réponse.
async fn send(pubs: &mut Publishers<'_>, c: &Comment, text: &str) -> Result<Option<String>> {
    match c.network.as_str() {
        "youtube" => Ok(Some(pubs.youtube(&c.account).await.map_err(|e| anyhow!(e))?.reply(&c.id, text).await?)),
        "instagram" => Ok(Some(pubs.instagram(&c.account).await.map_err(|e| anyhow!(e))?.reply(&c.id, text).await?)),
        "tiktok" => {
            let video = c.video.as_deref().ok_or_else(|| anyhow!("adresse de la vidéo TikTok inconnue"))?;
            chrome::reply(pubs.ws, handle(pubs.ws, "tiktok", &c.account).as_deref(), video, &c.author, &c.text, text).await?;
            Ok(None)
        }
        other => bail!("réseau {other} sans réponse aux commentaires"),
    }
}

/// Envoie les réponses automatiques prêtes, dans les limites (heures, quota, interrupteur).
async fn send_queued(pubs: &mut Publishers<'_>, ctx: &Ctx, cs: &mut CommentsState, now: DateTime<Utc>, log: &mut Logger) {
    let ws = pubs.ws;
    if quiet(ctx.tz, now) {
        return;
    }
    let tiktok_ok = chrome::available();
    for i in 0..cs.comments.len() {
        if cs.comments[i].status != CommentStatus::Queued {
            continue;
        }
        let c = cs.comments[i].clone();
        if !game_of(ctx, &c).is_some_and(|g| g.auto_replies) {
            to_draft(ws, ctx, &mut cs.comments[i], "réponses automatiques coupées pour ce projet", log);
            continue;
        }
        if c.answered {
            cs.comments[i].status = CommentStatus::Ignored;
            cs.comments[i].note = Some("fil déjà répondu".into());
            continue;
        }
        if c.network == "tiktok" && !tiktok_ok {
            continue;
        }
        let quota = quota_key(ctx.tz, &c.network, &c.account, now);
        if cs.auto_replies.get(&quota).copied().unwrap_or(0) >= DAILY_AUTO_MAX {
            continue;
        }
        let Some(text) = c.reply.clone() else {
            continue;
        };
        match send(pubs, &c, &text).await {
            Ok(id) => {
                *cs.auto_replies.entry(quota).or_default() += 1;
                let e = &mut cs.comments[i];
                e.status = CommentStatus::Replied;
                e.reply_id = id;
                e.replied_at = Some(Utc::now());
                log.info(format!("Réponse automatique {} à {} ({}) : {text}", label(&c.network), c.author, c.key));
            }
            Err(err) => {
                let e = &mut cs.comments[i];
                e.attempts += 1;
                e.note = Some(format!("{err:#}"));
                log.error(format!("Réponse {} à {} : {err:#}", label(&c.network), c.author));
                // Partie peut-être : jamais renvoyée sans que l'utilisateur regarde.
                if e.attempts >= MAX_ATTEMPTS || format!("{err:#}").contains(chrome::UNCONFIRMED) {
                    to_draft(ws, ctx, e, "l'envoi automatique a échoué trois fois", log);
                }
            }
        }
    }
}

/// Passage des commentaires (dans `--publish-due`) : lecture, classement, réponses.
pub async fn run(pubs: &mut Publishers<'_>, ctx: &Ctx, log: &mut Logger) -> Result<()> {
    let ws = pubs.ws;
    let st = state::load(ws)?;
    let now = Utc::now();
    let mut cs = load(ws);
    let new = fetch(pubs, ctx, &st, &mut cs, now, log).await;
    if new > 0 {
        log.info(format!("{new} nouveau(x) commentaire(s)"));
    }
    triage(ws, ctx, &st, &mut cs, log).await;
    send_queued(pubs, ctx, &mut cs, now, log).await;
    save(ws, cs)
}

/// Envoi d'un brouillon de réponse depuis « À valider » (texte éventuellement modifié).
pub async fn send_draft(ws: &Workspace, game_id: &str, draft_id: &str, text: &str) -> Result<()> {
    let text = text.trim();
    if text.is_empty() {
        bail!("Écris la réponse avant de l'envoyer");
    }
    let (network, k, comment_id) = drafts::comment_ref(ws, game_id, draft_id)?;
    let mut cs = load(ws);
    let i = cs.comments.iter().position(|c| c.same(&network, &k, &comment_id)).ok_or_else(|| anyhow!("Commentaire introuvable dans data/comments.json"))?;
    let c = cs.comments[i].clone();
    if matches!(c.status, CommentStatus::Replied | CommentStatus::Sent) {
        bail!("Ce fil a déjà une réponse");
    }
    let mut pubs = Publishers::new(ws)?;
    let id = send(&mut pubs, &c, text).await?;
    let e = &mut cs.comments[i];
    e.status = CommentStatus::Sent;
    e.reply = Some(text.to_string());
    e.reply_id = id;
    e.replied_at = Some(Utc::now());
    fs::write(store::path(ws), serde_json::to_string_pretty(&cs)? + "\n")?;
    let mut log = Logger::new(ws);
    log.info(format!("Réponse validée envoyée sur {} à {} ({k}) : {text}", label(&network), c.author));
    drafts::mark(ws, game_id, draft_id, "done", None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn opens_chrome_only_for_new_tiktok_comments() {
        assert!(!needs_chrome(Some(0), None));
        assert!(needs_chrome(Some(2), None));
        assert!(!needs_chrome(Some(2), Some(2)));
        assert!(needs_chrome(Some(3), Some(2)));
        // API muette (scope absent, erreur) : Chrome, comme avant.
        assert!(needs_chrome(None, Some(5)));
    }

    #[test]
    fn reads_every_half_hour_for_two_days_then_daily_until_two_weeks() {
        let slot = Utc.with_ymd_and_hms(2026, 11, 20, 17, 30, 0).unwrap();
        let at = |h: i64| slot + Duration::hours(h);
        assert!(due(slot, None, at(1)));
        assert!(!due(slot, Some(at(1)), at(1) + Duration::minutes(15)));
        assert!(due(slot, Some(at(1)), at(1) + Duration::minutes(30)));
        assert!(!due(slot, Some(at(50)), at(52)));
        assert!(due(slot, Some(at(50)), at(74)));
        assert!(!due(slot, None, at(15 * 24)));
        assert!(!due(slot, None, slot - Duration::minutes(5)));
    }

    fn workspace(tag: &str, triage: bool) -> Workspace {
        let root = std::env::temp_dir().join(format!("comments-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("config/games/g/drafts")).unwrap();
        std::fs::create_dir_all(root.join("data")).unwrap();
        std::fs::write(
            root.join("config/studio.json"),
            r#"{ "studio": "S", "timezone": "Europe/Paris", "platforms": ["youtube"], "scheduleAheadDays": 7, "minBankDays": 3,
                "generateBatch": 1, "dailyRunTime": "09:00", "games": ["g"] }"#,
        )
        .unwrap();
        let game = serde_json::json!({
            "id": "g", "name": "G", "language": "fr", "active": true, "slots": [], "pitch": "", "audience": "", "tone": "",
            "ctaLines": { "instagram": "", "links": "" }, "endCard": { "title": "G", "lines": [] }, "hashtags": { "core": [], "pool": [] },
            "brand": { "gold": "#3fb6a8", "accent": "#3fb6a8", "ink": "#1d1b24", "parchment": "#f6f3ec", "font": "", "titleFont": "" },
            "assets": { "source": "", "fonts": {} }, "images": { "a": { "file": "a.png", "description": "A", "zones": { "plein": { "x": 0.5, "y": 0.5, "zoom": 1 } } }, "b": { "file": "b.png", "description": "B", "zones": { "plein": { "x": 0.5, "y": 0.5, "zoom": 1 } } } },
            "media": [], "rules": [], "platforms": ["youtube"], "commentTriage": triage
        });
        std::fs::write(root.join("config/games/g/game.json"), game.to_string()).unwrap();
        let posts = serde_json::json!([{ "id": "duel", "pillar": "gameplay", "hook": "Un *duel*", "scenes": [{ "image": "a" }, { "image": "b", "text": "Qui gagne ?" }],
            "caption": "c", "hashtags": [], "youtubeTitle": "t" }]);
        std::fs::write(root.join("config/games/g/posts.json"), posts.to_string()).unwrap();
        Workspace { root }
    }

    /// Tri coupé (le défaut) : aucun appel à Claude, le commentaire attend l'utilisateur tel quel.
    #[tokio::test]
    async fn without_triage_a_comment_waits_as_is() {
        let ws = workspace("raw", false);
        let ctx = crate::engine::pipeline::load_ctx(&ws).unwrap();
        assert!(ctx.errors.is_empty(), "{:?}", ctx.errors);
        assert!(ctx.find("g", "duel").is_some(), "{:?}", ctx.games.iter().map(|(g, p)| (g.unit(), p.len())).collect::<Vec<_>>());
        assert!(!ctx.unit("g").unwrap().0.comment_triage, "coupé tant que l'utilisateur ne l'allume pas");
        let now = Utc::now();
        let mut cs = CommentsState::default();
        cs.comments.push(Comment {
            key: "g/duel".into(),
            network: "youtube".into(),
            account: "a".into(),
            id: "c1".into(),
            author: "Lou".into(),
            text: "Le mage !".into(),
            at: None,
            seen_at: now,
            video: None,
            answered: false,
            status: CommentStatus::New,
            kind: None,
            language: None,
            correct: None,
            reply: None,
            reply_id: None,
            replied_at: None,
            note: None,
            attempts: 0,
            draft: None,
        });
        let mut log = Logger::new(&ws);
        triage(&ws, &ctx, &State::default(), &mut cs, &mut log).await;
        let c = &cs.comments[0];
        assert_eq!(c.status, CommentStatus::Draft);
        assert_eq!(c.note.as_deref(), Some(UNSORTED));
        assert_eq!(c.reply, None, "aucune réponse préparée");
        let draft = c.draft.clone().unwrap();
        assert!(ws.game_dir("g").join("drafts").join(format!("{draft}.md")).exists());
        let _ = std::fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn auto_replies_need_triage() {
        let ws = workspace("flags", false);
        let read = || crate::engine::config::load_game(&ws, "g").unwrap();
        stats::set_auto_replies(&ws, "g", true).unwrap();
        assert!(read().auto_replies && read().comment_triage, "les réponses automatiques allument le tri");
        stats::set_comment_triage(&ws, "g", false).unwrap();
        assert!(!read().auto_replies && !read().comment_triage, "couper le tri coupe les réponses");
        stats::set_comment_triage(&ws, "g", true).unwrap();
        assert!(read().comment_triage && !read().auto_replies);
        let _ = std::fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn no_auto_reply_at_night() {
        let tz = chrono_tz::Europe::Paris;
        let paris = |h: u32| tz.with_ymd_and_hms(2026, 11, 29, h, 30, 0).unwrap().with_timezone(&Utc);
        assert!(quiet(tz, paris(23)) && quiet(tz, paris(3)) && quiet(tz, paris(7)));
        assert!(!quiet(tz, paris(8)) && !quiet(tz, paris(22)));
    }
}
