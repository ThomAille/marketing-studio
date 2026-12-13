//! Stories : chaque écran (une image JPEG, ou une vidéo MP4 s'il est animé) devient une story du compte.
//! Instagram télécharge les fichiers par le tunnel ; tous les conteneurs sont créés et prêts avant la première publication,
//! pour qu'une image refusée ne laisse pas une story à moitié en ligne.

use anyhow::{anyhow, Error};
use std::path::PathBuf;
use std::time::Duration;

use super::super::linkedin::Failure;
use super::super::oauth;
use super::super::tunnel;
use super::Client;

/// Une erreur de connexion (Instagram injoignable), pas une réponse d'Instagram.
fn network(e: &Error) -> bool {
    e.chain().any(|c| c.is::<reqwest::Error>())
}

impl Client {
    /// Attend qu'Instagram ait récupéré et traité l'image (ou la vidéo, plus longue) d'un conteneur.
    async fn story_ready(&self, container: &str, screen: usize, video: bool) -> Result<(), Failure> {
        let tries = if video { 100 } else { 30 };
        for _ in 0..tries {
            let v = self.get(container, &[("fields", "status_code,status")]).await.map_err(|e| Failure::Retry(format!("écran {screen} : {e:#}")))?;
            match v["status_code"].as_str().unwrap_or("") {
                "FINISHED" => return Ok(()),
                s @ ("ERROR" | "EXPIRED") => return Err(Failure::Refused(format!("Instagram a refusé l'écran {screen} ({})", v["status"].as_str().unwrap_or(s)))),
                _ => tokio::time::sleep(Duration::from_secs(3)).await,
            }
        }
        let waited = if video { "cinq minutes" } else { "une minute et demie" };
        Err(Failure::Retry(format!("Instagram traite encore l'écran {screen} après {waited} : rien n'a été publié")))
    }

    /// Publie les écrans d'une story, dans l'ordre ; renvoie l'adresse de la story du compte.
    pub async fn publish_story(&self, images: &[PathBuf]) -> Result<String, Failure> {
        if images.is_empty() {
            return Err(Failure::Refused("la story n'a pas d'écran".into()));
        }
        let shared = tunnel::share_all(images).await.map_err(|e| Failure::Retry(format!("{e:#}")))?;
        let mut containers = Vec::new();
        let video = |i: usize| images[i].extension().is_some_and(|x| x == "mp4");
        for (i, url) in shared.urls.iter().enumerate() {
            let field = if video(i) { "video_url" } else { "image_url" };
            let v = self.post(&format!("{}/media", self.user), &[("media_type", "STORIES"), (field, url)]).await.map_err(|e| {
                let m = format!("écran {} : {e:#}", i + 1);
                if network(&e) { Failure::Retry(m) } else { Failure::Refused(m) }
            })?;
            let id = v["id"].as_str().ok_or_else(|| Failure::Refused(format!("Réponse d'Instagram sans conteneur : {}", oauth::error_message(&v))))?;
            containers.push(id.to_string());
        }
        for (i, c) in containers.iter().enumerate() {
            self.story_ready(c, i + 1, video(i)).await?;
        }
        drop(shared);
        let mut first = None;
        for (i, c) in containers.iter().enumerate() {
            let published = self.post(&format!("{}/media_publish", self.user), &[("creation_id", c)]).await;
            let id = published.and_then(|v| v["id"].as_str().map(String::from).ok_or_else(|| anyhow!("Réponse d'Instagram sans média : {}", oauth::error_message(&v))));
            match id {
                Ok(id) => {
                    first.get_or_insert(id);
                }
                Err(e) if i > 0 => {
                    return Err(Failure::Unknown(format!("{i} écran(s) sur {} publiés, puis l'écran {} : {e:#} — publie la suite depuis le téléphone", containers.len(), i + 1)))
                }
                Err(e) if network(&e) => return Err(Failure::Unknown(format!("pas de réponse d'Instagram à la publication ({e:#})"))),
                Err(e) => return Err(Failure::Refused(format!("{e:#}"))),
            }
        }
        Ok(self.story_url(first.as_deref()).await)
    }

    /// L'adresse de la story publiée, sinon celle des stories du compte.
    async fn story_url(&self, media: Option<&str>) -> String {
        if let Some(id) = media {
            if let Some(url) = self.get(id, &[("fields", "permalink")]).await.ok().and_then(|v| v["permalink"].as_str().map(String::from)) {
                return url;
            }
        }
        match self.get(&self.user, &[("fields", "username")]).await.ok().and_then(|v| v["username"].as_str().map(String::from)) {
            Some(name) => format!("https://www.instagram.com/stories/{name}/"),
            None => "https://www.instagram.com/".into(),
        }
    }
}
