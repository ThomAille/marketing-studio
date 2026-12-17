//! Quand un contenu part : le même choix pour tous les formats (vidéo, carrousel, image, story, post texte).
//! - « maintenant » ;
//! - « libre » : le prochain créneau libre du projet ;
//! - une date précise ;
//! - « stock » : validé, sans date. Rien ne part : l'utilisateur l'envoie sur son téléphone, le programme
//!   lui-même dans l'app du réseau, ou lui donne une date, quand il veut (stock.rs).
//!
//! Avant de valider, c'est un souhait (en-tête du brouillon : `slot` ou `when` ; suivi de l'atelier pour une
//! vidéo). Validé, c'est décidé : une date écrite ne bouge plus. Dans un projet où l'utilisateur valide,
//! vidéos et posts se partagent les créneaux ; là où l'app publie seule, la file des vidéos garde son ordre.

use anyhow::{bail, Result};
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use chrono_tz::Tz;
use serde::{Deserialize, Deserializer, Serialize, Serializer};

use super::config::{self, Game};
use super::plan::build_plan;
use super::workspace::Workspace;
use super::{atelier, drafts, state, textposts, time};

/// Au-delà, le moment choisi est manqué (Mac éteint ou en veille) : on ne publie pas des heures après.
pub const LATE_HOURS: i64 = 6;

pub fn late(t: DateTime<Utc>, now: DateTime<Utc>) -> bool {
    t < now - Duration::hours(LATE_HOURS)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum When {
    /// Dès qu'il est validé (un souhait : une fois validé, c'est l'heure qu'il est).
    Now,
    /// Validé, sans date.
    Stock,
    At(DateTime<Utc>),
}

impl When {
    /// Tel qu'il s'écrit dans les fichiers : « maintenant », « stock » ou une date.
    pub fn text(&self) -> String {
        match self {
            When::Now => "maintenant".into(),
            When::Stock => "stock".into(),
            When::At(t) => t.to_rfc3339_opts(SecondsFormat::Secs, true),
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s.trim() {
            "maintenant" => Some(When::Now),
            "stock" => Some(When::Stock),
            other => DateTime::parse_from_rfc3339(other).ok().map(|t| When::At(t.with_timezone(&Utc))),
        }
    }

    /// Le contenu est en stock : choisi ainsi, ou sa date est passée sans que rien parte.
    pub fn shelved(&self, now: DateTime<Utc>) -> bool {
        match self {
            When::At(t) => late(*t, now),
            _ => true,
        }
    }

    /// La date manquée, s'il y en a une.
    pub fn missed(&self, now: DateTime<Utc>) -> Option<DateTime<Utc>> {
        match self {
            When::At(t) if late(*t, now) => Some(*t),
            _ => None,
        }
    }
}

impl Serialize for When {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.text())
    }
}

/// Lecture tolérante : une valeur inconnue (écrite par une autre version de l'app) ne casse pas le fichier.
pub fn lenient<'de, D: Deserializer<'de>>(d: D) -> Result<Option<When>, D::Error> {
    Ok(Option::<String>::deserialize(d)?.as_deref().and_then(When::parse))
}

/// Ce que l'utilisateur demande.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Choice {
    /// Le prochain créneau libre.
    Free,
    /// Après les vidéos déjà dans la file (là où l'app publie seule).
    Last,
    Is(When),
}

/// « libre », « suite », « maintenant », « stock », ou une date (à l'heure du studio).
pub fn choice(tz: Tz, s: &str, now: DateTime<Utc>) -> Result<Choice> {
    let s = s.trim();
    Ok(match s {
        "libre" => Choice::Free,
        "suite" => Choice::Last,
        _ => match When::parse(s).or_else(|| textposts::parse_slot(tz, s).map(When::At)) {
            Some(When::At(t)) if t < now - Duration::minutes(2) => bail!("Cette heure est passée : choisis-en une à venir, ou « Maintenant »"),
            Some(w) => Choice::Is(w),
            None => bail!("Moment inconnu : {s} (maintenant, libre, stock, ou une date comme 2026-12-18T18:00)"),
        },
    })
}

/// Ce qu'un choix a donné.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Set {
    /// Validé : il reste à le lancer (launch.rs). Sinon, c'est un souhait noté.
    pub validated: bool,
    /// La date retenue (absente : en stock, ou à son tour dans la file).
    pub at: Option<DateTime<Utc>>,
    pub stock: bool,
    /// Vidéo : son post de posts.json.
    pub post_id: Option<String>,
}

pub(super) const NO_SLOT: &str = "Ce projet n'a pas de créneau libre : publie maintenant, choisis une date, ou garde-le en stock";

/// Dans un projet où l'utilisateur valide, ses vidéos et ses posts se partagent ses créneaux. Ailleurs, les
/// créneaux d'un projet qui fait des vidéos sont ceux de ses vidéos.
pub fn shares_slots(game: &Game) -> bool {
    game.makes_videos() && game.validated_by_hand()
}

/// Note sur le projet les créneaux que ses posts validés ont déjà pris.
pub fn hold(ws: &Workspace, tz: Tz, game: &mut Game) {
    if shares_slots(game) && game.locale.is_none() {
        game.held = drafts::held(ws, &game.id, tz);
    }
}

