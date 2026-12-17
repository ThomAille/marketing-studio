//! Les posts publiés à la main partent sur le téléphone le jour venu : leurs images dans Photos (album
//! « Marketing Studio », synchronisé par iCloud avec l'iPhone), dans l'ordre où Instagram les montre, et le PDF
//! d'un carrousel LinkedIn dans iCloud Drive (app Fichiers). Il reste à ouvrir l'app du réseau, choisir
//! les images et coller la légende copiée depuis Marketing Studio.
//!
//! L'en-tête du brouillon garde la trace : `phone` (où sont les images) ou `phone_error` (ce qui a
//! manqué, réessayé au passage quotidien, ou dès qu'on valide à nouveau). Retoucher la maquette ou changer
//! l'image efface `phone` : les images repartent.

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;
use std::collections::HashMap;
use std::path::PathBuf;

use super::carousel;
use super::config;
use super::drafts::{self, Draft};
use super::journal::Logger;
use super::notify;
use super::publish::{label, local};
use super::time::local_date;
use super::workspace::Workspace;

/// Le post a quelque chose à mettre dans Photos (un post texte sans image n'a que son texte, à copier).
pub fn has_visual(d: &Draft) -> bool {
    d.post && (d.format != "text" || d.image.is_some())
}

/// Les images du post, dans l'ordre, et le nom de chacune dans Photos.
async fn files(ws: &Workspace, d: &Draft) -> Result<Vec<(PathBuf, String)>> {
    let list: Vec<PathBuf> = match d.format.as_str() {
        "text" => {
            let game = config::load_game(ws, &d.game_id)?;
            let r = d.image.as_deref().unwrap_or_default();
            vec![carousel::render::image_file(ws, &game, r).ok_or_else(|| anyhow!("l'image du post ({r}) n'est plus dans la médiathèque"))?]
        }
        "story" => carousel::story_images(ws, &d.game_id, &d.id).await?,
        _ => carousel::phone_images(ws, &d.game_id, &d.id).await?,
    };
    Ok(list
        .into_iter()
        .enumerate()
        .map(|(i, f)| {
            let ext = f.extension().and_then(|e| e.to_str()).unwrap_or("jpg").to_lowercase();
            let name = format!("{}-{}-{:02}.{ext}", d.game_id, d.id, i + 1);
            (f, name)
        })
        .collect())
}

/// Envoie les images du post sur le téléphone ; renvoie où elles sont.
async fn send(ws: &Workspace, d: &Draft) -> Result<String> {
    if !has_visual(d) {
        bail!("ce post n'a pas d'image : son texte se copie depuis l'app");
    }
    let caption = match d.format.as_str() {
        "text" => &d.body,
        "story" => "",
        _ => d.caption.as_str(),
    };
    let mut place = notify::files_to_photos(ws, &files(ws, d).await?, caption).await?;
    // LinkedIn montre un carrousel en document qu'on fait défiler : son PDF va aussi dans iCloud Drive.
    if d.format == "carousel" && d.channel == "linkedin" {
        if let Some(dir) = notify::phone_folder() {
            let pdf = carousel::for_post(ws, &d.game_id, &d.id).await?;
            std::fs::create_dir_all(&dir)?;
            std::fs::copy(&pdf, dir.join(format!("{}-{}.pdf", d.game_id, d.id)))?;
            place.push_str(" ; le PDF dans iCloud Drive › Marketing Studio");
        }
    }
    Ok(place)
}

/// Envoie le post maintenant (bouton de l'app) et le note dans son en-tête ; renvoie où sont les images.
pub async fn send_now(ws: &Workspace, game_id: &str, id: &str) -> Result<String> {
    let d = drafts::one(ws, game_id, id)?;
    let done = send(ws, &d).await;
    record(ws, &d, &done)?;
    done
}

fn record(ws: &Workspace, d: &Draft, done: &Result<String>) -> Result<()> {
    let fields = match done {
        Ok(place) => [("phone", Some(place.clone())), ("phone_error", None)],
        Err(e) => [("phone", None), ("phone_error", Some(format!("{e:#}")))],
    };
    drafts::update_header(ws, &d.game_id, &d.id, &fields)
}

fn slot_of(d: &Draft) -> Option<DateTime<Utc>> {
    d.slot.as_deref().and_then(|s| DateTime::parse_from_rfc3339(s).ok()).map(|t| t.with_timezone(&Utc))
}

