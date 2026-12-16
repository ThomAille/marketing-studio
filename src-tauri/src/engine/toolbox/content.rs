//! `studio contenus` et `studio retirer` : les contenus d'un projet tels que l'utilisateur les voit dans la
//! page Contenus, et le seul geste de l'assistant pour en retirer un.

use anyhow::{bail, Result};
use chrono::{DateTime, Utc};

use super::cli::{parse, project};
use crate::engine::workspace::Workspace;
use crate::engine::{atelier, config, drafts, time};

const LIST: &str = "studio contenus <projet>";
const WITHDRAW: &str = "studio retirer <projet> <contenu>";

/// Ce que l'assistant sait des contenus, dans ses consignes.
pub fn rules(p: &str) -> String {
    format!(
        "Les contenus, tels que l'utilisateur les voit (page Contenus : Idées, Iris écrit, À valider, Prêts, Publiés) :
- `studio contenus {p}` te donne la même liste, avec la colonne de chacun, sa date et le début de sa légende. Lance-la avant de \
répondre à « je ne retrouve pas », « il y a un doublon », « où est ma version », et avant de retirer quoi que ce soit.
- Il ne connaît ni les identifiants ni les fichiers : ne dis jamais « bis » ou « bis-2 ». Désigne un contenu par son accroche, sa \
colonne, sa date et sa légende. Validée, une vidéo passe dans « Prêts » avec la date de son créneau.
- Un contenu n'a qu'une fiche, et le modifier en fait une nouvelle version, même déjà publié. L'app s'en charge : elle garde toutes \
les versions (menu en haut de l'éditeur), et une fois la nouvelle validée, c'est elle qui part. Ne crée donc jamais de copie ni de \
second post pour retoucher une vidéo. Depuis Discuter, tu peux changer une vidéo de posts.json pas encore partie ; pour une vidéo \
publiée, dis-lui de l'ouvrir d'un clic dans Contenus : c'est dans sa conversation que tu la retouches.
- S'il te redonne une vidéo déjà faite ici (un fichier joint, « reprends celle de l'autre jour »), elle existe sans doute encore : \
retrouve-la dans cette liste et dis-lui où l'ouvrir pour la retoucher. Ne la recrée pas, et ne remets jamais dans posts.json une ancienne \
copie du post (sauvegarde, /tmp) : elle repartirait dans son ancienne version, à côté de celle qu'il a travaillée. - N'efface, ne déplace et ne renomme jamais un fichier de contenu (atelier/, drafts/, posts.json, data/) : il en resterait la moitié. \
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
    for column in ["Iris écrit", "À valider", "Prêts", "Publiés"] {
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
                _ => "Prêts",
            },
            id: c.id.clone(),
            format: "vidéo".into(),
            title: plain(&c.hook),
            when: match (c.status.as_str(), c.slot.or(c.planned)) {
                ("pending", _) => "attend son accord".into(),
                ("failed", _) => "l'envoi a échoué".into(),
                ("published", Some(t)) => format!("publiée le {}", day(t)),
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
            (Some(date), time) => format!("{date} {}", time.as_deref().unwrap_or_default()).trim().to_string(),
            _ => String::new(),
        };
        let text = if d.caption.trim().is_empty() { &d.body } else { &d.caption };
        out.push(Row {
            column: match d.status.as_str() {
                "done" => "Publiés",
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

pub fn withdraw(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &[], &[])?;
    let game = project(ws, a.pos.first(), WITHDRAW)?;
    let [_, id] = a.pos.as_slice() else { bail!("Usage : {WITHDRAW} (un seul contenu à la fois ; son id : {LIST})") };
    let done = tokio::runtime::Runtime::new()?.block_on(atelier::withdraw(ws, &game.id, id))?;
    println!("{done}");
    Ok(0)
}