/// Les créneaux que prennent les vidéos du projet, parties ou à venir.
pub fn video_slots(ws: &Workspace, tz: Tz, game: &Game, now: DateTime<Utc>, until: DateTime<Utc>) -> Vec<DateTime<Utc>> {
    let mut game = game.clone();
    hold(ws, tz, &mut game);
    let (Ok(posts), Ok(st)) = (config::load_posts(ws, &game.id), state::load(ws)) else {
        return Vec::new();
    };
    build_plan(tz, &[(game, posts)], &st, now, until).map(|p| p.items.into_iter().map(|i| i.slot).collect()).unwrap_or_default()
}

/// C'est une vidéo (de l'atelier ou de la file d'attente), pas un brouillon.
pub fn is_video(ws: &Workspace, project: &str, id: &str) -> bool {
    atelier::exists(ws, project, id) || (drafts::one(ws, project, id).is_err() && config::load_posts(ws, project).is_ok_and(|p| p.iter().any(|p| p.id == id)))
}

/// Choisit le moment d'un contenu (`None` : celui qu'il a déjà) et, si `validate`, le valide. Un contenu déjà
/// validé change de moment tout de suite : ce qui était programmé s'annule.
pub async fn set(ws: &Workspace, project: &str, id: &str, wanted: Option<&str>, validate: bool) -> Result<Set> {
    let tz = time::parse_tz(&config::load_studio(ws)?.timezone)?;
    let now = Utc::now();
    let wanted = wanted.map(|s| choice(tz, s, now)).transpose()?;
    if is_video(ws, project, id) {
        return atelier::set_moment(ws, tz, project, id, wanted, validate, now).await;
    }
    set_post(ws, tz, project, id, wanted, validate, now)
}

/// Le contenu est validé (il part à sa date, ou il est en stock).
pub fn is_validated(ws: &Workspace, project: &str, id: &str) -> Result<bool> {
    if is_video(ws, project, id) {
        return atelier::is_validated(ws, project, id);
    }
    Ok(drafts::one(ws, project, id)?.status != "draft")
}

/// « Repasser à valider » : il ne part plus.
pub async fn unvalidate(ws: &Workspace, project: &str, id: &str) -> Result<()> {
    if is_video(ws, project, id) {
        return atelier::unvalidate(ws, project, id).await;
    }
    textposts::set_status(ws, project, id, "draft", None, None)
}

fn set_post(ws: &Workspace, tz: Tz, project: &str, id: &str, wanted: Option<Choice>, validate: bool, now: DateTime<Utc>) -> Result<Set> {
    let Some(d) = drafts::list(ws)?.into_iter().find(|d| d.game_id == project && d.id == id) else {
        bail!("Contenu introuvable : {project}/{id}");
    };
    if !d.post {
        bail!("Ce brouillon n'est pas un post pour un réseau");
    }
    if d.status == "done" {
        bail!("Ce post est déjà publié");
    }
    if d.sending {
        bail!("L'envoi est en cours : attends qu'il finisse");
    }
    let parsed = |s: Option<&String>| s.and_then(|s| textposts::parse_slot(tz, s));
    if !validate && d.status != "ready" {
        if let Some(c) = wanted {
            textposts::wish(ws, tz, project, id, c)?;
        }
        return Ok(Set::default());
    }
    let own = || match (d.when.as_deref().and_then(When::parse), parsed(d.slot.as_ref().filter(|_| !d.planned))) {
        (Some(w), _) => Choice::Is(w),
        (None, Some(t)) => Choice::Is(When::At(t)),
        _ => Choice::Free,
    };
    let at = match wanted.unwrap_or_else(own) {
        Choice::Free | Choice::Last => match parsed(d.free.as_ref()) {
            Some(t) => Some(t),
            None => bail!(NO_SLOT),
        },
        Choice::Is(When::Now) => Some(now),
        Choice::Is(When::Stock) => None,
        Choice::Is(When::At(t)) if late(t, now) => bail!("L'heure choisie est passée : choisis-en une autre, ou « Maintenant »"),
        Choice::Is(When::At(t)) => Some(t),
    };
    textposts::ready(ws, tz, project, id, at)?;
    Ok(Set { validated: true, at, stock: at.is_none(), post_id: None })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn a_moment_reads_as_it_is_written() {
        let tz: Tz = "Europe/Paris".parse().unwrap();
        let now = Utc.with_ymd_and_hms(2026, 12, 17, 12, 0, 0).unwrap();
        let t = Utc.with_ymd_and_hms(2026, 12, 18, 17, 0, 0).unwrap();
        for w in [When::Now, When::Stock, When::At(t)] {
            assert_eq!(When::parse(&w.text()), Some(w));
        }
        assert_eq!(choice(tz, "2026-12-18T18:00", now).unwrap(), Choice::Is(When::At(t)), "l'heure du studio");
        assert_eq!(choice(tz, "libre", now).unwrap(), Choice::Free);
        assert!(choice(tz, "2026-12-17T09:00", now).unwrap_err().to_string().contains("passée"));
        assert!(choice(tz, "demain", now).is_err());
        assert!(When::At(now - Duration::hours(7)).shelved(now) && !When::At(now - Duration::hours(5)).shelved(now));
    }

    #[test]
    fn an_unknown_moment_does_not_break_the_state() {
        let read = |json: &str| serde_json::from_str::<state::PostState>(json).unwrap().when;
        assert_eq!(read(r#"{ "when": "stock" }"#), Some(When::Stock));
        assert_eq!(read(r#"{ "when": "un jour" }"#), None);
        assert_eq!(read("{}"), None);
    }
}