/// Ce post doit partir sur le téléphone à ce passage : validé, publié à la main, avec une image, pas encore
/// envoyé, et c'est son jour (au passage quotidien, sinon dès trois heures avant ; un échec attend le passage
/// quotidien). Deux jours après son heure, il est trop tard.
fn due(d: &Draft, tz: Tz, now: DateTime<Utc>, daily: bool) -> Option<DateTime<Utc>> {
    if d.status != "ready" || d.auto || d.outside || d.phone.is_some() || !has_visual(d) {
        return None;
    }
    let slot = slot_of(d)?;
    let early = !daily && (d.phone_error.is_some() || now < slot - Duration::hours(3));
    (local_date(tz, slot) <= local_date(tz, now) && slot > now - Duration::days(2) && !early).then_some(slot)
}

/// Le jour du post, les images des posts validés que l'utilisateur publie lui-même partent sur son
/// téléphone. Renvoie vrai si un post a changé.
pub async fn prepare(ws: &Workspace, tz: Tz, daily: bool, log: &mut Logger) -> Result<bool> {
    let now = Utc::now();
    let mut changed = false;
    let list = drafts::list(ws)?;
    // Les réseaux d'un même post (twins.rs) ont les mêmes images : elles ne vont qu'une fois dans Photos.
    let mut sent: HashMap<(String, String), String> = list.iter().filter_map(|d| d.phone.clone().map(|p| ((d.game_id.clone(), d.id.clone()), p))).collect();
    for d in list {
        let Some(slot) = due(&d, tz, now, daily) else { continue };
        changed = true;
        let (name, key) = (label(&d.channel), format!("{}/{}", d.game_id, d.id));
        let twin = d.twins.iter().find_map(|t| sent.get(&(d.game_id.clone(), t.id.clone())).cloned());
        let done = match twin {
            Some(place) => Ok(place),
            None => send(ws, &d).await,
        };
        if let Ok(place) = &done {
            sent.insert((d.game_id.clone(), d.id.clone()), place.clone());
        }
        match &done {
            Ok(place) => log.info(format!("{name} : images de {key} sur le téléphone ({place}), à publier le {}", local(tz, slot))),
            Err(e) => log.error(format!("{name}, {key} : images pas envoyées sur le téléphone : {e:#}")),
        }
        record(ws, &d, &done)?;
    }
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(format: &str, status: &str, slot: DateTime<Utc>) -> Draft {
        let text = format!("---\nchannel: instagram\nformat: {format}\nstatus: {status}\n---\n\nLégende\n");
        let root = std::env::temp_dir().join(format!("phone-{}-{format}-{status}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let path = root.join("p.md");
        std::fs::write(&path, text).unwrap();
        let game = crate::engine::plan::tests::game();
        let mut d = drafts::load_one(&game, &path).unwrap().0;
        d.slot = Some(slot.to_rfc3339());
        let _ = std::fs::remove_dir_all(&root);
        d
    }

    #[test]
    fn images_leave_on_the_day_of_the_post() {
        let tz: Tz = "Europe/Paris".parse().unwrap();
        let now = Utc::now();
        let same_day = |t: DateTime<Utc>| local_date(tz, t) == local_date(tz, now);
        let past = now - Duration::minutes(30);
        assert!(due(&draft("carousel", "ready", past), tz, now, false).is_some(), "son heure est passée, il attend encore");
        let (soon, tonight) = (now + Duration::hours(2), now + Duration::hours(5));
        if same_day(soon) {
            assert!(due(&draft("carousel", "ready", soon), tz, now, false).is_some(), "dès trois heures avant");
        }
        if same_day(tonight) {
            assert!(due(&draft("carousel", "ready", tonight), tz, now, false).is_none(), "pas encore");
            assert!(due(&draft("carousel", "ready", tonight), tz, now, true).is_some(), "le passage quotidien du jour");
        }
        assert!(due(&draft("carousel", "draft", past), tz, now, true).is_none(), "pas validé");
        assert!(due(&draft("text", "ready", past), tz, now, true).is_none(), "un post texte sans image n'a rien à envoyer");
        assert!(due(&draft("image", "ready", now - Duration::days(3)), tz, now, true).is_none(), "trop tard");
        assert!(due(&draft("story", "ready", now + Duration::days(2)), tz, now, true).is_none(), "pas son jour");
        let mut sent = draft("carousel", "ready", past);
        sent.phone = Some("Photos".into());
        assert!(due(&sent, tz, now, true).is_none(), "déjà envoyé");
        let mut failed = draft("carousel", "ready", past);
        failed.phone_error = Some("Photos n'a pas répondu".into());
        assert!(due(&failed, tz, now, false).is_none() && due(&failed, tz, now, true).is_some(), "un échec attend le passage quotidien");
        let mut alone = draft("carousel", "ready", past);
        alone.auto = true;
        assert!(due(&alone, tz, now, true).is_none(), "il part tout seul");
    }
}
