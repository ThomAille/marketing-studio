//! Brouillons à valider : annonces Discord, posts Reddit, articles de blog, réponses aux commentaires,
//! et posts texte ou carrousels pour un réseau (voir textposts.rs : format, heure, validation).
//! Un brouillon = config/games/<jeu>/drafts/<id>.md, avec un en-tête :
//! ---
//! channel: reddit | discord | article | comment
//! title: …
//! target: indiegames (subreddit) | id du site (article)
//! status: draft | done
//! ---
//! Texte en Markdown.

use anyhow::{anyhow, bail, Context, Result};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use std::collections::{BTreeMap, HashMap};

use super::config::{self, Game};
use super::textposts::{self, Raw};
use super::workspace::Workspace;

pub const CHANNELS: &[&str] = &["reddit", "discord", "article", "comment"];

/// Brouillon de réponse : le commentaire d'origine (en-tête network, post, comment, author, said, kind, lang).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentDraft {
    pub network: String,
    pub post: String,
    pub author: String,
    pub said: String,
    pub kind: Option<String>,
    pub lang: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub game_id: String,
    pub game_name: String,
    pub game_color: String,
    pub id: String,
    pub channel: String,
    pub title: String,
    pub target: Option<String>,
    pub status: String,
    pub url: Option<String>,
    pub body: String,
    pub modified: Option<String>,
    /// Lien de publication Reddit pré-rempli (posts Reddit seulement).
    pub reddit_url: Option<String>,
    pub comment: Option<CommentDraft>,
    /// Post pour un réseau (LinkedIn, Instagram…) : il a une heure et passe par la validation.
    pub post: bool,
    /// « text », « carousel », « image » (un carrousel d'une seule diapositive) ou « story » (Instagram, 1 à 7 écrans).
    pub format: String,
    /// Heure du post (fuseau du studio), jour et heure locale ; `planned` : calculée, pas encore fixée.
    pub slot: Option<String>,
    pub local_date: Option<String>,
    pub local_time: Option<String>,
    pub planned: bool,
    /// Carrousel : la légende et les diapositives.
    pub caption: String,
    pub slides: Vec<super::textposts::Slide>,
    /// Story : les stickers à poser dans Instagram, un par ligne (« Écran 2 : sondage … ») ; s'il y en a, elle se publie à la main.
    pub stickers: Vec<String>,
    /// Post texte : son image, facultative (en-tête `image` : un visuel de la médiathèque, `@medias/…` ou `@generated/…`),
    /// et le fichier, s'il existe.
    pub image: Option<String>,
    pub image_src: Option<String>,
    /// Validé, il part tout seul à son heure (réseau relié, projet actif) ; sinon l'utilisateur le publie.
    pub auto: bool,
    /// Envoi commencé et pas terminé (en-tête `sending`).
    pub sending: bool,
    /// L'envoi automatique s'est arrêté : à l'utilisateur de voir (en-tête `error`).
    pub error: Option<String>,
    /// Dernier essai manqué, un autre suivra (en-tête `note`).
    pub note: Option<String>,
    /// Le morceau à ajouter dans Instagram ou TikTok au moment de publier (music.rs) ; pour une story,
    /// celui du premier écran.
    pub music: Option<super::music::Pick>,
    /// Story : les morceaux des écrans suivants (écran 2, 3… → morceau), chacun part avec le sien.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub music_screens: BTreeMap<u32, super::music::Pick>,
}

fn drafts_dir(ws: &Workspace, game_id: &str) -> PathBuf {
    ws.game_dir(game_id).join("drafts")
}

fn parse(text: &str) -> (Vec<(String, String)>, String) {
    let Some(rest) = text.strip_prefix("---\n") else {
        return (Vec::new(), text.to_string());
    };
    let Some(end) = rest.find("\n---") else {
        return (Vec::new(), text.to_string());
    };
    let header = rest[..end].lines().filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_string(), v.trim().trim_matches('"').to_string())).collect();
    let body = rest[end + 4..].trim_start_matches(['\n', '-']).trim().to_string();
    (header, body)
}

