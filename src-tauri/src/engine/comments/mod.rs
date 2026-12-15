//! Commentaires des vidéos publiées. Le passage `--publish-due` les lit par les API de YouTube et
//! d'Instagram (gratuites, sans Claude) : toutes les 30 minutes pendant 48 h après la publication,
//! puis une fois par jour jusqu'à J+14. Chacun arrive tel quel dans « À valider » (Aujourd'hui).
//!
//! Iris n'intervient que sur demande (« Analyser les commentaires », Échos) : elle lit aussi TikTok
//! dans le navigateur (TikTok n'a ni API ni webhook des commentaires), classe chaque commentaire,
//! écrit une réponse proposée dans son brouillon et fait le bilan du projet (`analyze`, `report`).
//! Rien ne part sans validation : une réponse s'envoie depuis son brouillon. État : data/comments.json.

pub mod analyze;
pub mod chrome;
pub mod classify;
pub mod report;
pub mod stats;
mod store;

use store::save;
pub use store::{load, Comment, CommentStatus, CommentsState, Kind, RemoteComment};

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Duration, Utc};

use std::fs;

use super::connections;
use super::drafts;
use super::journal::Logger;
use super::pipeline::Ctx;
use super::publish::{label, Publishers};
use super::state::{self, key, DirectState, State, Status};
use super::workspace::Workspace;

/// Réseaux dont on lit les commentaires.
pub const NETWORKS: &[&str] = &["youtube", "instagram", "tiktok"];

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

/// Ce que lit un passage : tout ce qui est dû (passage de 15 minutes, YouTube et Instagram), ou
/// tout un projet sur demande (sans attendre la prochaine relève, TikTok mis de côté pour Chrome).
#[derive(Clone, Copy)]
pub(crate) enum Scope<'a> {
    Due,
    Project(&'a str),
}

/// Vidéos TikTok d'un compte à lire dans Chrome : compte → (clé du post, adresse).
pub(crate) type TikTokVideos = Vec<(String, Vec<(String, String)>)>;

/// Lit les commentaires par les API ; renvoie le nombre de nouveaux et les vidéos TikTok du projet.
pub(crate) async fn fetch(
    pubs: &mut Publishers<'_>,
    st: &State,
    cs: &mut CommentsState,
    now: DateTime<Utc>,
    scope: Scope<'_>,
    log: &mut Logger,
) -> (usize, TikTokVideos) {
    let ws = pubs.ws;
    let mut new = 0;
    let mut tiktok: std::collections::BTreeMap<String, Vec<(String, String)>> = Default::default();
    for (k, entry) in &st.posts {
        let Some(slot) = entry.slot else { continue };
        let unit = k.split_once('/').map_or(k.as_str(), |(u, _)| u);
        if let Scope::Project(game) = scope {
            if super::locale::split_unit(unit).0 != game {
                continue;
            }
        }
        // Compte pas connecté (Instagram publié à la main) : pas d'API pour lire ses commentaires.
        for (net, d) in entry.direct.iter().filter(|(n, d)| NETWORKS.contains(&n.as_str()) && d.state == DirectState::Published && !d.unlinked) {
            let check = format!("{net}|{k}");
            let last = match scope {
                Scope::Due => cs.checks.get(&check).copied(),
                Scope::Project(_) => None,
            };
            if !due(slot, last, now) {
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
                    // TikTok n'ouvre pas ses commentaires : seulement sur demande, dans Chrome.
                    if let (Some(url), Scope::Project(_)) = (&d.url, scope) {
                        tiktok.entry(d.account.clone()).or_default().push((k.clone(), url.clone()));
                    }
                    continue;
                }
            };
            cs.checks.insert(check, now);
            match got {
                Ok(list) => new += add(cs, k, net, &d.account, None, list, now),
                Err(e) => log.error(format!("Commentaires {}, {k} : {e}", label(net))),
            }
        }
    }
    (new, tiktok.into_iter().collect())
}

