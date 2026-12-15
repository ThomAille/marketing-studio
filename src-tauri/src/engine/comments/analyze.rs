//! « Analyser les commentaires » d'un projet, seulement à la demande (chaque appel à Claude se
//! paie) : relecture par les API, TikTok dans le navigateur quand son API annonce de nouveaux
//! commentaires, classement par Iris avec une réponse proposée dans chaque brouillon « À valider »,
//! puis le bilan du projet (Échos). Rien ne part sans validation.

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};

use super::classify::{self, Action};
use super::{chrome, report, store, Comment, CommentStatus, CommentsState, Kind, Scope, TikTokVideos};
use crate::engine::drafts;
use crate::engine::journal::Logger;
use crate::engine::pipeline::{load_ctx, Ctx};
use crate::engine::publish::Publishers;
use crate::engine::state::{self, State};
use crate::engine::workspace::Workspace;

/// Une seule analyse à la fois (deux clics, deux projets) : elles écrivent le même fichier.
static RUNNING: AtomicBool = AtomicBool::new(false);

struct Running;

impl Running {
    fn start() -> Option<Self> {
        RUNNING.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).ok().map(|_| Running)
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        RUNNING.store(false, Ordering::SeqCst);
    }
}

/// Ce qu'a fait une analyse, pour le message de fin.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    /// Nouveaux commentaires lus à l'instant.
    pub read: usize,
    /// Classés par Iris.
    pub analyzed: usize,
    /// Réponses proposées dans « À valider ».
    pub proposed: usize,
    /// Écartés : spam, insulte, fil déjà répondu.
    pub ignored: usize,
    /// Le bilan a été refait.
    pub report: bool,
    /// Ce qu'il faut savoir : TikTok, erreurs.
    pub notes: Vec<String>,
}

/// Un commentaire du projet qu'Iris n'a pas encore lu, dont le brouillon attend encore.
fn waiting(ws: &Workspace, c: &Comment, game_id: &str) -> bool {
    c.game_id() == game_id
        && c.kind.is_none()
        && match c.status {
            CommentStatus::New => true,
            CommentStatus::Draft => c.draft.as_deref().is_some_and(|d| drafts::field(ws, game_id, d, "status").as_deref() == Some("draft")),
            _ => false,
        }
}

/// Combien de commentaires du projet attendent Iris.
pub fn pending(ws: &Workspace, game_id: &str) -> usize {
    super::load(ws).comments.iter().filter(|c| waiting(ws, c, game_id)).count()
}

/// Faut-il ouvrir Chrome ? Oui si l'API ne dit rien, ou si elle annonce plus de commentaires
/// qu'à la dernière lecture (aucune lecture : plus de zéro).
fn needs_chrome(count: Option<u64>, seen: Option<u64>) -> bool {
    count.is_none_or(|n| n > seen.unwrap_or(0))
}

/// Vidéo TikTok à lire dans Chrome : clé du post, adresse, nombre de commentaires annoncé par l'API.
type TikTokVideo = (String, String, Option<u64>);

/// Garde les vidéos TikTok dont le nombre de commentaires (API, comme les statistiques) a augmenté
/// depuis la dernière lecture dans Chrome. Sans l'API (scope video.list absent, erreur), toutes.
async fn with_new_comments(pubs: &mut Publishers<'_>, cs: &mut CommentsState, account: &str, videos: Vec<(String, String)>, now: DateTime<Utc>) -> Vec<TikTokVideo> {
    let ids: Vec<String> = videos.iter().filter_map(|(_, url)| crate::engine::tiktok::post_id(url).map(String::from)).collect();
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
        let count = crate::engine::tiktok::post_id(&url).and_then(|id| counts.get(id)).and_then(|c| c.comments);
        if needs_chrome(count, cs.tiktok_counts.get(&k).copied()) {
            keep.push((k, url, count));
        } else {
            cs.checks.insert(format!("tiktok|{k}"), now);
        }
    }
    keep
}

