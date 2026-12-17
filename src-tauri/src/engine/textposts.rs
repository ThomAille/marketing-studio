//! Posts texte et carrousels : des brouillons (drafts/) dont le canal est un réseau (linkedin, instagram…).
//! En plus de l'en-tête des brouillons :
//! ---
//! channel: linkedin
//! format: text | carousel
//! slot: 2026-12-08T08:00        (heure locale du studio ; absent = le prochain créneau libre du projet)
//! when: stock | maintenant      (à la place d'une heure : voir moment.rs)
//! outside: oui                  (programmé par l'utilisateur dans l'app du réseau, à l'heure de `slot`)
//! status: draft | ready | done  (ready = validé, attend son heure)
//! published: 2026-12-08T08:04+01:00
//! ---
//! Un carrousel : la légende, puis une diapositive par bloc séparé par une ligne `---` :
//! un surtitre facultatif, le titre en `# …`, puis le texte. Une ligne `![description](@generated/x.png)`
//! place une image dans la diapositive ; `![description]()` en demande une.
//! C'est l'ancien format : un carrousel a maintenant sa maquette à côté (<id>.slides.json, voir carousel/),
//! et l'ancien format n'est plus que lu (il devient une maquette à la première retouche).

use anyhow::{anyhow, bail, Result};
use chrono::{DateTime, Duration, NaiveDateTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

use super::config::{self, AUTO_PLATFORMS};
use super::drafts::Draft;
use super::moment::{self, Choice, When};
use super::plan::LEAD_MINUTES;
use super::time::slot_instants;
use super::workspace::Workspace;

/// Jusqu'où l'on place les brouillons sans créneau.
const HORIZON_DAYS: i64 = 90;

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Slide {
    pub kicker: String,
    pub title: String,
    pub body: String,
    /// Image de la diapositive, comme le brouillon la désigne (`@generated/…`, `@medias/…`).
    pub image: Option<String>,
    /// Ce que l'image montre (ou doit montrer) : la consigne donnée à Codex.
    pub image_prompt: String,
    /// Chemin du fichier de l'image, s'il existe (rempli par drafts::list).
    pub image_src: Option<String>,
}

/// Ligne d'image Markdown `![description](chemin)` : (description, chemin, vide si l'image est à faire).
pub fn image_line(line: &str) -> Option<(String, String)> {
    let l = line.trim();
    let rest = l.strip_prefix("![")?.strip_suffix(')')?;
    let (alt, path) = rest.split_once("](")?;
    Some((alt.trim().to_string(), path.trim().to_string()))
}

/// Le brouillon est un post pour un réseau (pas un commentaire, une annonce Discord ou un article).
pub fn is_post(channel: &str) -> bool {
    AUTO_PLATFORMS.contains(&channel)
}

/// Légende et diapositives d'un carrousel.
pub fn split_slides(body: &str) -> (String, Vec<Slide>) {
    let mut chunks: Vec<Vec<&str>> = vec![Vec::new()];
    for line in body.lines() {
        if line.trim() == "---" {
            chunks.push(Vec::new());
        } else {
            chunks.last_mut().unwrap().push(line);
        }
    }
    let caption = chunks.remove(0).join("\n").trim().to_string();
    let slides = chunks
        .into_iter()
        .map(|lines| {
            let picture = lines.iter().find_map(|l| image_line(l));
            let lines: Vec<&str> = lines.into_iter().filter(|l| image_line(l).is_none()).skip_while(|l| l.trim().is_empty()).collect();
            let title_at = lines.iter().position(|l| l.trim_start().starts_with("# "));
            let clean = |s: &str| s.trim().trim_matches('*').trim().to_string();
            let (image_prompt, image) = picture.map(|(alt, path)| (alt, Some(path).filter(|p| !p.is_empty()))).unwrap_or_default();
            match title_at {
                Some(i) => Slide {
                    kicker: lines[..i].iter().map(|l| clean(l)).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" "),
                    title: lines[i].trim_start().trim_start_matches("# ").trim().to_string(),
                    body: lines[i + 1..].join("\n").trim().to_string(),
                    image,
                    image_prompt,
                    image_src: None,
                },
                None => Slide {
                    kicker: String::new(),
                    title: lines.first().map(|l| clean(l)).unwrap_or_default(),
                    body: lines.iter().skip(1).copied().collect::<Vec<_>>().join("\n").trim().to_string(),
                    image,
                    image_prompt,
                    image_src: None,
                },
            }
        })
        .filter(|s| !s.title.is_empty() || !s.body.is_empty() || s.image.is_some() || !s.image_prompt.is_empty())
        .collect();
    (caption, slides)
}

