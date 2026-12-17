//! Raconter une story : la méthode ANA (accroche, narration, action), pour toutes celles qu'écrit Claude. Au milieu,
//! la narration montre souvent un post du projet en partage (shared.rs). Et ce qu'il doit lire quand la story vient
//! d'un autre contenu du projet (« Faire une story », creation/story.rs). C'est AIDA en trois temps : la narration porte
//! l'intérêt puis le désir (copywriting.rs, pour les autres formats).

use super::super::config;
use super::super::workspace::Workspace;
use super::{drafts, shared, story};

/// En une ligne, là où l'on choisit un format ou parle de stories en passant.
pub const SHORT: &str = "elle se raconte en trois temps (méthode ANA) : une accroche, une narration (souvent avec un post du projet en partage), une action";

/// Le plan d'une story. `by_hand` : l'utilisateur publie lui-même, un sticker ne lui coûte donc rien.
pub fn plan(by_hand: bool) -> String {
    let action = if by_hand {
        "Le plus souvent un sticker (sondage, question, quiz, lien) : l'utilisateur publie lui-même, il le pose en même temps"
    } else {
        "Sans sticker, la story part toute seule : demande plutôt de répondre à la story ou d'aller voir le dernier post. Un sticker fait mieux \
participer, mais oblige l'utilisateur à la publier depuis son téléphone : n'en mets un que s'il le demande ou si l'histoire l'appelle vraiment, et dis-le-lui"
    };
    let share = if by_hand {
        "un sticker `publication` sur cet écran : l'utilisateur partage le vrai post depuis Instagram, et on touche la carte pour l'ouvrir"
    } else {
        "une image `\"src\": \"@post/<identifiant du brouillon>\"` (sa couverture, que l'app dessine) dans un cadre, ou pour une vidéo son écran vidéo : la story part \
ainsi toute seule. On ne peut pas toucher cette image : le vrai partage est le sticker `publication`, que l'utilisateur pose depuis son téléphone, seulement s'il le demande"
    };
    format!(
        "- Une story se raconte en trois temps, la méthode ANA (accroche, narration, action). 3 à 6 écrans en général, {screens} au plus ; une idée par écran, \
lisible en trois secondes (une vingtaine de mots au plus), car on passe à la suivante d'un geste.
  1. ACCROCHE, le premier écran : une phrase de dix mots au plus qui donne envie de rester. Un aveu, une question, un résultat surprenant, un \
détail qui intrigue. Elle ne dit ni la fin, ni le titre du contenu, ni « nouveau post », et la suite tient ce qu'elle promet.
  2. NARRATION, 1 à 4 écrans : une petite histoire, pas un résumé ni une liste de conseils. D'abord l'intérêt : une situation où l'on se \
reconnaît (où, quand, qui) et ce qui coince ou surprend. Puis l'envie : ce qui a changé, montré par une scène ou un exemple vrai, jamais par une \
liste de qualités. On parle comme à quelqu’un qu’on connaît, avec la voix du projet ; chaque écran s'arrête là où l'on veut connaître la suite. Alterne \
les écrans : une photo, un texte seul, une vidéo.
     Le plus souvent, un écran de la narration montre un POST DU PROJET EN PARTAGE, celui dont parle l'histoire : {share}. Une phrase courte \
au-dessus, qui donne envie de l'ouvrir sans le résumer, et le milieu de l'écran pour le post (entre 28 % et 80 % de la hauteur, rien d'autre dedans).
  3. ACTION, le dernier écran : une seule demande, facile, qui découle de l'histoire (voter, répondre, ouvrir le lien, aller voir le post). {action}.
- N'invente ni souvenir, ni chiffre, ni témoignage, ni réaction : l'histoire vient du contenu, de la fiche du projet et de ce que l'utilisateur \
raconte. S'il manque un détail vécu qui la rendrait plus forte, écris quand même une version avec ce que tu as, puis demande-le en une question.
- Moins de trois écrans seulement si l'utilisateur le demande (une annonce, un compte à rebours, une photo seule). Un modèle de story choisi \
par l'utilisateur garde son propre déroulé.",
        screens = story::MAX_SCREENS
    )
}

/// D'où vient la story (en-tête `from`), et quoi en faire ; vide si elle est née seule.
pub fn source(ws: &Workspace, project: &str, id: &str) -> String {
    let Some(from) = drafts::field(ws, project, id, "from") else {
        return String::new();
    };
    let (what, read) = match from.strip_prefix("video:").and_then(|k| k.split_once('/')) {
        Some((unit, post)) => (
            "une vidéo",
            format!(
                "l'entrée `{post}` de config/games/{unit}/posts.json (son accroche, les textes de ses écrans, sa légende). L'écran qui a un champ `video` \
passe la vidéo elle-même : garde cet écran tel quel (il a sa place dans la narration), sauf si tu montres la vidéo en partage : un seul des deux"
            ),
        ),
        None => match drafts::one(ws, project, &from).map(|d| d.format) {
            Ok(f) if f == "text" => ("un post texte", format!("config/games/{project}/drafts/{from}.md")),
            Ok(f) => (
                if f == "image" { "un post image" } else { "un carrousel" },
                format!("config/games/{project}/drafts/{from}.md (la légende) et config/games/{project}/drafts/{from}.slides.json (les textes et les images)"),
            ),
            Err(_) => return String::new(),
        },
    };
    let share = match shared::on_instagram(ws, project, &from) {
        Some(post) if by_hand(ws, project) => format!(
            " Dans la narration, montre ce contenu en partage : {{\"kind\": \"publication\", \"post\": \"{post}\", \"text\": \"<son titre>\"}} et `edits.sticker` {{\"x\": 20, \"y\": 29, \"w\": 60}}."
        ),
        Some(post) if !post.starts_with("video:") => format!(" Dans la narration, montre ce contenu : une image `\"src\": \"@post/{post}\"`."),
        Some(_) => String::new(),
        None => " Ce contenu n'est pas sur Instagram : il n'y a rien à partager dans la story, raconte-le.".into(),
    };
    format!(
        "\n- Cette story vient d'un autre contenu du projet, {what} : lis {read}. N'y change rien. Au départ l'app n'a fait que recopier ce contenu dans \
la story. Quand l'utilisateur demande de la raconter, remplace cette copie par une vraie histoire en trois temps : garde les photos, les fonds \
et la vidéo qui servent, réécris tous les textes pour la story, et ne livre pas tout ce que dit le contenu : la story donne envie d'aller le voir.{share}"
    )
}

/// Le projet publie-t-il à la main ?
pub fn by_hand(ws: &Workspace, project: &str) -> bool {
    config::load_game(ws, project).is_ok_and(|g| g.publishes_by_hand())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_story_is_told_in_three_beats() {
        for by_hand in [true, false] {
            let p = plan(by_hand);
            assert!(p.contains("ACCROCHE") && p.contains("NARRATION") && p.contains("ACTION") && p.contains("N'invente"), "{p}");
        }
        assert!(plan(true).contains("Le plus souvent un sticker") && plan(true).contains("sticker `publication` sur cet écran"));
        assert!(plan(false).contains("part toute seule") && plan(false).contains("@post/<identifiant du brouillon>"));
    }
}