/// Lit dans Chrome les vidéos TikTok qui ont de nouveaux commentaires ; renvoie combien de nouveaux.
async fn read_tiktok(pubs: &mut Publishers<'_>, cs: &mut CommentsState, videos: TikTokVideos, now: DateTime<Utc>, out: &mut Outcome, log: &mut Logger) -> usize {
    let ws = pubs.ws;
    let mut new = 0;
    for (account, list) in videos {
        let list = with_new_comments(pubs, cs, &account, list, now).await;
        if list.is_empty() {
            continue;
        }
        if !chrome::available() {
            out.notes.push("TikTok : de nouveaux commentaires, mais le navigateur est fermé (ouvre Brave avec Claude in Chrome, puis relance l'analyse)".into());
            continue;
        }
        let urls: Vec<(String, String)> = list.iter().map(|(k, url, _)| (k.clone(), url.clone())).collect();
        match chrome::fetch(ws, super::handle(ws, "tiktok", &account).as_deref(), &urls).await {
            Ok(by_video) => {
                for (k, url, count) in list {
                    cs.checks.insert(format!("tiktok|{k}"), now);
                    if let Some(n) = count {
                        cs.tiktok_counts.insert(k.clone(), n);
                    }
                    let got = by_video.get(&url).cloned().unwrap_or_default();
                    new += super::add(cs, &k, "tiktok", &account, Some(&url), got, now);
                }
                out.notes.push(format!("TikTok : {} vidéo{} lue{} dans le navigateur", urls.len(), plural(urls.len()), plural(urls.len())));
            }
            Err(e) => {
                log.error(format!("Commentaires TikTok ({account}) : {e:#}"));
                out.notes.push(format!("TikTok : lecture impossible ({e:#})"));
            }
        }
    }
    new
}

fn plural(n: usize) -> &'static str {
    if n > 1 {
        "s"
    } else {
        ""
    }
}

/// Le sort d'un commentaire classé : écarté (son brouillon encore vide quitte « À valider ») ou
/// une réponse proposée dans son brouillon (sans toucher à une réponse déjà écrite à la main).
fn apply(ws: &Workspace, ctx: &Ctx, c: &mut Comment, v: &classify::Verdict, revealed: bool, out: &mut Outcome, log: &mut Logger) {
    let game_id = c.game_id().to_string();
    c.kind = Some(v.kind);
    c.language = v.language.clone();
    c.correct = if revealed { v.correct } else { None };
    c.reply = v.reply.clone().filter(|r| !r.trim().is_empty());
    out.analyzed += 1;
    let body = |d: &str| drafts::one(ws, &game_id, d).map(|x| x.body).unwrap_or_default();
    match classify::decide(v, c.answered, revealed) {
        Action::Ignore(why) => {
            c.status = CommentStatus::Ignored;
            c.note = Some(why.to_string());
            out.ignored += 1;
            if let Some(d) = c.draft.clone().filter(|d| body(d).trim().is_empty()) {
                if let Err(e) = drafts::remove(ws, &game_id, &d) {
                    log.error(format!("Brouillon {d} : {e:#}"));
                }
            }
        }
        Action::Propose(note) => {
            // Le type se lit déjà sur le brouillon : la note d'Iris ne dit que ce qu'il faut savoir en plus.
            let why = note.as_deref().map_or_else(|| v.kind.label().to_string(), |n| format!("{} — {n}", v.kind.label()));
            let Some(d) = c.draft.clone() else {
                super::to_draft(ws, ctx, c, &why, log);
                out.proposed += usize::from(c.reply.is_some());
                return;
            };
            let reply = c.reply.as_deref().filter(|_| body(&d).trim().is_empty());
            let fields = [("kind", Some(v.kind.label().to_string())), ("lang", c.language.clone()), ("iris", note)];
            match drafts::update(ws, &game_id, &d, &fields, reply) {
                Ok(()) => out.proposed += usize::from(reply.is_some()),
                Err(e) => log.error(format!("Brouillon {d} : {e:#}")),
            }
            c.status = CommentStatus::Draft;
            c.note = Some(why);
        }
    }
}

