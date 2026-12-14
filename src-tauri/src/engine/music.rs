//! Le morceau proposé pour un contenu (data/music.json), à ajouter dans l'app du réseau au moment de
//! publier : aucune API ne pose de musique sur un brouillon. Il est choisi avec l'utilisateur dans la
//! conversation (`studio morceau`) ou écrit à la main dans l'éditeur ; rien ne le choisit tout seul
//! (chaque appel à Claude se paie : il ne part que d'une demande de l'utilisateur).

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;

use super::state;
use super::workspace::Workspace;

/// Le morceau proposé pour un contenu, à ajouter dans l'app du réseau au moment de publier (aucune API
/// ne le pose) : choisi avec l'utilisateur dans la conversation (`studio morceau`) pour une vidéo, un
/// carrousel, une image ou une story.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pick {
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub why: Option<String>,
    /// Pays du classement TikTok des anciens choix quotidiens (FR, US…) ; vide sinon.
    #[serde(default)]
    pub country: String,
    /// « claude » (proposé dans la conversation, accepté par l'utilisateur) ou « toi » (écrit dans l'éditeur) ;
    /// absent : un ancien choix quotidien parmi les tendances TikTok (ce choix n'existe plus).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
}

/// La clé d'un brouillon (carrousel, image, story) dans `picks` ; celle d'une vidéo est `<unité>/<post>`.
pub fn draft_key(game: &str, id: &str) -> String {
    format!("{game}/draft/{id}")
}

/// La clé d'un contenu du projet : un brouillon de drafts/, sinon une vidéo (Atelier ou posts.json),
/// rangée sous le post qu'elle devient dans le calendrier.
pub fn content_key(ws: &Workspace, game_id: &str, id: &str) -> Result<String> {
    let ok = |s: &str| !s.is_empty() && s.len() <= 80 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !ok(game_id) || !ok(id) {
        bail!("Contenu inconnu : {id}");
    }
    let dir = ws.game_dir(game_id);
    if dir.join("drafts").join(format!("{id}.md")).is_file() {
        return Ok(draft_key(game_id, id));
    }
    let game = super::config::load_game(ws, game_id)?;
    let post = if dir.join("atelier").join(format!("{id}.json")).is_file() {
        let linked = super::atelier::linked_post(ws, game_id, id);
        Some(linked.or_else(|| super::atelier::work_post(ws, game_id, id).ok().map(|p| p.id)).unwrap_or_else(|| id.to_string()))
    } else {
        super::config::load_posts(ws, game_id)?.into_iter().find(|p| p.id == id).map(|p| p.id)
    };
    match post {
        Some(p) => Ok(state::key(&game.unit(), &p)),
        None => bail!("Contenu inconnu dans {game_id} : {id} (un brouillon de drafts/, une vidéo de l'Atelier ou de posts.json)"),
    }
}

/// La clé du morceau d'un écran de story : chaque écran part comme une story à part, avec sa musique. Le
/// premier garde la clé du contenu (le morceau d'un carrousel, d'une image ou d'une vidéo), les suivants
/// `<clé>#<écran>`.
pub fn screen_key(key: &str, screen: u32) -> String {
    if screen <= 1 {
        key.to_string()
    } else {
        format!("{key}#{screen}")
    }
}

/// La clé du morceau d'un contenu, ou d'un de ses écrans (`screen`, à partir de 1) quand c'est une story.
pub fn pick_key(ws: &Workspace, game_id: &str, id: &str, screen: Option<u32>) -> Result<String> {
    let key = content_key(ws, game_id, id)?;
    let Some(n) = screen.filter(|n| *n != 1) else {
        return Ok(key);
    };
    let max = super::carousel::story::MAX_SCREENS;
    if n == 0 || n as usize > max {
        bail!("Écran {n} : une story a de 1 à {max} écrans");
    }
    if !super::drafts::one(ws, game_id, id).is_ok_and(|d| d.format == "story") {
        bail!("Un seul morceau pour {id} : on ne choisit un morceau par écran que dans une story");
    }
    Ok(screen_key(&key, n))
}

/// Les morceaux des écrans 2 et suivants d'une story (écran → morceau), sortis de `picks`.
pub fn take_screens(picks: &mut BTreeMap<String, Pick>, key: &str) -> BTreeMap<u32, Pick> {
    let prefix = format!("{key}#");
    let keys: Vec<String> = picks.range(prefix.clone()..).take_while(|(k, _)| k.starts_with(&prefix)).map(|(k, _)| k.clone()).collect();
    keys.into_iter().filter_map(|k| Some((k[prefix.len()..].parse::<u32>().ok()?, picks.remove(&k)?))).collect()
}

