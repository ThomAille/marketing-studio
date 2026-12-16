//! Les outils de création que l'assistant lance lui-même, par la commande `studio` : musique
//! (ACE-Step), voix (VoxCPM2), image animée (LTX-2.3), montage d'une vidéo. Et ce que ses consignes
//! en disent, en tête, pour qu'il y pense aussi quand une méthode OpenClaudia (écrite pour des
//! équipes qui tournent et achètent musique et images) ne les connaît pas.

pub mod cli;
pub mod content;
pub mod jobs;
mod song;

use anyhow::{Context, Result};
use std::fs;
use std::path::{Path, PathBuf};

use super::bins;
use super::config;
use super::models::{self, ModelId};
use super::soundtrack;
use super::workspace::Workspace;

pub const COMMAND: &str = "studio";

fn bin_dir(ws: &Workspace) -> PathBuf {
    ws.data().join("bin")
}

fn quote(p: &Path) -> String {
    format!("'{}'", p.display().to_string().replace('\'', r"'\''"))
}

fn script(root: &Path, exe: &Path) -> String {
    format!(
        "#!/bin/sh\n# Écrit par Marketing Studio : ses outils de création, pour l'assistant (`studio aide`).\nMARKETING_HOME={} exec {} --outil \"$@\"\n",
        quote(root),
        quote(exe)
    )
}

/// Écrit data/bin/studio, qui lance cette app sur ce dossier de travail ; renvoie son chemin.
pub fn install(ws: &Workspace) -> Result<PathBuf> {
    use std::os::unix::fs::PermissionsExt;
    let exe = std::env::current_exe().context("Chemin de l'app")?;
    let text = script(&ws.root, &exe);
    let path = bin_dir(ws).join(COMMAND);
    if fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
        fs::create_dir_all(bin_dir(ws))?;
        let tmp = path.with_extension("tmp");
        fs::write(&tmp, text)?;
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o755))?;
        fs::rename(&tmp, &path)?;
    }
    Ok(path)
}

/// Le PATH de l'assistant : `studio` d'abord, puis les outils habituels.
pub fn path(ws: &Workspace) -> String {
    format!("{}:{}", bin_dir(ws).display(), bins::tool_path())
}

fn line(id: ModelId, p: &str, ws: &Workspace) -> String {
    match id {
        ModelId::Music => {
            let state = if p == "<projet>" {
                String::new()
            } else {
                let style = if soundtrack::style(ws, p).prompt.is_empty() { " ; il n'a pas encore de style de musique" } else { "" };
                match soundtrack::files(ws, p).len() {
                    0 if super::assets::music_files(ws).is_empty() => format!(" Ce projet n'a encore aucun morceau : ses vidéos sortent muettes{style}."),
                    0 => format!(" Ce projet n'a pas de morceau à lui : ses vidéos prennent ceux de data/music/{style}."),
                    n => format!(" Ce projet a {n} morceau(x){style}."),
                }
            };
            format!(
                "- Musique (ACE-Step) : `studio musique {p}` compose un morceau dans le style du projet (config/games/{p}/soundtrack.json : \
`{{\"prompt\": \"<style en anglais>\", \"seconds\": 60}}`) et le range parmi ses morceaux, que l'app met sous ses vidéos. \
`studio musique {p} --style \"<style en anglais>\" [--secondes 30]` fait un essai à faire écouter ; `studio musique {p} --garder <essai.mp3>` \
le range ensuite parmi les morceaux. 3 à 5 min par morceau.{state}"
            )
        }
        ModelId::Voice => {
            let own = config::load_game(ws, p).ok().and_then(|g| g.voice).filter(|v| v.usable());
            let which = match own {
                Some(v) => format!("la voix du projet (« {} »)", v.name),
                None if p == "<projet>" => "la voix du projet".into(),
                None => "la voix du projet (il n'en a pas encore : choisis-en une avec `--voix <id>`, voir `studio voix --liste`, ou invente-la)".into(),
            };
            format!(
                "- Voix off (VoxCPM2) : `studio voix {p} \"<texte>\"` le fait dire par {which} ; `--voix <id>` prend une autre voix de l'app, \
`--decrire \"<voix, en anglais>\"` en invente une. 10 à 30 s par phrase. Dans une vidéo montée par l'app, la voix off se règle dans le \
post (`voice`, `say`) et l'app la génère seule."
            )
        }
        ModelId::Video => format!(
            "- Image animée (LTX-2.3) : `studio clip {p} <image> \"<mouvement, en anglais>\" [--secondes 4] [--format 9:16|3:4|1:1|16:9] \
[--parole <voix.wav>]` anime une photo, une capture ou une image générée (son chemin, ou son id dans la médiathèque) : un personnage \
qui marche, se retourne, parle (avec `--parole`, sa bouche suit une voix faite par `studio voix`). 5 à 8 min pour 4 s. Seulement \
pour un vrai mouvement : un zoom ou un panoramique sur une image fixe, le montage de l'app le fait déjà. Décris un seul geste simple \
et un plan fixe (« static camera »). C'est une vidéo faite par IA : le post qui s'en sert le dit dans sa légende."
        ),
    }
}

