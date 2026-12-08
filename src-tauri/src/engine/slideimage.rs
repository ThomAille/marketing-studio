//! Image d'une diapositive de carrousel, dessinée par Codex (la CLI d'OpenAI, avec sa génération
//! d'images) quand l'utilisateur la demande. L'image arrive dans config/games/<projet>/generated/ et
//! la maquette du carrousel la désigne (`image: "@generated/<nom>.png"`, voir carousel/).

use anyhow::{anyhow, bail, Context, Result};
use chrono::Utc;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, SystemTime};

use super::bins;
use super::config::{self, Game};
use super::drafts;
use super::publish::label;
use super::textposts::Slide;
use super::workspace::Workspace;

/// Une image prend de 30 secondes à 3 minutes ; au-delà de 10, on abandonne.
const TIMEOUT_SECS: u64 = 600;
const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp"];

fn kind_text(game: &Game) -> &'static str {
    match game.kind() {
        "logiciel" => "une app ou un logiciel",
        "perso" => "une marque personnelle",
        "activite" => "une activité",
        "page" => "une page ou un média",
        _ => "un jeu vidéo",
    }
}

fn safe(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' { c.to_ascii_lowercase() } else { '-' }).collect()
}

/// Images de référence jointes à une demande, au plus.
pub const MAX_REFERENCES: usize = 4;
const MAX_REFERENCE_BYTES: u64 = 20 * 1024 * 1024;

/// Les images de référence choisies : un visuel de la médiathèque (son id) ou un fichier (chemin absolu).
pub fn references(ws: &Workspace, game: &Game, picked: &[String]) -> Result<Vec<PathBuf>> {
    if picked.len() > MAX_REFERENCES {
        bail!("{MAX_REFERENCES} images de référence au plus");
    }
    let mut out = Vec::new();
    for r in picked {
        let path = if r.starts_with('/') {
            PathBuf::from(r)
        } else {
            let def = game.images.get(r).ok_or_else(|| anyhow!("Référence « {r} » absente de la médiathèque"))?;
            if def.video.is_some() {
                bail!("« {r} » est un clip vidéo : choisis une image comme référence");
            }
            config::image_path(ws, game, &def.file)
        };
        let ext = path.extension().and_then(|x| x.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
        if !IMAGE_EXTS.contains(&ext.as_str()) {
            bail!("« {} » n'est pas une image PNG, JPEG ou WebP", path.display());
        }
        let meta = std::fs::metadata(&path).with_context(|| format!("Référence introuvable : {}", path.display()))?;
        if meta.len() > MAX_REFERENCE_BYTES {
            bail!("« {} » dépasse 20 Mo", path.display());
        }
        out.push(path);
    }
    Ok(out)
}

/// Forme et place de l'image selon la mise en page de la diapositive.
fn shape(layout: &str) -> &'static str {
    match layout {
        "plein-cadre" | "couverture" => "Format portrait 2:3 (1024 × 1536) : l'image remplit toute la diapositive, le texte se pose en bas sur un voile sombre ; garde le bas de l'image calme.",
        "fin" => "Format carré (1024 × 1024) : l'image se place au centre de la dernière diapositive, au-dessus de l'appel à l'action.",
        _ => "Format paysage 3:2 (1536 × 1024) : l'image se place en haut de la diapositive, au-dessus du texte.",
    }
}