fn render(header: &[(String, String)], body: &str) -> String {
    let head: String = header.iter().map(|(k, v)| format!("{k}: {v}\n")).collect();
    format!("---\n{head}---\n\n{}\n", body.trim())
}

fn get<'a>(header: &'a [(String, String)], key: &str) -> Option<&'a str> {
    header.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str()).filter(|v| !v.is_empty())
}

fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub fn reddit_submit_url(subreddit: &str, title: &str, body: &str) -> String {
    let sub = subreddit.trim().trim_start_matches("r/");
    format!("https://www.reddit.com/r/{}/submit?selftext=true&title={}&text={}", encode(sub), encode(title), encode(body))
}

fn load_one(game: &Game, path: &std::path::Path) -> Option<(Draft, Raw)> {
    let text = fs::read_to_string(path).ok()?;
    let (header, body) = parse(&text);
    let meta = fs::metadata(path).ok();
    let raw = Raw {
        slot: get(&header, "slot").map(String::from),
        published: get(&header, "published").map(String::from),
        created: meta.as_ref().and_then(|m| m.created().or_else(|_| m.modified()).ok()).map(chrono::DateTime::<chrono::Utc>::from),
    };
    let channel = get(&header, "channel").unwrap_or("article").to_string();
    let title = get(&header, "title").unwrap_or("Sans titre").to_string();
    let target = get(&header, "target").map(String::from).or_else(|| game.subreddits.first().cloned().filter(|_| channel == "reddit"));
    let modified = meta.and_then(|m| m.modified().ok()).map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339());
    let post = textposts::is_post(&channel);
    let format = get(&header, "format").filter(|f| matches!(*f, "carousel" | "image" | "story")).unwrap_or("text").to_string();
    // Un carrousel (ou un post image) a sa maquette à côté (<id>.slides.json) et la légende pour corps ;
    // l'ancien format met ses diapositives dans le corps, séparées par `---`.
    let design = (format != "text")
        .then(|| fs::read_to_string(path.with_file_name(format!("{}.slides.json", path.file_stem()?.to_string_lossy()))).ok())
        .flatten()
        .and_then(|t| serde_json::from_str::<super::carousel::Design>(&t).ok())
        .map(|mut d| {
            super::carousel::model::normalize(&mut d);
            d
        });
    let stickers = design.as_ref().filter(|_| format == "story").map(super::carousel::story::notes).unwrap_or_default();
    let (caption, slides) = match (&design, format.as_str()) {
        (Some(d), _) => (body.clone(), super::carousel::model::summary(d)),
        (None, "carousel") => textposts::split_slides(&body),
        _ => (body.clone(), Vec::new()),
    };
    let image = get(&header, "image").filter(|_| format == "text").map(String::from);
    let draft = Draft {
        game_id: game.id.clone(),
        game_name: game.name.clone(),
        game_color: game.color.clone().unwrap_or_else(|| game.brand.gold.clone()),
        id: path.file_stem()?.to_string_lossy().into_owned(),
        reddit_url: (channel == "reddit").then(|| reddit_submit_url(target.as_deref().unwrap_or("indiegames"), &title, &body)),
        comment: (channel == "comment").then(|| CommentDraft {
            network: get(&header, "network").unwrap_or("").to_string(),
            post: get(&header, "post").unwrap_or("").to_string(),
            author: get(&header, "author").unwrap_or("").to_string(),
            said: get(&header, "said").unwrap_or("").to_string(),
            kind: get(&header, "kind").map(String::from),
            lang: get(&header, "lang").map(String::from),
        }),
        channel,
        title,
        target,
        status: get(&header, "status").unwrap_or("draft").to_string(),
        url: get(&header, "url").map(String::from),
        body,
        modified,
        post,
        format,
        slot: None,
        local_date: None,
        local_time: None,
        planned: false,
        image,
        image_src: None,
        caption,
        slides,
        stickers,
        auto: false,
        sending: get(&header, "sending").is_some(),
        error: get(&header, "error").map(String::from),
        note: get(&header, "note").map(String::from),
        music: None,
        music_screens: BTreeMap::new(),
    };
    Some((draft, raw))
}

