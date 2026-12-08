//! Posts validés, publiés par l'app à leur heure sur les réseaux reliés : posts texte (avec leur
//! image s'ils en ont une), posts image et carrousels sur LinkedIn, stories sans sticker sur Instagram. Sans compte relié, ou quand le projet est en
//! pause, le post reste « à publier » dans le Planning : l'utilisateur le publie lui-même.
//!
//! Un seul passage à la fois (verrou du passage) ; l'en-tête du brouillon garde la trace de l'envoi :
//! `sending` pendant l'envoi, `note` après un essai manqué (un autre suivra), `error` quand l'envoi
//! automatique s'arrête et attend l'utilisateur. Le valider à nouveau, ou le remettre à relire, efface tout.

use anyhow::Result;
use chrono::{DateTime, Duration, Utc};
use chrono_tz::Tz;

use super::carousel;
use super::config::{self, Game};
use super::connections;
use super::drafts::{self, Draft};
use super::instagram;
use super::journal::Logger;
use super::linkedin::{self, Failure, Media};
use super::publish::{label, local};
use super::textposts;
use super::workspace::Workspace;

/// Ce que l'app publie elle-même une fois validé : (réseau, format).
pub const ROUTES: &[(&str, &str)] = &[("linkedin", "text"), ("linkedin", "image"), ("linkedin", "carousel"), ("instagram", "story")];
/// Au-delà, le créneau est manqué (Mac éteint ou en veille) : on ne publie pas des heures après.
const LATE_HOURS: i64 = 6;

/// Compte qui publie pour le projet (même règle que l'interface : profil Upload-Post, sinon le projet).
pub fn account_of(ws: &Workspace, game: &Game) -> String {
    game.upload_post_profile
        .clone()
        .or_else(|| config::load_studio(ws).ok().and_then(|s| s.studio_profile))
        .unwrap_or_else(|| game.id.clone())
}

/// Un post validé de ce projet, dans ce format, part tout seul sur ce réseau (jamais pour un projet
/// que l'utilisateur publie lui-même).
pub fn sends_itself(ws: &Workspace, game: &Game, channel: &str, format: &str) -> bool {
    ROUTES.contains(&(channel, format)) && game.active && !game.publishes_by_hand() && connections::get(ws, channel, &account_of(ws, game)).is_some()
}

fn slot_of(d: &Draft) -> Option<DateTime<Utc>> {
    d.slot.as_deref().and_then(|s| DateTime::parse_from_rfc3339(s).ok()).map(|t| t.with_timezone(&Utc))
}

fn set(ws: &Workspace, d: &Draft, fields: &[(&str, Option<String>)]) -> Result<()> {
    drafts::update_header(ws, &d.game_id, &d.id, fields)
}

/// Une story : ses écrans en JPEG, publiés l'un après l'autre sur Instagram.
async fn send_story(ws: &Workspace, account: &str, d: &Draft) -> Result<String, Failure> {
    if !d.stickers.is_empty() {
        return Err(Failure::Refused("cette story a un sticker : publie-la depuis le téléphone".into()));
    }
    let client = instagram::Client::for_account(ws, account).await.map_err(|e| Failure::Refused(format!("{e:#}")))?;
    let images = carousel::story_images(ws, &d.game_id, &d.id).await.map_err(|e| Failure::Refused(format!("Images de la story : {e:#}")))?;
    client.publish_story(&images).await
}

async fn send(ws: &Workspace, account: &str, d: &Draft) -> Result<String, Failure> {
    if d.format == "story" {
        return send_story(ws, account, d).await;
    }
    let client = linkedin::Client::for_account(ws, account).map_err(|e| Failure::Refused(format!("{e:#}")))?;
    match d.format.as_str() {
        "text" => {
            let Some(reference) = d.image.as_deref() else {
                return client.publish(&d.body, None).await;
            };
            let game = config::load_game(ws, &d.game_id).map_err(|e| Failure::Refused(format!("{e:#}")))?;
            let file = carousel::render::image_file(ws, &game, reference)
                .ok_or_else(|| Failure::Refused(format!("l'image du post ({reference}) n'est plus dans la médiathèque : choisis-en une autre ou retire-la")))?;
            let alt = game.images.get(reference).or_else(|| game.images.values().find(|i| i.file == reference)).map(|i| i.description.as_str()).unwrap_or("");
            let image = client.upload_image(&file).await?;
            client.publish(&d.body, Some(Media::Image { id: &image, alt })).await
        }
        "image" => {
            let file = carousel::post_image(ws, &d.game_id, &d.id).await.map_err(|e| Failure::Refused(format!("Image du post : {e:#}")))?;
            let image = client.upload_image(&file).await?;
            client.publish(&d.caption, Some(Media::Image { id: &image, alt: "" })).await
        }
        "carousel" => {
            let pdf = carousel::for_post(ws, &d.game_id, &d.id).await.map_err(|e| Failure::Refused(format!("PDF du carrousel : {e:#}")))?;
            let document = client.upload_document(&pdf).await?;
            client.publish(&d.caption, Some(Media::Document { id: &document, title: &d.title })).await
        }
        other => Err(Failure::Refused(format!("format inconnu : {other}"))),
    }
}

