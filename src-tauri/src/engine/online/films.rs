//! Les vidéos d'un projet, telles qu'elles partent en ligne : leurs scènes dans le format d'Iris by Nakiros
//! (@ms/video/film), leur habillage tel qu'ici (`desk` : style, retouches, blocs, couverture ; Iris le traduit), la légende
//! de chaque réseau, et leur moment. Une vidéo du calendrier n'a pas de date écrite : la file
//! la lui donne (plan.rs). Elle part donc avec la date qu'elle a dans l'app aujourd'hui, et ne bouge plus une fois en ligne.

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

use super::bundle::count;
use crate::engine::carousel::element::{self, Element};
use crate::engine::config::{self, Game, Post, Scene, Studio};
use crate::engine::moment::{self, When};
use crate::engine::state::{self, PostState, State, Status};
use crate::engine::video_style::{self, ProjectStyles};
use crate::engine::workspace::Workspace;
use crate::engine::{approval, atelier, captions, montage, plan, render, templates, time, voice};

/// Jusqu'où la file donne une date (celle que montre l'app).
const PLAN_DAYS: i64 = 180;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Net {
    pub network: String,
    pub text: String,
    pub sent: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub published_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

/// Une vidéo prête à partir (apps/api/src/domain/film-import.ts la reçoit).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeskFilm {
    pub id: String,
    pub title: String,
    pub film: Value,
    pub networks: Vec<Net>,
    /// draft, ready ou published.
    pub state: &'static str,
    /// Millisecondes depuis 1970.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub slot_at: Option<i64>,
    /// stock, now, ou outside : l'app l'a déjà programmée et s'en occupe jusqu'au bout.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub moment: Option<&'static str>,
    /// Une de ses images cache une réponse qu'elle ne montre pas, et elle n'est pas encore partie.
    #[serde(skip)]
    pub masked: bool,
}

/// « Ajouter ce qui manque » ne renvoie pas les visuels : une image déjà en ligne n'a peut-être pas son cache. La vidéo
/// qui en dépend attend alors d'être relue, sans perdre sa date.
pub fn onto_old_pictures(films: &[DeskFilm]) -> Vec<DeskFilm> {
    films.iter().cloned().map(|f| DeskFilm { state: if f.masked { "draft" } else { f.state }, ..f }).collect()
}

/// Ce qu'on dit de celles qui viennent d'arriver ainsi.
pub fn to_reread(films: &[DeskFilm], added: &[String]) -> Option<String> {
    let names: Vec<String> = films.iter().filter(|f| f.masked && added.contains(&f.id)).map(|f| format!("« {} »", f.title)).collect();
    (!names.is_empty()).then(|| format!("le flou d’une réponse, si l’image était déjà en ligne : à vérifier avant de publier {}", names.join(", ")))
}

/// Ce qu'Iris n'a pas su reprendre d'une vidéo, en une phrase.
pub fn told(films: &[DeskFilm], notes: &[super::client::Note]) -> Vec<String> {
    notes
        .iter()
        .filter(|n| !n.lost.is_empty())
        .map(|n| {
            let title = films.iter().find(|f| f.id == n.id).map_or(n.id.as_str(), |f| f.title.as_str());
            format!("de « {title} », {}", n.lost.join(" ; "))
        })
        .collect()
}

/// Les vidéos du projet, et ce qu'elles ne retrouvent pas en ligne, en phrases courtes.
#[derive(Debug, Clone, Default)]
pub struct Films {
    pub list: Vec<DeskFilm>,
    pub stays: Vec<String>,
}

pub fn read(ws: &Workspace, game: &Game, now: DateTime<Utc>) -> Result<Films> {
    let posts = config::load_posts(ws, &game.id)?;
    let (loose, reworks) = atelier::loose(ws, &game.id, &posts);
    if posts.is_empty() && loose.is_empty() {
        return Ok(Films::default());
    }
    let studio = config::load_studio(ws)?;
    let tz = time::parse_tz(&studio.timezone)?;
    let st = state::load(ws)?;
    let mut held = game.clone();
    moment::hold(ws, tz, &mut held);
    let slots: HashMap<String, DateTime<Utc>> =
        plan::build_plan(tz, &[(held, posts.clone())], &st, now, now + Duration::days(PLAN_DAYS))?.items.into_iter().map(|i| (i.post_id, i.slot)).collect();
    let styles = video_style::load(ws, &game.id);
    // Un montage codé pour le projet n'existe pas en ligne : les vidéos qu'il monte y prennent leur modèle.
    let coded = montage::of(ws, game).ok().flatten().map(|(name, _)| name);

    let mut out = Films::default();
    let (mut coded_ones, mut removed) = (0, 0);
    let all = posts.iter().map(|p| (p.id.clone(), p, true)).chain(loose.iter().map(|(id, p)| (id.clone(), p, false)));
    for (id, post, planned) in all {
        let entry = st.posts.get(&state::key(&game.id, &post.id)).filter(|_| planned);
        if entry.and_then(|e| e.status) == Some(Status::Skipped) {
            removed += 1;
            continue;
        }
        let (state, slot, moment) = if planned { leaves(game, &st, post, entry, slots.get(&post.id).copied(), now) } else { ("draft", None, None) };
        if coded.is_some() && video_style::screens(&styles, post).is_none() {
            coded_ones += 1;
        }
        out.list.push(DeskFilm {
            id,
            title: Some(post.youtube_title.trim()).filter(|t| !t.is_empty()).map_or_else(|| plain(&post.hook), String::from).chars().take(200).collect(),
            film: film(game, post, &styles),
            networks: networks(&studio, game, post, entry, state == "published"),
            state,
            slot_at: slot.map(|t| t.timestamp_millis()),
            moment,
            masked: state != "published" && moment != Some("outside") && gives_away(game, post),
        });
    }
    if let Some(name) = coded.filter(|_| coded_ones > 0) {
        out.stays.push(format!(
            "le montage « {name} » codé pour le projet : en ligne, {} {} leur modèle",
            count(coded_ones, "vidéo", "vidéos"),
            if coded_ones > 1 { "prennent" } else { "prend" }
        ));
    }
    if reworks > 0 {
        out.stays.push(count(reworks, "retouche pas validée d’une vidéo du calendrier", "retouches pas validées de vidéos du calendrier"));
    }
    if removed > 0 {
        out.stays.push(count(removed, "vidéo que tu avais retirée", "vidéos que tu avais retirées"));
    }
    Ok(out)
}

