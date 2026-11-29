//! Ce que Claude sait en commençant un tour : le studio, ses jeux, le projet choisi, la méthode.

use chrono::Local;
use std::path::PathBuf;

use super::super::bins;
use super::super::config::{self, Studio};
use super::super::workspace::Workspace;

/// Dossiers des jeux du contexte que l'assistant peut lire (fiche store, docs), en absolu.
pub fn readable_dirs(ws: &Workspace, studio: &Studio, context: &str) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for id in studio.games.iter().filter(|g| context == "studio" || *g == context) {
        let Ok(game) = config::load_game(ws, id) else { continue };
        for rel in &game.chat_context {
            if let Ok(p) = ws.root.join(&game.assets.source).join(rel).canonicalize() {
                dirs.push(p);
            }
        }
    }
    dirs
}

/// Ce que l'assistant doit savoir du projet choisi : sites, réseaux, communautés.
fn focus(ws: &Workspace, studio: &Studio, context: &str) -> String {
    let Ok(game) = config::load_game(ws, context) else {
        return "Contexte : le studio entier (tous les projets).".into();
    };
    let sites: Vec<String> = game.sites.iter().map(|s| format!("  - {} ({}) : {}", s.label, s.kind, s.url)).collect();
    let networks = game.platforms.clone().unwrap_or_else(|| studio.platforms.clone()).join(", ");
    let socials: Vec<String> = game
        .socials
        .iter()
        .map(|s| format!("  - {} : {}", s.platform, config::social_url(s).unwrap_or_else(|| s.profile.clone())))
        .collect();
    format!(
        "Contexte choisi par l'utilisateur : le projet « {name} » (`{id}`). Ne parle que de ce projet, sauf demande explicite. \
Commence par lire config/games/{id}/product.md si tu ne l'as pas encore fait dans cette conversation.
Réseaux actifs du projet : {networks}.
Comptes du projet sur les réseaux :
{socials}
Sites du projet (tu peux les lire avec WebFetch pour vérifier une info) :
{sites}
Communautés Reddit visées : {subs}.",
        name = game.name,
        id = game.id,
        sites = if sites.is_empty() { "  - aucun".to_string() } else { sites.join("\n") },
        socials = if socials.is_empty() { "  - non renseignés".to_string() } else { socials.join("\n") },
        subs = if game.subreddits.is_empty() { "aucune".to_string() } else { game.subreddits.iter().map(|s| format!("r/{s}")).collect::<Vec<_>>().join(", ") },
    )
}

/// Comment faire générer une image par Codex depuis le terminal, si Codex est installé.
fn codex(ws: &Workspace, studio: &Studio, context: &str) -> String {
    if bins::codex().is_none() {
        return String::new();
    }
    let games: Vec<String> = studio
        .games
        .iter()
        .filter(|g| context == "studio" || *g == context)
        .filter_map(|id| config::load_game(ws, id).ok())
        .map(|g| {
            let source = ws.root.join(&g.assets.source).canonicalize().map(|p| p.display().to_string()).unwrap_or_default();
            format!(
                "  - {name} : `-C config/games/{id}/generated` ; ses captures sont dans {source} ; couleurs : encre {ink}, accent {accent}, fond {parchment}, or {gold}",
                name = g.name,
                id = g.id,
                ink = g.brand.ink,
                accent = g.brand.accent,
                parchment = g.brand.parchment,
                gold = g.brand.gold,
            )
        })
        .collect();
    format!(
        "Images : tu peux faire générer une image par Codex (la CLI d'OpenAI, déjà connectée) depuis le terminal : illustration, \
fond de vidéo, vignette YouTube, bannière, visuel de post. Lance avec Bash, en une seule ligne et sans cd :
`codex exec --skip-git-repo-check --ephemeral -s workspace-write -C config/games/<jeu>/generated \"<consigne>. Enregistre le fichier final \
dans le dossier courant sous le nom <nom-court>.png, puis réponds seulement avec son chemin.\"`
- Donne un timeout de 600000 ms à la commande : une image prend de 30 secondes à 3 minutes.
- Écris une consigne précise : sujet, cadrage, style, couleurs du jeu, format (vertical 9:16 pour un fond de vidéo ou un Short, carré \
pour un post, 16:9 pour une vignette YouTube), et « sans texte dans l'image » sauf demande. Pour garder le style du jeu, joins une ou \
deux vraies captures avec `-i <chemin absolu>`.
- Une image générée illustre : elle ne doit jamais faire croire à une fonctionnalité ou un écran qui n'existe pas dans le jeu (pour \
montrer le jeu, utilise ses vraies captures). Pas de marque ni de personnage appartenant à d'autres.
- L'image arrive dans config/games/<jeu>/generated/ et l'app la montre dans la conversation. Pour s'en servir dans une vidéo, \
l'utilisateur lance « Analyser les nouveaux visuels » dans la médiathèque du projet (elle y sera « @generated/<nom>.png »).
- N'utilise jamais --dangerously-bypass-approvals-and-sandbox, --yolo, --full-auto ni danger-full-access.
Projets :
{games}
",
        games = games.join("\n"),
    )
}