/// Iris classe, post par post, les commentaires du projet qu'elle n'a pas lus, et juge les
/// réponses aux énigmes dont la solution est sortie depuis.
async fn sort(ws: &Workspace, ctx: &Ctx, st: &State, game_id: &str, cs: &mut CommentsState, out: &mut Outcome, log: &mut Logger) {
    let judged = |c: &Comment| c.game_id() == game_id && c.kind == Some(Kind::RiddleAnswer) && c.correct.is_none();
    let keys: Vec<String> = {
        let mut seen = HashSet::new();
        cs.comments.iter().filter(|c| waiting(ws, c, game_id) || judged(c)).map(|c| c.key.clone()).filter(|k| seen.insert(k.clone())).collect()
    };
    for k in keys {
        let Some((unit, post_id)) = k.split_once('/') else { continue };
        let Some((game, post)) = ctx.find(unit, post_id) else { continue };
        let sol = super::solution(ctx, st, unit, post_id);
        let revealed = sol.filter(|(_, published)| *published).map(|(s, _)| s);
        let fresh: Vec<Comment> = cs.comments.iter().filter(|c| c.key == k && waiting(ws, c, game_id)).cloned().collect();
        let judge: Vec<Comment> = match revealed {
            Some(_) => cs.comments.iter().filter(|c| c.key == k && judged(c)).cloned().collect(),
            None => Vec::new(),
        };
        if fresh.is_empty() && judge.is_empty() {
            continue;
        }
        let input = classify::Input { game, post, riddle: sol.is_some(), solution: revealed, fresh: &fresh, judge: &judge };
        let verdicts = match classify::classify(ws, &ctx.studio, &input).await {
            Ok(v) => v,
            Err(e) => {
                log.error(format!("Analyse des commentaires de {k} : {e:#}"));
                out.notes.push(format!("« {} » : Iris n'a pas pu lire ses commentaires ({e:#})", post.hook.replace('*', "")));
                continue;
            }
        };
        for v in verdicts {
            let Some(c) = cs.comments.iter_mut().find(|c| c.key == k && c.id == v.id) else { continue };
            if fresh.iter().any(|f| f.same(&c.network, &c.key, &c.id)) {
                apply(ws, ctx, c, &v, revealed.is_some(), out, log);
            } else if revealed.is_some() {
                // Réponse à l'énigme déjà lue : seulement jugée, pour le bilan.
                c.correct = v.correct.or(c.correct);
            }
        }
    }
}