/// Son état en ligne, sa date et son moment.
fn leaves(
    game: &Game,
    st: &State,
    post: &Post,
    entry: Option<&PostState>,
    planned: Option<DateTime<Utc>>,
    now: DateTime<Utc>,
) -> (&'static str, Option<DateTime<Utc>>, Option<&'static str>) {
    let slot = entry.and_then(|e| e.slot);
    match entry.and_then(|e| e.status) {
        Some(Status::Published) => return ("published", slot, None),
        Some(Status::Scheduled) => return ("ready", slot, Some("outside")),
        // Un envoi raté se reprend à la main.
        Some(Status::Failed | Status::Skipped) => return ("draft", None, None),
        None => {}
    }
    let state = if game.active && !approval::awaits(game, st, post) { "ready" } else { "draft" };
    match entry.and_then(|e| e.when) {
        Some(When::At(t)) if !moment::late(t, now) => (state, Some(t), None),
        Some(When::Now) if state == "draft" => (state, None, Some("now")),
        Some(_) => (state, None, Some("stock")),
        // Dans la file sans créneau devant elle : elle garde sa place en stock.
        None if state == "ready" && planned.is_none() => (state, None, Some("stock")),
        None => (state, planned, None),
    }
}

/// Une scène montre une image dont une partie est cachée, sans demander à la montrer.
fn gives_away(game: &Game, post: &Post) -> bool {
    post.scenes.iter().any(|s| s.reveal != Some(true) && game.images.get(&s.image).is_some_and(|d| !d.spoilers.is_empty()))
}

/// Un texte sans ses astérisques de mise en couleur.
fn plain(s: &str) -> String {
    s.replace('*', "").trim().to_string()
}

/// La légende que l'app écrirait pour ce réseau.
fn caption(c: &captions::Captions, network: &str) -> String {
    match network {
        "instagram" => &c.instagram,
        "youtube" => &c.youtube_description,
        "facebook" => &c.facebook,
        "x" => &c.x,
        _ => &c.tiktok,
    }
    .trim()
    .to_string()
}

fn networks(studio: &Studio, game: &Game, post: &Post, entry: Option<&PostState>, published: bool) -> Vec<Net> {
    let written = captions::build(game, post);
    let used = entry.map(|e| e.platforms.clone()).filter(|p| !p.is_empty());
    let list = used.unwrap_or_else(|| game.platforms.clone().unwrap_or_else(|| studio.platforms.clone()));
    list.into_iter()
        .map(|network| {
            let direct = entry.and_then(|e| e.direct.get(&network));
            let sent = published || direct.is_some_and(|d| d.state == state::DirectState::Published);
            let url = direct.and_then(|d| d.url.clone()).or_else(|| entry.and_then(|e| e.results.get(&network)).and_then(|r| r.url.clone()));
            Net {
                text: caption(&written, &network),
                published_at: entry.filter(|_| sent).and_then(|e| e.slot.or(e.updated_at)).map(|t| t.timestamp_millis()),
                url: url.filter(|u| sent && u.starts_with("https://")),
                network,
                sent,
            }
        })
        .collect()
}

