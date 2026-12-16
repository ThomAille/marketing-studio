//! Retirer un contenu, en un seul geste (bouton « Retirer » de l'éditeur, `studio retirer`) : la vidéo, son
//! suivi, sa conversation et sa place dans le calendrier, ou le brouillon et ses versions. Tout part dans
//! data/trash. Ce qui est déjà sorti reste : on ne retire alors que la nouvelle version en cours.

use anyhow::{bail, Result};
use std::fs;

use super::super::workspace::Workspace;
use super::super::{config, drafts, pipeline, state};
use super::content::{is_published, same_post, unschedule};
use super::{check_project, exists, linked_post, remove, work_post};

/// Retire le contenu `id` (une vidéo de l'atelier ou de la file d'attente, ou un brouillon) ; dit ce qui a été fait.
pub async fn withdraw(ws: &Workspace, project: &str, id: &str) -> Result<String> {
    check_project(ws, project)?;
    let posts = config::load_posts(ws, project).unwrap_or_default();
    let linked = |v: &str| linked_post(ws, project, v);
    let video = if exists(ws, project, id) { Some(id.to_string()) } else { super::list(ws, project)?.drafts.into_iter().find(|d| d.post_id.as_deref() == Some(id)).map(|d| d.id) };
    let post_id = video.as_deref().map_or(Some(id.to_string()), linked);
    let post = posts.iter().find(|p| Some(&p.id) == post_id.as_ref());
    if video.is_none() && post.is_none() {
        let d = drafts::one(ws, project, id)?;
        if d.status == "done" {
            bail!("« {} » est déjà publié : il reste dans les contenus.", d.title);
        }
        drafts::remove(ws, project, id)?;
        return Ok(format!("« {} » est à la corbeille de l'app (data/trash).", d.title));
    }
    if let Some(post) = post {
        if is_published(&state::load(ws)?, project, &post.id) {
            let newer = video.as_deref().filter(|v| work_post(ws, project, v).is_ok_and(|w| !serde_json::to_value(w).is_ok_and(|w| same_post(&w, post))));
            let Some(video) = newer else {
                bail!("« {} » est déjà publiée : elle reste dans les contenus.", post.hook);
            };
            remove(ws, project, video)?;
            return Ok("La nouvelle version est à la corbeille de l'app (data/trash). La vidéo publiée reste dans les contenus.".into());
        }
        if let Some(next) = posts.iter().find(|p| p.after.as_deref() == Some(post.id.as_str())) {
            bail!("« {} » doit partir après celle-ci (`after`) : retire d'abord ce lien.", next.hook);
        }
        unschedule(ws, project, &post.id).await?;
        let valid = pipeline::load_ctx(ws).is_ok();
        fs::write(drafts::trash_file(ws, &format!("{project}-{}.post.json", post.id))?, serde_json::to_string_pretty(post)? + "\n")?;
        let left: Vec<_> = posts.iter().filter(|p| p.id != post.id).cloned().collect();
        config::save_posts(ws, project, &left)?;
        if let (true, Err(e)) = (valid, pipeline::load_ctx(ws)) {
            config::save_posts(ws, project, &posts)?;
            bail!("La configuration ne se chargeait plus, rien n'a changé ({e:#})");
        }
    }
    if let Some(video) = video {
        remove(ws, project, &video)?;
    }
    Ok("La vidéo est à la corbeille de l'app (data/trash) : elle n'est plus dans Contenus et ne partira pas.".into())
}

#[cfg(test)]
mod tests {
    use super::super::content::tests::{edit, project, sent, validate};
    use super::super::{list, open_post};
    use super::*;

    #[tokio::test]
    async fn a_content_leaves_whole_or_not_at_all() {
        let (tmp, ws, project) = project("withdraw");
        sent(&ws, &project, "duel");
        assert!(withdraw(&ws, &project, "duel").await.unwrap_err().to_string().contains("déjà"), "une vidéo publiée reste");
        let id = open_post(&ws, &project, "duel").unwrap();
        assert!(withdraw(&ws, &project, &id).await.is_err(), "ouverte sans rien changer non plus");

        // Une nouvelle version abandonnée : la publiée reprend sa fiche.
        edit(&ws, &project, &id, "Nouvelle légende");
        withdraw(&ws, &project, &id).await.unwrap();
        let l = list(&ws, &project).unwrap();
        assert!(l.drafts.is_empty() && l.calendar[0].shown);

        // Validée, elle quitte aussi la file d'attente.
        let id = open_post(&ws, &project, "duel").unwrap();
        edit(&ws, &project, &id, "Encore une");
        validate(&ws, &project, &id).await;
        withdraw(&ws, &project, &id).await.unwrap();
        let l = list(&ws, &project).unwrap();
        assert_eq!(l.calendar.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["duel"]);
        let trash: Vec<String> = fs::read_dir(ws.data().join("trash")).unwrap().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        assert!(trash.iter().any(|n| n.ends_with("duel-v2.post.json")), "{trash:?}");

        drafts::create(&ws, &project, "idee", &[("channel", "linkedin"), ("title", "Une idée"), ("status", "draft")], "Texte").unwrap();
        withdraw(&ws, &project, "idee").await.unwrap();
        assert!(drafts::one(&ws, &project, "idee").is_err());
        assert!(withdraw(&ws, &project, "inconnu").await.is_err());
        let _ = fs::remove_dir_all(&tmp);
    }
}
