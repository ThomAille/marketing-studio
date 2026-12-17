//! `studio contenus`, `studio quand` et `studio retirer` : les contenus d'un projet tels que l'utilisateur les
//! voit dans la page Contenus, le moment que l'assistant leur note, et son seul geste pour en retirer un.

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};

use super::cli::{parse, project};
use crate::engine::workspace::Workspace;
use crate::engine::{approval, atelier, config, drafts, moment, time};

const LIST: &str = "studio contenus <projet>";
const WHEN: &str = "studio quand <projet> <contenu> maintenant|libre|stock|2026-12-18T18:00";
const WITHDRAW: &str = "studio retirer <projet> <contenu>";

/// Ce que l'assistant sait des contenus, dans ses consignes.
pub fn rules(p: &str) -> String {
    format!(
        "Les contenus, tels que l'utilisateur les voit (page Contenus : Idées, Iris écrit, À valider, En stock, Prêts, Publiés) :
- `studio contenus {p}` te donne la même liste, avec la colonne de chacun, sa date et le début de sa légende. Lance-la avant de \
répondre à « je ne retrouve pas », « il y a un doublon », « où est ma version », et avant de retirer quoi que ce soit.
- Il ne connaît ni les identifiants ni les fichiers : ne dis jamais « bis » ou « bis-2 ». Désigne un contenu par son accroche, sa \
colonne, sa date et sa légende. Validé, un contenu passe dans « Prêts » avec sa date, ou « En stock » s'il n'en a pas.
- Le moment se choisit de la même façon pour tous les formats : maintenant, le prochain créneau libre, une date précise, ou en stock \
(validé, sans date : rien ne part, l'utilisateur l'envoie sur son téléphone, le programme lui-même dans l'app du réseau ou lui donne une \
date quand il veut). Quand il veut publier tout de suite, changer l'heure ou avancer plusieurs contenus, note son choix : \
`studio quand {p} <contenu> maintenant` (ou `libre`, `stock`, `2026-12-18T18:00`). Ça ne valide rien : dis-lui ensuite de relire et de \
cliquer sur « Valider », le bouton montre ce moment. Un contenu déjà validé, c'est lui qui le change : « Changer le moment » en haut de \
l'éditeur. Ne réponds jamais qu'il faut attendre le prochain créneau.
- S'il veut préparer plusieurs contenus d'un coup ou se faire une réserve, propose le stock : écris-les l'un après l'autre (chacun \
son idée, tu n'attends pas sa réponse entre deux), note `stock` sur chacun, puis donne-lui la liste à relire.
- Un contenu n'a qu'une fiche, et le modifier en fait une nouvelle version, même déjà publié. L'app s'en charge : elle garde toutes \
les versions (menu en haut de l'éditeur), et une fois la nouvelle validée, c'est elle qui part. Ne crée donc jamais de copie ni de \
second post pour retoucher une vidéo. Depuis Discuter, tu peux changer une vidéo de posts.json pas encore partie ; pour une vidéo \
publiée, dis-lui de l'ouvrir d'un clic dans Contenus : c'est dans sa conversation que tu la retouches.
- S'il te redonne une vidéo déjà faite ici (un fichier joint, « reprends celle de l'autre jour »), elle existe sans doute encore : \
retrouve-la dans cette liste et dis-lui où l'ouvrir pour la retoucher. Ne la recrée pas, et ne remets jamais dans posts.json une ancienne \
copie du post (sauvegarde, /tmp) : elle repartirait dans son ancienne version, à côté de celle qu'il a travaillée.
- N'efface, ne déplace et ne renomme jamais un fichier de contenu (atelier/, drafts/, posts.json, data/) : il en resterait la moitié. \
S'il te demande d'en supprimer un, dis lequel avec sa colonne, sa date et sa légende, vérifie que ce n'est pas la version qu'il vient de \
travailler, puis `studio retirer {p} <contenu>` : tout part à la corbeille de l'app.
- N'écris jamais dans data/state.json ni data/atelier/ : c'est l'app qui y note ce qui est validé, programmé et publié."
    )
}

struct Row {
    column: &'static str,
    id: String,
    format: String,
    title: String,
    when: String,
    caption: String,
    note: String,
}

pub fn list(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &[], &[])?;
    let game = project(ws, a.pos.first(), LIST)?;
    let rows = rows(ws, &game.id)?;
    if rows.is_empty() {
        println!("Aucun contenu dans {}.", game.id);
    }
    for column in ["Iris écrit", "À valider", "En stock", "Prêts", "Publiés"] {
        let of: Vec<&Row> = rows.iter().filter(|r| r.column == column).collect();
        if of.is_empty() {
            continue;
        }
        println!("{column} ({})", of.len());
        for r in of {
            let extra: Vec<&str> = [r.when.as_str(), r.note.as_str()].into_iter().filter(|s| !s.is_empty()).collect();
            println!("  {} · « {} » · {}\n    légende : {}\n    id : {}", r.format, r.title, extra.join(" · "), r.caption, r.id);
        }
    }
    Ok(0)
}

fn rows(ws: &Workspace, p: &str) -> Result<Vec<Row>> {
    let tz = time::parse_tz(&config::load_studio(ws)?.timezone)?;
    let day = |t: DateTime<Utc>| t.with_timezone(&tz).format("%d/%m/%Y %H:%M").to_string();
    let plain = |hook: &str| hook.replace('*', "").split_whitespace().collect::<Vec<_>>().join(" ");
    let l = atelier::list(ws, p)?;
    let mut out = Vec::new();
    let out_before = |t: Option<DateTime<Utc>>| t.map(|t| format!("déjà publiée le {}", day(t))).unwrap_or_default();
    for d in l.drafts.iter().filter(|d| d.shown) {
        let written = d.post_id.is_some() || (d.hook.is_some() && d.scenes > 0);
        let notes = [
            out_before(d.published),
            d.leaving.map(|t| format!("pas encore validée : la version d'avant part le {}", day(t))).unwrap_or_default(),
        ];
        out.push(Row {
            column: if written { "À valider" } else { "Iris écrit" },
            id: d.id.clone(),
            format: "vidéo".into(),
            title: d.hook.as_deref().map(plain).unwrap_or_else(|| "pas encore écrite".into()),
            when: d.updated_at.map(|t| format!("modifiée le {}", day(t))).unwrap_or_default(),
            caption: d.caption.clone(),
            note: notes.into_iter().filter(|n| !n.is_empty()).collect::<Vec<_>>().join(" · "),
        });
    }
    let mut calendar: Vec<_> = l.calendar.iter().filter(|c| c.shown).collect();
    calendar.sort_by_key(|c| c.slot.or(c.planned));
    for c in calendar {
        out.push(Row {
            column: match c.status.as_str() {
                "pending" => "À valider",
                "published" => "Publiés",
                "stock" => "En stock",
                _ => "Prêts",
            },
            id: c.id.clone(),
            format: "vidéo".into(),
            title: plain(&c.hook),
            when: match (c.status.as_str(), c.slot.or(c.planned)) {
                ("pending", _) => "attend son accord".into(),
                ("failed", _) => "l'envoi a échoué".into(),
                ("published", Some(t)) => format!("publiée le {}", day(t)),
                ("stock", _) => c.missed.map_or_else(|| "sans date".into(), |t| format!("sa date est passée sans qu'elle parte : {}", day(t))),
                (_, Some(t)) if c.outside => format!("programmée par l'utilisateur dans l'app du réseau, le {}", day(t)),
                (_, Some(t)) => format!("prévue le {}", day(t)),
                _ => "en attente d'un créneau libre".into(),
            },
            caption: c.caption.clone(),
            note: if c.status == "published" { String::new() } else { out_before(c.published) },
        });
    }
    for d in drafts::list(ws)?.into_iter().filter(|d| d.game_id == p && d.post) {
        let empty = if d.format == "text" { d.body.trim().is_empty() } else { d.slides.is_empty() };
        let when = match (&d.local_date, &d.local_time) {
            (Some(date), time) => format!("{}{date} {}", if d.outside { "programmé par l'utilisateur dans l'app du réseau, " } else { "" }, time.as_deref().unwrap_or_default()).trim().to_string(),
            _ if d.when.as_deref() == Some("maintenant") => "part dès qu'il est validé".into(),
            _ if d.when.is_some() => "sans date".into(),
            _ => String::new(),
        };
        let text = if d.caption.trim().is_empty() { &d.body } else { &d.caption };
        out.push(Row {
            column: match d.status.as_str() {
                "done" => "Publiés",
                "ready" if d.when.as_deref() == Some("stock") => "En stock",
                "ready" => "Prêts",
                _ if empty => "Iris écrit",
                _ => "À valider",
            },
            format: match d.format.as_str() {
                "carousel" => "carrousel",
                "image" => "image",
                "story" => "story",
                _ => "post texte",
            }
            .into(),
            title: d.title.clone(),
            when,
            caption: text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(70).collect(),
            note: d.channel.clone(),
            id: d.id,
        });
    }
    Ok(out)
}

/// Note quand un contenu partira une fois validé. Valider, et changer ce que l'utilisateur a validé, reste son
/// geste ; là où l'app publie seule, l'assistant peut déplacer une vidéo de la file, sauf la faire partir.
pub fn when(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &[], &[])?;
    let game = project(ws, a.pos.first(), WHEN)?;
    let [_, id, wanted] = a.pos.as_slice() else { bail!("Usage : {WHEN} (son id : {LIST})") };
    if moment::is_validated(ws, &game.id, id)? {
        if approval::needed(&game) || !moment::is_video(ws, &game.id, id) {
            bail!("Ce contenu est déjà validé : c'est à l'utilisateur de changer son moment (« Changer le moment », en haut de l'éditeur)");
        }
        if wanted == "maintenant" {
            bail!("La publier maintenant est un geste de l'utilisateur : « Changer le moment » puis « Publier maintenant », en haut de l'éditeur");
        }
    }
    let set = tokio::runtime::Runtime::new()?.block_on(moment::set(ws, &game.id, id, Some(wanted), false))?;
    println!("{}", if set.validated { "C'est changé." } else { "C'est noté : le bouton « Valider » de ce contenu montre ce moment. Rien ne part avant ce clic." });
    Ok(0)
}

pub fn withdraw(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &[], &[])?;
    let game = project(ws, a.pos.first(), WITHDRAW)?;
    let [_, id] = a.pos.as_slice() else { bail!("Usage : {WITHDRAW} (un seul contenu à la fois ; son id : {LIST})") };
    let done = tokio::runtime::Runtime::new()?.block_on(atelier::withdraw(ws, &game.id, id))?;
    println!("{done}");
    Ok(0)
}
