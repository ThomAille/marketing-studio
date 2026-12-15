//! Chiffres de chaque vidéo publiée (vues, j'aime, commentaires, partages), relevés à intervalle
//! régulier par les API des réseaux : data/stats.json, lu par le Planning, le Bilan et Claude.
//! YouTube : API Data, déjà connectée. TikTok : API Display (scope video.list). Instagram : API de
//! Meta, compte connecté (vues et partages avec instagram_manage_insights, sinon j'aime et
//! commentaires) ; un Reel publié à la main est retrouvé par son lien. Compte pas connecté : rien.

use anyhow::{anyhow, Result};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;

use super::connections;
use super::instagram;
use super::journal::Logger;
use super::publish::{label, Publishers};
use super::state::{self, DirectState, State};
use super::tiktok;
use super::workspace::Workspace;

/// Durée du suivi d'une vidéo après sa publication.
pub(crate) const KEEP_DAYS: i64 = 30;
/// Un point par jour au plus dans l'historique, gardé deux mois.
const HISTORY_MAX: usize = 60;
const TIKTOK_SCOPE_MISSING: &str =
    "TikTok ne donne pas encore les chiffres : coche le scope video.list dans ton app TikTok (Login Kit), puis reconnecte le compte (Réglages du projet)";
const INSTAGRAM_INSIGHTS_MISSING: &str = "Instagram ne donne que les j'aime et les commentaires : ajoute la permission instagram_manage_insights à la configuration de connexion de ton app Meta, puis reconnecte le compte (Réglages du projet) pour avoir les vues et les partages";
/// Reel publié à la main dont on n'a que le lien : « code:<code court> » à la place de l'identifiant.
const CODE: &str = "code:";

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Counts {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub views: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub likes: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub comments: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shares: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub at: DateTime<Utc>,
    #[serde(flatten)]
    pub counts: Counts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoStats {
    pub url: Option<String>,
    /// Dernier relevé tenté.
    pub checked: DateTime<Utc>,
    /// Derniers chiffres connus.
    #[serde(flatten)]
    pub counts: Counts,
    #[serde(default)]
    pub history: Vec<Snapshot>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsFile {
    /// Clé du post → réseau → chiffres.
    #[serde(default)]
    pub posts: BTreeMap<String, BTreeMap<String, VideoStats>>,
    /// « réseau|compte » → pourquoi ce compte n'a pas de chiffres.
    #[serde(default)]
    pub notes: BTreeMap<String, String>,
}

fn path(ws: &Workspace) -> std::path::PathBuf {
    ws.data().join("stats.json")
}

pub fn load(ws: &Workspace) -> StatsFile {
    fs::read_to_string(path(ws)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save(ws: &Workspace, file: &StatsFile) -> Result<()> {
    fs::create_dir_all(ws.data())?;
    let p = path(ws);
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(file)? + "\n")?;
    fs::rename(tmp, p)?;
    Ok(())
}

/// Derniers chiffres d'un post, réseau par réseau.
pub fn latest(file: &StatsFile, key: &str) -> BTreeMap<String, Counts> {
    file.posts.get(key).map(|m| m.iter().map(|(n, v)| (n.clone(), v.counts.clone())).collect()).unwrap_or_default()
}

/// Relevé dû : toutes les 6 heures les trois premiers jours, puis une fois par jour, un mois.
fn due(slot: DateTime<Utc>, last: Option<DateTime<Utc>>, now: DateTime<Utc>) -> bool {
    let age = now - slot;
    if age < Duration::zero() || age > Duration::days(KEEP_DAYS) {
        return false;
    }
    // Le passage tourne toutes les 15 minutes : une minute de marge.
    let every = if age < Duration::days(3) { Duration::minutes(6 * 60 - 1) } else { Duration::minutes(24 * 60 - 1) };
    last.is_none_or(|l| now - l >= every)
}

fn record(v: &mut VideoStats, counts: Counts, now: DateTime<Utc>) {
    if v.history.last().is_none_or(|s| now - s.at >= Duration::hours(20)) {
        v.history.push(Snapshot { at: now, counts: counts.clone() });
        let extra = v.history.len().saturating_sub(HISTORY_MAX);
        v.history.drain(..extra);
    }
    v.counts = counts;
}

/// Chiffres relevés hors du passage (X, lus par Iris dans le navigateur, xstats.rs) : clé du post,
/// adresse, chiffres. Sans chiffres, l'essai est noté et les derniers chiffres connus restent.
pub fn put(ws: &Workspace, net: &str, rows: Vec<(String, String, Option<Counts>)>, now: DateTime<Utc>) -> Result<()> {
    let mut file = load(ws);
    for (k, url, counts) in rows {
        let v = file.posts.entry(k).or_default().entry(net.to_string()).or_insert_with(|| VideoStats {
            url: None,
            checked: now,
            counts: Counts::default(),
            history: Vec::new(),
        });
        v.checked = now;
        v.url = Some(url);
        if let Some(c) = counts {
            record(v, c, now);
        }
    }
    save(ws, &file)
}

/// Vidéo à relever : clé du post, identifiant chez le réseau, adresse.
type Video = (String, String, Option<String>);

/// Ce qu'un relevé a rapporté pour un compte.
#[derive(Default)]
struct Fetched {
    /// Identifiant demandé → chiffres.
    counts: BTreeMap<String, Counts>,
    /// Chiffres partiels : pourquoi.
    note: Option<&'static str>,
    /// Instagram : « code:… » demandé → identifiant du média retrouvé.
    links: BTreeMap<String, String>,
}

/// Chiffres d'Instagram : les Reels connus par leur lien seulement sont d'abord retrouvés.
async fn fetch_instagram(pubs: &mut Publishers<'_>, account: &str, ids: &[String]) -> Result<Fetched> {
    let insights = connections::get(pubs.ws, "instagram", account).is_some_and(|c| c.scopes.iter().any(|s| s == instagram::INSIGHTS_SCOPE));
    let c = pubs.instagram(account).await.map_err(|e| anyhow!(e))?;
    let mut media: BTreeMap<String, String> = ids.iter().filter(|i| !i.starts_with(CODE)).map(|i| (i.clone(), i.clone())).collect();
    let mut links = BTreeMap::new();
    if ids.iter().any(|i| i.starts_with(CODE)) {
        let by_code = c.ids_by_shortcode().await?;
        for asked in ids.iter().filter(|i| i.starts_with(CODE)) {
            if let Some(m) = by_code.get(&asked[CODE.len()..]) {
                media.insert(asked.clone(), m.clone());
                links.insert(asked.clone(), m.clone());
            }
        }
    }
    let wanted: Vec<String> = media.values().cloned().collect();
    let got = if wanted.is_empty() { BTreeMap::new() } else { c.statistics(&wanted, insights).await? };
    let counts = media.into_iter().filter_map(|(asked, m)| Some((asked, got.get(&m)?.clone()))).collect();
    Ok(Fetched { counts, note: (!insights).then_some(INSTAGRAM_INSIGHTS_MISSING), links })
}

/// Chiffres d'un compte ; `None` si le compte n'autorise pas leur lecture.
async fn fetch(pubs: &mut Publishers<'_>, net: &str, account: &str, ids: &[String]) -> Result<Option<Fetched>> {
    let mut all = BTreeMap::new();
    match net {
        "instagram" => return fetch_instagram(pubs, account, ids).await.map(Some),
        "youtube" => {
            let c = pubs.youtube(account).await.map_err(|e| anyhow!(e))?;
            for chunk in ids.chunks(50) {
                all.extend(c.statistics(chunk).await?);
            }
        }
        _ => {
            let c = pubs.tiktok(account).await.map_err(|e| anyhow!(e))?;
            if !c.can_list() {
                return Ok(None);
            }
            for chunk in ids.chunks(20) {
                all.extend(c.statistics(chunk).await?);
            }
        }
    }
    Ok(Some(Fetched { counts: all, ..Fetched::default() }))
}

/// Relève les chiffres des vidéos publiées qui en ont besoin (YouTube, TikTok, Instagram).
pub async fn run(pubs: &mut Publishers<'_>, st: &State, log: &mut Logger) -> Result<()> {
    let ws = pubs.ws;
    let now = Utc::now();
    let mut file = load(ws);
    let mut todo: BTreeMap<(String, String), Vec<Video>> = BTreeMap::new();
    for (k, e) in &st.posts {
        let Some(slot) = e.slot else { continue };
        for (net, d) in e.direct.iter().filter(|(_, d)| d.state == DirectState::Published) {
            let id = match net.as_str() {
                "youtube" => d.id.clone(),
                "tiktok" => d.url.as_deref().and_then(tiktok::post_id).map(String::from),
                "instagram" if connections::get(ws, "instagram", &d.account).is_some() => {
                    d.id.clone().or_else(|| d.url.as_deref().and_then(instagram::shortcode).map(|c| format!("{CODE}{c}")))
                }
                _ => None,
            };
            let Some(id) = id else { continue };
            // Jamais de chiffres encore (compte qui se reconnecte, erreur passagère), ou pas de vues
            // alors qu'Instagram les donne maintenant (compte reconnecté avec les statistiques) :
            // nouvel essai au bout d'une heure plutôt qu'au relevé suivant.
            let views_now =
                net == "instagram" && connections::get(ws, "instagram", &d.account).is_some_and(|c| c.scopes.iter().any(|s| s == instagram::INSIGHTS_SCOPE));
            let last = file.posts.get(k).and_then(|m| m.get(net)).and_then(|v| {
                let incomplete = v.history.is_empty() || (views_now && v.counts.views.is_none());
                (!incomplete || now - v.checked < Duration::minutes(59)).then_some(v.checked)
            });
            if due(slot, last, now) {
                todo.entry((net.clone(), d.account.clone())).or_default().push((k.clone(), id, d.url.clone()));
            }
        }
    }
    if todo.is_empty() {
        return Ok(());
    }
    for ((net, account), videos) in todo {
        let ids: Vec<String> = videos.iter().map(|(_, id, _)| id.clone()).collect();
        let note = format!("{net}|{account}");
        let got = fetch(pubs, &net, &account, &ids).await;
        match &got {
            Ok(Some(f)) => {
                match f.note {
                    Some(n) => file.notes.insert(note, n.into()),
                    None => file.notes.remove(&note),
                };
                // Reels publiés à la main retrouvés : leur identifiant sert aussi aux commentaires.
                for (k, id, _) in &videos {
                    if let Some(m) = f.links.get(id) {
                        let linked = state::update_post(ws, k, |e| {
                            if let Some(d) = e.direct.get_mut("instagram") {
                                d.id = Some(m.clone());
                                d.unlinked = false;
                            }
                        });
                        if let Err(e) = linked {
                            log.error(format!("Instagram ({k}) : {e:#}"));
                        }
                    }
                }
            }
            Ok(None) => {
                // Lecture pas encore autorisée : rien de relevé, on réessaie au passage suivant pour
                // avoir les chiffres dès la reconnexion du compte.
                file.notes.insert(note, TIKTOK_SCOPE_MISSING.into());
                for (k, _, _) in &videos {
                    if let Some(m) = file.posts.get_mut(k) {
                        m.retain(|n, v| n != &net || !v.history.is_empty());
                    }
                }
                file.posts.retain(|_, m| !m.is_empty());
                continue;
            }
            Err(e) => log.error(format!("Statistiques {} ({account}) : {e:#}", label(&net))),
        }
        // Même en cas d'échec : nouvel essai au prochain relevé dû, pas à chaque passage.
        for (k, id, url) in videos {
            let v = file.posts.entry(k).or_default().entry(net.clone()).or_insert_with(|| VideoStats {
                url: url.clone(),
                checked: now,
                counts: Counts::default(),
                history: Vec::new(),
            });
            v.checked = now;
            v.url = url;
            // Vidéo absente de la réponse (supprimée, rendue privée) : on garde les derniers chiffres.
            if let Ok(Some(f)) = &got {
                if let Some(c) = f.counts.get(&id) {
                    record(v, c.clone(), now);
                }
            }
        }
    }
    save(ws, &file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_often_at_first_then_daily_for_a_month() {
        let slot = Utc::now() - Duration::hours(10);
        let now = Utc::now();
        assert!(due(slot, None, now));
        assert!(!due(slot, Some(now - Duration::hours(2)), now));
        assert!(due(slot, Some(now - Duration::hours(6)), now));
        let old = now - Duration::days(10);
        assert!(!due(old, Some(now - Duration::hours(6)), now));
        assert!(due(old, Some(now - Duration::hours(24)), now));
        assert!(!due(now - Duration::days(31), None, now));
        assert!(!due(now + Duration::hours(1), None, now));
    }

    #[test]
    fn keeps_one_point_a_day() {
        let now = Utc::now();
        let mut v = VideoStats { url: None, checked: now, counts: Counts::default(), history: Vec::new() };
        record(&mut v, Counts { views: Some(10), ..Counts::default() }, now - Duration::hours(30));
        record(&mut v, Counts { views: Some(20), ..Counts::default() }, now - Duration::hours(24));
        record(&mut v, Counts { views: Some(30), ..Counts::default() }, now);
        assert_eq!(v.history.len(), 2);
        assert_eq!(v.counts.views, Some(30));
    }
}