/// Ajoute les commentaires pas encore connus ; renvoie combien.
pub(crate) fn add(cs: &mut CommentsState, k: &str, net: &str, account: &str, video: Option<&str>, list: Vec<RemoteComment>, now: DateTime<Utc>) -> usize {
    let mut new = 0;
    for rc in list {
        if let Some(c) = cs.comments.iter_mut().find(|c| c.same(net, k, &rc.id)) {
            c.answered |= rc.answered;
            continue;
        }
        new += 1;
        cs.comments.push(Comment {
            key: k.to_string(),
            network: net.to_string(),
            account: account.to_string(),
            id: rc.id,
            author: rc.author,
            text: rc.text,
            at: rc.at,
            seen_at: now,
            video: video.map(String::from),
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
    new
}

/// Accroche du post d'un commentaire, sans les marques de mise en valeur.
fn hook_of(ctx: &Ctx, c: &Comment) -> String {
    c.key.split_once('/').and_then(|(u, p)| ctx.find(u, p)).map(|(_, p)| p.hook.replace('*', "")).unwrap_or_default()
}

/// Écrit le brouillon « À valider » d'un commentaire.
fn to_draft(ws: &Workspace, ctx: &Ctx, c: &mut Comment, why: &str, log: &mut Logger) {
    match drafts::create_comment(ws, c, &hook_of(ctx, c)) {
        Ok(id) => {
            c.status = CommentStatus::Draft;
            c.draft = Some(id);
            c.note = Some(why.to_string());
            log.info(format!("Commentaire {} de {} ({}) : à valider — {why}", label(&c.network), c.author, c.key));
        }
        Err(e) => log.error(format!("Brouillon de commentaire impossible : {e:#}")),
    }
}

/// Note d'un commentaire qu'Iris n'a pas encore lu.
pub const UNSORTED: &str = "à lire et à répondre ; Iris propose une réponse quand tu lances « Analyser les commentaires » (Échos)";

/// Chaque nouveau commentaire attend l'utilisateur tel quel dans « À valider ». Une réponse
/// automatique d'avant la 0.5.4 qui n'était pas partie devient une réponse proposée.
fn park(ws: &Workspace, ctx: &Ctx, cs: &mut CommentsState, log: &mut Logger) {
    for c in cs.comments.iter_mut() {
        let known = c.key.split_once('/').is_some_and(|(u, p)| ctx.find(u, p).is_some());
        match c.status {
            CommentStatus::New if !known => {
                c.status = CommentStatus::Ignored;
                c.note = Some("post introuvable dans la réserve".into());
            }
            CommentStatus::New => to_draft(ws, ctx, c, UNSORTED, log),
            CommentStatus::Queued => to_draft(ws, ctx, c, "réponse proposée par Iris, à valider", log),
            _ => {}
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

/// Passage des commentaires (dans `--publish-due`) : lecture par les API, sans Claude.
pub async fn run(pubs: &mut Publishers<'_>, ctx: &Ctx, log: &mut Logger) -> Result<()> {
    let ws = pubs.ws;
    let st = state::load(ws)?;
    let mut cs = load(ws);
    let (new, _) = fetch(pubs, &st, &mut cs, Utc::now(), Scope::Due, log).await;
    if new > 0 {
        log.info(format!("{new} nouveau(x) commentaire(s)"));
    }
    park(ws, ctx, &mut cs, log);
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
pub(crate) mod tests {
    use super::*;
    use chrono::TimeZone;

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

    pub(crate) fn workspace(tag: &str) -> Workspace {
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
            "media": [], "rules": [], "platforms": ["youtube"], "commentTriage": true, "autoReplies": true
        });
        std::fs::write(root.join("config/games/g/game.json"), game.to_string()).unwrap();
        let posts = serde_json::json!([{ "id": "duel", "pillar": "gameplay", "hook": "Un *duel*", "scenes": [{ "image": "a" }, { "image": "b", "text": "Qui gagne ?" }],
            "caption": "c", "hashtags": [], "youtubeTitle": "t" }]);
        std::fs::write(root.join("config/games/g/posts.json"), posts.to_string()).unwrap();
        Workspace { root }
    }

    pub(crate) fn comment(id: &str, text: &str, status: CommentStatus) -> Comment {
        Comment {
            key: "g/duel".into(),
            network: "youtube".into(),
            account: "a".into(),
            id: id.into(),
            author: "Lou".into(),
            text: text.into(),
            at: None,
            seen_at: Utc::now(),
            video: None,
            answered: false,
            status,
            kind: None,
            language: None,
            correct: None,
            reply: None,
            reply_id: None,
            replied_at: None,
            note: None,
            attempts: 0,
            draft: None,
        }
    }

    /// Le passage n'appelle jamais Claude : un nouveau commentaire attend l'utilisateur tel quel, même
    /// dans un projet qui avait allumé l'ancien tri ; une réponse automatique en attente devient une proposition.
    #[test]
    fn the_pass_parks_comments_as_is() {
        let ws = workspace("park");
        let ctx = crate::engine::pipeline::load_ctx(&ws).unwrap();
        assert!(ctx.errors.is_empty(), "{:?}", ctx.errors);
        let mut cs = CommentsState::default();
        cs.comments.push(comment("c1", "Le mage !", CommentStatus::New));
        let mut queued = comment("c2", "Merci !", CommentStatus::Queued);
        queued.reply = Some("Merci à toi !".into());
        cs.comments.push(queued);
        let mut lost = comment("c3", "?", CommentStatus::New);
        lost.key = "g/disparu".into();
        cs.comments.push(lost);
        let mut log = Logger::new(&ws);
        park(&ws, &ctx, &mut cs, &mut log);
        let c = &cs.comments[0];
        assert_eq!((c.status, c.note.as_deref(), c.reply.as_deref()), (CommentStatus::Draft, Some(UNSORTED), None));
        assert!(ws.game_dir("g").join("drafts").join(format!("{}.md", c.draft.clone().unwrap())).exists());
        let q = &cs.comments[1];
        assert_eq!(q.status, CommentStatus::Draft);
        let body = drafts::one(&ws, "g", q.draft.as_deref().unwrap()).unwrap().body;
        assert_eq!(body.trim(), "Merci à toi !", "la réponse préparée attend la validation");
        assert_eq!(cs.comments[2].status, CommentStatus::Ignored);
        let _ = std::fs::remove_dir_all(&ws.root);
    }
}
