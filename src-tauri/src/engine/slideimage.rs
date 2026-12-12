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
use super::carousel::element::Element;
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
pub fn shape(layout: &str) -> &'static str {
    match layout {
        "plein-cadre" | "couverture" => "Format portrait 2:3 (1024 × 1536) : l'image remplit toute la diapositive, le texte se pose en bas sur un voile sombre ; garde le bas de l'image calme.",
        "fin" => "Format carré (1024 × 1024) : l'image se place au centre de la dernière diapositive, au-dessus de l'appel à l'action.",
        _ => "Format paysage 3:2 (1536 × 1024) : l'image se place en haut de la diapositive, au-dessus du texte.",
    }
}

/// Forme et place de l'image d'un élément de diapositive libre (`height` : la hauteur de la diapositive en pixels).
pub fn element_shape(e: &Element, height: u32) -> String {
    let w = e.w / 100.0 * 1080.0;
    let h = e.h.unwrap_or(e.w) / 100.0 * height as f32;
    let (format, size) = match w / h.max(1.0) {
        r if r > 1.25 => ("paysage 3:2", "1536 × 1024"),
        r if r < 0.8 => ("portrait 2:3", "1024 × 1536"),
        _ => ("carré", "1024 × 1024"),
    };
    if e.kind == "decor" {
        return format!(
            "Format {format} ({size}). C'est un décor, posé par-dessus la diapositive : un seul motif détouré, centré, entier, avec de la marge autour ; fond transparent (PNG avec transparence) si tu peux, sinon un fond blanc uni (#ffffff) sans dégradé ni ombre au sol, qui sera retiré."
        );
    }
    let place = if e.w >= 99.0 && e.h.unwrap_or(0.0) >= 99.0 { "l'image remplit toute la diapositive" } else { "l'image occupe une partie de la diapositive, à côté des textes" };
    format!("Format {format} ({size}) : {place}.")
}