pub fn list(ws: &Workspace) -> Result<Vec<Draft>> {
    let studio = config::load_studio(ws)?;
    let mut out = Vec::new();
    let mut raws = HashMap::new();
    for id in &studio.games {
        let Ok(game) = config::load_game(ws, id) else {
            continue;
        };
        let Ok(entries) = fs::read_dir(drafts_dir(ws, id)) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("md") {
                if let Some((draft, raw)) = load_one(&game, &path) {
                    raws.insert((draft.game_id.clone(), draft.id.clone()), raw);
                    out.push(draft);
                }
            }
        }
    }
    textposts::place(ws, &mut out, &raws, chrono::Utc::now())?;
    let mut picks = super::music::load(ws).picks;
    for d in out.iter_mut() {
        let key = super::music::draft_key(&d.game_id, &d.id);
        d.music = picks.remove(&key);
        if d.format == "story" {
            d.music_screens = super::music::take_screens(&mut picks, &key);
        }
    }
    // Images des diapositives : le fichier, s'il existe (un visuel de la médiathèque, ou @generated/…).
    for d in out.iter_mut().filter(|d| d.slides.iter().any(|s| s.image.is_some())) {
        let Ok(game) = config::load_game(ws, &d.game_id) else { continue };
        for s in d.slides.iter_mut() {
            s.image_src = s.image.as_deref().and_then(|f| super::carousel::render::image_file(ws, &game, f)).map(|p| p.to_string_lossy().into_owned());
        }
    }
    for d in out.iter_mut().filter(|d| d.image.is_some()) {
        let Ok(game) = config::load_game(ws, &d.game_id) else { continue };
        d.image_src = d.image.as_deref().and_then(|f| super::carousel::render::image_file(ws, &game, f)).map(|p| p.to_string_lossy().into_owned());
    }
    let mut sends: HashMap<(String, String, String), bool> = HashMap::new();
    for d in out.iter_mut().filter(|d| d.post) {
        let key = (d.game_id.clone(), d.channel.clone(), d.format.clone());
        let sends = *sends
            .entry(key)
            .or_insert_with(|| config::load_game(ws, &d.game_id).is_ok_and(|g| super::postdue::sends_itself(ws, &g, &d.channel, &d.format)));
        // Instagram ne pose pas de sticker : une story qui en prévoit un se publie depuis le téléphone.
        d.auto = sends && d.stickers.is_empty();
    }
    // À relire d'abord, puis validés (par heure), puis publiés.
    let rank = |d: &Draft| match d.status.as_str() {
        "done" => 2,
        "ready" => 1,
        _ => 0,
    };
    out.sort_by(|a, b| rank(a).cmp(&rank(b)).then_with(|| match (rank(a), &a.slot, &b.slot) {
        (2, _, _) => b.slot.cmp(&a.slot).then(b.modified.cmp(&a.modified)),
        (_, Some(x), Some(y)) => x.cmp(y),
        _ => b.modified.cmp(&a.modified),
    }));
    Ok(out)
}

fn path_of(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    if draft_id.contains('/') || draft_id.contains("..") {
        bail!("Brouillon invalide");
    }
    let path = drafts_dir(ws, game_id).join(format!("{draft_id}.md"));
    if !path.is_file() {
        bail!("Brouillon introuvable : {game_id}/{draft_id}");
    }
    Ok(path)
}