/// Heure écrite dans l'en-tête : locale (« 2026-12-08T08:00 », « 2026-12-08 08:00 ») ou avec fuseau.
pub fn parse_slot(tz: Tz, s: &str) -> Option<DateTime<Utc>> {
    let s = s.trim();
    if let Ok(t) = DateTime::parse_from_rfc3339(s) {
        return Some(t.with_timezone(&Utc));
    }
    ["%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S"]
        .iter()
        .find_map(|f| NaiveDateTime::parse_from_str(s, f).ok())
        .and_then(|n| tz.from_local_datetime(&n).earliest())
        .map(|t| t.with_timezone(&Utc))
}

/// Ce que l'en-tête dit d'un brouillon, pour le placer.
pub struct Raw {
    pub slot: Option<String>,
    pub published: Option<String>,
    pub created: Option<DateTime<Utc>>,
}

fn show(d: &mut Draft, tz: Tz, t: DateTime<Utc>, planned: bool) {
    let local = t.with_timezone(&tz);
    d.slot = Some(local.to_rfc3339());
    d.local_date = Some(local.format("%Y-%m-%d").to_string());
    d.local_time = Some(local.format("%H:%M").to_string());
    d.planned = planned;
}

/// Donne une heure à chaque post : la sienne, sinon le prochain créneau libre de son projet (les plus
/// anciens brouillons d'abord) ; un post publié garde son heure de publication, un post en stock n'en a pas.
/// `free` : le créneau qu'il prendrait en choisissant le prochain libre. Les créneaux d'un projet qui fait des
/// vidéos et publie seul sont ceux de ses vidéos ; là où l'utilisateur valide, ils se partagent.
pub fn place(ws: &Workspace, drafts: &mut [Draft], raw: &HashMap<(String, String), Raw>, now: DateTime<Utc>) -> Result<()> {
    let studio = config::load_studio(ws)?;
    let tz = super::time::parse_tz(&studio.timezone)?;
    let mut by_game: HashMap<String, Vec<usize>> = HashMap::new();
    for (i, d) in drafts.iter().enumerate() {
        if d.post {
            by_game.entry(d.game_id.clone()).or_default().push(i);
        }
    }
    for (game_id, idx) in by_game {
        let mut taken: HashSet<DateTime<Utc>> = HashSet::new();
        let mut floating = Vec::new();
        for &i in &idx {
            let r = raw.get(&(game_id.clone(), drafts[i].id.clone()));
            let fixed = r.and_then(|r| r.slot.as_deref()).and_then(|s| parse_slot(tz, s));
            let published = r.and_then(|r| r.published.as_deref()).and_then(|s| parse_slot(tz, s));
            // Programmé dans l'app du réseau : son heure passée, il est en ligne.
            if drafts[i].outside && drafts[i].status == "ready" && fixed.is_some_and(|t| t <= now) {
                drafts[i].status = "done".into();
            }
            match (drafts[i].status.as_str(), fixed, published) {
                ("done", f, p) => {
                    if let Some(t) = p.or(f) {
                        show(&mut drafts[i], tz, t, false);
                    }
                }
                (_, Some(t), _) => {
                    taken.insert(t);
                    show(&mut drafts[i], tz, t, false);
                }
                // En stock, ou « maintenant » dès qu'il sera validé : aucun créneau à lui garder.
                _ if drafts[i].when.is_some() => {}
                _ => floating.push((r.and_then(|r| r.created), drafts[i].id.clone(), i)),
            }
        }
        if idx.iter().all(|&i| drafts[i].status == "done") {
            continue;
        }
        let Ok(game) = config::load_game(ws, &game_id) else {
            continue;
        };
        let until = now + Duration::days(HORIZON_DAYS);
        if game.makes_videos() {
            if !moment::shares_slots(&game) {
                continue;
            }
            taken.extend(moment::video_slots(ws, tz, &game, now, until));
        }
        floating.sort();
        let mut free = slot_instants(tz, &game.slots, now + Duration::minutes(LEAD_MINUTES), until)?.into_iter().filter(|t| !taken.contains(t));
        // Les réseaux d'un même post (twins.rs) partent ensemble : un seul créneau pour tous.
        let mut given: HashMap<String, DateTime<Utc>> = HashMap::new();
        for (_, _, i) in floating {
            let twin = drafts[i].twins.iter().find_map(|t| given.get(&t.id).copied());
            match twin.or_else(|| free.next()) {
                Some(t) => {
                    given.insert(drafts[i].id.clone(), t);
                    show(&mut drafts[i], tz, t, true);
                    drafts[i].free = drafts[i].slot.clone();
                }
                None => break,
            }
        }
        let next = free.next().map(|t| t.with_timezone(&tz).to_rfc3339());
        for i in idx {
            if drafts[i].status != "done" && !drafts[i].planned {
                drafts[i].free = next.clone();
            }
        }
    }
    Ok(())
}

