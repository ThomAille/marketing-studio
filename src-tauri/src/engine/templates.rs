//! Les modèles de vidéo : plusieurs montages pour les mêmes scènes. Chacun reprend un format de vidéo
//! courte des skills OpenClaudia (social-content « Video Script Hooks » et règles TikTok,
//! video-ad-analysis, content-repurposing). Le rendu de chaque modèle est dans src/video/.

use serde::Serialize;

use super::config::Post;

#[derive(Debug, Clone, Serialize)]
pub struct Template {
    pub id: &'static str,
    pub name: &'static str,
    /// Ce que montre la vidéo, pour l'utilisateur.
    pub summary: &'static str,
    /// D'où vient le format.
    pub source: &'static str,
    /// Comment l'écrire, pour Claude.
    #[serde(skip)]
    pub write: &'static str,
    #[serde(skip)]
    pub min_scenes: usize,
    /// Chaque scène après la première porte un texte.
    #[serde(skip)]
    pub texts: bool,
    /// Comment les scènes arrivent l'une après l'autre, sauf celles qui en choisissent une autre (TRANSITIONS).
    pub transition: &'static str,
}

/// Comment une scène arrive après la précédente (src/video/ShortVideo.tsx) : (id, nom, ce qu'elle fait).
pub const TRANSITIONS: &[(&str, &str, &str)] = &[
    ("fondu", "Fondu", "La scène apparaît en fondu, avec un léger zoom."),
    ("volet", "Volet", "La scène glisse sur la précédente derrière une barre, comme dans l’Avant / après."),
    ("coupe", "Coupe", "La scène remplace la précédente d’un coup, sans effet."),
];

/// Le modèle d'un post sans champ `template`.
pub const DEFAULT: &str = "classique";

pub const ALL: &[Template] = &[
    Template {
        id: "classique",
        name: "Classique",
        summary: "L’accroche en grand sur la première scène, puis une carte de texte par scène.",
        source: "social-content : l’accroche dans les 3 premières secondes, le texte à l’écran",
        write: "le modèle de base, quand aucun format particulier ne s'impose.",
        min_scenes: 2,
        texts: false,
        transition: "fondu",
    },
    Template {
        id: "liste",
        name: "Liste",
        summary: "Un grand numéro sur chaque élément : « 3 choses que… », un top.",
        source: "social-content (accroche « List »), content-repurposing (accroche + 3 points)",
        write: "l'accroche annonce la liste avec son nombre (« *3 astuces* pour… »), égal au nombre de scènes après la \
première ; chaque scène suivante est un élément, avec son texte, sans numéro : l'app numérote.",
        min_scenes: 3,
        texts: true,
        transition: "fondu",
    },
    Template {
        id: "tuto",
        name: "Pas à pas",
        summary: "Des étapes numérotées et une barre de progression en haut.",
        source: "social-content (accroche « Tutorial »)",
        write: "l'accroche promet un résultat (« Démasque le menteur en *3 étapes* ») ; chaque scène suivante est une \
étape, dans l'ordre, avec un texte court qui commence par un verbe d'action, sans numéro : l'app numérote et montre \
la progression.",
        min_scenes: 3,
        texts: true,
        transition: "fondu",
    },
    Template {
        id: "defi",
        name: "Défi chrono",
        summary: "Un compte à rebours pendant toute la vidéo ; on répond en commentaire.",
        source: "social-content (accroche « Challenge » ; TikTok : « Comment your answer », « Watch to the end »)",
        write: "l'accroche lance le défi avec son temps, qui est la durée totale des scènes arrondie à la seconde \
(« Tu as *8 secondes* » pour 8,4 s) ; la dernière scène demande la réponse en commentaire. L'app affiche le compte à rebours.",
        min_scenes: 2,
        texts: false,
        transition: "fondu",
    },
    Template {
        id: "recit",
        name: "Récit",
        summary: "Le texte en sous-titres qui apparaissent mot à mot, sans cartes : un POV, une histoire.",
        source: "social-content (accroches « Storytime » et POV ; TikTok : ce qui fait natif marche mieux que le très produit)",
        write: "un « POV : … » ou une histoire racontée à la première personne ; chaque scène suivante porte la phrase \
suivante, au présent, comme on la dirait à voix haute.",
        min_scenes: 2,
        texts: false,
        transition: "fondu",
    },
    Template {
        id: "avant-apres",
        name: "Avant / après",
        summary: "Chaque scène glisse sur la précédente derrière un volet, pour comparer. Une scène peut arriver autrement : la scène › Transition.",
        source: "video-ad-analysis (accroche « Before/After » : montrer la transformation)",
        write: "la scène 1 montre l'avant (avec l'accroche), la suivante l'après, si possible avec le même cadrage ; \
les textes disent ce qui a changé.",
        min_scenes: 2,
        texts: false,
        transition: "volet",
    },
];

pub fn find(id: &str) -> Option<&'static Template> {
    ALL.iter().find(|t| t.id == id)
}

/// Le modèle d'un post (le classique s'il n'en a pas, ou un inconnu).
pub fn of(post: &Post) -> &'static Template {
    post.template.as_deref().and_then(find).unwrap_or(&ALL[0])
}

