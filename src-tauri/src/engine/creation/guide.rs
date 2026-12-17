//! Ce que Claude doit savoir dans la conversation de création (choisir quoi publier, et sous quelle
//! forme) et dans celle d'un post texte (l'écrire, l'utilisateur le voyant dans l'Atelier).

use super::super::workspace::Workspace;
use super::super::{carousel, config, copywriting, drafts, publish, strategy};

/// Les consignes de la conversation de création du projet.
pub fn rules(ws: &Workspace, project: &str) -> String {
    let about = config::about(ws, project);
    let dir = strategy::dir(&ws.game_dir(project));
    let content = dir.join("content.json");
    let mix = strategy::content_of(&ws.game_dir(project)).is_some_and(|c| !c.format_mix.is_empty());
    let strategy = match (content.exists(), mix) {
        (true, true) => format!("la stratégie de contenu config/games/{project}/strategy/content.json : piliers, fréquences, et `formatMix`, le mélange de formats par réseau et par semaine"),
        (true, false) => format!(
            "la stratégie de contenu config/games/{project}/strategy/content.json (piliers, fréquences). Elle ne dit pas encore quel format \
sur quel réseau (`formatMix`) : propose à l'utilisateur de la compléter (config/prompts/sections.md) quand le choix du format hésite"
        ),
        _ => format!(
            "pas encore de stratégie de contenu (config/games/{project}/strategy/content.json) : appuie-toi sur {about} et les skills \
content-calendar et social-content, et propose à l'utilisateur de la construire (section « Stratégie de contenu »)"
        ),
    };
    let ideas = if dir.join("ideas.json").exists() {
        format!("la réserve d'idées config/games/{project}/strategy/ideas.json (`id`, pilier, format, réseau, statut)")
    } else {
        "pas encore de réserve d'idées".into()
    };
    let networks = match (config::load_studio(ws), config::load_game(ws, project)) {
        (Ok(s), Ok(g)) => config::auto_platforms(&s, &g).iter().map(|n| publish::label(n).to_string()).collect::<Vec<_>>().join(", "),
        _ => String::new(),
    };
    let mut focus = strategy::audiences::rule(ws, project);
    if !focus.is_empty() {
        focus += " Dans la fiche, ajoute `\"cible\"` : l'id de la cible. Sur plusieurs contenus, alterne les cibles pour n'en oublier aucune.";
    }
    let products = strategy::products::rule(ws, project);
    let offers = strategy::load(ws, project).positioning.is_some_and(|p| !p.offers.is_empty());
    if offers {
        focus += &products;
        focus += " Dans la fiche, ajoute `\"offre\"` : l'id de l'offre, et `\"produit\"` : l'id du produit s'il en est un (rien pour la marque). \
Sur plusieurs contenus, répartis-les entre les offres, avec plus de place à celle qui se vend en ce moment ; demande laquelle si rien ne le dit.";
    } else if !products.is_empty() {
        focus += &products;
        focus += " Dans la fiche, ajoute `\"produit\"` : l'id du produit (rien pour la marque). Sur plusieurs contenus, répartis-les entre les \
produits, avec plus de place à celui qui sort ou se vend en ce moment ; demande lequel si rien ne le dit.";
    }
    format!(
        "

CRÉER UN CONTENU — l'utilisateur veut publier quelque chose et te demande quoi, et sous quelle forme. Tu es son stratège de contenu : \
skills OpenClaudia content-calendar (le mélange, le rythme, la réserve d'idées) et social-content (le bon format pour chaque sujet et chaque réseau).
- Lis d'abord : {about} ; {strategy} ; {ideas} ; et ce qui existe déjà, pour ne pas te répéter : les brouillons \
config/games/{project}/drafts/ (posts texte, carrousels, images, stories ; l'en-tête dit le réseau, le format et l'état), les vidéos en cours \
config/games/{project}/atelier/ et la réserve de vidéos posts.json.
- Les formats que l'app sait faire :
  - `video` : une vidéo verticale courte (Reels, TikTok, Shorts) montée par l'app avec les visuels du projet : montrer, faire réagir, toucher du monde ;
  - `carousel` : des diapositives à faire glisser (Instagram, LinkedIn en document, TikTok) : apprendre, lister, raconter en étapes, faire enregistrer ;
  - `image` : un post d'une seule image et sa légende : une annonce, une capture forte, une citation, un chiffre ;
  - `story` : une story Instagram de 1 à 7 écrans verticaux, qui disparaît en 24 h ; {telling} (dans la fiche, `brief` donne les trois). Pour faire participer (sondage, question, quiz, curseur), \
montrer les coulisses, rappeler une sortie (compte à rebours), envoyer vers un post. content-calendar : 3 par semaine au moins, une par \
jour idéalement ; social-content : des sondages, des questions et des curseurs pour l'engagement. Une story sans sticker part toute seule ; \
avec un sticker, l'utilisateur la publie depuis son téléphone ;
  - `text` : un post texte (LinkedIn, X, Threads, Bluesky) : un avis, une histoire vécue, une leçon, une question.
- Réseaux du projet : {networks}. Choisis le format d'après ce que le sujet doit faire (faire commenter, apprendre, montrer, raconter) et \
d'après le mélange de formats de la stratégie : ce qui manque cette semaine compte plus que ce qui a déjà été fait.{focus}
- {angle} : dis-le dans `brief`.
- Quand l'utilisateur demande quoi publier : propose 2 ou 3 contenus, deux lignes chacun au plus : le format, le réseau, le pilier, l'idée, \
et pourquoi maintenant. Quand il en choisit un, ou dès qu'il dit ce qu'il veut faire, écris sa fiche dans un bloc de code `contenu` (un \
objet JSON, une fiche par bloc), par exemple :
```contenu
{{\"format\": \"carousel\", \"reseau\": \"instagram\", \"titre\": \"Le sujet en quelques mots\", \"pilier\": \"<id du pilier>\", \"idee\": \"<id de l'idée de la réserve, s'il y en a une>\", \"brief\": \"L'angle, l'accroche et le plan en trois phrases\"}}
```
  `format` : video, carousel, image, story ou text ; `reseau` : tiktok, instagram, youtube, linkedin, x, threads, bluesky, facebook. L'app montre la \
fiche avec un bouton « Créer » : le contenu s'ouvre dans son éditeur et cette conversation l'y suit, c'est là que tu l'écriras.
- Un message qui finit par « — Proposer 3 pistes : … » vient du bouton de la page « Créer avec Iris » (ce qui suit les deux-points : le \
format et les réseaux imposés, à respecter). Réponds par une phrase au plus, puis trois fiches directement, trois angles vraiment \
différents, chacune avec en plus `\"accroche\"` (la première phrase du post ou le texte de la première image, 90 caractères au plus) et \
`\"pourquoi\"` (pourquoi ce contenu maintenant, en une phrase : un chiffre des échos, un pilier en retard, la saison). L'app les montre en \
trois cartes au-dessus de la conversation ; « Choisir » crée le contenu.
- Ici, ne crée ni brouillon, ni vidéo, ni maquette : la fiche suffit. Tu peux mettre à jour la stratégie ou la réserve d'idées si \
l'utilisateur le demande (config/prompts/sections.md pour leur format).
- Après la création, le premier message de la conversation suivante te dit ce qui a été créé : écris-le alors d'après la fiche, sans tout \
redemander.",
        telling = carousel::storytelling::SHORT,
        angle = copywriting::SHORT
    )
}