fn header_slot(tz: Tz, t: DateTime<Utc>) -> Option<String> {
    Some(t.with_timezone(&tz).format("%Y-%m-%dT%H:%M").to_string())
}

/// Le moment souhaité d'un post pas encore validé.
pub fn wish(ws: &Workspace, tz: Tz, game_id: &str, id: &str, c: Choice) -> Result<()> {
    let (slot, when) = match c {
        Choice::Free | Choice::Last => (None, None),
        Choice::Is(When::At(t)) => (header_slot(tz, t), None),
        Choice::Is(w) => (None, Some(w.text())),
    };
    let fields = [("slot", slot), ("when", when)];
    super::drafts::update_header(ws, game_id, id, &fields)?;
    super::twins::spread(ws, game_id, id, &fields)
}

/// Un nouvel état repart de zéro pour l'envoi automatique ; un envoi manqué sur le téléphone se retente
/// (les images déjà envoyées restent bonnes : seule une retouche les refait, phone.rs).
fn fresh(status: &str) -> Vec<(&'static str, Option<String>)> {
    vec![("status", Some(status.to_string())), ("sending", None), ("error", None), ("note", None), ("phone_error", None), ("outside", None)]
}

/// Valide un post : il part à cette heure, qui ne bouge plus, ou reste en stock (`None`). Vaut pour tous ses réseaux.
pub fn ready(ws: &Workspace, tz: Tz, game_id: &str, id: &str, at: Option<DateTime<Utc>>) -> Result<()> {
    let mut fields = fresh("ready");
    fields.push(("slot", at.and_then(|t| header_slot(tz, t))));
    fields.push(("when", at.is_none().then(|| When::Stock.text())));
    super::drafts::update_header(ws, game_id, id, &fields)?;
    super::twins::spread(ws, game_id, id, &fields)
}

/// L'utilisateur l'a programmé lui-même dans l'app de son réseau : il s'y publiera à cette heure, sans l'app.
pub fn outside(ws: &Workspace, tz: Tz, game_id: &str, id: &str, at: DateTime<Utc>) -> Result<()> {
    let mut fields = fresh("ready");
    fields.extend([("slot", header_slot(tz, at)), ("when", None), ("outside", Some("oui".to_string()))]);
    super::drafts::update_header(ws, game_id, id, &fields)
}

