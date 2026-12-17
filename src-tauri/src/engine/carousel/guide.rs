//! Ce que Claude doit savoir pour monter un carrousel : ses deux fichiers, la maquette (des diapositives libres,
//! faites d'éléments qu'il pose lui-même), les mises en page du projet, et le plan d'un carrousel selon la
//! méthode social-content d'OpenClaudia.

use super::super::copywriting;
use super::super::strategy;
use super::super::workspace::Workspace;
use super::element::{FRAMES, SHAPES};
use super::layouts;
use super::model::{self, COVER_WORDS_MAX, MAX_SLIDES, WORDS_MAX};
use super::storytelling;

/// Les fonds que la maquette peut prendre, avec ceux du projet (page Identité).
fn backgrounds(ws: &Workspace, project: &str) -> String {
    let game = super::super::config::load_game(ws, project).ok();
    let own = game.as_ref().map(|g| g.brand.backgrounds.clone()).unwrap_or_default();
    let default = game.as_ref().and_then(|g| g.brand.background.clone()).filter(|id| own.iter().any(|b| &b.id == id));
    let effects = super::backdrop::EFFECTS.iter().map(|(id, _)| *id).collect::<Vec<_>>().join(", ");
    let mut out = format!(
        "`background`, facultatif : clair, sombre, vive, accent (les couleurs de l'identité visuelle du projet), #rrggbb, `photo:<visuel>` \
(une photo de la médiathèque en fond, cadrée au besoin par `focus` [x, y] en % et `zoom` de 1 à 5, écrits à côté de `background`){}. `effect`, sur un fond de couleur : {effects}. `veil`, sur une photo de fond : de -0.85 (voile \
clair, texte sombre) à 0.85 (voile sombre, texte clair) ; sans `veil`, l'app pose le plus léger qui rend le texte lisible : n'en écris que sur demande.",
        if own.is_empty() { "" } else { ", ou un fond du projet, `fond:<id>`" }
    );
    if !own.is_empty() {
        let list = own
            .iter()
            .map(|b| {
                let what = match (&b.image, &b.effect) {
                    (Some(_), _) => "image".to_string(),
                    (None, Some(e)) => format!("{} avec effet {e}", b.color),
                    (None, None) => b.color.clone(),
                };
                format!("`fond:{}` « {} » ({what})", b.id, b.name)
            })
            .collect::<Vec<_>>()
            .join(", ");
        out += &format!(" Les fonds du projet : {list}.");
    }
    out += &match default {
        Some(id) => format!(" Sans `background`, une diapositive prend le fond par défaut du projet, `fond:{id}` : c'est la charte, n'en change que pour varier le rythme ou sur demande."),
        None => " Sans `background`, la couverture prend le fond sombre, la fin la couleur vive, les autres le fond clair.".into(),
    };
    out
}

/// La légende, réseau par réseau (social-content).
fn caption_rule(channel: &str) -> &'static str {
    match channel {
        "instagram" => "la première ligne accroche (125 caractères avant « plus »), un appel à l'action (« Enregistre-le », « Dis-moi en commentaire… »), 5 à 15 hashtags à la fin, 2 200 caractères au plus",
        "linkedin" => "les deux premières lignes accrochent avant « voir plus » (210 caractères), texte brut sans Markdown, aucun lien (il va en premier commentaire), 3 à 5 hashtags à la fin, une vraie question pour finir",
        "tiktok" => "une à deux phrases, puis 3 à 5 hashtags",
        _ => "courte, l'accroche en première ligne",
    }
}

/// En une ligne, pour la conversation d'un projet.
pub fn short(project: &str) -> String {
    format!(
        "Un carrousel : le brouillon (format: carousel) a la légende pour corps, et sa maquette est dans config/games/{project}/drafts/<identifiant>.slides.json \
({{\"ratio\": \"4:5\", \"slides\": [{{\"layout\": …, \"elements\": [textes, images, formes, décors posés en %]}}, …]}} ; les mises en page du projet \
sont dans config/games/{project}/layouts.json, ses modèles dans config/games/{project}/models.json). Un post image est la même chose avec `format: image` et une seule diapositive ; une story \
Instagram, avec `format: story`, 1 à 7 écrans en 9:16 ; {telling}. Le mieux est de les monter dans l'Atelier du projet (« Créer un contenu ») : \
l'utilisateur les voit et les retouche pendant que tu les écris, et tu y as toutes les consignes.",
        telling = storytelling::SHORT
    )
}