/// La vidéo dans le format d'Iris by Nakiros. Le style vidéo du projet (video_style.rs) l'emporte sur le modèle ; ceux de
/// départ existent en ligne sous le même nom, et la transition du modèle s'écrit alors scène par scène. Une version d'Iris
/// d'avant s'en tient là ; celle d'aujourd'hui pose en plus l'habillage (`desk`) à la même place qu'ici.
fn film(game: &Game, post: &Post, styles: &ProjectStyles) -> Value {
    let model = templates::of(post);
    let look = post.style.as_deref().or(styles.default.as_deref()).and_then(templates::find).unwrap_or(model);
    let speaks = voice::wanted(game, post);
    let lines = voice::lines(post);
    let scenes: Vec<Value> = post
        .scenes
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let enter = templates::transition_of(post, i).or(Some(model.transition).filter(|t| i > 0 && *t != look.transition));
            let (clip, natural) = clip(game, s);
            let mut scene = json!({
                "src": s.image,
                "text": if i == 0 { Some(post.hook.as_str()) } else { s.text.as_deref() }.unwrap_or(""),
                "at": if s.position.as_deref() == Some("bottom") { "bottom" } else { "top" },
                "say": lines.get(i).cloned().flatten().filter(|_| speaks || s.say.is_some()).unwrap_or_default(),
                "seconds": s.seconds.or(natural),
                "frame": frame(game, s),
                "clip": clip,
                "enter": enter,
            });
            // Ce que ses images cachent part avec la médiathèque (bundle.rs) ; la scène qui donne la réponse le dit ici.
            if s.reveal == Some(true) {
                scene["reveal"] = json!(true);
            }
            scene
        })
        .collect();
    let mut out = json!({ "template": look.id, "scenes": scenes, "end": { "on": true }, "voice": { "on": speaks } });
    if let Some(d) = desk(game, post, styles) {
        out["desk"] = d;
    }
    out
}

/// Son habillage, tel que le rendu d'ici le dessine : les écrans de son style, les blocs de ses scènes, sa couverture, et
/// les noms qu'ils désignent (tailles, compte). None : rien de tout cela, elle garde son modèle.
fn desk(game: &Game, post: &Post, styles: &ProjectStyles) -> Option<Value> {
    let tidy = |mut list: Vec<Element>| {
        element::normalize(&mut list);
        list
    };
    let screens = video_style::screens(styles, post);
    let cover = video_style::cover_of(styles, post);
    // Un bloc dit son propre texte, comme au rendu.
    let blocks: BTreeMap<String, Vec<Element>> = post
        .scenes
        .iter()
        .enumerate()
        .filter(|(_, s)| !s.blocks.is_empty())
        .map(|(i, s)| (i.to_string(), tidy(s.blocks.clone()).into_iter().map(|mut b| (render::own_words(&mut b), b).1).collect()))
        .collect();
    if screens.is_none() && cover.is_none() && blocks.is_empty() {
        return None;
    }
    // Les vidéos peuvent avoir leur propre identité (tailles, compte).
    let g = game.for_video();
    let mut out = json!({
        "model": templates::of(post).id,
        "titleScale": g.brand.title_scale.unwrap_or(1.0),
        "textScale": g.brand.text_scale.unwrap_or(1.0),
        "handle": video_style::handle_of(&g),
    });
    if let Some((s, only)) = screens {
        let screen = |s: video_style::Screen| video_style::Screen { elements: tidy(s.elements), ..s };
        let only: BTreeMap<String, video_style::Screen> = only.into_iter().map(|(k, v)| (k, screen(v))).collect();
        out["style"] = json!({ "hook": screen(s.hook), "scene": screen(s.scene), "end": screen(s.end), "only": only });
    }
    if let Some(c) = cover {
        out["cover"] = json!(c);
    }
    if !blocks.is_empty() {
        out["blocks"] = json!(blocks);
    }
    Some(out)
}

/// Son cadrage : celui fait à la main, sinon la zone qu'elle nomme ; écrit en entier, en ligne les zones n'ont pas de nom.
fn frame(game: &Game, s: &Scene) -> Option<Value> {
    let named = || s.zone.as_ref().and_then(|z| game.images.get(&s.image)?.zones.get(z));
    let z = s.crop.as_ref().or_else(named)?;
    Some(json!({ "x": z.x, "y": z.y, "zoom": z.zoom, "fit": if z.fit.as_deref() == Some("contain") { "contain" } else { "cover" } }))
}

/// Son clip, et pour un clip sans durée choisie celle qu'il a ici (render::clip_window) : le passage qu'elle nomme, sinon le
/// premier, sinon quatre secondes.
fn clip(game: &Game, s: &Scene) -> (Value, Option<f64>) {
    let video = game.images.get(&s.image).and_then(|d| d.video.as_ref());
    let moment = video.and_then(|v| match (&s.moment, s.start) {
        (Some(name), _) => v.moments.get(name),
        (None, None) => v.ordered().first().map(|(_, m)| *m),
        (None, Some(_)) => None,
    });
    let speed = render::speed_of(s);
    let natural = video.map(|_| ((moment.map(|m| m.end - m.start).unwrap_or(render::DEFAULT_CLIP_SECONDS) / speed).clamp(1.2, 10.0) * 10.0).round() / 10.0);
    (json!({ "start": s.start.or(moment.map(|m| m.start)).unwrap_or(0.0), "speed": s.speed.unwrap_or(1.0), "sound": s.sound == Some(true) }), natural)
}

#[cfg(test)]
#[path = "films_tests.rs"]
mod tests;