/// La section des consignes de l'assistant sur ce qu'il sait produire, pour le projet du contexte.
pub fn brief(ws: &Workspace, project: &str) -> String {
    let p = if project == "studio" || project.is_empty() { "<projet>" } else { project };
    let mut have: Vec<String> = Vec::new();
    let mut lack: Vec<String> = Vec::new();
    if bins::codex().is_some() {
        have.push(
            "- Images (Codex) : illustration, fond de vidéo, vignette, visuel de post, déclinaison d'une image du projet (mode d'emploi plus bas).".into(),
        );
    } else {
        lack.push("les images (Codex, la CLI d'OpenAI, à installer puis connecter)".into());
    }
    for id in [ModelId::Music, ModelId::Voice, ModelId::Video] {
        if models::installed(id) {
            have.push(line(id, p, ws));
        } else {
            let s = id.spec();
            lack.push(format!("{} ({}, {:.0} Go)", s.role.to_lowercase(), s.name, s.disk_gb));
        }
    }
    have.push(format!(
        "- Montage : `studio monter {p}/<post>` monte tout de suite une vidéo de posts.json (data/renders/{p}/<post>.mp4), pour la \
montrer sans attendre le passage quotidien."
    ));
    let lack = if lack.is_empty() {
        String::new()
    } else {
        format!(
            "\nPas installé sur ce Mac : {}. Si un contenu en a besoin, propose à l'utilisateur de l'installer dans Réglages › \
Installation, sans le contourner par d'autres outils.",
            lack.join(", ")
        )
    };
    format!(
        "Ce que tu produis toi-même sur ce Mac (la commande `studio` est dans ton PATH : lance-la telle quelle, sans chemin ni variable) :
{have}{lack}
Comment t'en servir :
- Les méthodes OpenClaudia sont écrites pour des équipes qui tournent, enregistrent, achètent musique et images. Ici, c'est toi qui \
les fais : dès qu'une méthode, une idée ou un post demande un visuel, une musique, une voix off ou un plan animé, fais-le avec ces \
outils et fais-le juger, au lieu de le noter « à fournir », de l'envoyer chercher sur une banque d'images ou de sons, ou de demander \
à l'utilisateur de l'enregistrer. Propose-le de toi-même quand ça rend le contenu meilleur.
- La musique se propose, elle ne s'impose pas : avant de composer un morceau, d'en garder un ou d'en poser un sur un contenu, \
propose et attends la réponse de l'utilisateur (voir « Musique d'un contenu »).
- Donne à chaque commande `studio` un timeout de 600000 ms : elle attend la fin du travail jusqu'à 9 min. Si elle répond « en \
cours », relance `studio attendre <fichier>` jusqu'à « prêt ». Un seul modèle tourne à la fois : des travaux lancés ensemble passent \
l'un après l'autre. Dis à l'utilisateur ce qui se prépare et combien de temps ça prend.
- Ce qu'elles font arrive dans config/games/<projet>/generated/essais/ et s'affiche dans la conversation. `--sortie <nom>` (relatif à \
generated/) le range ailleurs : directement dans generated/ quand il doit entrer dans la médiathèque pour servir dans une vidéo.
{music}
{contents}
",
        contents = content::rules(p),
        have = have.join("\n"),
        music = music_rules(p, models::installed(ModelId::Music)),
    )
}

/// La musique d'un contenu : des titres du réseau à ajouter en publiant, ou un morceau composé ; toujours proposés.
fn music_rules(p: &str, ace: bool) -> String {
    let compose = if ace {
        format!(
            "\n- Pour une vidéo montée par l'app, propose aussi de lui composer un morceau ou un son à elle (`studio musique {p}`, \
en écrivant d'abord le style dans soundtrack.json s'il manque). C'est l'un ou l'autre : un morceau ajouté sur le réseau couvrirait \
la musique du montage."
        )
    } else {
        String::new()
    };
    format!(
        "Musique d'un contenu (toujours la proposer, jamais l'imposer) :
- Pour un contenu qui part sur Instagram ou TikTok (vidéo, carrousel, image, story), propose 2 ou 3 morceaux réels, « titre » — \
artiste, qui vont avec son ton et son sujet, avec une phrase sur ce que chacun apporte. Le projet n'a besoin d'aucune musique : ce \
sont des titres de la bibliothèque du réseau, que l'utilisateur ajoute dans l'app d'Instagram ou de TikTok au moment de publier. Un \
compte professionnel n'a que les titres permis pour un usage commercial (bibliothèque commerciale de TikTok, sons libres d'Instagram) : \
préfère-les, et dis-le quand un titre risque de ne pas y être. Pour TikTok, regarde d'abord les tendances relevées dans \
data/music.json (`charts`).{compose}
- Une story part écran par écran sur Instagram, et chaque écran a sa musique : propose un morceau pour chaque écran (le même peut \
revenir d'un écran à l'autre), et enregistre chacun avec `--ecran <n>` (1 pour le premier).
- Demande, puis attends son choix. Quand l'utilisateur garde un titre, enregistre-le : `studio morceau {p} <contenu> \"<titre>\" \
\"<artiste>\" --pourquoi \"<phrase>\"` (<contenu> : l'id du brouillon ou de la vidéo). L'app le montre là où l'on publie (éditeur, \
Aujourd'hui, notification) ; `studio morceau {p} <contenu> --retirer` l'enlève. N'écris pas le morceau dans la légende.
"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_runs_this_app_on_this_workspace() {
        let s = script(Path::new("/Users/a/Library/Application Support/Marketing Studio"), Path::new("/Applications/Marketing Studio.app/Contents/MacOS/x"));
        assert!(s.starts_with("#!/bin/sh\n"));
        assert!(s.contains(
            "MARKETING_HOME='/Users/a/Library/Application Support/Marketing Studio' exec '/Applications/Marketing Studio.app/Contents/MacOS/x' --outil \"$@\""
        ));
        assert_eq!(quote(Path::new("/l'app")), r"'/l'\''app'");
    }

    #[test]
    fn music_is_always_proposed_and_composing_needs_ace_step() {
        let with = music_rules("qatlr", true);
        assert!(with.contains("attends son choix") && with.contains("studio morceau qatlr <contenu>"));
        assert!(with.contains("studio musique qatlr"));
        assert!(!music_rules("qatlr", false).contains("studio musique"));
    }
}
