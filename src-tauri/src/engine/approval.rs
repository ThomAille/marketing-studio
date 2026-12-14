//! L'accord de l'utilisateur sur une vidéo, dans un projet où il valide chaque post (game.json ›
//! `validation` « me » ou « hand ») : Claude écrit et propose, l'utilisateur décide.
//!
//! Une vidéo de posts.json n'y prend un créneau qu'une fois validée (bouton Valider de l'éditeur
//! vidéo). L'accord porte sur son contenu : si Claude ou quelqu'un la change ensuite, elle revient
//! « à valider ». Les traductions n'y entrent pas : les autres langues suivent la principale.
//! L'accord est noté dans data/state.json, que l'assistant n'écrit pas.

use anyhow::Result;

use super::config::{Game, Post};
use super::montage::Fnv;
use super::state::{self, State};
use super::workspace::Workspace;

/// Le projet attend l'accord de l'utilisateur avant de programmer une vidéo.
pub fn needed(game: &Game) -> bool {
    game.validated_by_hand()
}

/// Le passage du matin fait écrire des vidéos à Claude quand la réserve baisse. Pas dans un projet
/// où l'utilisateur valide chaque post : il trierait des vidéos qu'il n'a pas demandées, et chacune
/// coûte des tokens. Là, une vidéo s'écrit quand il la demande (Créer un contenu, une idée, le chat).
pub fn writes_alone(game: &Game) -> bool {
    !needed(game)
}

/// Empreinte du contenu validé (sans les traductions).
pub fn mark(post: &Post) -> String {
    let mut value = serde_json::to_value(post).unwrap_or_default();
    if let Some(obj) = value.as_object_mut() {
        obj.remove("translations");
    }
    let mut h = Fnv::new();
    h.write(value.to_string().as_bytes());
    format!("{:016x}", h.0)
}

/// La vidéo, telle qu'elle est (langue principale), a l'accord de l'utilisateur.
pub fn is_approved(st: &State, game_id: &str, post: &Post) -> bool {
    st.posts.get(&state::key(game_id, &post.id)).and_then(|e| e.approved.as_deref()) == Some(mark(post).as_str())
}

/// Vidéo qui attend l'accord : projet qui valide, pas encore partie (ni retirée), pas validée telle quelle.
pub fn awaits(game: &Game, st: &State, post: &Post) -> bool {
    needed(game) && st.posts.get(&state::key(&game.id, &post.id)).is_none_or(|e| e.status.is_none()) && !is_approved(st, &game.id, post)
}

/// Les vidéos qui attendent l'accord, dans l'ordre de posts.json.
pub fn waiting<'a>(game: &Game, st: &State, posts: &'a [Post]) -> Vec<&'a Post> {
    posts.iter().filter(|p| awaits(game, st, p)).collect()
}

/// Note l'accord de l'utilisateur sur la vidéo telle qu'elle est.
pub fn approve(ws: &Workspace, game_id: &str, post: &Post) -> Result<()> {
    let mark = mark(post);
    state::update_post(ws, &state::key(game_id, &post.id), |e| e.approved = Some(mark))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::plan::tests::{game, post};
    use crate::engine::state::{key, PostState, Status};

    #[test]
    fn an_approval_follows_the_content_not_the_translations() {
        let mut g = game();
        g.validation = Some("me".into());
        let mut p = post("a");
        let mut st = State::default();
        assert!(awaits(&g, &st, &p), "écrite par Claude : à valider");
        st.posts.insert(key(&g.id, "a"), PostState { approved: Some(mark(&p)), ..Default::default() });
        assert!(!awaits(&g, &st, &p));
        let en = crate::engine::locale::Translation {
            hook: "Hook".into(),
            texts: vec![],
            caption: "Caption".into(),
            question: None,
            hashtags: vec![],
            youtube_title: "Title".into(),
            from: None,
            created_at: None,
        };
        p.translations.insert("en".into(), en);
        assert!(!awaits(&g, &st, &p), "une traduction ajoutée ne demande pas un nouvel accord");
        p.caption = "Autre légende".into();
        assert!(awaits(&g, &st, &p), "changée après l'accord : à valider de nouveau");
    }

    #[test]
    fn only_projects_that_validate_wait() {
        let mut g = game();
        let p = post("a");
        let mut st = State::default();
        assert!(!awaits(&g, &st, &p), "l'app publie seule");
        assert!(writes_alone(&g), "et le passage du matin fait écrire des vidéos");
        g.validation = Some("hand".into());
        assert!(awaits(&g, &st, &p));
        assert!(!writes_alone(&g), "rien ne s'écrit sans que l'utilisateur le demande");
        st.posts.insert(key(&g.id, "a"), PostState { status: Some(Status::Scheduled), ..Default::default() });
        assert!(!awaits(&g, &st, &p), "déjà partie : rien à valider");
    }
}