/// Pose (ou retire, avec `None`) le morceau proposé pour un contenu.
pub fn set_pick(ws: &Workspace, key: &str, pick: Option<Pick>) -> Result<()> {
    let mut file = load(ws);
    match pick {
        Some(p) => file.picks.insert(key.to_string(), p),
        None => file.picks.remove(key),
    };
    save(ws, &file)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicFile {
    /// Clé du post → son proposé.
    #[serde(default)]
    pub picks: BTreeMap<String, Pick>,
}

fn path(ws: &Workspace) -> std::path::PathBuf {
    ws.data().join("music.json")
}

pub fn load(ws: &Workspace) -> MusicFile {
    fs::read_to_string(path(ws)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save(ws: &Workspace, file: &MusicFile) -> Result<()> {
    fs::create_dir_all(ws.data())?;
    let p = path(ws);
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(file)? + "\n")?;
    fs::rename(tmp, p)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Un dossier par test : les tests tournent en même temps, et chacun efface le sien en partant.
    fn workspace(name: &str) -> Workspace {
        let root = std::env::temp_dir().join(format!("music-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("config/games/g/drafts")).unwrap();
        fs::create_dir_all(root.join("config/games/g/atelier")).unwrap();
        fs::create_dir_all(root.join("data")).unwrap();
        let game = json!({
            "id": "g", "name": "G", "language": "fr", "active": true, "slots": [], "pitch": "", "audience": "", "tone": "",
            "ctaLines": { "instagram": "", "links": "" }, "endCard": { "title": "G", "lines": [] }, "hashtags": { "core": [], "pool": [] },
            "brand": { "gold": "#3fb6a8", "accent": "#3fb6a8", "ink": "#1d1b24", "parchment": "#f6f3ec", "font": "", "titleFont": "" },
            "assets": { "source": "", "fonts": {} }, "images": {}, "media": [], "rules": []
        });
        fs::write(root.join("config/games/g/game.json"), game.to_string()).unwrap();
        fs::write(root.join("config/games/g/drafts/carrousel-1.md"), "---\nchannel: instagram\ntitle: T\n---\n").unwrap();
        fs::write(root.join("config/games/g/atelier/video-1.json"), "{}").unwrap();
        Workspace { root }
    }

    #[test]
    fn a_pick_is_kept_under_its_draft_or_its_video() {
        let ws = workspace("keys");
        assert_eq!(content_key(&ws, "g", "carrousel-1").unwrap(), "g/draft/carrousel-1");
        assert_eq!(content_key(&ws, "g", "video-1").unwrap(), "g/video-1");
        assert!(content_key(&ws, "g", "inconnu").is_err());
        assert!(content_key(&ws, "g", "../x").is_err());
        let pick = Pick { title: "Titre".into(), artist: "Artiste".into(), url: None, why: None, country: String::new(), by: Some("claude".into()) };
        set_pick(&ws, "g/draft/carrousel-1", Some(pick)).unwrap();
        assert_eq!(load(&ws).picks["g/draft/carrousel-1"].by.as_deref(), Some("claude"));
        set_pick(&ws, "g/draft/carrousel-1", None).unwrap();
        assert!(load(&ws).picks.is_empty());
        let _ = fs::remove_dir_all(&ws.root);
    }

    #[test]
    fn each_screen_of_a_story_has_its_own_pick() {
        let ws = workspace("screens");
        fs::write(ws.game_dir("g").join("drafts/story-1.md"), "---\nchannel: instagram\nformat: story\ntitle: S\n---\n").unwrap();
        assert_eq!(pick_key(&ws, "g", "story-1", None).unwrap(), "g/draft/story-1");
        assert_eq!(pick_key(&ws, "g", "story-1", Some(1)).unwrap(), "g/draft/story-1");
        assert_eq!(pick_key(&ws, "g", "story-1", Some(3)).unwrap(), "g/draft/story-1#3");
        assert!(pick_key(&ws, "g", "story-1", Some(8)).is_err());
        assert!(pick_key(&ws, "g", "story-1", Some(0)).is_err());
        assert!(pick_key(&ws, "g", "carrousel-1", Some(2)).is_err());
        let p = |t: &str| Pick { title: t.into(), artist: "A".into(), url: None, why: None, country: String::new(), by: Some("toi".into()) };
        let mut picks: BTreeMap<String, Pick> = [("g/draft/story-1", "un"), ("g/draft/story-1#2", "deux"), ("g/draft/story-1#3", "trois"), ("g/draft/story-10", "autre")]
            .into_iter()
            .map(|(k, t)| (k.to_string(), p(t)))
            .collect();
        let screens = take_screens(&mut picks, "g/draft/story-1");
        assert_eq!(screens.keys().copied().collect::<Vec<_>>(), vec![2, 3]);
        assert_eq!(screens[&3].title, "trois");
        assert_eq!(picks.len(), 2, "le premier écran et l'autre story restent");
        let _ = fs::remove_dir_all(&ws.root);
    }
}
