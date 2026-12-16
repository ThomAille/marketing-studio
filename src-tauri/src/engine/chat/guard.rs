//! Les fichiers des contenus face aux commandes de l'assistant. Il les écrit ; il ne les efface pas et
//! ne les déplace pas : un contenu tient en plusieurs fichiers, en retirer un laisse une fiche vide dans
//! l'app. Le bon geste est `studio retirer`, qui met tout à la corbeille.

/// Dossiers et fichiers qui portent les contenus et leur suivi.
const CONTENT: &[&str] = &["atelier", "drafts", "carousels", "posts.json", "state.json"];
/// Commandes et appels qui effacent ou déplacent.
const REMOVES: &[&str] = &["rm", "mv", "unlink", "rmdir", "shred", "trash"];
const REMOVES_IN_CODE: &[&str] = &["os.remove(", "unlink(", "rmtree(", "shutil.move(", "unlinkSync(", "rmSync(", " -delete"];

pub const REFUSAL: &str = "Refusé par l'app : un contenu ne s'efface pas et ne se déplace pas fichier par fichier. Il tient en plusieurs \
fichiers : en retirer un laisse une fiche vide, et l'utilisateur croit avoir tout perdu. Pour voir les contenus comme lui : `studio contenus \
<projet>`. Pour en retirer un à sa demande : `studio retirer <projet> <contenu>` (tout part à la corbeille de l'app). Si ta commande faisait \
aussi autre chose, relance cette partie seule.";

fn mentions(text: &str) -> bool {
    text.split(|c: char| c.is_whitespace() || "/\"'`;&|()=<>,:{}[]".contains(c)).any(|part| CONTENT.contains(&part))
}

/// La commande efface ou déplace un fichier de contenu.
pub fn removes_content(command: &str) -> bool {
    if REMOVES_IN_CODE.iter().any(|call| command.contains(call)) && mentions(command) {
        return true;
    }
    let mut inside = false;
    command.split(['\n', ';', '&', '|']).any(|piece| {
        let words: Vec<&str> = piece.split(|c: char| c.is_whitespace() || "(){}".contains(c)).filter(|w| !w.is_empty()).collect();
        if words.contains(&"cd") {
            inside = mentions(piece);
            return false;
        }
        let Some(at) = words.iter().position(|w| REMOVES.contains(&w.rsplit('/').next().unwrap_or(w))) else {
            return false;
        };
        let targets = words[at + 1..].join(" ");
        // `for f in …/atelier/*.json; do mv "$f" …` : la cible est une variable, la commande dit d'où elle vient.
        mentions(&targets) || (inside && !targets.contains("/tmp/")) || (targets.contains('$') && mentions(command))
    })
}

/// La commande réécrit ce que l'app a noté elle-même : ce qui est validé, programmé, publié (data/state.json).
pub fn rewrites_state(command: &str) -> bool {
    let state = command.split(|c: char| c.is_whitespace() || "/\"'`;&|()=<>,".contains(c)).any(|part| part == "state.json");
    state && ["json.dump(", "write", "sed -i", "'w'", "\"w\"", "> data/state.json", ">data/state.json", "tee "].iter().any(|w| command.contains(w))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Les commandes du 14 et du 16 décembre 2026 : des contenus à moitié effacés, revenus vides à l'écran.
    #[test]
    fn content_files_are_never_removed_by_hand() {
        for c in [
            r#"cd "/Users/x/Library/Application Support/Marketing Studio/config/games/jeu/atelier" && rm duel-bis-2.json pile-bis.json && ls"#,
            r#"cd "/w/data" && for id in duel-bis-2 pile-bis; do d="trash/atelier-jeu-$id"; mkdir "$d" && mv "atelier/jeu/$id.json" "$d/suivi.json"; done"#,
            r#"cd "/w" && B=/tmp/reset && mkdir -p $B ; mv config/games/jeu/atelier/*.json $B/ 2>/dev/null"#,
            r#"for f in data/atelier/jeu/*.json; do mv "$f" /tmp/; done"#,
            "rm config/games/jeu/drafts/carrousel.slides.json",
            "/bin/rm config/games/jeu/posts.json",
            "python3 -c \"import os; os.remove('config/games/jeu/drafts/a.md')\"",
            "find data/carousels -name '*.json' -delete",
        ] {
            assert!(removes_content(c), "{c}");
        }
        for c in [
            "ls config/games/jeu/atelier && cat config/games/jeu/posts.json",
            "cp config/games/jeu/posts.json /tmp/posts.json && rm /tmp/copie.json",
            r#"cd "/w/config/games/jeu/generated"; cp a.png b.png && rm -f etiquette.png"#,
            "mv /tmp/a.png config/games/jeu/medias/a.png",
            "rm data/tmp.txt",
            "cd config/games/jeu/atelier && python3 -c \"print(1)\" && rm /tmp/x",
            "studio retirer jeu duel-bis",
        ] {
            assert!(!removes_content(c), "{c}");
        }
    }

    #[test]
    fn the_state_is_read_freely_and_written_with_an_agreement() {
        assert!(rewrites_state("python3 - <<'E'\nimport json\ns=json.load(open('data/state.json')); s['posts'].pop('a'); json.dump(s,open('data/state.json','w'))\nE"));
        assert!(rewrites_state("echo '{}' > data/state.json"));
        assert!(!rewrites_state("python3 -c \"import json; print(json.load(open('data/state.json'))['posts'])\""));
        assert!(!rewrites_state("cp data/state.json /tmp/"));
    }
}
