//! Ce que Claude doit savoir pour monter un carrousel : ses deux fichiers, la maquette, et le plan
//! d'un carrousel selon la méthode social-content d'OpenClaudia.

use super::super::strategy;
use super::super::workspace::Workspace;
use super::model::{self, COVER_WORDS_MAX, LAYOUTS, MAX_SLIDES, WORDS_MAX};

/// Les mises en page, une par ligne.
fn layouts() -> String {
    LAYOUTS.iter().map(|l| format!("    - `{}` ({}) : {}", l.id, l.role, l.hint)).collect::<Vec<_>>().join("\n")
}

/// Les fonds que la maquette peut prendre, avec ceux du projet (page Identité).
fn backgrounds(ws: &Workspace, project: &str) -> String {
    let game = super::super::config::load_game(ws, project).ok();
    let own = game.as_ref().map(|g| g.brand.backgrounds.clone()).unwrap_or_default();
    let default = game.as_ref().and_then(|g| g.brand.background.clone()).filter(|id| own.iter().any(|b| &b.id == id));
    let effects = super::backdrop::EFFECTS.iter().map(|(id, _)| *id).collect::<Vec<_>>().join(", ");
    let mut out = format!(
        "`background`, facultatif : clair, sombre, vive, accent (les couleurs de l'identité visuelle du projet), #rrggbb, image (l'image de la \
diapositive en plein cadre), `photo:<visuel>` (une photo de la médiathèque en fond, l'image de la diapositive restant libre pour un autre \
visuel){}. `effect`, sur un fond de couleur : {effects}. `veil`, sur un fond d'image : de -0.85 (voile clair, texte sombre) à 0.85 (voile \
sombre, texte clair) ; sans `veil`, l'app pose le plus léger qui rend le texte lisible : n'en écris que sur demande.",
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
        Some(id) => format!(
            " Sans `background`, une diapositive prend le fond par défaut du projet, `fond:{id}` : c'est la charte, n'en change que pour varier le \
rythme ou sur demande."
        ),
        None => " Chaque mise en page a le sien : ne l'écris que pour varier le rythme.".into(),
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
({{\"ratio\": \"4:5\", \"slides\": [{{\"layout\": \"couverture\", \"title\": \"…\"}}, …]}} ; mises en page : {}). \
Un post image est la même chose avec `format: image` et une seule diapositive ; une story Instagram, avec `format: story`, 1 à 7 écrans en 9:16. \
Le mieux est de les monter dans l'Atelier du projet (« Créer un contenu ») : l'utilisateur les voit et les retouche pendant que tu les écris.",
        LAYOUTS.iter().map(|l| l.id).collect::<Vec<_>>().join(", ")
    )
}

/// Le plan d'un contenu, selon sa sorte.
fn plan(kind: &str) -> String {
    match kind {
        "image" => "- Post image : une seule diapositive, jamais plus. `photo` montre l'image seule (une vraie capture, une photo, un visuel déjà composé) ; \
pour un visuel avec un texte court (une citation, un chiffre, une annonce), prends `plein-cadre`, `citation` ou `chiffre`. Tout le message \
passe dans l'image et la légende : l'image arrête le défilement, la légende raconte.".into(),
        "story" => format!(
            "- Une story (social-content, content-calendar) : 1 à {screens} écrans, {screens} au plus ; une idée par écran, lisible en trois secondes \
(une vingtaine de mots au plus). Le premier écran accroche, car on passe à la story suivante d'un geste ; le dernier fait agir : un sticker, \
ou un renvoi vers le dernier post. Instagram couvre les 250 px du haut (le compte, la barre de progression) et les 340 px du bas (la réponse) : \
les mises en page de l'app les évitent, garde-les libres aussi pour un bloc déplacé. L'app ne met ni compte, ni numéro, ni « Glisse » : \
Instagram montre lui-même le compte et la progression.
- `sticker`, facultatif, un par écran au plus : {{\"kind\": …, \"text\": …}}. `kind` : sondage (`text` la question, `options` 2 à 4 \
réponses courtes), quiz (`text`, `options`, `answer` l'indice de la bonne réponse, 0 pour la première), question (`text` la question posée \
aux abonnés), curseur (`text`, `emoji`), compte-a-rebours (`text` le titre, `date` « 2026-12-24 18:00 »), lien (`url`, `text` le texte du \
bouton), mention (`text` « @compte »). L'app le montre en pointillés là où il ira, jamais dans l'image : l'utilisateur le pose dans Instagram. \
Une story avec un sticker se publie depuis le téléphone ; sans sticker, elle part toute seule à son heure. N'en mets que là où il fait \
participer, et laisse-lui la place (le bas du milieu de l'écran, ou ailleurs avec `edits.sticker` : {{\"x\", \"y\", \"w\"}} en %).",
            screens = super::story::MAX_SCREENS
        ),
        _ => format!(
            "- Le plan (social-content, « Carousel Outlines ») : la couverture accroche et doit marcher seule dans le fil ; puis le contexte (pourquoi ça \
compte) ; un point par diapositive ; un récap ; la dernière demande une action (s'abonner, enregistrer, commenter, essayer). 5 à 10 diapositives \
en général, {MAX_SLIDES} au plus. Une idée par diapositive, {WORDS_MAX} mots au plus, l'accroche de couverture en {COVER_WORDS_MAX} mots au \
plus. L'app numérote les diapositives, met « Glisse → » sur la couverture et le compte du projet en bas : ne les écris pas."
        ),
    }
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
        format!("config/games/{project}/strategy/content.json (piliers, formats, ton) et config/games/{project}/product.md")
    } else {
        format!("config/games/{project}/product.md ; pas encore de stratégie de contenu, appuie-toi sur le skill social-content")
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
    let caption = if kind == "story" {
        "- Pas de légende : une story n'en a pas, le corps du brouillon reste vide.".to_string()
    } else {
        format!("- La légende ({network}) : {}.", caption_rule(&channel))
    };
    format!(
        "

{what}
- Deux fichiers :
  - config/games/{project}/drafts/{id}.md : l'en-tête puis {body}. Mets dans `title` le sujet en quelques mots, sans le format devant (l'app l'affiche déjà) ; \
garde le reste de l'en-tête tel quel et n'y écris pas d'heure.
  - config/games/{project}/drafts/{id}.slides.json : la maquette. {state}
- La maquette : {{\"ratio\": \"{ratio}\", \"slides\": [{{\"layout\": …, \"kicker\": …, \"title\": …, \"text\": …}}, …]}}, chaque {unit} en {w} × {h}.
  - {ratio_rule}
  - `layout`, une mise en page par {unit} :
{layouts}
  - `kicker` : surtitre court, facultatif. `title` : le titre. `text` : le texte (`**mot**` le met en couleur ; dans `liste`, une ligne par point). \
`number` : le chiffre de `chiffre`. Un champ vide s'omet.
  - {backgrounds}
  - `image` : un visuel de la médiathèque (une clé `images` de config/games/{project}/media.json ou de game.json, choisie par sa `description`, \
utilisable, pas un clip vidéo), ou un fichier `@generated/<nom>.png` ou `@medias/<nom>`. N'invente jamais de clé. Pour une image qui n'existe pas encore, \
n'écris pas `image` mais `imagePrompt` : ce qu'elle doit montrer ; l'utilisateur la fait dessiner par Codex depuis l'Atelier. Pas d'image sur \
chaque diapositive : seulement là où elle aide.
  - `fit` (\"cover\" par défaut, \"contain\" pour l'image entière) et `focus` ([x, y] en %, le point gardé au cadrage) : seulement sur demande.
  - `edits` : les blocs que l'utilisateur a déplacés ou retouchés à la souris, par exemple {{\"title\": {{\"x\": 8, \"y\": 30, \"w\": 84, \"size\": 96, \
\"align\": \"center\", \"color\": \"vive\"}}}} (position et largeur en % de la diapositive, taille en pixels sur 1080 de large, couleurs : encre, \
papier, vive, accent, blanc). La taille des textes de toutes les diapositives se règle dans l'identité du projet : `size` ne sert qu'à \
un bloc précis. Garde-les tels quels. N'en écris que si l'utilisateur demande de déplacer, agrandir, aligner ou colorer un bloc ; \
pour remettre un bloc dans sa mise en page, retire son entrée.
{plan}
{caption}
- Ce qu'il faut dire : {strategy}. Les couleurs, les polices, le logo et la signature viennent de l'identité du projet : l'app les applique.{charter}
- Pour créer ou changer la maquette, écris ces fichiers (Write pour la première maquette, Edit ensuite). L'app recharge l'aperçu dès que tu as \
écrit, garde chaque version et remet la précédente si la maquette ne se lit pas.
- Les retours de l'utilisateur arrivent ainsi : « [diapo 3 · titre] trop long » ou « [diapo 2 · en haut à droite] … ». Applique chaque retour, \
puis réponds par une ligne par retour (ce que tu as changé), sans répéter toute la maquette.
- Demande vague : propose l'angle en une phrase et écris directement une première version complète ; l'utilisateur corrigera en la regardant.",
        plan = plan(&kind),
        layouts = layouts(),
        backgrounds = backgrounds(ws, project),
    )
}