/// Valide un post (il attend son heure), le remet à relire, ou le marque publié.
/// En validant, l'heure prévue est écrite dans l'en-tête : elle ne bouge plus.
pub fn set_status(ws: &Workspace, game_id: &str, id: &str, status: &str, slot: Option<&str>, url: Option<&str>) -> Result<()> {
    if !["draft", "ready", "done"].contains(&status) {
        bail!("État inconnu : {status}");
    }
    let studio = config::load_studio(ws)?;
    let tz = super::time::parse_tz(&studio.timezone)?;
    let before = super::drafts::one(ws, game_id, id)?.status;
    let mut fields = fresh(status);
    match status {
        "ready" => {
            let t = slot.and_then(|s| parse_slot(tz, s)).ok_or_else(|| anyhow!("Ce post n'a pas d'heure : ajoute un créneau au projet ou choisis une heure"))?;
            return ready(ws, tz, game_id, id, Some(t));
        }
        "done" => {
            fields.push(("when", None));
            fields.push(("published", Some(Utc::now().with_timezone(&tz).to_rfc3339())));
            if let Some(u) = url.map(str::trim).filter(|u| !u.is_empty()) {
                if !(u.starts_with("https://") || u.starts_with("http://")) {
                    bail!("Adresse du post : elle commence par https://");
                }
                fields.push(("url", Some(u.to_string())));
            }
        }
        _ => fields.push(("published", None)),
    }
    super::drafts::update_header(ws, game_id, id, &fields)?;
    // Valider ou remettre à relire vaut pour tous les réseaux du post ; publié, il ne l'est que sur le sien.
    if status != "done" && before != "done" {
        super::twins::spread(ws, game_id, id, &fields)?;
    }
    Ok(())
}

