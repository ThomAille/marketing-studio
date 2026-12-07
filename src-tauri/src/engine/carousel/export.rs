//! Exports d'un carrousel, imprimés par un navigateur sans fenêtre à partir du même HTML que
//! l'aperçu : un PDF (le format des « documents » LinkedIn, texte sélectionnable) ou une image PNG
//! par diapositive (Instagram, TikTok) ; pour une story publiée par l'app, un JPEG par écran.

use anyhow::{anyhow, bail, Context, Result};
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::super::config;
use super::super::workspace::Workspace;
use super::model::{self, Design};
use super::render::{self, Ctx, Urls};

fn safe(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect()
}

fn file_name(game_id: &str, draft_id: &str) -> String {
    format!("{}-{}", safe(game_id), safe(draft_id))
}

/// Geist, la police de secours des diapositives (fournie avec l'app).
fn geist(root: &Path) -> String {
    [400, 600, 700]
        .iter()
        .map(|w| {
            let p = root.join(format!("node_modules/@fontsource/geist/files/geist-latin-{w}-normal.woff2"));
            format!("@font-face {{ font-family: Geist; font-weight: {w}; src: url(\"{}\"); }}\n", render::file_url(&p))
        })
        .collect()
}

/// La page à imprimer : toutes les diapositives, ou une seule.
fn page(ws: &Workspace, game_id: &str, draft_id: &str, design: &Design, only: Option<usize>) -> Result<String> {
    let game = config::load_game(ws, game_id)?;
    let draft = super::drafts::one(ws, game_id, draft_id)?;
    let look = render::look(ws, &game, &draft.channel);
    let image = |r: &str| render::image_file(ws, &game, r);
    let ctx = Ctx { look: &look, urls: Urls::File, image: &image, app: false, story: draft.format == "story" };
    Ok(render::page(&ctx, design, only, &geist(&ws.root)))
}

fn usable(design: &Design) -> Result<()> {
    if design.slides.is_empty() {
        bail!("Ce carrousel n'a pas encore de diapositive");
    }
    Ok(())
}

fn browser(ws: &Workspace) -> Result<PathBuf> {
    super::super::bins::headless_browser(&ws.root)
        .ok_or_else(|| anyhow!("Aucun navigateur pour imprimer le carrousel : installe Chrome, ou lance « npx remotion browser ensure »"))
}

async fn run(browser: &Path, args: Vec<String>, what: &str) -> Result<()> {
    let run = tokio::process::Command::new(browser)
        .args(["--headless", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--force-device-scale-factor=1"])
        .args(&args)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true)
        .status();
    let status = tokio::time::timeout(Duration::from_secs(60), run).await.with_context(|| format!("{what} trop longue"))?.context("Lancement du navigateur")?;
    if !status.success() {
        bail!("Le navigateur n'a pas pu faire {what}");
    }
    Ok(())
}

/// Imprime le carrousel dans `out` (la page HTML reste dans data/carousels/).
async fn print(ws: &Workspace, game_id: &str, draft_id: &str, out: &Path) -> Result<()> {
    let (design, _) = super::load(ws, game_id, draft_id)?;
    usable(&design)?;
    let browser = browser(ws)?;
    let dir = ws.data().join("carousels");
    std::fs::create_dir_all(&dir)?;
    let html = dir.join(format!("{}.html", file_name(game_id, draft_id)));
    std::fs::write(&html, page(ws, game_id, draft_id, &design, None)?)?;
    if out.is_file() {
        std::fs::remove_file(out)?;
    }
    if let Some(parent) = out.parent() {
        std::fs::create_dir_all(parent)?;
    }
    run(&browser, vec!["--no-pdf-header-footer".into(), format!("--print-to-pdf={}", out.to_string_lossy()), render::file_url(&html)], "l'impression du PDF")
        .await?;
    if !out.is_file() {
        bail!("Le navigateur n'a pas pu imprimer le PDF");
    }
    Ok(())
}

/// Le PDF du carrousel dans ~/Downloads ; renvoie son chemin.
pub async fn export(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let out = super::super::unlinked::downloads_dir()?.join(format!("{}.pdf", file_name(game_id, draft_id)));
    print(ws, game_id, draft_id, &out).await?;
    Ok(out)
}

/// Le PDF qui part avec le post (data/carousels/).
pub async fn for_post(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let out = ws.data().join("carousels").join(format!("{}.pdf", file_name(game_id, draft_id)));
    print(ws, game_id, draft_id, &out).await?;
    Ok(out)
}

/// Une image PNG par diapositive (01.png, 02.png…) dans un dossier de ~/Downloads ; renvoie le dossier.
pub async fn images(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let out = super::super::unlinked::downloads_dir()?.join(file_name(game_id, draft_id));
    shots(ws, game_id, draft_id, &out).await?;
    Ok(out)
}

/// Les écrans d'une story en JPEG (le seul format d'image qu'Instagram accepte par son API), dans
/// data/carousels/<projet>-<id>-story/ ; renvoie les fichiers, dans l'ordre.
pub async fn story_images(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<Vec<PathBuf>> {
    let out = ws.data().join("carousels").join(format!("{}-story", file_name(game_id, draft_id)));
    let mut files = Vec::new();
    for png in shots(ws, game_id, draft_id, &out).await? {
        let jpg = png.with_extension("jpg");
        let img = image::open(&png).with_context(|| format!("Lecture de {}", png.display()))?.to_rgb8();
        let mut w = std::io::BufWriter::new(std::fs::File::create(&jpg)?);
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut w, 92).encode_image(&img).context("Image JPEG de la story")?;
        std::fs::remove_file(&png)?;
        files.push(jpg);
    }
    Ok(files)
}

/// L'image d'un post image, en PNG, dans data/carousels/<projet>-<id>-image/ (celle qui part avec le post).
pub async fn post_image(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let out = ws.data().join("carousels").join(format!("{}-image", file_name(game_id, draft_id)));
    shots(ws, game_id, draft_id, &out).await?.into_iter().next().ok_or_else(|| anyhow!("Ce post image n'a pas d'image"))
}

/// Capture chaque diapositive en PNG dans `out` (vidé de ses anciennes images) ; renvoie les fichiers.
async fn shots(ws: &Workspace, game_id: &str, draft_id: &str, out: &Path) -> Result<Vec<PathBuf>> {
    let (design, _) = super::load(ws, game_id, draft_id)?;
    usable(&design)?;
    let browser = browser(ws)?;
    let (w, h) = model::size(&design.ratio);
    if out.is_dir() {
        for old in std::fs::read_dir(out)?.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "png" || x == "jpg")) {
            std::fs::remove_file(old)?;
        }
    }
    std::fs::create_dir_all(out)?;
    let pages = ws.data().join("carousels").join(file_name(game_id, draft_id));
    std::fs::create_dir_all(&pages)?;
    let mut files = Vec::new();
    for i in 0..design.slides.len() {
        let html = pages.join(format!("{:02}.html", i + 1));
        std::fs::write(&html, page(ws, game_id, draft_id, &design, Some(i))?)?;
        let png = out.join(format!("{:02}.png", i + 1));
        // Le temps virtuel laisse aux polices et aux images le temps d'arriver avant la capture.
        let args = vec![
            format!("--window-size={w},{h}"),
            "--virtual-time-budget=3000".into(),
            format!("--screenshot={}", png.to_string_lossy()),
            render::file_url(&html),
        ];
        run(&browser, args, &format!("l'image {}", i + 1)).await?;
        if !png.is_file() {
            bail!("Le navigateur n'a pas pu faire l'image {}", i + 1);
        }
        files.push(png);
    }
    Ok(files)
}
