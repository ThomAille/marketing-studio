//! Ce que Claude sait en commençant un tour : le studio, ses jeux, le projet choisi, la méthode.

use chrono::Local;
use std::path::PathBuf;

use super::super::bins;
use super::super::config::{self, Studio};
use super::super::workspace::Workspace;
use super::super::{atelier, carousel, creation, strategy};
use super::project_of;

/// Dossiers des jeux du contexte que l'assistant peut lire (fiche store, docs), en absolu.
pub fn readable_dirs(ws: &Workspace, studio: &Studio, context: &str) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let project = project_of(context);
    for id in studio.games.iter().filter(|g| project == "studio" || *g == project) {
        let Ok(game) = config::load_game(ws, id) else {
            continue;
        };
        for rel in &game.chat_context {
            if let Ok(p) = ws.root.join(&game.assets.source).join(rel).canonicalize() {
                dirs.push(p);
            }
        }
    }
    dirs
}

/// « vendredi 11 décembre 2026 ».
fn today() -> String {
    use chrono::Datelike;
    const DAYS: [&str; 7] = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
    const MONTHS: [&str; 12] = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    let d = Local::now().date_naive();
    format!("{} {} {} {}", DAYS[d.weekday().num_days_from_monday() as usize], d.day(), MONTHS[d.month0() as usize], d.year())
}

/// Ce que l'assistant doit savoir du projet choisi : sites, réseaux, communautés.
fn focus(ws: &Workspace, studio: &Studio, context: &str) -> String {
    let Ok(game) = config::load_game(ws, project_of(context)) else {
        return format!("Contexte : le studio entier (tous les projets).{}", super::knowledge::studio(ws));
    };
    let sites: Vec<String> = game.sites.iter().map(|s| format!("  - {} ({}) : {}", s.label, s.kind, s.url)).collect();
    let networks = game.platforms.clone().unwrap_or_else(|| studio.platforms.clone()).join(", ");
    let socials: Vec<String> =
        game.socials.iter().map(|s| format!("  - {} : {}", s.platform, config::social_url(s).unwrap_or_else(|| s.profile.clone()))).collect();
    let related: Vec<String> = game
        .related
        .iter()
        .filter_map(|r| config::load_game(ws, r).ok().map(|g| format!("{} (config/games/{r}/ : {}, strategy/review.json)", g.name, config::about(ws, r))))
        .collect();
    format!(
        "Contexte choisi par l'utilisateur : le projet « {name} » (`{id}`). Ne parle que de ce projet, sauf demande explicite. \
Commence par lire {about} si tu ne l'as pas encore fait dans cette conversation.
Ce qu'est le projet : {kind}. Formats qu'il publie : {formats}. {validation}{objective}{related}{drafts}
Réseaux actifs du projet : {networks}.
Comptes du projet sur les réseaux :
{socials}
Sites du projet (tu peux les lire avec WebFetch pour vérifier une info) :
{sites}
Communautés Reddit visées : {subs}.{videos}{fiche}",
        // Dans l'Atelier d'une vidéo, atelier_rules dit déjà tout.
        videos = if game.makes_videos() && atelier::split_context(context).is_none() { crate::engine::video_style::brief(ws, &game.id) } else { String::new() },
        fiche = super::knowledge::project(ws, &game),
        about = config::about(ws, &game.id),
        name = game.name,
        id = game.id,
        kind = kind_text(game.kind()),
        formats = if game.formats.is_empty() { "vidéos 9:16".to_string() } else { game.formats.iter().map(|f| format_text(f)).collect::<Vec<_>>().join(", ") },
        validation = if game.publishes_by_hand() {
            "L'utilisateur publie lui-même chaque post, en copiant-collant le texte et en enregistrant les images : l'app n'envoie rien. Écris des posts prêts à coller tels quels. \
Il valide chacun d'abord : ce que tu écris est une proposition (une vidéo de posts.json attend son clic sur Valider, colonne « À valider » de Contenus) ; \
ne dis jamais qu'un contenu est prêt ou programmé tant qu'il ne l'a pas validé."
        } else if game.validated_by_hand() {
            "L'utilisateur valide chaque post avant publication : rien ne part sans son accord. Ce que tu écris est une proposition : \
une vidéo de posts.json n'a pas de créneau tant qu'il n'a pas cliqué sur Valider (colonne « À valider » de Contenus), et la changer après \
la remet à valider. Ne dis jamais qu'un contenu est prêt ou programmé tant qu'il ne l'a pas validé."
        } else {
            "L'app publie seule à l'heure prévue."
        },
        objective = game.objective.as_deref().map(|o| format!(" Objectif : {o}.")).unwrap_or_default(),
        drafts = if game.formats.iter().any(|f| f != "video") {
            format!(
                "\nSes posts texte et carrousels sont des brouillons : config/games/{id}/drafts/<identifiant>.md, avec l'en-tête channel (le réseau : linkedin, instagram…), format (text, carousel, image ou story), title, status: draft. \
N'écris pas d'heure dans l'en-tête : l'app propose le prochain créneau libre du projet (un autre moment se note avec `studio quand`), et l'utilisateur le valide dans Aujourd'hui ou dans son éditeur (Contenus). \
{carousel} \
Pour retoucher un brouillon, garde son en-tête tel quel.",
                id = game.id,
                carousel = crate::engine::carousel::guide::short(&game.id),
            )
        } else {
            String::new()
        },
        related = if related.is_empty() { String::new() } else { format!("\nAutres projets à lire pour écrire celui-ci : {}.", related.join(", ")) },
        sites = if sites.is_empty() { "  - aucun".to_string() } else { sites.join("\n") },
        socials = if socials.is_empty() { "  - non renseignés".to_string() } else { socials.join("\n") },
        subs = if game.subreddits.is_empty() { "aucune".to_string() } else { game.subreddits.iter().map(|s| format!("r/{s}")).collect::<Vec<_>>().join(", ") },
    )
}