/// Enregistre le texte retouché (et l'heure, si elle change).
pub fn save(ws: &Workspace, game_id: &str, id: &str, title: &str, body: &str, slot: Option<&str>) -> Result<()> {
    let studio = config::load_studio(ws)?;
    let tz = super::time::parse_tz(&studio.timezone)?;
    let mut fields: Vec<(&str, Option<String>)> = Vec::new();
    if !title.trim().is_empty() {
        fields.push(("title", Some(title.split_whitespace().collect::<Vec<_>>().join(" "))));
    }
    if let Some(s) = slot {
        let t = if s.trim().is_empty() { None } else { Some(parse_slot(tz, s).ok_or_else(|| anyhow!("Heure invalide : {s}"))?) };
        fields.push(("slot", t.and_then(|t| header_slot(tz, t))));
        fields.push(("when", None));
    }
    super::drafts::update(ws, game_id, id, &fields, Some(body))?;
    // Le titre et l'heure valent pour tous les réseaux du post ; le texte reste à chacun.
    super::twins::spread(ws, game_id, id, &fields)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn carousel_slides_and_caption() {
        let body = "Le bilan de la semaine ↓\n\n---\n**Bilan · semaine 1**\n# 27 vidéos en 7 jours\nChiffres à l'appui.\n---\n# Le contexte\nUn jeu, zéro budget.\n\nComptes ouverts le 29 novembre.\n---\nSans titre\nune ligne\n";
        let (caption, slides) = split_slides(body);
        assert_eq!(caption, "Le bilan de la semaine ↓");
        assert_eq!(slides.len(), 3);
        assert_eq!(slides[0], Slide { kicker: "Bilan · semaine 1".into(), title: "27 vidéos en 7 jours".into(), body: "Chiffres à l'appui.".into(), ..Default::default() });
        assert_eq!(slides[1].body, "Un jeu, zéro budget.\n\nComptes ouverts le 29 novembre.");
        assert_eq!(slides[2].title, "Sans titre");
        let (only, none) = split_slides("Juste un texte.");
        assert_eq!((only.as_str(), none.len()), ("Juste un texte.", 0));
    }

    #[test]
    fn slide_images_requested_or_given() {
        let body = "Légende\n---\n# Un\nTexte un\n![Un château à l'aube]()\n---\n# Deux\n![](@medias/capture.png)\nTexte deux\n---\n# Trois\n";
        let (_, slides) = split_slides(body);
        assert_eq!((slides[0].image.as_deref(), slides[0].image_prompt.as_str(), slides[0].body.as_str()), (None, "Un château à l'aube", "Texte un"));
        assert_eq!((slides[1].image.as_deref(), slides[1].body.as_str()), (Some("@medias/capture.png"), "Texte deux"));
        assert_eq!(slides[2].image, None);
    }

    #[test]
    fn posts_take_free_slots_and_keep_them_once_validated() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-textposts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("config/games")).unwrap();
        std::fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::editor::blank_form();
        form.name = "Perso".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.days = vec![1, 2, 3, 4, 5, 6, 7];
        form.time = "08:00".into();
        let id = super::super::editor::save(&ws, &form).unwrap();
        let dir = ws.game_dir(&id).join("drafts");
        std::fs::create_dir_all(&dir).unwrap();
        let tz: Tz = config::load_studio(&ws).unwrap().timezone.parse().unwrap();
        let tomorrow = (Utc::now() + Duration::days(1)).with_timezone(&tz).format("%Y-%m-%d").to_string();
        let write = |name: &str, extra: &str| {
            std::fs::write(dir.join(format!("{name}.md")), format!("---\nchannel: linkedin\ntitle: {name}\n{extra}status: draft\n---\n\nTexte de {name}.\n")).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(20));
        };
        write("a-premier", "");
        write("b-fixe", &format!("slot: {tomorrow}T08:00\n"));
        write("c-second", "");
        std::fs::write(dir.join("annonce.md"), "---\nchannel: discord\ntitle: Annonce\nstatus: draft\n---\n\nSalut\n").unwrap();
        let list = super::super::drafts::list(&ws).unwrap();
        let get = |n: &str| list.iter().find(|d| d.id == n).unwrap().clone();
        let (a, b, c) = (get("a-premier"), get("b-fixe"), get("c-second"));
        assert!(!get("annonce").post && get("annonce").slot.is_none());
        assert_eq!(b.local_date.as_deref(), Some(tomorrow.as_str()));
        assert!(!b.planned && a.planned && c.planned);
        assert!(a.slot < c.slot, "le plus ancien d'abord");
        assert!(a.slot != b.slot && c.slot != b.slot, "le créneau fixé est pris");
        // Valider fixe l'heure ; publier la remplace par l'heure de publication.
        set_status(&ws, &id, "c-second", "ready", c.slot.as_deref(), None).unwrap();
        let c2 = super::super::drafts::list(&ws).unwrap().into_iter().find(|d| d.id == "c-second").unwrap();
        assert_eq!((c2.status.as_str(), c2.planned, c2.local_time.as_deref()), ("ready", false, Some("08:00")));
        assert!(set_status(&ws, &id, "a-premier", "ready", None, None).is_err());
        save(&ws, &id, "a-premier", "Nouveau titre", "Texte retouché.", None).unwrap();
        let text = std::fs::read_to_string(dir.join("a-premier.md")).unwrap();
        assert!(text.contains("title: Nouveau titre") && text.contains("channel: linkedin") && text.ends_with("Texte retouché.\n"));
        set_status(&ws, &id, "a-premier", "done", None, Some("https://www.linkedin.com/feed/update/1")).unwrap();
        let a2 = super::super::drafts::list(&ws).unwrap().into_iter().find(|d| d.id == "a-premier").unwrap();
        assert_eq!(a2.status, "done");
        assert_eq!(a2.local_date, Some(Utc::now().with_timezone(&tz).format("%Y-%m-%d").to_string()));
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn slot_formats() {
        let tz: Tz = "Europe/Paris".parse().unwrap();
        let want = Utc.with_ymd_and_hms(2026, 12, 8, 7, 0, 0).unwrap();
        assert_eq!(parse_slot(tz, "2026-12-08T08:00"), Some(want));
        assert_eq!(parse_slot(tz, "2026-12-08 08:00"), Some(want));
        assert_eq!(parse_slot(tz, "2026-12-08T08:00:00+01:00"), Some(want));
        assert_eq!(parse_slot(tz, "mardi"), None);
    }
}