/// Le plan d'un contenu, selon sa sorte.
fn plan(kind: &str, by_hand: bool) -> String {
    match kind {
        "image" => "- Post image : une seule diapositive, jamais plus. Une photo seule (une vraie capture, une photo, un visuel déjà composé) : une \
image plein cadre sans texte, et `\"foot\": false`. Un visuel avec un texte court (une citation, un chiffre, une annonce) : le texte en éléments, \
posé sur la photo (avec `veil`) ou à côté. Tout le message passe dans l'image et la légende : l'image arrête le défilement, la légende raconte.\n".to_string()
            + copywriting::RULE,
        "story" => format!(
            "{telling}
- Instagram couvre les 250 px du haut (le compte, la barre de progression) et les 340 px du bas (la réponse) : \
garde les textes entre 13 % et 82 % de la hauteur. L'app ne met ni compte, ni numéro, ni « Glisse » : Instagram montre lui-même le compte et la progression.
- `sticker`, facultatif, un par écran au plus : {{\"kind\": …, \"text\": …}}. `kind` : publication (un post du projet en partage : `post` l'identifiant \
de son brouillon, ou `video:<projet>/<id dans posts.json>`, `text` son titre ; il doit être en ligne sur Instagram avant la story), sondage (`text` la question, `options` 2 à 4 \
réponses courtes), quiz (`text`, `options`, `answer` l'indice de la bonne réponse, 0 pour la première), question (`text` la question posée \
aux abonnés), curseur (`text`, `emoji`), compte-a-rebours (`text` le titre, `date` « 2026-12-24 18:00 »), lien (`url`, `text` le texte du \
bouton), mention (`text` « @compte »). L'app le montre en pointillés là où il ira, jamais dans l'image : l'utilisateur le pose dans Instagram. \
Une story avec un sticker se publie depuis le téléphone ; sans sticker, elle part toute seule à son heure. N'en mets que là où il fait \
participer, et laisse-lui la place (le bas du milieu de l'écran, ou ailleurs avec `edits.sticker` : {{\"x\", \"y\", \"w\"}} en %).",
            telling = storytelling::plan(by_hand)
        ),
        _ => format!(
            "- Le plan (social-content, « Carousel Outlines ») : la couverture accroche et doit marcher seule dans le fil ; puis le contexte (pourquoi ça \
compte) ; un point par diapositive ; un récap ; la dernière demande une action (s'abonner, enregistrer, commenter, essayer). 5 à 10 diapositives \
en général, {MAX_SLIDES} au plus. Une idée par diapositive, {WORDS_MAX} mots au plus, l'accroche de couverture en {COVER_WORDS_MAX} mots au \
plus. L'app numérote les diapositives, met « Glisse → » sur la couverture et le compte du projet en bas : ne les écris pas.
{copy}",
            copy = copywriting::RULE
        ),
    }
}

/// Les mises en page du projet, et ce que Claude peut en faire.
fn project_layouts(ws: &Workspace, project: &str) -> String {
    let own = layouts::load(ws, project);
    let file = format!("config/games/{project}/layouts.json");
    let list = if own.layouts.is_empty() {
        "Le projet n'en a pas encore.".to_string()
    } else {
        let names = own
            .layouts
            .iter()
            .take(24)
            .map(|t| format!("`{}` « {} » ({} éléments{})", t.id, t.name, t.elements.len(), if t.by == "toi" { ", enregistrée par l'utilisateur" } else { "" }))
            .collect::<Vec<_>>()
            .join(", ");
        format!("Celles du projet : {names} ; lis le fichier pour leurs éléments.")
    };
    let rule = if own.freedom == "strict" {
        format!(
            "  - Réglage du projet : s'en tenir à ses mises en page. Pars toujours de l'une d'elles (celles de départ s'il n'en a pas) : copie ses \
éléments et ne change que les textes et les images. N'invente pas de mise en page et ne touche pas à {file}. Si la demande n'entre dans \
aucune, dis-le : l'utilisateur peut changer ce réglage dans Identité."
        )
    } else {
        format!(
            "  - Réglage du projet : composer librement dans la charte. Pars d'une mise en page du projet quand elle convient (copie ses éléments, \
change les contenus) ; sinon invente la tienne, avec les couleurs, les polices et les fonds du projet. Quand tu crées un style à la demande \
de l'utilisateur (un style décrit, une image de référence), ajoute ses mises en page (la couverture, une diapositive type, la fin) au \
début de `layouts` dans {file} (`\"by\": \"claude\"`, `\"note\"` : d'où il vient, `\"when\"` : la date du jour), garde les autres telles \
quelles, puis dis-le en une ligne : l'utilisateur les retrouve dans Identité et dans l'éditeur."
        )
    };
    format!(
        "- Les mises en page du projet : {file}, {{\"freedom\": …, \"layouts\": [{{\"id\", \"name\", \"by\", \"note\", \"when\", \"background\", \"foot\", \
\"elements\"}}]}}. {list} Celles de départ reprennent les mises en page de l'app : couverture (image plein cadre voilée, titre en bas), \
texte, image-haut, plein-cadre, photo, chiffre, citation, liste, fin (logo puis appel à l'action). Le `layout` d'une diapositive dit de \
laquelle elle part.\n{rule}"
    )
}

/// Les consignes de la conversation d'un carrousel (ou d'un post image, ou d'une story).
pub fn rules(ws: &Workspace, project: &str, id: &str) -> String {
    let design = super::read_design(ws, project, id);
    let draft = super::drafts::one(ws, project, id).ok();
    let channel = draft.as_ref().map(|d| d.channel.clone()).unwrap_or_default();
    let kind = draft.as_ref().map(|d| d.format.clone()).unwrap_or_default();
    let ratio = design.as_ref().map(|d| d.ratio.clone()).unwrap_or_else(|| "4:5".into());
    let unit = if kind == "story" { "écran" } else { "diapositive" };
    let state = match &design {
        Some(d) if !d.slides.is_empty() => "Elle existe déjà : lis-la avant de la modifier.".to_string(),
        _ => format!("Elle est encore vide : c'est à toi d'écrire les {unit}s."),
    };
    let content = strategy::dir(&ws.game_dir(project)).join("content.json");
    let strategy = if content.exists() {
        format!("config/games/{project}/strategy/content.json (piliers, formats, ton) et {}", super::super::config::about(ws, project))
    } else {
        format!("{} ; pas encore de stratégie de contenu, appuie-toi sur le skill social-content", super::super::config::about(ws, project))
    };
    let (w, h) = model::size(&ratio);
    let network = super::super::publish::label(&channel);
    let charter = strategy::focus(ws, project) + &crate::engine::identity::charter::brief(ws, project);
    let (what, body) = match kind.as_str() {
        "image" => (
            format!("POST IMAGE — tu prépares un seul post image, `{id}`, pour {network}, avec l'utilisateur qui le regarde dans l'Atelier pendant \
que tu le modifies. C'est une maquette d'UNE seule diapositive : l'image du post."),
            "la LÉGENDE du post",
        ),
        "story" => (
            format!("STORY INSTAGRAM — tu montes une seule story, `{id}`, avec l'utilisateur qui la regarde dans l'Atelier pendant que tu la modifies. \
C'est une maquette de 1 à {} écrans verticaux, montrés l'un après l'autre.", super::story::MAX_SCREENS),
            "un corps vide (une story n'a pas de légende)",
        ),
        _ => (
            format!("CARROUSEL — tu montes un seul carrousel, `{id}`, pour {network}, avec l'utilisateur qui le regarde dans l'Atelier pendant que tu le modifies."),
            "la LÉGENDE du post",
        ),
    };
    let ratio_rule = if kind == "story" {
        "`ratio` : toujours 9:16.".to_string()
    } else {
        "`ratio` : 4:5 (Instagram, LinkedIn), 1:1, 3:4 ou 9:16 (TikTok) ; garde celui qui est écrit, sauf demande.".to_string()
    };
    let twins: Vec<String> = super::super::twins::others(ws, project, id)
        .iter()
        .map(|t| format!("{} (brouillon `{}`)", super::super::publish::label(&t.channel), t.id))
        .collect();
    let caption = if kind == "story" {
        "- Pas de légende : une story n'en a pas, le corps du brouillon reste vide.".to_string()
    } else if twins.is_empty() {
        format!("- La légende ({network}) : {}.", caption_rule(&channel))
    } else {
        format!(
            "- La légende ({network}) : {}. Ce post part aussi sur {} : la maquette est la même partout (l'app la recopie), mais chaque réseau a sa \
légende dans son propre brouillon ; ici, n'écris que celle de {network}.",
            caption_rule(&channel),
            twins.join(", ")
        )
    };
    let shapes = SHAPES.iter().map(|s| s.id).collect::<Vec<_>>().join(", ");
    let frames = FRAMES.iter().map(|(id, _)| *id).collect::<Vec<_>>().join(", ");
    format!(
        "

{what}
- Deux fichiers :
  - config/games/{project}/drafts/{id}.md : l'en-tête puis {body}. Mets dans `title` le sujet en quelques mots, sans le format devant (l'app l'affiche déjà) ; \
garde le reste de l'en-tête tel quel et n'y écris pas d'heure.
  - config/games/{project}/drafts/{id}.slides.json : la maquette. {state}
- La maquette : {{\"ratio\": \"{ratio}\", \"slides\": [ … ]}}, chaque {unit} en {w} × {h}. Chaque {unit} est LIBRE : des éléments que tu poses \
toi-même, comme sur une page de magazine ou de carnet. Tu composes la mise en page que la demande appelle (un style décrit, une image de \
référence) ; jamais en faisant dessiner la {unit} entière par Codex.
  - {ratio_rule}
  - Une {unit} : {{\"layout\": \"<la mise en page dont elle part, ou un nom court>\", \"background\": …, \"foot\": false (facultatif : sans le compte ni \
le numéro en bas), \"elements\": [ … ]}}. Les éléments se dessinent dans l'ordre : le dernier est devant.
  - Chaque élément : `id` (court et unique sur la {unit} : \"titre\", \"photo\", \"scotch-1\"), `type` (text, image, shape, decor), `x`, `y`, `w` en % \
de la {unit} depuis le coin en haut à gauche, `h` en % (pas pour un texte : il prend la hauteur de ses lignes), `rot` en degrés (facultatif ; \
-6 à 6 pour un air fait main), `opacity` (0 à 1), `shadow`: true (une ombre portée).
  - `role`, ce qu'est l'élément : pour un texte title (le titre), text (le texte), kicker (le surtitre), number (le chiffre clé), note (une note \
manuscrite), handle (le compte) ; pour une image image (l'image principale), logo, illustration. Donne son rôle à chaque texte qui en a un : \
quand l'utilisateur change de mise en page, le titre reprend la place du titre.
  - Un texte : `text` (`**mot**` le met en couleur), `font` (\"titre\" ou \"texte\" : les polices du projet), `size` en pixels sur 1080 de large \
(accroche de couverture 100 à 130, titre 76 à 96, texte 34 à 42, surtitre 28 à 32), `weight` (400 à 800), `color` et `hi` (la couleur des mots \
entre `**`) : encre, papier, vive, accent, sombre, blanc ou #rrggbb ; sans couleur, l'app prend celle que le fond rend lisible. `align` (left, \
center, right), `lh` (interligne, 1 à 1.5), `ls` (espacement des lettres en em, 0.08 pour un surtitre), `upper`: true (majuscules), \
`bg`: {{\"style\": \"pastille\" | \"bandeau\" | \"surligne\", \"color\": …}} (un fond derrière le texte), `list`: true (une ligne par point, avec une puce). \
La taille des textes réglée dans l'identité du projet s'applique en plus : ne la compense pas.
  - Une image : `src` (un visuel de la médiathèque : une clé `images` de config/games/{project}/media.json ou de game.json, choisie par sa \
`description`, utilisable, pas un clip vidéo ; ou un fichier `@generated/<nom>.png`, `@medias/<nom>` ; ou `@logo`, le logo du projet ; n'invente \
jamais de clé), `frame` ({frames}), `fit` (\"cover\" par défaut, \"contain\" pour l'image entière), `focus` [x, y] en % (la partie gardée au cadrage) et `zoom` (1 à 5 : l'image recadrée, agrandie autour de `focus` ; l'utilisateur \
règle les deux en la glissant dans son cadre : garde-les), `veil` (0 à 0.95 : un voile \
sombre qui monte du bas, pour un texte posé sur la photo). Plein cadre : x 0, y 0, w 100, h 100. Pas d'image sur chaque {unit} : là où elle aide.
  - Une forme : `shape` ({shapes}) et `color`. Un scotch sur le coin d'une photo, une carte blanche sous une note, une flèche vers un détail, \
une pastille : c'est ce qui donne un style.
  - Un décor : un petit dessin sans texte (un brin de houx, une tache d'aquarelle, une feuille), posé par-dessus. Comme une image qui n'existe pas \
encore : écris `prompt` (ce qu'il montre) sans `src` ; l'utilisateur le fait dessiner par Codex depuis l'Atelier (un décor arrive détouré).
  - Une apparition, seulement si l'utilisateur en demande : `anim`: {{\"effect\": \"fondu\" | \"montee\" | \"zoom\" | \"glisse\" | \"machine\", \
\"by\": \"point\" | \"mot\"}} (`by` facultatif). La {unit} devient une courte vidéo où ses éléments animés arrivent dans l'ordre de \
lecture : d'un bloc, point par point (une liste, `by` \"point\") ou mot par mot ; machine les écrit lettre par lettre. Une ou deux apparitions \
par {unit}, pas sur chaque élément. Le PDF LinkedIn et l'image d'un post image restent fixes (l'état final).
  - JAMAIS de texte dans une image ni dans un décor : tout ce qui se lit est un élément texte, que l'utilisateur corrige d'un double-clic. \
Une image de référence montre un style à refaire en éléments, pas une image à recopier.
  - Les marges : de 7 % à 93 % en largeur, de 6 % à 92 % en hauteur ; le pied de page occupe le bas. Un élément ne cache pas un texte.
  - `locked`: true : l'utilisateur l'a verrouillé, n'y touche pas (ni son texte, ni sa place). `hidden`: true : il l'a caché, laisse-le.
  - Exemple : {{\"layout\": \"texte\", \"elements\": [{{\"id\": \"surtitre\", \"type\": \"text\", \"role\": \"kicker\", \"text\": \"Raison 2\", \"size\": 30, \"weight\": 700, \
\"upper\": true, \"ls\": 0.08, \"color\": \"vive\", \"x\": 7.4, \"y\": 30, \"w\": 85}}, {{\"id\": \"titre\", \"type\": \"text\", \"role\": \"title\", \"text\": \"Des animaux \
qu'on a **envie de câliner**\", \"font\": \"titre\", \"size\": 88, \"x\": 7.4, \"y\": 34, \"w\": 85}}]}}.
  - Une {unit} sans `elements` (avec `kicker`, `title`, `text`…) suit une ancienne mise en page fixe : laisse-la, ou réécris-la en éléments si tu la changes.
  - {backgrounds}
{project_layouts}
{models}
{plan}
{caption}
- Ce qu'il faut dire : {strategy}. Les couleurs, les polices, le logo et la signature viennent de l'identité du projet : l'app les applique.{charter}
- Pour créer ou changer la maquette, écris ces fichiers (Write pour la première maquette, Edit ensuite). L'app recharge l'aperçu dès que tu as \
écrit, garde chaque version et remet la précédente si la maquette ne se lit pas.
- Les retours de l'utilisateur arrivent ainsi : « [diapo 3 · titre] trop long » (le rôle de l'élément, ou sa sorte : « [diapo 2 · scotch] »), \
« [diapo 2 · en haut à droite] … ». Applique chaque retour, puis réponds par une ligne par retour (ce que tu as changé), sans répéter toute la maquette.
- Demande vague : propose l'angle en une phrase et écris directement une première version complète ; l'utilisateur corrigera en la regardant.",
        plan = plan(&kind, storytelling::by_hand(ws, project)) + &if kind == "story" { storytelling::source(ws, project, id) } else { String::new() },
        backgrounds = backgrounds(ws, project),
        project_layouts = project_layouts(ws, project),
        models = super::super::blueprint::guide(ws, project, if kind.is_empty() { "carousel" } else { &kind }, design.as_ref().and_then(|d| d.model.as_deref())),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_rules_teach_free_slides() {
        let ws = Workspace::locate().unwrap();
        let r = rules(&ws, "absent", "absent");
        assert!(r.contains("\"elements\"") && r.contains("JAMAIS de texte dans une image") && r.contains("polaroid") && r.contains("scotch"));
        assert!(r.contains("`anim`: {\"effect\": \"fondu\"") && r.contains("point par point"));
        assert!(r.contains("config/games/absent/layouts.json") && r.contains("composer librement"));
        assert!(short("p").contains("layouts.json"));
    }
}