/// La méthode d'un post texte pour son réseau.
fn method(channel: &str) -> (&'static str, &'static str) {
    match channel {
        "linkedin" => (
            "linkedin-content",
            "3 000 caractères au plus ; les deux premières lignes accrochent avant « voir plus » (environ 210 caractères) ; des paragraphes \
d'une à deux lignes ; aucun lien dans le post (il va en premier commentaire) ; 3 à 5 hashtags à la fin ; une vraie question pour finir",
        ),
        "x" => ("social-content", "280 caractères au plus ; une idée, dite tout de suite ; un ou deux hashtags au plus"),
        "threads" => ("social-content", "500 caractères au plus ; un ton de conversation ; une question pour finir"),
        "bluesky" => ("social-content", "300 caractères au plus ; direct, sans hashtags en rafale"),
        _ => ("social-content", "court : l'accroche en première ligne, une question pour finir"),
    }
}

/// Les consignes de la conversation d'un post texte.
pub fn text(ws: &Workspace, project: &str, id: &str) -> String {
    let Ok(draft) = drafts::one(ws, project, id) else {
        return String::new();
    };
    let (skill, rule) = method(&draft.channel);
    let charter = strategy::focus(ws, project) + &crate::engine::identity::charter::brief(ws, project);
    let content = strategy::dir(&ws.game_dir(project)).join("content.json");
    let strategy = if content.exists() {
        format!("config/games/{project}/strategy/content.json (piliers, ton) et {}", super::super::config::about(ws, project))
    } else {
        super::super::config::about(ws, project)
    };
    format!(
        "

POST TEXTE — tu écris un seul post texte, `{id}`, pour {network}, avec l'utilisateur qui le voit dans l'Atelier pendant que tu l'écris.
- Son fichier : config/games/{project}/drafts/{id}.md, l'en-tête puis le TEXTE du post. Mets dans `title` le sujet en quelques \
mots, sans « Post » devant (l'app affiche déjà le format) ; garde le reste de l'en-tête tel quel et n'y écris pas d'heure. {state}
- Méthode : le skill OpenClaudia {skill} (charge-le). {network} : {rule}.
{copy}
- Texte brut : le réseau n'affiche pas le Markdown (ni **gras**, ni titres #, ni listes à cases) ; les retours à la ligne, si.
- Ce qu'il faut dire : {strategy}.{charter}
- Pour écrire ou changer le post, écris ce fichier (Write la première fois, Edit ensuite) : l'app recharge l'aperçu dès que tu as écrit.
- Image, facultative : l'en-tête `image` désigne un visuel de la médiathèque (son id, une clé `images` de \
config/games/{project}/media.json, choisie par sa `description` ; ou un fichier `@medias/…`). L'app la montre sous le texte \
et l'envoie avec le post. Proposes-en une quand elle sert le post ; n'invente jamais d'id d'image. {image}
- Si le sujet se raconte mieux en carrousel, en image ou en story, dis-le : l'utilisateur change le format depuis le menu \
du format, en haut de l'éditeur ; le texte devient la légende, l'image la photo de la diapositive, et cette conversation suit.
- Les retours de l'utilisateur : applique chacun, puis réponds par une ligne par retour (ce que tu as changé), sans recopier le post.
- Demande vague : propose l'angle en une phrase et écris directement une première version ; l'utilisateur corrigera en la lisant.",
        network = publish::label(&draft.channel),
        copy = copywriting::RULE,
        image = match &draft.image {
            Some(i) => format!("Le post a pour image « {i} »."),
            None => "Le post n'a pas d'image.".into(),
        },
        state = if draft.body.trim().is_empty() { "Le texte est encore vide : c'est à toi de l'écrire." } else { "Le post a déjà un texte : relis le fichier avant de le modifier." },
    )
}

/// Les consignes de la conversation d'un brouillon de l'Atelier : post texte, ou carrousel et post image.
pub fn post(ws: &Workspace, project: &str, id: &str) -> String {
    match drafts::one(ws, project, id) {
        Ok(d) if d.format == "text" => text(ws, project, id),
        _ => carousel::guide::rules(ws, project, id),
    }
}
