//! Ce que Claude doit savoir des styles vidéo et de la couverture des Reels : en détail dans l'Atelier d'une vidéo,
//! en bref partout ailleurs. Le mode d'emploi complet est livré avec l'app (config/prompts/videos.md).

use super::super::workspace::Workspace;
use super::{base, load, MODEL};

/// Le mode d'emploi des vidéos, livré avec l'app et relu par Claude quand il en a besoin.
pub const MANUAL: &str = "config/prompts/videos.md";

/// En bref, pour les conversations d'un projet qui fait des vidéos : ses modèles, ce que Claude peut en faire, et où
/// est le mode d'emploi. Sans cela, Claude trouve video-styles.json sans savoir ce qu'il en fait.
pub fn brief(ws: &Workspace, project: &str) -> String {
    let p = load(ws, project);
    let rule = if p.freedom == "strict" {
        "l'utilisateur a choisi de s'en tenir aux modèles du projet : n'en crée pas et ne les change pas"
    } else {
        "quand l'utilisateur le demande, tu peux en créer, en changer, ou mettre une vidéo en page autrement"
    };
    let default = p.default.as_deref().map(|id| format!(" Les vidéos qui ne choisissent rien prennent les écrans `{id}`.")).unwrap_or_default();
    // Un modèle dessine lui-même la vidéo : il ferait perdre son montage à un projet qui en a un.
    let montage = super::super::config::load_game(ws, project).ok().and_then(|g| g.montage).filter(|m| !m.trim().is_empty());
    let montage = montage
        .map(|m| {
            format!(
                " Attention : ce projet a son propre montage (montages/{m}.tsx), et une vidéo qui prend un `style` ou un `layout` ne l'utilise \
plus ; n'en mets que si l'utilisateur le veut, après l'avoir prévenu. Les blocs de texte, la vitesse et le cadrage, eux, marchent avec."
            )
        })
        .unwrap_or_default();
    format!(
        "\nVidéos du projet : chacune suit un modèle (ses trois écrans : accroche, scène, fin ; et son montage), dans \
config/games/{project}/models.json et config/games/{project}/video-styles.json ; {rule}.{default}{montage} Par scène, tu peux aussi changer la vitesse \
d'un clip, son passage, son cadrage, et poser plusieurs blocs de texte. **Avant d'écrire une vidéo, de toucher à l'un de ces fichiers ou de dire ce \
qui est possible, lis {MANUAL}** : c'est le mode d'emploi (tous les champs, leurs limites, des exemples complets).\n{models}",
        models = super::super::blueprint::guide(ws, project, "video", None),
    )
}