/// Publie les posts validés dont l'heure est venue ; renvoie vrai si l'un d'eux a changé d'état.
pub async fn run(ws: &Workspace, tz: Tz, log: &mut Logger) -> Result<bool> {
    let now = Utc::now();
    let mut changed = false;
    for d in drafts::list(ws)? {
        if !d.post || d.status != "ready" || !d.auto || d.error.is_some() {
            continue;
        }
        let Some(slot) = slot_of(&d).filter(|s| *s <= now) else { continue };
        let Ok(game) = config::load_game(ws, &d.game_id) else { continue };
        let (name, key) = (label(&d.channel), format!("{}/{}", d.game_id, d.id));
        changed = true;
        if d.sending {
            let msg = format!("envoi interrompu : regarde sur {name} s'il est parti, puis « C'est publié » ou « Remettre à relire »");
            log.error(format!("{name}, {key} : {msg}"));
            set(ws, &d, &[("sending", None), ("error", Some(msg))])?;
            continue;
        }
        if slot < now - Duration::hours(LATE_HOURS) {
            let last = d.note.as_ref().map(|m| format!(" ; dernier essai : {m}")).unwrap_or_default();
            let msg = format!("créneau manqué (prévu le {}){last} : publie-le toi-même, ou remets-le à relire pour une autre heure", local(tz, slot));
            log.error(format!("{name}, {key} : créneau manqué"));
            set(ws, &d, &[("error", Some(msg))])?;
            continue;
        }
        set(ws, &d, &[("sending", Some(now.to_rfc3339()))])?;
        match send(ws, &account_of(ws, &game), &d).await {
            Ok(url) => {
                log.info(format!("{name} : {key} publié — {url}"));
                textposts::set_status(ws, &d.game_id, &d.id, "done", None, Some(&url))?;
            }
            Err(Failure::Retry(m)) => {
                log.error(format!("{name}, {key} : {m} — nouvel essai dans 15 minutes"));
                set(ws, &d, &[("sending", None), ("note", Some(m))])?;
            }
            Err(Failure::Refused(m)) => {
                log.error(format!("{name}, {key} : {m}"));
                set(ws, &d, &[("sending", None), ("error", Some(m))])?;
            }
            Err(Failure::Unknown(m)) => {
                log.error(format!("{name}, {key} : {m}"));
                set(ws, &d, &[("sending", None), ("error", Some(format!("{m} : regarde sur {name} s'il est parti")))])?;
            }
        }
    }
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn workspace(tag: &str) -> Workspace {
        let root = std::env::temp_dir().join(format!("postdue-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("config/games/g/drafts")).unwrap();
        std::fs::create_dir_all(root.join("data")).unwrap();
        std::fs::write(
            root.join("config/studio.json"),
            r#"{ "studio": "S", "timezone": "Europe/Paris", "platforms": ["linkedin"], "scheduleAheadDays": 7, "minBankDays": 3,
                "generateBatch": 1, "dailyRunTime": "09:00", "games": ["g"] }"#,
        )
        .unwrap();
        let mut game = serde_json::json!({
            "id": "g", "name": "G", "language": "fr", "active": true, "slots": [{ "days": [2, 3, 4], "time": "08:00" }], "pitch": "", "audience": "", "tone": "",
            "ctaLines": { "instagram": "", "links": "" }, "endCard": { "title": "G", "lines": [] }, "hashtags": { "core": [], "pool": [] },
            "brand": { "gold": "#3fb6a8", "accent": "#3fb6a8", "ink": "#1d1b24", "parchment": "#f6f3ec", "font": "", "titleFont": "" },
            "assets": { "source": "", "fonts": {} }, "images": {}, "media": [], "rules": []
        });
        game["id"] = "g".into();
        game["active"] = true.into();
        game["platforms"] = serde_json::json!(["linkedin"]);
        std::fs::write(root.join("config/games/g/game.json"), game.to_string()).unwrap();
        Workspace { root }
    }

    fn write(ws: &Workspace, id: &str, header: &str) {
        std::fs::write(ws.game_dir("g").join("drafts").join(format!("{id}.md")), format!("---\nchannel: linkedin\ntitle: T\n{header}---\n\nBonjour\n")).unwrap();
    }

    /// Sans LinkedIn relié, rien ne part et rien ne change : le post reste à publier à la main.
    #[tokio::test]
    async fn nothing_leaves_without_a_linked_account() {
        let ws = workspace("unlinked");
        let past = (Utc::now() - Duration::minutes(30)).with_timezone(&chrono_tz::Europe::Paris).format("%Y-%m-%dT%H:%M");
        write(&ws, "p1", &format!("status: ready\nslot: {past}\n"));
        let before = std::fs::read_to_string(ws.game_dir("g").join("drafts/p1.md")).unwrap();
        let d = drafts::list(&ws).unwrap().into_iter().find(|d| d.id == "p1").unwrap();
        assert!(d.post && !d.auto);
        let mut log = Logger::new(&ws);
        assert!(!run(&ws, chrono_tz::Europe::Paris, &mut log).await.unwrap());
        assert_eq!(std::fs::read_to_string(ws.game_dir("g").join("drafts/p1.md")).unwrap(), before);
        let _ = std::fs::remove_dir_all(&ws.root);
    }

    /// Compte relié (jeton factice) : un envoi interrompu et un créneau manqué s'arrêtent sans rien
    /// envoyer, un post à venir attend. Aucun de ces cas n'appelle LinkedIn.
    #[tokio::test]
    async fn interrupted_and_missed_posts_stop_without_sending() {
        let ws = workspace("linked");
        config::save_secret(&ws, "LINKEDIN_CLIENT_ID", "id").unwrap();
        config::save_secret(&ws, "LINKEDIN_CLIENT_SECRET", "secret").unwrap();
        let conn = connections::Connection { name: "T".into(), id: Some("abc".into()), handle: None, at: Utc::now(), expires: None, scopes: vec![] };
        connections::save(&ws, "linkedin", "g", "jeton-factice", conn).unwrap();
        let at = |m: i64| (Utc::now() + Duration::minutes(m)).with_timezone(&chrono_tz::Europe::Paris).format("%Y-%m-%dT%H:%M").to_string();
        write(&ws, "cut", &format!("status: ready\nslot: {}\nsending: 2026-12-08T08:00:00Z\n", at(-20)));
        write(&ws, "late", &format!("status: ready\nslot: {}\nnote: réseau\n", at(-8 * 60)));
        write(&ws, "later", &format!("status: ready\nslot: {}\n", at(120)));
        let mut log = Logger::new(&ws);
        assert!(run(&ws, chrono_tz::Europe::Paris, &mut log).await.unwrap());
        let all = drafts::list(&ws).unwrap();
        let d = |id: &str| all.iter().find(|d| d.id == id).unwrap().clone();
        assert!(d("cut").auto && !d("cut").sending && d("cut").error.unwrap().contains("interrompu"));
        let late = d("late").error.unwrap();
        assert!(late.contains("créneau manqué") && late.contains("réseau"));
        assert!(d("later").error.is_none() && !d("later").sending && d("later").status == "ready");
        // Une fois arrêtés, les passages suivants n'y touchent plus.
        assert!(!run(&ws, chrono_tz::Europe::Paris, &mut log).await.unwrap());
        let _ = std::fs::remove_dir_all(&ws.root);
    }

    /// Un nouvel état efface la trace de l'envoi précédent.
    #[test]
    fn a_new_status_clears_the_send_trace() {
        let ws = workspace("trace");
        write(&ws, "p2", "status: ready\nslot: 2026-12-08T08:00\nsending: x\nerror: refusé\nnote: essai\n");
        let d = drafts::list(&ws).unwrap().into_iter().find(|d| d.id == "p2").unwrap();
        assert!(d.sending && d.error.as_deref() == Some("refusé") && d.note.as_deref() == Some("essai"));
        textposts::set_status(&ws, "g", "p2", "draft", None, None).unwrap();
        let d = drafts::list(&ws).unwrap().into_iter().find(|d| d.id == "p2").unwrap();
        assert!(!d.sending && d.error.is_none() && d.note.is_none() && d.status == "draft");
        let _ = std::fs::remove_dir_all(&ws.root);
    }
}