/// La consigne donnée à Codex.
/// `at` : (numéro de la diapositive, nombre de diapositives) ; `refs` : nombre d'images de référence jointes.
#[allow(clippy::too_many_arguments)]
pub fn prompt(game: &Game, network: &str, slide: &Slide, shape: &str, at: (usize, usize), wish: &str, file: &str, refs: usize) -> String {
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
/// renvoie la référence de l'image (`@generated/…`). `element` : sur une diapositive libre, l'image ou le décor
/// à dessiner. `wish` : ce que l'image montre (sinon la description déjà écrite dans le brouillon).
pub async fn generate(ws: &Workspace, game_id: &str, draft_id: &str, index: usize, element: Option<&str>, wish: Option<&str>, picked: &[String]) -> Result<String> {
    let codex = bins::codex().ok_or_else(|| anyhow!("Codex n'est pas installé : « npm install -g @openai/codex » puis « codex login » dans le Terminal"))?;
    let game = config::load_game(ws, game_id)?;
    let find = || drafts::list(ws).ok().and_then(|all| all.into_iter().find(|d| d.game_id == game_id && d.id == draft_id));
    let draft = find().ok_or_else(|| anyhow!("Brouillon introuvable"))?;
    if draft.format == "text" {
        bail!("Seuls les carrousels ont des diapositives");
    }
    let slide = draft.slides.get(index).ok_or_else(|| anyhow!("Diapositive {} introuvable", index + 1))?;
    let (design, _) = super::carousel::load(ws, game_id, draft_id)?;
    let s = design.slides.get(index);
    let target: Option<Element> = match (element, s.and_then(|s| s.elements.as_ref())) {
        (Some(id), Some(list)) => Some(list.iter().find(|e| e.id == id).cloned().ok_or_else(|| anyhow!("Cet élément n'est plus sur la diapositive {}", index + 1))?),
        (None, Some(list)) => super::carousel::element::main_image(list).cloned(),
        _ => None,
    };
    let (_, height) = super::carousel::model::size(&design.ratio);
    let form = match &target {
        Some(e) => element_shape(e, height),
        None => shape(&s.map(|s| s.layout.clone()).unwrap_or_default()).to_string(),
    };
    let decor = target.as_ref().is_some_and(|e| e.kind == "decor");
    let written = target.as_ref().map(|e| e.prompt.trim().to_string()).filter(|p| !p.is_empty()).unwrap_or_else(|| slide.image_prompt.trim().to_string());
    let wish = wish.map(str::trim).filter(|w| !w.is_empty()).map(String::from).unwrap_or(written);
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
    let consigne = prompt(&game, label(&draft.channel), slide, &form, (index + 1, draft.slides.len()), &wish, &file, refs.len());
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
    // Un décor se pose par-dessus la diapositive : son fond uni s'en va.
    let name = if decor { cut_out(&dir, &name).unwrap_or(name) } else { name };
    let reference = format!("{}{name}", config::GENERATED);
    // La maquette a pu être retouchée pendant le dessin : on repart du fichier tel qu'il est maintenant.
    if find().is_none() {
        bail!("Le brouillon a disparu pendant le dessin ; l'image est dans generated/{name}");
    }
    let element = target.as_ref().filter(|_| element.is_some()).map(|e| e.id.as_str());
    super::carousel::set_image(ws, game_id, draft_id, index, element, &wish, &reference)?;
    Ok(reference)
}

/// Retire le fond uni d'un décor (celui de ses bords) ; renvoie le nom du PNG obtenu. Un PNG déjà transparent reste tel quel.
fn cut_out(dir: &Path, name: &str) -> Option<String> {
    let mut img = image::open(dir.join(name)).ok()?.to_rgba8();
    let (w, h) = img.dimensions();
    if w < 3 || h < 3 {
        return None;
    }
    let corners = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)].map(|(x, y)| *img.get_pixel(x, y));
    if corners.iter().all(|p| p[3] < 16) {
        return Some(name.to_string());
    }
    let mean = |i: usize| corners.iter().map(|p| p[i] as f32).sum::<f32>() / 4.0;
    let bg = [mean(0), mean(1), mean(2)];
    let far = |p: &image::Rgba<u8>| ((0..3).map(|i| (p[i] as f32 - bg[i]).powi(2)).sum::<f32>()).sqrt();
    const NEAR: f32 = 40.0;
    let mut seen = vec![false; (w * h) as usize];
    let mut todo: Vec<(u32, u32)> = (0..w).flat_map(|x| [(x, 0), (x, h - 1)]).chain((0..h).flat_map(|y| [(0, y), (w - 1, y)])).collect();
    while let Some((x, y)) = todo.pop() {
        let at = (y * w + x) as usize;
        if seen[at] {
            continue;
        }
        seen[at] = true;
        let p = img.get_pixel_mut(x, y);
        let d = far(p);
        if d > NEAR * 1.6 {
            continue;
        }
        // Un bord doux : un pixel presque du fond devient à moitié transparent, sans s'étendre plus loin.
        if d > NEAR {
            p[3] = (p[3] as f32 * ((d - NEAR) / (NEAR * 0.6)).clamp(0.0, 1.0)) as u8;
            continue;
        }
        p[3] = 0;
        for (dx, dy) in [(-1i32, 0i32), (1, 0), (0, -1), (0, 1)] {
            let (nx, ny) = (x as i32 + dx, y as i32 + dy);
            if nx >= 0 && ny >= 0 && (nx as u32) < w && (ny as u32) < h {
                todo.push((nx as u32, ny as u32));
            }
        }
    }
    let out = format!("{}.png", name.rsplit_once('.').map(|(b, _)| b).unwrap_or(name));
    img.save(dir.join(&out)).ok()?;
    Some(out)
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
        let p = prompt(&game, "LinkedIn", &slide, shape("image-haut"), (2, 5), "un bureau en désordre la nuit", "p-2.png", 0);
        assert!(p.contains("diapositive 2 sur 5 d'un carrousel LinkedIn de « Thomas » (une marque personnelle)"));
        assert!(!p.contains("référence") && p.contains("paysage 3:2"));
        assert!(prompt(&game, "LinkedIn", &slide, shape("plein-cadre"), (2, 5), "x", "p-2.png", 2).contains("2 images de référence sont jointes"));
        assert!(prompt(&game, "LinkedIn", &slide, shape("plein-cadre"), (2, 5), "x", "p-2.png", 0).contains("portrait 2:3"));
        let decor = Element { kind: "decor".into(), w: 30.0, h: Some(13.0), ..Default::default() };
        assert!(element_shape(&decor, 1350).contains("paysage 3:2") && element_shape(&decor, 1350).contains("fond transparent"));
        let photo = Element { kind: "image".into(), w: 44.0, h: Some(50.0), ..Default::default() };
        assert!(element_shape(&photo, 1350).starts_with("Format portrait 2:3"));
        assert!(p.contains("un bureau en désordre la nuit") && p.contains("« Le contexte — Un jeu, zéro budget. »"));
        assert!(p.contains("Aucun texte") && p.contains("sous le nom p-2.png"));
    }

    #[test]
    fn a_decor_loses_its_plain_background() {
        let dir = std::env::temp_dir().join(format!("slideimage-cut-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut img = image::RgbImage::from_pixel(40, 40, image::Rgb([252, 252, 250]));
        for x in 15..25 {
            for y in 15..25 {
                img.put_pixel(x, y, image::Rgb([200, 40, 40]));
            }
        }
        img.save(dir.join("houx.jpg")).unwrap();
        assert_eq!(cut_out(&dir, "houx.jpg").as_deref(), Some("houx.png"));
        let out = image::open(dir.join("houx.png")).unwrap().to_rgba8();
        assert_eq!((out.get_pixel(1, 1)[3], out.get_pixel(20, 20)[3]), (0, 255));
        let _ = std::fs::remove_dir_all(&dir);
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