/// La consigne donnée à Codex.
/// `at` : (numéro de la diapositive, nombre de diapositives) ; `refs` : nombre d'images de référence jointes.
#[allow(clippy::too_many_arguments)]
pub fn prompt(game: &Game, network: &str, slide: &Slide, layout: &str, at: (usize, usize), wish: &str, file: &str, refs: usize) -> String {
    let (n, total) = at;
    let refs = match refs {
        0 => String::new(),
        1 => "Une image de référence est jointe : reprends son style, ses personnages et ses couleurs pour rester fidèle au projet, sans la recopier telle quelle (sauf si la consigne le demande).\n".to_string(),
        n => format!("{n} images de référence sont jointes : reprends leur style, leurs personnages et leurs couleurs pour rester fidèle au projet, sans les recopier telles quelles (sauf si la consigne le demande).\n"),
    };
    let color = game.color.clone().unwrap_or_else(|| game.brand.gold.clone());
    let said = [slide.title.trim(), slide.body.trim()].iter().filter(|t| !t.is_empty()).copied().collect::<Vec<_>>().join(" — ");
    format!(
        "Dessine l'illustration de la diapositive {n} sur {total} d'un carrousel {network} de « {name} » ({kind}).\n\
Ce que l'image montre : {wish}\n\
{refs}Pour le contexte, la diapositive dit : « {said} ».\n\
{shape}\n\
Style net et sobre, aux couleurs du projet : {color} en couleur principale, {ink} pour les ombres, {parchment} pour les fonds clairs.\n\
{style}\
Aucun texte, chiffre, logo ni interface dans l'image. Pas de marque ni de personnage appartenant à d'autres, pas de visage de personne réelle.\n\
Enregistre le fichier final dans le dossier courant sous le nom {file}, puis réponds seulement avec son chemin.",
        name = game.name,
        kind = kind_text(game),
        ink = game.brand.ink,
        parchment = game.brand.parchment,
        shape = shape(layout),
        style = Some(game.style_text()).filter(|s| !s.is_empty()).map(|s| s + "\n").unwrap_or_default(),
    )
}

/// Image arrivée dans le dossier depuis `since` : celle au nom attendu, sinon la plus récente.
fn produced(dir: &Path, file: &str, since: SystemTime) -> Option<String> {
    if dir.join(file).is_file() {
        return Some(file.to_string());
    }
    let mut fresh: Vec<(SystemTime, String)> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .filter(|e| e.path().extension().and_then(|x| x.to_str()).is_some_and(|x| IMAGE_EXTS.contains(&x.to_ascii_lowercase().as_str())))
        .filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.file_name().to_string_lossy().into_owned())))
        .filter(|(t, _)| *t >= since)
        .collect();
    fresh.sort();
    fresh.pop().map(|(_, name)| name)
}