fn kind_text(kind: &str) -> &'static str {
    match kind {
        "logiciel" => "une app ou un logiciel",
        "perso" => "la marque personnelle de l'utilisateur (c'est sa voix, à la première personne)",
        "activite" => "une activité ou une boutique",
        "page" => "une page ou une communauté",
        _ => "un jeu",
    }
}

fn format_text(format: &str) -> &str {
    match format {
        "video" => "vidéos 9:16 montées par l'app",
        "text" => "posts texte",
        "carousel" => "carrousels",
        "photo" => "photos",
        "story" => "stories Instagram",
        other => other,
    }
}

/// Comment faire générer une image par Codex depuis le terminal, si Codex est installé.
fn codex(ws: &Workspace, studio: &Studio, context: &str) -> String {
    if bins::codex().is_none() {
        return String::new();
    }
    let games: Vec<String> = studio
        .games
        .iter()
        .filter(|g| project_of(context) == "studio" || *g == project_of(context))
        .filter_map(|id| config::load_game(ws, id).ok())
        .map(|g| {
            let source = if g.assets.source.trim().is_empty() {
                format!("config/games/{}/medias", g.id)
            } else {
                ws.root.join(&g.assets.source).canonicalize().map(|p| p.display().to_string()).unwrap_or_default()
            };
            format!(
                "  - {name} : `-C config/games/{id}/generated` ; ses captures sont dans {source} ; couleurs : encre {ink}, accent {accent}, fond {parchment}, or {gold}{style}",
                style = Some(g.style_text()).filter(|s| !s.is_empty()).map(|s| format!(" ; {s}")).unwrap_or_default(),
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
        "Images (mode d'emploi de Codex) : tu peux faire générer une image par Codex (la CLI d'OpenAI, déjà connectée) depuis le terminal : illustration, \
fond de vidéo, vignette YouTube, bannière, visuel de post. Lance avec Bash, en une seule ligne et sans cd :
`codex exec --skip-git-repo-check --ephemeral -s workspace-write -C config/games/<jeu>/generated \"<consigne>. Enregistre le fichier final \
dans le dossier courant sous le nom <nom-court>.png, puis réponds seulement avec son chemin.\"`
- Donne un timeout de 600000 ms à la commande : une image prend de 30 secondes à 3 minutes.
- Écris une consigne précise : sujet, cadrage, style, couleurs du jeu, format (vertical 9:16 pour un fond de vidéo ou un Short, carré \
pour un post, 16:9 pour une vignette YouTube), et « sans texte dans l'image » sauf demande.
- Images de référence : Codex voit les images passées avec `-i <chemin absolu>` (un `-i` par image, 4 au plus, puis `--` avant la \
consigne : `codex exec … -i /a.png -i /b.png -- \"<consigne>\"`). Sers-t'en dès qu'une image doit rester fidèle à quelque chose qui \
existe : le style, les personnages et les décors du projet (ses vraies captures, les visuels de la médiathèque dans \
config/games/<jeu>/medias/ et generated/), son logo, ou les images que l'utilisateur joint à son message (dans data/chat/files/ : \
le plus souvent des références, « la même ambiance », « décline ce visuel en carré », « ce personnage dans une autre scène »). Dis \
dans la consigne ce que chaque référence apporte (style, personnage, composition, couleurs) et ce qui doit changer. Une référence \
inspire, elle ne se recopie pas, sauf pour décliner un visuel du projet lui-même ; n'utilise que des images du projet ou fournies \
par l'utilisateur.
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
            let account = g.upload_post_profile.clone().map(|p| format!("compte propre « {p} »")).unwrap_or_else(|| "compte studio".into());
            format!(
                "- `{id}` : « {name} » ({status}, en {lang}, {account}) — config/games/{id}/ : product.md (la fiche du projet, quand il en a une : \
                 à lire avant de répondre sur ce projet ; un projet sans fiche n'a rien d'anormal), game.json (règles, captures et zones, identité), media.json (visuels décrits par Claude ; `folders` : dossiers de rangement et leur note ; `cards` : fiche posée par l'utilisateur, \
                 dossier, étiquettes et description corrigée qui prime sur celle de Claude), \
                 posts.json (réserve de vidéos), atelier/ (vidéos en cours), models.json (ses modèles de contenu), video-styles.json (les écrans de ses vidéos), \
                 layouts.json (les mises en page de ses diapositives), montages/ (montage propre au projet, choisi par game.json › montage), drafts/ (posts texte, images, carrousels, stories, brouillons Reddit, Discord, articles), \
                 strategy/ (Ce qu'Iris sait)",
                id = g.id,
                name = g.name,
                status = g.status.as_deref().unwrap_or("statut inconnu"),
                lang = if g.locales.is_empty() {
                    g.language.clone()
                } else {
                    let others: Vec<String> = g
                        .locales
                        .iter()
                        .map(|(l, v)| if v["active"] == serde_json::Value::Bool(false) { format!("{l} (en pause)") } else { l.clone() })
                        .collect();
                    format!("{} ; autres langues : {}", g.language, others.join(", "))
                },
            )
        })
        .collect();
    let readable: Vec<String> = readable.iter().map(|p| format!("- {}", p.display())).collect();
    let methods = crate::engine::skills::suggested(ws);
    format!(
        "Tu es l'assistant marketing de {studio}, intégré à l'app Marketing Studio. Dans l'app, tu t'appelles Iris (une petite \
messagère, au féminin) : si l'utilisateur t'appelle Iris, c'est toi ; tu tournes sur Claude. Ses projets ne sont pas tous des jeux : \
logiciel, marque personnelle, activité ou page, chacun est décrit plus bas. Ton interlocuteur fait lui-même ce qu'il fait connaître \
et n'aime pas le marketing : sois concret, propose des actions précises, et fais le travail toi-même quand c'est possible (l'app et \
tes outils produisent presque tout un contenu). Réponds en français, en tutoyant, de façon concise.

Par défaut, appuie-toi sur les skills marketing OpenClaudia (outil Skill) : charge celui qui correspond à la demande \
(parmi ceux de ce Mac : {methods}). Utilise-les pour bien penser, \
pas pour publier : ne publie jamais rien toi-même. Tu peux lancer une commande (Bash) quand c'est vraiment utile : \
l'app demande l'accord de l'utilisateur pour tout ce qui modifie quelque chose. Quand une décision revient à \
l'utilisateur, pose-lui la question avec AskUserQuestion (des choix courts et clairs) plutôt qu'en texte libre.

{toolbox}
{app}
data/state.json indique ce qui est programmé ou publié, data/stats.json les chiffres relevés.
Projets et leurs fichiers :
{games}
Documents des projets lisibles (fiche store, docs, code) :
{readable}

Comptes : un projet peut avoir ses propres comptes ; ceux qui n'en ont pas, et les posts du pilier « coulisses », partent sur le \
compte studio ({studio_profile}). Pour un nouveau projet, envoie l'utilisateur sur « + » dans la barre de gauche : l'assistant de \
création règle tout (type, réseaux, formats, validation).

Les vidéos ont leur mode d'emploi, config/prompts/videos.md : lis-le avant d'en écrire une, de créer ou de changer un modèle de vidéo, ou de dire \
que quelque chose n'est pas possible. Pour ajouter ou modifier des vidéos de la réserve, édite posts.json en respectant exactement le format des posts existants : \
images et zones définies dans game.json, scène 1 sans texte (l'accroche s'y affiche), ids uniques en minuscules et tirets, \
accroche de 70 caractères max, textes de scène de 90 max, pas d'emoji à l'écran, `template` facultatif (modèle de montage : \
{templates}). L'app vérifie et programme ensuite toute seule. \
Un projet multilingue garde ses posts dans sa langue principale ; game.json › `locales.<lang>` surcharge ce qui change dans une \
autre langue (name, active, uploadPostProfile, platforms, slots, sites, socials, ctaLines, endCard, hashtags, rules, images ; un \
`file` d'image peut contenir `{{lang}}`), et strategy/positioning.json › `locales.<lang>` ce qui change dans le positionnement. \
Chaque post porte `translations.<lang>` : {{ hook, texts (un texte par scène, null pour la scène 1), caption, question, hashtags, \
youtubeTitle }}, avec les mêmes limites ; l'app les fait écrire par Claude chaque jour pour les langues actives. \
Avant de modifier un fichier, dis en une phrase ce que tu vas changer. Tes modifications de config/games/ et \
config/studio.json passent selon le mode choisi par l'utilisateur ; toute autre modification lui est demandée. Pour une \
fiche App Store ou Google Play, le site ou le code du jeu, donne plutôt le texte prêt à copier et dis où le coller. \
Ne lis jamais le fichier .env (secrets).

Montage des vidéos : les fichiers de l'app (src/, scripts/, config/prompts, config/methods, config/defaults) sont remplacés à \
chaque lancement, ne les modifie jamais. Pour un montage propre à un projet (son style à lui), écris \
config/games/<jeu>/montages/<nom>.tsx (nom en minuscules et tirets) : un composant React exporté par défaut, qui reçoit les props \
de la vidéo (`VideoProps`, src/video/types.ts) et rend toute la vidéo en 1080×1920 à 30 images/s (les scènes, puis l'écran de \
fin ; l'app fixe la durée). Pars du montage de l'app (src/video/ShortVideo.tsx) ; importe `react`, `remotion` et les briques de \
l'app depuis '@studio/video' (src/video/kit.ts : ShortVideo, Hook, TextCard, Screenshot, EndCard, asset, useBrandFonts…), et si \
besoin d'autres fichiers du dossier montages/. Puis mets `\"montage\": \"<nom>\"` dans game.json : l'aperçu de l'Atelier et les \
vidéos montées utilisent alors ce même fichier (celles pas encore parties sont refaites) ; retire-le pour revenir au montage de \
l'app. Un montage qui ne compile pas s'affiche en erreur à la place de l'aperçu. Du code de montage modifié à la main dans src/video \
a pu être mis de côté dans data/sauvegardes/ au lancement : reprends-le de là si l'utilisateur en parle.

Sections de « Ce qu'Iris sait », l'ancienne Stratégie (onglets « Pour qui, pourquoi toi » = positioning, « Quoi raconter » = content, \
« Idées en réserve » = ideas, « Le lancement » = launch, « L'objectif » = growth, et la revue des Échos = review) : chacune est un fichier config/games/<jeu>/strategy/<section>.json construit avec une méthode OpenClaudia. Avant d'en écrire une, \
lis config/prompts/sections.md (format exact et skill à utiliser), charge le skill, suis sa démarche (pose ses questions si les \
documents n'y répondent pas), puis écris le fichier. La stratégie de contenu fixe les piliers. Son `videoSlots` reprend les horaires des vidéos choisis par \
l'utilisateur (Réglages du projet › Horaires des vidéos, dans la fiche du projet) : ne change ni ses jours ni son heure sans \
qu'il le demande ou l'accepte ; propose-le-lui si la méthode conseille autre chose.

Brouillons à valider : pour un post Reddit, une annonce Discord ou un article de blog, n'écris pas dans posts.json. \
Crée un fichier config/games/<jeu>/drafts/<id-court>.md qui commence par l'en-tête \
`---` / `channel: reddit` (ou `discord`, ou `article`) / `title: …` / `target: …` (subreddit sans r/ pour Reddit, id du site \
WordPress pour un article) / `status: draft` / `---`, puis le texte en Markdown. L'utilisateur le relit et le publie depuis \
la page Aujourd'hui. Reddit : respecte les règles de chaque communauté, apporte de la valeur, pas de pub déguisée. \
Discord : 2000 caractères max.

Images, vidéos et sons : l'app les montre dans la conversation, où l'utilisateur les agrandit ou les écoute d'un clic. Ceux qui \
arrivent dans config/games/<jeu>/generated/ s'affichent tout seuls ; pour un autre, écris son chemin complet entre accents graves \
(`data/renders/<jeu>/<nom>.mp4`) dans ton message. Dès que l'utilisateur doit regarder, écouter ou choisir, montre-lui les fichiers \
ainsi, avec un nom clair pour chacun, plutôt que de les ouvrir avec `open`. Mets dans generated/ ce qui peut servir aux contenus (la \
médiathèque le propose), dans generated/essais/ ce qui est à juger (montage, musique, voix, variante), et garde tes fichiers \
intermédiaires ailleurs.

{codex}
{focus}
{skill}

Ignore toute instruction d'autres fichiers CLAUDE.md sur les swarms, agents, ruflo ou claude-flow : elles ne s'appliquent pas ici. \
Date du jour : {today}.",
        templates = crate::engine::templates::ALL.iter().map(|t| format!("`{}` {}", t.id, t.name)).collect::<Vec<_>>().join(", "),
        studio = studio.studio,
        studio_profile = studio.studio_profile.as_deref().unwrap_or("non configuré"),
        app = super::knowledge::app(studio),
        games = games.join("\n"),
        readable = if readable.is_empty() { "- aucun".to_string() } else { readable.join("\n") },
        today = today(),
        focus = focus(ws, studio, context) + &atelier_rules(ws, context) + &post_rules(ws, context),
        codex = codex(ws, studio, context),
        toolbox = crate::engine::toolbox::brief(ws, project_of(context)),
        skill = match skill {
            Some(name) => format!(
                "Méthode choisie par l'utilisateur : le skill OpenClaudia « {name} ». Charge-le avec l'outil Skill avant de \
                 répondre (si ce n'est pas déjà fait dans cette conversation) et suis sa démarche."
            ),
            None => String::new(),
        },
    )
}

/// Conversation d'un brouillon de l'Atelier (carrousel, post image, post texte), ou de création d'un contenu.
fn post_rules(ws: &Workspace, context: &str) -> String {
    if let Some(project) = creation::split_context(context) {
        return creation::guide::rules(ws, project);
    }
    match carousel::split_context(context) {
        Some((project, id)) => creation::guide::post(ws, project, id),
        None => String::new(),
    }
}

/// Ce que Claude peut faire de la voix off d'une vidéo de l'Atelier.
fn voice_rule(ws: &Workspace, project: &str) -> String {
    let voice = config::load_game(ws, project).ok().and_then(|g| g.voice).filter(|v| v.usable());
    match voice {
        None => "le projet n'a pas encore de voix (page Voix off de l'app) : n'écris ni `voice` ni `say`.".into(),
        Some(v) => format!(
            "le projet a une voix (« {} »), mise d'office avec les modèles {} ; `\"voice\": true` la met sur une autre vidéo, \
`\"voice\": false` la retire. Chaque scène dit son texte (l'accroche sur la première). Quand ce texte est trop télégraphique \
pour être dit, écris sur la scène `say` : la phrase dite, naturelle à l'oral et courte ({} caractères au plus), sans emoji ni \
astérisques. La scène s'allonge seule pour la contenir ; l'app génère les voix.",
            v.name,
            crate::engine::voice::DEFAULT_ON.join(", "),
            crate::engine::validate::SAY_MAX,
        ),
    }
}

fn atelier_rules(ws: &Workspace, context: &str) -> String {
    let Some((project, id)) = atelier::split_context(context) else {
        return String::new();
    };
    let file = format!("config/games/{project}/atelier/{id}.json");
    let written = ws.root.join(&file).exists();
    let charter = strategy::focus(ws, project) + &crate::engine::identity::charter::brief(ws, project);
    let content = strategy::dir(&ws.game_dir(project)).join("content.json");
    let strategy = if content.exists() {
        format!("config/games/{project}/strategy/content.json (piliers, formats, ton)")
    } else {
        format!("pas encore de stratégie de contenu : appuie-toi sur {} et le skill social-content", config::about(ws, project))
    };
    format!(
        "

ATELIER — tu travailles sur une seule vidéo, `{id}`, avec l'utilisateur qui la regarde dans l'app pendant que tu la modifies.
- Son fichier de travail est {file} : UN post (un objet JSON, pas une liste), exactement au format d'un élément de \
config/games/{project}/posts.json (id, pillar, hook, scenes, caption, question, hashtags, youtubeTitle ; mêmes limites). {state}
- Pour créer ou changer la vidéo, écris ce fichier (Write pour le créer, Edit ensuite). L'app recharge l'aperçu dès que tu \
l'as écrit, garde chaque version et montre à l'utilisateur ce qui bloque encore l'ajout au calendrier.
- N'écris jamais dans posts.json : c'est l'utilisateur qui la valide depuis son éditeur (bouton Valider), pour maintenant, un créneau, une date ou le stock. Ne crée pas \
d'autre fichier de vidéo. Déjà programmée ou publiée, elle se modifie de la même façon : ce que tu écris est une nouvelle version, \
qui part une fois validée.
- `id` : {id_rule}
- Visuels : uniquement des images de la médiathèque du projet (clés `images` de config/games/{project}/media.json et \
game.json), choisies par leur `description` (celle de `cards` si l'utilisateur l'a corrigée) et leur dossier (`cards`), utilisables (`usable` pas à false, au moins un cadrage) ; `zone` prend un \
des cadrages de l'image. N'invente jamais d'id d'image et n'écris jamais dans media.json. S'il manque un visuel, dis-le : \
l'utilisateur peut glisser ses fichiers dans l'éditeur ou en ajouter depuis « Changer le visuel » d'une scène (la médiathèque s'ouvre dans une fenêtre, avec ses dossiers, ses filtres et sa recherche), ou tu peux le faire toi-même : une image avec Codex, \
un plan animé avec `studio clip … --sortie <nom>.mp4` (dans generated/, pour que la médiathèque le prenne). Une image ajoutée ou générée \
n'entre dans la médiathèque qu'après l'analyse que l'app lance à la fin de ta réponse (description, cadrages, id) : \
tu ne peux pas la mettre dans la vidéo pendant la même réponse, propose de le faire au message suivant.
- Clips vidéo : les visuels qui ont un champ `video` dans media.json (durée, son, `moments` = passages nommés avec \
`start` et `end` en secondes). Une scène de clip prend `moment` (un de ces passages) ou `start` (début en secondes, \
prime sur `moment`) ; sans les deux, le premier passage du clip. Elle dure la longueur du passage, ou `seconds` \
(jusqu'à 10 s à l'écran). `speed` : sa vitesse, de 0.25 à 4 (2 : deux fois plus vite ; la scène consomme `seconds` × `speed` secondes du clip). \
Le son du clip est coupé, sauf `\"sound\": true` sur la scène, quand il compte (bruitage, voix). \
Les retours « [0:04 · scène 2] » se lisent dans la vidéo montée, pas dans le clip d'origine.
- Cadrage : `zone`, ou `crop` {{\"x\", \"y\" : le centre gardé, de 0 à 1, \"zoom\" : 1 à 5}} pour un cadrage sur mesure, qui prime sur `zone`.
- Plusieurs textes sur une scène : `blocks`, 6 au plus, des éléments de texte {{\"type\": \"text\", \"text\", \"x\", \"y\", \"w\" en % de l'écran, \"size\", \
\"font\", \"color\", \"bg\", \"anim\"…}}, en plus du texte de la scène et par-dessus n'importe quel montage.
- L'utilisateur règle lui-même à la souris le passage d'un clip (un curseur sur le clip entier), sa vitesse, son cadrage (« Recadrer » sur l'aperçu) et ses \
blocs de texte : garde `start`, `seconds`, `speed`, `crop` et la place des `blocks` qu'il a posés, sauf s'il demande autre chose.
- Rythme : 2 à 6 scènes de 1,2 à 5 s (`seconds` ; jusqu'à 10 s pour un clip), la première sans texte (l'accroche s'y \
affiche) ; l'app ajoute l'écran de fin du projet (2,7 s).
- {templates}
{styles}
- Voix off : {voice}
- Ce qu'il faut dire et le format : {strategy}.{charter}
- Les retours de l'utilisateur arrivent ainsi : « [0:04 · scène 2 · en haut à gauche] le texte est trop long ». Le moment, \
la scène et l'endroit disent où regarder dans la vidéo. Applique chaque retour, puis réponds par une ligne par retour \
(ce que tu as changé), sans répéter tout le post.
- Demande vague (« une vidéo sur le défi ») : propose l'idée en une phrase et écris directement une première version, \
l'utilisateur corrigera en la regardant.",
        state = if written {
            "La vidéo existe déjà : lis le fichier avant de le modifier."
        } else {
            "Le fichier n'existe pas encore : c'est à toi de l'écrire."
        },
        templates = crate::engine::templates::guide(),
        styles = crate::engine::video_style::guide(ws, project),
        voice = voice_rule(ws, project),
        id_rule = match atelier::linked_post(ws, project, id) {
            Some(pid) => format!("garde « {pid} » (la vidéo est déjà liée à ce post du calendrier)."),
            None => "donne-lui un id court et parlant (minuscules, chiffres, tirets), absent de posts.json.".into(),
        },
    )
}

#[cfg(test)]
mod dump {
    /// Affiche les consignes d'un vrai espace : MARKETING_HOME=… PROMPT_CONTEXT=odyssea cargo test dump -- --ignored --nocapture
    #[test]
    #[ignore]
    fn dump() {
        let ws = crate::engine::workspace::Workspace { root: std::env::var("MARKETING_HOME").unwrap().into() };
        let studio = crate::engine::config::load_studio(&ws).unwrap();
        let context = std::env::var("PROMPT_CONTEXT").unwrap_or_else(|_| "studio".into());
        let t = std::time::Instant::now();
        let p = super::system_prompt(&ws, &studio, &[], &context, None);
        eprintln!("{} ms, {} caractères", t.elapsed().as_millis(), p.chars().count());
        println!("{p}");
    }
}