/// Les styles vidéo du projet, la couverture du Reel, et ce que Claude peut en faire (sur demande seulement).
pub fn guide(ws: &Workspace, project: &str) -> String {
    let p = load(ws, project);
    let file = format!("config/games/{project}/video-styles.json");
    let own = if p.styles.is_empty() {
        "Le projet n'en a pas encore.".to_string()
    } else {
        let names = p
            .styles
            .iter()
            .take(24)
            .map(|t| format!("`{}` « {} »{}", t.id, t.name, if t.by == "toi" { " (enregistré par l'utilisateur)" } else { "" }))
            .collect::<Vec<_>>()
            .join(", ");
        format!("Ceux du projet : {names} ; lis le fichier pour leurs éléments.")
    };
    let starting = base().iter().map(|t| format!("`{}` « {} »", t.id, t.name)).collect::<Vec<_>>().join(", ");
    let default = match &p.default {
        Some(id) => format!("sans `style`, la vidéo prend `{id}`, le style par défaut du projet"),
        None => "sans `style`, elle garde la mise en page de son modèle de montage".to_string(),
    };
    let rule = if p.freedom == "strict" {
        format!(
            "  - Réglage du projet : s'en tenir à ses styles. Quand l'utilisateur demande une mise en page, choisis un style existant \
(`style`) sans le changer ; n'en invente pas et ne touche pas à {file}. Si la demande n'entre dans aucun, dis-le : il peut changer \
ce réglage dans Identité."
        )
    } else {
        format!(
            "  - Ne change de style, n'en crée et ne retouche la mise en page que si l'utilisateur le demande (« mets-la en style carnet », \
une image de référence). Un style demandé : compose-le dans la charte (couleurs, polices, formes du projet), ajoute-le au début de \
`styles` dans {file} (`\"by\": \"claude\"`, `\"note\"` : d'où il vient, `\"when\"` : la date du jour), garde les autres tels quels, mets \
son id dans `style`, puis dis-le en une ligne : l'utilisateur le retrouve parmi les modèles, dans Identité › Vidéos et dans \
l'éditeur de la vidéo (Toute la vidéo › Modèle)."
        )
    };
    format!(
        "- Le mode d'emploi complet des vidéos est dans {MANUAL} : lis-le avant de créer un modèle, de composer un écran ou de dire que \
quelque chose n'est pas possible.
- Mise en page (styles vidéo) : un style pose les textes de la vidéo en éléments libres, comme les diapositives d'un carrousel \
(textes, images, formes posés en % de l'écran 9:16). Trois écrans : `hook` (l'accroche, sur la scène 1), `scene` (les scènes suivantes), \
`end` (l'écran de fin), chacun {{\"background\" (facultatif : une couleur de la charte ; sans lui, l'image de la scène), \"veil\" \
(facultatif : haut ou bas), \"elements\"}}. Le `role` d'un texte dit ce qu'il montre : sur l'accroche, `title` = le `hook` du post ; \
sur les scènes, `text` = le texte de la scène et `number` = son numéro ; sur la fin, `title` et `text` = le titre et les lignes de \
l'écran de fin, et l'image `logo` (`\"src\": \"@logo\"`) ; partout, `handle` = le compte. Un texte sans rôle garde le sien ; un écran \
sans élément du bon rôle n'affiche pas ce texte. En plus des diapositives : `bg.style` contour, carte, pastille, bandeau ou surligne ; \
`mark` {{\"style\": couleur, surligne, souligne ou entoure, \"font\": \"titre\" (facultatif)}} met en valeur les passages entre \
astérisques ; `anim` {{\"effect\": fondu, montee, glisse, zoom ou machine, \"by\": tout, mot ou point}}.
  - Les styles : {file}, {{\"freedom\", \"default\", \"cover\", \"coverDesign\", \"styles\": [{{\"id\", \"name\", \"by\", \"note\", \"when\", \
\"hook\", \"scene\", \"end\"}}]}}. {own} Ceux de départ, dans l'app : {starting}.
  - Dans le post : `style` = l'id d'un style (`\"{MODEL}\"` : garder le modèle de montage) ; {default}. `layout` = les retouches de \
cette vidéo seulement : `hook`, `scene`, `end` (un écran entier) et `only` {{\"<rang dans scenes, 1 pour la deuxième>\": écran}} pour une \
seule scène. L'utilisateur les fait à la souris sur l'aperçu : garde-les, et change les textes dans `hook` et `scenes`, \
pas dans `layout`. Une vidéo qui a un `style` ou un `layout` est dessinée par l'app : elle n'utilise plus le montage propre au projet, s'il en a un ; \
préviens l'utilisateur avant de lui en donner un.
  - Couverture du Reel (Instagram) : `cover` {{\"kind\": \"image\" (une image de la vidéo, `at` en secondes) ou \"dessin\" (une \
couverture dessinée, `elements` ; sans eux, celle du projet)}} ; sans `cover`, la couverture du projet ({cover}). Sur un dessin, le \
`title` montre l'accroche et une image `role: image` sans `src` l'image de la scène 1 ; une autre image de la médiathèque s'y pose avec son `src`. Le profil la recadre en 3:4 : garde \
l'essentiel entre 12,5 % et 87,5 % de la hauteur. Ne la change que sur demande.
{rule}
{models}",
        cover = if p.cover == "dessin" { "dessinée" } else { "une image de la vidéo" },
        models = super::super::blueprint::guide(ws, project, "video", None),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn the_guide_follows_the_project_setting() {
        let dir = std::env::temp_dir().join(format!("vstyle-guide-{}", std::process::id()));
        let ws = Workspace { root: dir.clone() };
        fs::create_dir_all(ws.game_dir("p")).unwrap();
        let free = guide(&ws, "p");
        assert!(free.contains("config/games/p/video-styles.json") && free.contains("que si l'utilisateur le demande"));
        assert!(free.contains(MANUAL) && free.contains("n'utilise plus le montage propre au projet"));
        let b = brief(&ws, "p");
        assert!(b.contains(MANUAL) && b.contains("config/games/p/video-styles.json") && b.contains("tu peux en créer"));
        assert!(free.contains("`classique` « Classique »") && free.contains("garde la mise en page de son modèle"));
        fs::write(super::super::file(&ws, "p"), r#"{"freedom":"strict","default":"carnet","cover":"dessin","styles":[{"id":"carnet","name":"Carnet","by":"toi","hook":{"elements":[{"type":"text","role":"title","x":5,"y":10,"w":90}]}}]}"#).unwrap();
        let strict = guide(&ws, "p");
        assert!(strict.contains("s'en tenir à ses styles") && strict.contains("`carnet` « Carnet » (enregistré par l'utilisateur)"));
        let b = brief(&ws, "p");
        assert!(b.contains("n'en crée pas") && b.contains("prennent les écrans `carnet`"));
        assert!(strict.contains("prend `carnet`") && strict.contains("la couverture du projet (dessinée)"));
        fs::remove_dir_all(dir).ok();
    }
}