/// Fait dessiner l'image de la diapositive `index` (0 = la première) et la place dans le brouillon ;
/// renvoie la référence de l'image (`@generated/…`). `wish` : ce que l'image montre (sinon la
/// description déjà écrite dans le brouillon).
pub async fn generate(ws: &Workspace, game_id: &str, draft_id: &str, index: usize, wish: Option<&str>, picked: &[String]) -> Result<String> {
    let codex = bins::codex().ok_or_else(|| anyhow!("Codex n'est pas installé : « npm install -g @openai/codex » puis « codex login » dans le Terminal"))?;
    let game = config::load_game(ws, game_id)?;
    let find = || drafts::list(ws).ok().and_then(|all| all.into_iter().find(|d| d.game_id == game_id && d.id == draft_id));
    let draft = find().ok_or_else(|| anyhow!("Brouillon introuvable"))?;
    if draft.format == "text" {
        bail!("Seuls les carrousels ont des diapositives");
    }
    let slide = draft.slides.get(index).ok_or_else(|| anyhow!("Diapositive {} introuvable", index + 1))?;
    let (design, _) = super::carousel::load(ws, game_id, draft_id)?;
    let layout = design.slides.get(index).map(|s| s.layout.clone()).unwrap_or_default();
    let wish = wish.map(str::trim).filter(|w| !w.is_empty()).map(String::from).unwrap_or_else(|| slide.image_prompt.trim().to_string());
    if wish.is_empty() {
        bail!("Décris d'abord ce que l'image doit montrer");
    }
    // Sans référence choisie : celles du style des visuels (page Identité), pour dessiner dans le style du projet.
    let style_refs: Vec<String> = game.brand.style.as_ref().map(|s| s.refs.clone()).unwrap_or_default().into_iter()
        .filter(|r| game.images.get(r).is_some_and(|d| d.video.is_none() && config::image_path(ws, &game, &d.file).is_file()))
        .take(MAX_REFERENCES)
        .collect();
    let refs = references(ws, &game, if picked.is_empty() { &style_refs } else { picked })?;
    let dir = config::generated_dir(ws, game_id);
    std::fs::create_dir_all(&dir)?;
    let file = format!("{}-{}-{}.png", safe(draft_id), index + 1, Utc::now().format("%Y%m%d-%H%M%S"));
    let consigne = prompt(&game, label(&draft.channel), slide, &layout, (index + 1, draft.slides.len()), &wish, &file, refs.len());
    let since = SystemTime::now() - Duration::from_secs(2);
    let run = tokio::process::Command::new(&codex)
        .args(["exec", "--skip-git-repo-check", "--ephemeral", "-s", "workspace-write", "-C"])
        .arg(&dir)
        .args(refs.iter().flat_map(|r| [std::ffi::OsStr::new("-i"), r.as_os_str()]))
        .arg("--")
        .arg(&consigne)
        .env("PATH", bins::tool_path())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .output();
    let out = tokio::time::timeout(Duration::from_secs(TIMEOUT_SECS), run)
        .await
        .map_err(|_| anyhow!("Codex n'a pas fini en 10 minutes"))?
        .context("Lancement de Codex")?;
    let Some(name) = produced(&dir, &file, since) else {
        let said = String::from_utf8_lossy(if out.stderr.is_empty() { &out.stdout } else { &out.stderr }).to_string();
        let tail: String = said.trim().lines().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join(" ");
        bail!("Codex n'a pas rendu d'image{}", if tail.is_empty() { String::new() } else { format!(" : {}", tail.chars().take(400).collect::<String>()) });
    };
    let reference = format!("{}{name}", config::GENERATED);
    // La maquette a pu être retouchée pendant le dessin : on repart du fichier tel qu'il est maintenant.
    if find().is_none() {
        bail!("Le brouillon a disparu pendant le dessin ; l'image est dans generated/{name}");
    }
    super::carousel::set_image(ws, game_id, draft_id, index, &wish, &reference)?;
    Ok(reference)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompt_carries_the_slide_and_the_rules() {
        let mut game = crate::engine::plan::tests::game();
        game.name = "Thomas".into();
        game.kind = Some("perso".into());
        let slide = Slide { title: "Le contexte".into(), body: "Un jeu, zéro budget.".into(), ..Default::default() };
        let p = prompt(&game, "LinkedIn", &slide, "image-haut", (2, 5), "un bureau en désordre la nuit", "p-2.png", 0);
        assert!(p.contains("diapositive 2 sur 5 d'un carrousel LinkedIn de « Thomas » (une marque personnelle)"));
        assert!(!p.contains("référence") && p.contains("paysage 3:2"));
        assert!(prompt(&game, "LinkedIn", &slide, "plein-cadre", (2, 5), "x", "p-2.png", 2).contains("2 images de référence sont jointes"));
        assert!(prompt(&game, "LinkedIn", &slide, "plein-cadre", (2, 5), "x", "p-2.png", 0).contains("portrait 2:3"));
        assert!(p.contains("un bureau en désordre la nuit") && p.contains("« Le contexte — Un jeu, zéro budget. »"));
        assert!(p.contains("Aucun texte") && p.contains("sous le nom p-2.png"));
    }

    #[test]
    fn finds_the_image_codex_left() {
        let dir = std::env::temp_dir().join(format!("slideimage-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let since = SystemTime::now() - Duration::from_secs(1);
        assert_eq!(produced(&dir, "a.png", since), None);
        std::fs::write(dir.join("autre-nom.png"), b"x").unwrap();
        std::fs::write(dir.join("notes.txt"), b"x").unwrap();
        assert_eq!(produced(&dir, "a.png", since).as_deref(), Some("autre-nom.png"));
        std::fs::write(dir.join("a.png"), b"x").unwrap();
        assert_eq!(produced(&dir, "a.png", since).as_deref(), Some("a.png"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