/// La transition qu'une scène choisit, si elle est connue et diffère de celle de son modèle : None pour la première
/// scène, qui ouvre la vidéo. Ce qui ne change rien n'est pas écrit dans les props : l'empreinte du rendu reste la même.
pub fn transition_of(post: &Post, i: usize) -> Option<&'static str> {
    let chosen = post.scenes.get(i)?.transition.as_deref()?;
    let (id, _, _) = TRANSITIONS.iter().find(|(id, _, _)| *id == chosen)?;
    (i > 0 && *id != of(post).transition).then_some(*id)
}

/// Les erreurs propres au modèle d'un post, et aux transitions de ses scènes.
pub fn check(post: &Post) -> Vec<String> {
    let mut errors = Vec::new();
    for (i, s) in post.scenes.iter().enumerate() {
        if let Some(x) = s.transition.as_deref().filter(|x| !TRANSITIONS.iter().any(|(id, _, _)| id == x)) {
            let known = TRANSITIONS.iter().map(|(id, _, _)| *id).collect::<Vec<_>>().join(", ");
            errors.push(format!("scène {} : transition « {x} » inconnue (attendu : {known})", i + 1));
        }
    }
    let Some(id) = post.template.as_deref() else {
        return errors;
    };
    let Some(t) = find(id) else {
        let known = ALL.iter().map(|t| t.id).collect::<Vec<_>>().join(", ");
        errors.push(format!("modèle « {id} » inconnu (attendu : {known})"));
        return errors;
    };
    if post.scenes.len() < t.min_scenes {
        errors.push(format!("le modèle {} demande au moins {} scènes", t.name, t.min_scenes));
    }
    if t.texts {
        for (i, s) in post.scenes.iter().enumerate().skip(1) {
            if s.text.as_deref().is_none_or(|x| x.trim().is_empty()) {
                errors.push(format!("scène {} : le modèle {} demande un texte sur chaque scène après la première", i + 1, t.name));
            }
        }
    }
    errors
}

/// Le catalogue pour les consignes de Claude.
pub fn guide() -> String {
    let list = ALL.iter().map(|t| format!("  - `{}` ({}) : {} Écriture : {}", t.id, t.name, t.summary, t.write)).collect::<Vec<_>>().join("\n");
    let moves = TRANSITIONS.iter().map(|(id, _, does)| format!("`{id}` ({})", does.trim_end_matches('.').to_lowercase())).collect::<Vec<_>>().join(", ");
    format!(
        "`template` : le modèle de montage. Sans ce champ, `{DEFAULT}`. Si le pilier du post a des `formats` dans la \
stratégie de contenu, prends l'un d'eux ; sinon celui qui sert le mieux l'idée, et varie d'un post à l'autre. Modèles :\n{list}\n\
  - `transition` sur une scène (sauf la première) : comment elle arrive après la précédente, à la place de celle du modèle \
(le volet pour `avant-apres`, le fondu sinon) : {moves}. Garde celle que l'utilisateur a choisie."
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::config::Scene;

    fn post(template: Option<&str>, texts: &[Option<&str>]) -> Post {
        let scenes = texts.iter().map(|t| Scene { image: "a".into(), text: t.map(String::from), ..Default::default() }).collect();
        serde_json::from_value::<Post>(serde_json::json!({
            "id": "p", "pillar": "defi", "hook": "h", "scenes": [], "caption": "c", "youtubeTitle": "t"
        }))
        .map(|mut p| {
            p.template = template.map(String::from);
            p.scenes = scenes;
            p
        })
        .unwrap()
    }

    #[test]
    fn templates_check_their_scenes() {
        assert!(check(&post(None, &[None, Some("x")])).is_empty());
        assert!(check(&post(Some("defi"), &[None, None])).is_empty());
        assert_eq!(check(&post(Some("liste"), &[None, Some("un"), None])).len(), 1);
        assert_eq!(check(&post(Some("tuto"), &[None, Some("un")])).len(), 1);
        assert!(check(&post(Some("karaoke"), &[None, None]))[0].contains("inconnu"));
        assert_eq!(of(&post(Some("recit"), &[None, None])).id, "recit");
        assert_eq!(of(&post(None, &[None, None])).id, DEFAULT);
    }

    #[test]
    fn a_scene_can_choose_how_it_arrives() {
        let mut p = post(Some("avant-apres"), &[None, Some("après"), Some("ensuite")]);
        // Le volet seulement entre les scènes 1 et 2 : la troisième arrive en fondu.
        p.scenes[2].transition = Some("fondu".into());
        assert!(check(&p).is_empty());
        assert_eq!((0..3).map(|i| transition_of(&p, i)).collect::<Vec<_>>(), [None, None, Some("fondu")]);
        // Celle du modèle, ou celle de la première scène, ne change rien : elle n'est pas écrite.
        p.scenes[1].transition = Some("volet".into());
        p.scenes[0].transition = Some("coupe".into());
        assert_eq!((0..3).map(|i| transition_of(&p, i)).collect::<Vec<_>>(), [None, None, Some("fondu")]);
        // Hors de l'Avant / après, le volet se choisit aussi, scène par scène.
        p.template = None;
        assert_eq!((0..3).map(|i| transition_of(&p, i)).collect::<Vec<_>>(), [None, Some("volet"), None]);
        p.scenes[2].transition = Some("rideau".into());
        assert!(check(&p)[0].contains("scène 3 : transition « rideau » inconnue"));
        assert_eq!(transition_of(&p, 2), None);
    }
}