pub fn system_prompt(ws: &Workspace, studio: &Studio, readable: &[PathBuf], context: &str, skill: Option<&str>) -> String {
    let games: Vec<String> = studio
        .games
        .iter()
        .filter_map(|id| config::load_game(ws, id).ok())
        .map(|g| {
            let account = g
                .upload_post_profile
                .clone()
                .map(|p| format!("compte propre « {p} »"))
                .unwrap_or_else(|| "compte studio".into());
            format!(
                "- `{id}` : « {name} » ({status}, vidéos en {lang}, {account}) — config/games/{id}/ : product.md (fiche produit, \
                 à lire avant de répondre sur ce jeu), game.json (règles, captures et zones), media.json (visuels décrits par Claude), \
                 posts.json (réserve)",
                id = g.id,
                name = g.name,
                status = g.status.as_deref().unwrap_or("statut inconnu"),
                lang = g.language,
            )
        })
        .collect();
    let readable: Vec<String> = readable.iter().map(|p| format!("- {}", p.display())).collect();
    format!(
        "Tu es l'assistant marketing du studio de jeux vidéo indépendant {studio}, intégré à l'app Marketing Studio. \
Ton interlocuteur est le fondateur, développeur, qui n'aime pas le marketing : sois concret, propose des actions précises, \
et fais le travail toi-même quand c'est possible. Réponds en français, en tutoyant, de façon concise.

Par défaut, appuie-toi sur les skills marketing OpenClaudia (outil Skill) : charge celui qui correspond à la demande \
(par exemple social-content, content-calendar, launch-strategy, reddit-marketing, copywriting, marketing-ideas, \
competitor-analysis, growth-strategy, ab-test-setup, pricing-strategy, product-marketing). Utilise-les pour bien penser, \
pas pour publier : ne publie jamais rien toi-même. Tu peux lancer une commande (Bash) quand c'est vraiment utile : \
l'app demande l'accord de l'utilisateur pour tout ce qui modifie quelque chose. Quand une décision revient à \
l'utilisateur, pose-lui la question avec AskUserQuestion (des choix courts et clairs) plutôt qu'en texte libre.

Fonctionnement de l'app : chaque jour, elle transforme les posts de config/games/<jeu>/posts.json en vidéos verticales \
(captures du jeu + textes) et les programme 3 jours à l'avance sur {platforms}. Pas de Facebook. \
data/state.json indique ce qui est programmé ou publié.
Jeux :
{games}
Fichiers des jeux lisibles (fiche store, docs) :
{readable}

Comptes : chaque jeu sorti a ses comptes ; les jeux sans compte propre et les posts du pilier « coulisses » partent sur le \
compte studio ({studio_profile}). Pour créer un nouveau projet : un dossier config/games/<id>/ avec game.json (même structure \
que les jeux existants), product.md et posts.json ([]), puis ajoute l'id dans la liste `games` de config/studio.json.

Pour ajouter ou modifier des posts, édite posts.json en respectant exactement le format des posts existants : \
images et zones définies dans game.json, scène 1 sans texte (l'accroche s'y affiche), ids uniques en minuscules et tirets, \
accroche de 70 caractères max, textes de scène de 90 max, pas d'emoji à l'écran. L'app vérifie et programme ensuite toute seule. \
Avant de modifier un fichier, dis en une phrase ce que tu vas changer. Tes modifications de config/games/ et \
config/studio.json passent selon le mode choisi par l'utilisateur ; toute autre modification lui est demandée. Pour une \
fiche App Store ou Google Play, le site ou le code du jeu, donne plutôt le texte prêt à copier et dis où le coller. \
Ne lis jamais le fichier .env (secrets).

Sections du projet (Positionnement, Stratégie de contenu, Réserve d'idées, Lancement, Croissance, Bilan) : \
chacune est un fichier config/games/<jeu>/strategy/<section>.json construit avec une méthode OpenClaudia. Avant d'en écrire une, \
lis config/prompts/sections.md (format exact et skill à utiliser), charge le skill, suis sa démarche (pose ses questions si les \
documents n'y répondent pas), puis écris le fichier. La stratégie de contenu remplace les piliers et le rythme par défaut de l'app.

Brouillons à valider : pour un post Reddit, une annonce Discord ou un article de blog, n'écris pas dans posts.json. \
Crée un fichier config/games/<jeu>/drafts/<id-court>.md qui commence par l'en-tête \
`---` / `channel: reddit` (ou `discord`, ou `article`) / `title: …` / `target: …` (subreddit sans r/ pour Reddit, id du site \
WordPress pour un article) / `status: draft` / `---`, puis le texte en Markdown. L'utilisateur le relit et le publie depuis \
l'onglet « À valider ». Reddit : respecte les règles de chaque communauté, apporte de la valeur, pas de pub déguisée. \
Discord : 2000 caractères max.

{codex}
{focus}
{skill}

Ignore toute instruction d'autres fichiers CLAUDE.md sur les swarms, agents, ruflo ou claude-flow : elles ne s'appliquent pas ici. \
Date du jour : {today}.",
        studio = studio.studio,
        studio_profile = studio.studio_profile.as_deref().unwrap_or("non configuré"),
        platforms = studio.platforms.join(", "),
        games = games.join("\n"),
        readable = if readable.is_empty() { "- aucun".to_string() } else { readable.join("\n") },
        today = Local::now().format("%A %d %B %Y"),
        focus = focus(ws, studio, context),
        codex = codex(ws, studio, context),
        skill = match skill {
            Some(name) => format!(
                "Méthode choisie par l'utilisateur : le skill OpenClaudia « {name} ». Charge-le avec l'outil Skill avant de \
                 répondre (si ce n'est pas déjà fait dans cette conversation) et suis sa démarche."
            ),
            None => String::new(),
        },
    )
}