/// Analyse les commentaires d'un projet (bouton « Analyser les commentaires »).
pub async fn analyze(ws: &Workspace, game_id: &str, log: &mut Logger) -> Result<Outcome> {
    let Some(_running) = Running::start() else {
        bail!("Une analyse des commentaires est déjà en cours");
    };
    let ctx = load_ctx(ws)?;
    if ctx.unit(game_id).is_none() {
        bail!("Projet introuvable : {game_id}");
    }
    let st = state::load(ws)?;
    let mut cs = super::load(ws);
    let mut out = Outcome::default();
    let now = Utc::now();
    let mut pubs = Publishers::new(ws)?;
    let (read, tiktok) = super::fetch(&mut pubs, &st, &mut cs, now, Scope::Project(game_id), log).await;
    out.read = read + read_tiktok(&mut pubs, &mut cs, tiktok, now, &mut out, log).await;
    super::park(ws, &ctx, &mut cs, log);
    // Ce qui vient d'être lu est gardé même si Claude échoue ensuite.
    store::save(ws, cs.clone())?;
    sort(ws, &ctx, &st, game_id, &mut cs, &mut out, log).await;
    store::save(ws, cs.clone())?;
    if out.analyzed > 0 || report::load(ws, game_id).is_none() {
        match report::write(ws, &ctx, game_id, &cs, now).await {
            Ok(Some(_)) => out.report = true,
            Ok(None) => out.notes.push(format!("pas de bilan : il faut au moins {} commentaires sur 30 jours", report::MIN)),
            Err(e) => {
                log.error(format!("Bilan des commentaires de {game_id} : {e:#}"));
                out.notes.push(format!("Bilan pas refait ({e:#})"));
            }
        }
    }
    log.info(format!(
        "Commentaires de {game_id} analysés par Iris : {} lu(s), {} classé(s), {} réponse(s) proposée(s), {} écarté(s){}",
        out.read,
        out.analyzed,
        out.proposed,
        out.ignored,
        if out.report { ", bilan refait" } else { "" }
    ));
    for n in &out.notes {
        log.info(format!("Analyse des commentaires de {game_id} : {n}"));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::super::tests::{comment, workspace};
    use super::*;

    #[test]
    fn opens_chrome_only_for_new_tiktok_comments() {
        assert!(!needs_chrome(Some(0), None));
        assert!(needs_chrome(Some(2), None));
        assert!(!needs_chrome(Some(2), Some(2)));
        assert!(needs_chrome(Some(3), Some(2)));
        // API muette (scope absent, erreur) : Chrome, comme avant.
        assert!(needs_chrome(None, Some(5)));
    }

    fn verdict(kind: Kind, reply: Option<&str>) -> classify::Verdict {
        classify::Verdict { id: "c1".into(), kind, language: Some("fr".into()), correct: None, reply: reply.map(String::from), note: None }
    }

    /// Une proposition remplit le brouillon resté vide, jamais celui où l'utilisateur a déjà écrit ;
    /// le spam quitte « À valider » ; un brouillon écarté à la main n'attend plus Iris.
    #[test]
    fn proposals_fill_empty_drafts_and_spam_leaves() {
        let ws = workspace("analyze");
        let ctx = load_ctx(&ws).unwrap();
        let mut log = Logger::new(&ws);
        let mut out = Outcome::default();
        let parked = |id: &str| {
            let mut c = comment(id, "Trop bien", CommentStatus::New);
            super::super::to_draft(&ws, &ctx, &mut c, super::super::UNSORTED, &mut Logger::new(&ws));
            c
        };
        let mut a = parked("c1");
        assert!(waiting(&ws, &a, "g"));
        apply(&ws, &ctx, &mut a, &verdict(Kind::Thanks, Some("Merci à toi !")), false, &mut out, &mut log);
        let d = drafts::one(&ws, "g", a.draft.as_deref().unwrap()).unwrap();
        assert_eq!(d.body.trim(), "Merci à toi !");
        assert_eq!(d.comment.as_ref().and_then(|c| c.kind.as_deref()), Some("merci ou compliment"));
        assert!(!waiting(&ws, &a, "g"), "classé : n'attend plus Iris");

        let mut b = parked("c2");
        drafts::update(&ws, "g", b.draft.as_deref().unwrap(), &[], Some("Ma réponse")).unwrap();
        apply(&ws, &ctx, &mut b, &verdict(Kind::Thanks, Some("Merci !")), false, &mut out, &mut log);
        assert_eq!(drafts::one(&ws, "g", b.draft.as_deref().unwrap()).unwrap().body.trim(), "Ma réponse");

        let mut s = parked("c3");
        apply(&ws, &ctx, &mut s, &verdict(Kind::Spam, None), false, &mut out, &mut log);
        assert_eq!(s.status, CommentStatus::Ignored);
        assert!(drafts::one(&ws, "g", s.draft.as_deref().unwrap()).is_err(), "le brouillon vide d'un spam part à la corbeille");
        assert_eq!((out.analyzed, out.proposed, out.ignored), (3, 1, 1));

        let done = parked("c4");
        drafts::mark(&ws, "g", done.draft.as_deref().unwrap(), "done", None).unwrap();
        assert!(!waiting(&ws, &done, "g"), "traité à la main : Iris ne le relit pas");
        let _ = std::fs::remove_dir_all(&ws.root);
    }
}