/// Un brouillon tel que son fichier le dit (sans heure calculée ni images résolues).
pub fn one(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<Draft> {
    find(ws, game_id, draft_id).map(|(_, d)| d)
}

/// Écrit un nouveau brouillon (refusé s'il existe déjà).
pub fn create(ws: &Workspace, game_id: &str, draft_id: &str, header: &[(&str, &str)], body: &str) -> Result<()> {
    if draft_id.is_empty() || draft_id.contains('/') || draft_id.contains("..") {
        bail!("Brouillon invalide");
    }
    let dir = drafts_dir(ws, game_id);
    fs::create_dir_all(&dir)?;
    let path = dir.join(format!("{draft_id}.md"));
    if path.exists() {
        bail!("Le brouillon {draft_id} existe déjà");
    }
    let header: Vec<(String, String)> = header.iter().map(|(k, v)| (k.to_string(), one_line(v))).collect();
    fs::write(path, render(&header, body))?;
    Ok(())
}

/// Un identifiant libre pour un nouveau brouillon : « <base>-AAAAMMJJ », puis « -2 », « -3 »…
/// Celui d'un brouillon supprimé ne resert pas : sa conversation, ses morceaux et ses versions sont rangés
/// sous cet id, un nouveau brouillon les reprendrait.
pub fn free_id(ws: &Workspace, game_id: &str, base: &str) -> String {
    let dir = drafts_dir(ws, game_id);
    let trash = ws.data().join("trash");
    let taken = |id: &str| {
        dir.join(format!("{id}.md")).exists()
            || trash.join(format!("{game_id}-{id}.md")).exists()
            || super::chat::store_file(ws, &super::carousel::context(game_id, id)).exists()
    };
    let base = format!("{base}-{}", chrono::Local::now().format("%Y%m%d"));
    (1..).map(|n| if n == 1 { base.clone() } else { format!("{base}-{n}") }).find(|id| !taken(id)).unwrap_or(base)
}

/// Une place libre dans data/trash/ pour `name` (« <projet>-<id>.md »…) : « -2 », « -3 »… avant l'extension,
/// si un fichier du même nom y est déjà. La corbeille n'écrase jamais ce qu'elle garde.
pub fn trash_file(ws: &Workspace, name: &str) -> Result<PathBuf> {
    let trash = ws.data().join("trash");
    fs::create_dir_all(&trash)?;
    let (stem, ext) = name.split_once('.').map(|(s, e)| (s, format!(".{e}"))).unwrap_or((name, String::new()));
    Ok((1..).map(|n| trash.join(if n == 1 { name.to_string() } else { format!("{stem}-{n}{ext}") })).find(|p| !p.exists()).unwrap_or_else(|| trash.join(name)))
}

fn find(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<(Game, Draft)> {
    let game = config::load_game(ws, game_id)?;
    let path = path_of(ws, game_id, draft_id)?;
    let (draft, _) = load_one(&game, &path).ok_or_else(|| anyhow!("Brouillon illisible"))?;
    Ok((game, draft))
}

pub fn mark(ws: &Workspace, game_id: &str, draft_id: &str, status: &str, url: Option<&str>) -> Result<()> {
    let mut fields = vec![("status", Some(status.to_string()))];
    if let Some(u) = url {
        fields.push(("url", Some(u.to_string())));
    }
    update_header(ws, game_id, draft_id, &fields)
}

/// Change des champs de l'en-tête (`None` les retire), le reste du fichier est gardé.
pub fn update_header(ws: &Workspace, game_id: &str, draft_id: &str, fields: &[(&str, Option<String>)]) -> Result<()> {
    update(ws, game_id, draft_id, fields, None)
}

/// Change des champs de l'en-tête et, si donné, le texte.
pub fn update(ws: &Workspace, game_id: &str, draft_id: &str, fields: &[(&str, Option<String>)], body: Option<&str>) -> Result<()> {
    let path = path_of(ws, game_id, draft_id)?;
    let (mut header, old) = parse(&fs::read_to_string(&path)?);
    for (key, value) in fields {
        let value = value.as_deref().map(|v| v.split_whitespace().collect::<Vec<_>>().join(" "));
        match header.iter_mut().find(|(k, _)| k == key) {
            Some(slot) => match value {
                Some(v) => slot.1 = v,
                None => slot.1.clear(),
            },
            None => {
                if let Some(v) = value {
                    header.push((key.to_string(), v));
                }
            }
        }
    }
    header.retain(|(_, v)| !v.is_empty());
    fs::write(&path, render(&header, body.unwrap_or(&old)))?;
    Ok(())
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Écrit le brouillon de réponse à un commentaire ; renvoie son identifiant.
pub fn create_comment(ws: &Workspace, c: &super::comments::Comment, hook: &str) -> Result<String> {
    let game_id = c.game_id().to_string();
    let id = format!("comment-{}-{}", c.network, &super::oauth::sha256_hex(&format!("{}|{}", c.key, c.id))[..10]);
    let dir = drafts_dir(ws, &game_id);
    fs::create_dir_all(&dir)?;
    let net = super::publish::label(&c.network).to_string();
    let mut header: Vec<(String, String)> = vec![
        ("channel".into(), "comment".into()),
        ("title".into(), one_line(&format!("{} sur {net}{}", c.author, if hook.is_empty() { String::new() } else { format!(" · « {hook} »") }))),
        ("network".into(), c.network.clone()),
        ("post".into(), c.key.clone()),
        ("comment".into(), one_line(&c.id)),
        ("author".into(), one_line(&c.author)),
        ("said".into(), one_line(&c.text)),
    ];
    if let Some(k) = c.kind {
        header.push(("kind".into(), k.label().into()));
    }
    if let Some(l) = &c.language {
        header.push(("lang".into(), l.clone()));
    }
    header.push(("status".into(), "draft".into()));
    fs::write(dir.join(format!("{id}.md")), render(&header, c.reply.as_deref().unwrap_or("")))?;
    Ok(id)
}

/// Réseau, clé du post et identifiant du commentaire d'un brouillon de réponse.
pub fn comment_ref(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<(String, String, String)> {
    let path = path_of(ws, game_id, draft_id)?;
    let (header, _) = parse(&fs::read_to_string(&path)?);
    if get(&header, "channel") != Some("comment") {
        bail!("Ce brouillon n'est pas une réponse à un commentaire");
    }
    let field = |k: &str| get(&header, k).map(String::from).ok_or_else(|| anyhow!("Brouillon incomplet : {k} manquant"));
    Ok((field("network")?, field("post")?, field("comment")?))
}

pub fn remove(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<()> {
    let path = path_of(ws, game_id, draft_id)?;
    fs::rename(&path, trash_file(ws, &format!("{game_id}-{draft_id}.md"))?)?;
    super::carousel::remove(ws, game_id, draft_id);
    Ok(())
}

fn http() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(60)).user_agent("tool-marketing/0.1").build()?)
}

/// Annonce Discord via le webhook du projet (2000 caractères max).
pub async fn send_discord(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<()> {
    let (game, draft) = find(ws, game_id, draft_id)?;
    let webhook =
        config::secret(ws, &config::discord_secret(game_id)).ok_or_else(|| anyhow!("Ajoute le webhook Discord de {} dans le projet (réseaux)", game.name))?;
    let content = format!("**{}**\n\n{}", draft.title, draft.body);
    if content.chars().count() > 2000 {
        bail!("Message trop long pour Discord ({} caractères, 2000 max)", content.chars().count());
    }
    let resp = http()?.post(&webhook).json(&serde_json::json!({ "content": content, "username": game.name })).send().await.context("Envoi à Discord")?;
    if !resp.status().is_success() {
        bail!("Discord a refusé le message (HTTP {})", resp.status().as_u16());
    }
    mark(ws, game_id, draft_id, "done", None)
}

/// Article sur un site WordPress du projet (mot de passe d'application dans .env).
pub async fn publish_article(ws: &Workspace, game_id: &str, draft_id: &str, site_id: &str, publish: bool) -> Result<String> {
    let (game, draft) = find(ws, game_id, draft_id)?;
    let site = game.sites.iter().find(|s| s.id == site_id).ok_or_else(|| anyhow!("Site « {site_id} » introuvable dans {}", game.name))?;
    let user = site.user.clone().ok_or_else(|| anyhow!("Renseigne l'identifiant WordPress du site « {} »", site.label))?;
    let password = config::secret(ws, &config::site_secret(game_id, site_id))
        .ok_or_else(|| anyhow!("Renseigne le mot de passe d'application WordPress du site « {} »", site.label))?;
    let mut html = String::new();
    pulldown_cmark::html::push_html(&mut html, pulldown_cmark::Parser::new(&draft.body));
    let endpoint = format!("{}/wp-json/wp/v2/posts", site.url.trim_end_matches('/'));
    let resp = http()?
        .post(&endpoint)
        .basic_auth(user, Some(password))
        .json(&serde_json::json!({
            "title": draft.title,
            "content": html,
            "status": if publish { "publish" } else { "draft" },
        }))
        .send()
        .await
        .with_context(|| format!("Connexion à {endpoint}"))?;
    let status = resp.status();
    let v: serde_json::Value = resp.json().await.unwrap_or_default();
    if !status.is_success() {
        let msg = v["message"].as_str().unwrap_or("erreur inconnue");
        bail!("WordPress a refusé l'article (HTTP {}) : {msg}", status.as_u16());
    }
    let link = v["link"].as_str().unwrap_or(&site.url).to_string();
    mark(ws, game_id, draft_id, if publish { "done" } else { "draft" }, Some(&link))?;
    Ok(link)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_deleted_draft_never_gives_its_id_to_a_new_one() {
        let root = std::env::temp_dir().join(format!("drafts-ids-{}", std::process::id()));
        let ws = Workspace { root: root.clone() };
        std::fs::create_dir_all(ws.game_dir("jeu")).unwrap();
        let first = free_id(&ws, "jeu", "story");
        create(&ws, "jeu", &first, &[("format", "story")], "").unwrap();
        // Sa conversation reste rangée sous son id quand il part à la corbeille.
        let chat = super::super::chat::store_file(&ws, &super::super::carousel::context("jeu", &first));
        std::fs::create_dir_all(chat.parent().unwrap()).unwrap();
        std::fs::write(&chat, "{}").unwrap();
        remove(&ws, "jeu", &first).unwrap();
        let second = free_id(&ws, "jeu", "story");
        assert_eq!(second, format!("{first}-2"));
        // La corbeille vidée, la conversation restée suffit à garder l'id pris.
        std::fs::remove_dir_all(ws.data().join("trash")).unwrap();
        assert_eq!(free_id(&ws, "jeu", "story"), second);
        // Deux brouillons du même nom supprimés : la corbeille garde les deux.
        for _ in 0..2 {
            create(&ws, "jeu", "pareil", &[("format", "story")], "").unwrap();
            remove(&ws, "jeu", "pareil").unwrap();
        }
        assert!(ws.data().join("trash/jeu-pareil.md").is_file());
        assert!(ws.data().join("trash/jeu-pareil-2.md").is_file());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn comment_draft_keeps_its_reference() {
        let root = std::env::temp_dir().join(format!("drafts-test-{}", std::process::id()));
        let ws = Workspace { root: root.clone() };
        std::fs::create_dir_all(ws.game_dir("jeu")).unwrap();
        let c = super::super::comments::Comment {
            key: "jeu@en/enigme".into(),
            network: "youtube".into(),
            account: "a".into(),
            id: "Ugx1".into(),
            author: "@ana".into(),
            text: "It's the mage:\nhe lies".into(),
            at: None,
            seen_at: chrono::Utc::now(),
            video: None,
            answered: false,
            status: super::super::comments::CommentStatus::New,
            kind: Some(super::super::comments::Kind::Bug),
            language: Some("en".into()),
            correct: None,
            reply: Some("Thanks! Which phone?".into()),
            reply_id: None,
            replied_at: None,
            note: None,
            attempts: 0,
            draft: None,
        };
        let id = create_comment(&ws, &c, "Who lies?").unwrap();
        assert_eq!(comment_ref(&ws, "jeu", &id).unwrap(), ("youtube".into(), "jeu@en/enigme".into(), "Ugx1".into()));
        let (header, body) = parse(&fs::read_to_string(path_of(&ws, "jeu", &id).unwrap()).unwrap());
        assert_eq!(get(&header, "said"), Some("It's the mage: he lies"));
        assert_eq!(body, "Thanks! Which phone?");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn header_round_trip_and_reddit_link() {
        let text = "---\nchannel: reddit\ntitle: Mon jeu\ntarget: indiegames\nstatus: draft\n---\n\nBonjour **Reddit** !\n";
        let (header, body) = parse(text);
        assert_eq!(get(&header, "channel"), Some("reddit"));
        assert_eq!(body, "Bonjour **Reddit** !");
        assert_eq!(parse(&render(&header, &body)).1, body);
        let url = reddit_submit_url("r/indiegames", "Mon jeu", "a b&c");
        assert_eq!(url, "https://www.reddit.com/r/indiegames/submit?selftext=true&title=Mon%20jeu&text=a%20b%26c");
    }
}
