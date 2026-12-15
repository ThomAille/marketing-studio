//! Ce qu'Iris doit savoir des modèles de contenu, dans la conversation d'un contenu : ceux du projet pour ce
//! format, celui que le contenu suit, et comment en créer un quand l'utilisateur le demande.

use super::super::carousel::layouts;
use super::super::workspace::Workspace;
use super::{all, Blueprint};

/// « 1 », « 2–5 », « 0–6 ».
fn repeat(min: u8, max: u8) -> String {
    if min == max { min.to_string() } else { format!("{min}–{max}") }
}

fn line(b: &Blueprint) -> String {
    let who = match b.by.as_str() {
        "toi" => ", fait par l'utilisateur",
        "claude" => ", proposé par toi",
        _ => ", de départ",
    };
    let shape = if b.is_video() {
        format!("montage `{}`, style `{}`", b.montage.as_deref().unwrap_or("classique"), b.style.as_deref().unwrap_or("du projet"))
    } else {
        b.types.iter().map(|t| format!("{} ×{} (`{}`)", t.name, repeat(t.min, t.max), t.layout)).collect::<Vec<_>>().join(", ")
    };
    let when = if b.when.is_empty() { String::new() } else { format!(" ; quand : {}", b.when) };
    let pillar = if b.pillar.is_empty() { String::new() } else { format!(" ; par défaut pour le pilier « {} »", b.pillar) };
    format!("`{}` « {} »{who} : {shape}{when}{pillar}", b.id, b.name)
}

/// Les modèles de ce format et ce qu'Iris en fait ; `current` : celui que le contenu suit.
pub fn guide(ws: &Workspace, project: &str, format: &str, current: Option<&str>) -> String {
    let file = format!("config/games/{project}/models.json");
    let mine: Vec<Blueprint> = all(ws, project).into_iter().filter(|b| b.format == format).collect();
    let list = if mine.is_empty() { "aucun".to_string() } else { mine.iter().take(20).map(line).collect::<Vec<_>>().join(" ; ") };
    if format == "video" {
        return format!(
            "- Les modèles de vidéo du projet ({file}) : ses trois écrans (la mise en page de l'accroche, des scènes et de l'écran de fin : \
son `style`, celui du post) et son montage (`montage`, le `template` du post). Ceux d'ici : {list}. Quand la demande correspond à l'un \
d'eux (son « quand », son pilier), prends son montage et son style. Pour l'utilisateur, ce sont des modèles : ne lui parle pas de styles."
        );
    }
    let follows = match current.and_then(|id| mine.iter().find(|b| b.id == id)) {
        Some(b) => format!(
            "  - Ce contenu suit le modèle `{}` « {} » (`\"model\"` dans la maquette) : garde l'ordre de ses types. Chaque diapositive part de \
la mise en page de son type (son `layout`), avec les mêmes éléments : écris les champs, ne déplace ni ne retire les éléments fixes. Une \
diapositive de plus ne peut venir que d'un type qui se répète, jusqu'à son maximum.",
            b.id, b.name
        ),
        None => "  - Quand la demande correspond à un modèle (son « quand », son pilier), pars de lui : `\"model\": \"<id>\"` dans la maquette, puis \
une diapositive par type dans l'ordre (chaque type à son minimum, davantage pour ceux qui se répètent), chacune avec les éléments de la mise en \
page du type. Sinon, compose sans modèle."
            .to_string(),
    };
    let create = if layouts::load(ws, project).freedom == "strict" {
        format!("  - Réglage du projet : s'en tenir à ses modèles. N'en invente pas et ne touche pas à {file}.")
    } else {
        format!(
            "  - Un nouveau modèle, seulement si l'utilisateur le demande : ses mises en page d'abord dans layouts.json (comme ci-dessus), puis le \
modèle au début de `models` dans {file} ({{\"id\", \"name\", \"by\": \"claude\", \"format\": \"{format}\", \"when\" : quand s'en servir, \
\"pillar\" (facultatif), \"date\" : le jour, \"types\": [{{\"id\", \"name\", \"layout\", \"min\", \"max\"}}]}}), en gardant les autres tels quels ; \
dis-le en une ligne : il le retrouve dans Identité, galerie des modèles, où il le retouche à la souris."
        )
    };
    format!(
        "- Les modèles de contenu : un modèle est un contenu entier tout fait, ses types de diapositive dans l'ordre, chacun une mise en page qui \
revient de `min` à `max` fois. Dans une mise en page, un élément qui a un rôle de contenu (title, text, kicker, number, note, image, illustration) \
est un champ : il change à chaque contenu (son `field` dit son nom, sa longueur maximale et ce qu'il attend). Les autres (logo, formes, décors, \
textes sans rôle) sont fixes. Ceux de ce format : {list}.\n{follows}\n{create}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn the_guide_lists_the_models_of_the_format() {
        let dir = std::env::temp_dir().join(format!("bp-guide-{}", std::process::id()));
        let ws = Workspace { root: dir.clone() };
        fs::create_dir_all(ws.game_dir("p")).unwrap();
        let g = guide(&ws, "p", "carousel", None);
        assert!(g.contains("`classique`") && g.contains("config/games/p/models.json") && g.contains("pars de lui"));
        assert!(!g.contains("`affiche`"), "un modèle de post image n'est pas proposé pour un carrousel");
        let g = guide(&ws, "p", "carousel", Some("classique"));
        assert!(g.contains("Ce contenu suit le modèle `classique`"));
        assert!(guide(&ws, "p", "video", None).contains("montage `classique`"));
        fs::remove_dir_all(dir).ok();
    }
}
