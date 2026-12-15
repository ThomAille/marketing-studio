//! Exports d'un carrousel : une image PNG par diapositive (Instagram, TikTok), un JPEG par écran d'une
//! story publiée par l'app, ou un PDF (le format des « documents » LinkedIn, texte sélectionnable). Les
//! images sont dessinées en Rust (raster.rs), plusieurs à la fois ; le navigateur sans fenêtre imprime le
//! PDF et les diapositives que ce dessin ne sait pas faire, à partir du même HTML que l'aperçu.
//! `MARKETING_RENDER=navigateur` fait tout passer par le navigateur, comme avant.
//!
//! Une diapositive animée (anim.rs) devient une vidéo MP4 là où une vidéo peut partir (le dossier d'images, le
//! téléphone, une story) ; le PDF et l'image d'un post image gardent son état final. Le carrousel entier peut
//! aussi devenir une seule vidéo (video.rs).

use anyhow::{anyhow, bail, Context, Result};
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::super::config;
use super::super::workspace::Workspace;
use super::anim;
use super::model::{self, Design};
use super::raster::{self, Drawn, Raster};
use super::render::{self, Ctx, Urls};
use super::video::{self, Ffmpeg};

fn safe(s: &str) -> String {
    s.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect()
}

fn file_name(game_id: &str, draft_id: &str) -> String {
    format!("{}-{}", safe(game_id), safe(draft_id))
}

/// Geist, la police de secours des diapositives (fournie avec l'app).
pub(super) fn geist(root: &Path) -> String {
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

/// Une image PNG par diapositive (01.png, 02.png…, une vidéo 03.mp4 pour une diapositive animée) dans un
/// dossier de ~/Downloads ; renvoie le dossier.
pub async fn images(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let out = super::super::unlinked::downloads_dir()?.join(file_name(game_id, draft_id));
    shots(ws, game_id, draft_id, &out, false, true).await?;
    Ok(out)
}

/// Le carrousel en une seule vidéo dans ~/Downloads (pour un Reel, un TikTok) : chaque diapositive animée
/// joue son animation, une diapositive fixe reste trois secondes ; renvoie le fichier.
pub async fn video(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let ff = Ffmpeg::find(&ws.root).ok_or_else(|| anyhow!("ffmpeg introuvable : installe le moteur vidéo (Réglages), ou « brew install ffmpeg »"))?;
    let (design, _) = super::load(ws, game_id, draft_id)?;
    // L'image fixe de chaque diapositive d'abord : celle d'une diapositive sans animation, ou que le dessin laisse au navigateur.
    let parts = ws.data().join("carousels").join(format!("{}-video", file_name(game_id, draft_id)));
    let stills = shots(ws, game_id, draft_id, &parts, false, false).await?;
    let out = super::super::unlinked::downloads_dir()?.join(format!("{}.mp4", file_name(game_id, draft_id)));
    let (ws, game_id, draft_id, to) = (ws.clone(), game_id.to_string(), draft_id.to_string(), out.clone());
    tokio::task::spawn_blocking(move || -> Result<()> {
        let game = config::load_game(&ws, &game_id)?;
        let draft = super::drafts::one(&ws, &game_id, &draft_id)?;
        let raster = Raster::new(&ws, &game, &draft.channel, draft.format == "story").map_err(|e| anyhow!("Dessin des diapositives : {e}"))?;
        video::whole(&ff, &raster, &design, &stills, &to)
    })
    .await
    .context("Vidéo du carrousel")??;
    Ok(out)
}

/// Les écrans d'une story en JPEG (le seul format d'image qu'Instagram accepte par son API), dans
/// data/carousels/<projet>-<id>-story/ ; renvoie les fichiers, dans l'ordre.
pub async fn story_images(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<Vec<PathBuf>> {
    let out = ws.data().join("carousels").join(format!("{}-story", file_name(game_id, draft_id)));
    shots(ws, game_id, draft_id, &out, true, true).await
}

/// Chaque diapositive en JPEG, pour le téléphone (phone.rs), dans data/carousels/<projet>-<id>-telephone/ ;
/// renvoie les fichiers, dans l'ordre.
pub async fn phone_images(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<Vec<PathBuf>> {
    let out = ws.data().join("carousels").join(format!("{}-telephone", file_name(game_id, draft_id)));
    shots(ws, game_id, draft_id, &out, true, true).await
}

/// L'image d'un post image, en PNG, dans data/carousels/<projet>-<id>-image/ (celle qui part avec le post).
pub async fn post_image(ws: &Workspace, game_id: &str, draft_id: &str) -> Result<PathBuf> {
    let out = ws.data().join("carousels").join(format!("{}-image", file_name(game_id, draft_id)));
    shots(ws, game_id, draft_id, &out, false, false).await?.into_iter().next().ok_or_else(|| anyhow!("Ce post image n'a pas d'image"))
}

/// Chaque diapositive en image dans `out` (vidé de ses anciennes images) : PNG, ou JPEG pour une story ;
/// avec `moving`, une diapositive animée y devient une vidéo MP4. Renvoie les fichiers, dans l'ordre.
async fn shots(ws: &Workspace, game_id: &str, draft_id: &str, out: &Path, jpeg: bool, moving: bool) -> Result<Vec<PathBuf>> {
    let (design, _) = super::load(ws, game_id, draft_id)?;
    usable(&design)?;
    if out.is_dir() {
        for old in std::fs::read_dir(out)?.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|x| x == "png" || x == "jpg" || x == "mp4")) {
            std::fs::remove_file(old)?;
        }
    }
    std::fs::create_dir_all(out)?;
    let ext = if jpeg { "jpg" } else { "png" };
    let mut files: Vec<PathBuf> = (0..design.slides.len()).map(|i| out.join(format!("{:02}.{ext}", i + 1))).collect();
    // Les écrans faits d'une vidéo du projet partent tels qu'elle est montée ; ailleurs, son affiche.
    let clips = if moving { clips(ws, &design, &files)? } else { Vec::new() };
    let (left, videos) = {
        let (ws, game_id, draft_id, design, files, skip) = (ws.clone(), game_id.to_string(), draft_id.to_string(), design.clone(), files.clone(), clips.clone());
        tokio::task::spawn_blocking(move || drawn(&ws, &game_id, &draft_id, &design, &files, jpeg, moving, &skip)).await.context("Dessin des diapositives")??
    };
    for i in videos.into_iter().chain(clips) {
        files[i] = files[i].with_extension("mp4");
    }
    if !left.is_empty() {
        let browser = browser(ws)?;
        for i in left {
            capture(ws, &browser, game_id, draft_id, &design, i, &files[i], jpeg).await?;
        }
    }
    Ok(files)
}

/// Les écrans vidéo d'une story copiés dans `files` (en .mp4), coupés à 60 secondes ; renvoie lesquels.
fn clips(ws: &Workspace, design: &Design, files: &[PathBuf]) -> Result<Vec<usize>> {
    let mut done = Vec::new();
    for (i, s) in design.slides.iter().enumerate() {
        let Some(key) = &s.video else { continue };
        let src = super::story::video_file(ws, key).ok_or_else(|| anyhow!("Écran {} : la vidéo n'est pas encore montée (elle le sera avant sa date de publication)", i + 1))?;
        let dst = files[i].with_extension("mp4");
        match Ffmpeg::find(&ws.root) {
            Some(ff) => ff.cut(&src, &dst, super::story::VIDEO_MAX_SECS)?,
            None => {
                std::fs::copy(&src, &dst).with_context(|| format!("Copie de {}", src.display()))?;
            }
        }
        done.push(i);
    }
    Ok(done)
}

/// Les diapositives dessinées en Rust, plusieurs à la fois, puis les animées en vidéo (avec `moving`) ;
/// renvoie celles que le navigateur doit faire, et celles devenues des vidéos. `skip` : déjà faites.
#[allow(clippy::too_many_arguments)]
fn drawn(ws: &Workspace, game_id: &str, draft_id: &str, design: &Design, files: &[PathBuf], jpeg: bool, moving: bool, skip: &[usize]) -> Result<(Vec<usize>, Vec<usize>)> {
    let all: Vec<usize> = (0..design.slides.len()).filter(|i| !skip.contains(i)).collect();
    if std::env::var("MARKETING_RENDER").is_ok_and(|v| v == "navigateur") {
        return Ok((all, Vec::new()));
    }
    let game = config::load_game(ws, game_id)?;
    let draft = super::drafts::one(ws, game_id, draft_id)?;
    let raster = match Raster::new(ws, &game, &draft.channel, draft.format == "story") {
        Ok(r) => r,
        Err(why) => {
            eprintln!("Carrousel {draft_id} : dessiné par le navigateur ({why})");
            return Ok((all, Vec::new()));
        }
    };
    // Les vidéos d'abord, l'une après l'autre (chacune dessine plusieurs images à la fois) ; une vidéo qui ne
    // se fait pas laisse sa diapositive en image fixe.
    let mut videos = Vec::new();
    let ff = if moving { Ffmpeg::find(&ws.root) } else { None };
    for (i, s) in design.slides.iter().enumerate().filter(|(i, _)| !skip.contains(i)) {
        let (Some(ff), Some(tl)) = (&ff, s.elements.as_deref().and_then(anim::timeline)) else { continue };
        match video::slide(ff, &raster, design, i, &tl, &files[i].with_extension("mp4")) {
            Ok(true) => videos.push(i),
            Ok(false) => {}
            Err(e) => eprintln!("Carrousel {draft_id}, diapositive {} : image fixe ({e:#})", i + 1),
        }
    }
    if moving && ff.is_none() && design.slides.iter().any(|s| s.elements.as_deref().and_then(anim::timeline).is_some()) {
        eprintln!("Carrousel {draft_id} : ffmpeg introuvable, les diapositives animées restent des images");
    }
    let still: Vec<usize> = all.iter().copied().filter(|i| !videos.contains(i)).collect();
    let threads = std::thread::available_parallelism().map_or(2, |n| n.get()).clamp(1, 4).min(still.len().max(1));
    let left = std::sync::Mutex::new(Vec::new());
    std::thread::scope(|scope| {
        for t in 0..threads {
            let (raster, left, still) = (&raster, &left, &still);
            scope.spawn(move || {
                for &i in still.iter().skip(t).step_by(threads) {
                    // Une diapositive qui ferait échouer le dessin repasse par le navigateur, sans arrêter les autres.
                    let draw = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| raster.draw(design, i)));
                    let done = match draw {
                        Ok(Ok(Drawn::Image(p))) => {
                            raster::encode(&p, jpeg).and_then(|bytes| Ok(std::fs::write(&files[i], bytes)?)).map_err(|e| format!("{e:#}"))
                        }
                        Ok(Ok(Drawn::Browser(why))) => Err(why),
                        Ok(Err(e)) => Err(format!("{e:#}")),
                        Err(_) => Err("le dessin a échoué".into()),
                    };
                    if let Err(why) = done {
                        eprintln!("Carrousel {draft_id}, diapositive {} : dessinée par le navigateur ({why})", i + 1);
                        left.lock().unwrap_or_else(|e| e.into_inner()).push(i);
                    }
                }
            });
        }
    });
    let mut left = left.into_inner().unwrap_or_else(|e| e.into_inner());
    left.sort_unstable();
    Ok((left, videos))
}

/// Une diapositive capturée par le navigateur (la page HTML reste dans data/carousels/<projet>-<id>/).
#[allow(clippy::too_many_arguments)]
async fn capture(ws: &Workspace, browser: &Path, game_id: &str, draft_id: &str, design: &Design, i: usize, file: &Path, jpeg: bool) -> Result<()> {
    let (w, h) = model::size(&design.ratio);
    let pages = ws.data().join("carousels").join(file_name(game_id, draft_id));
    std::fs::create_dir_all(&pages)?;
    let html = pages.join(format!("{:02}.html", i + 1));
    std::fs::write(&html, page(ws, game_id, draft_id, design, Some(i))?)?;
    let png = file.with_extension("png");
    // Le temps virtuel laisse aux polices et aux images le temps d'arriver avant la capture.
    let args =
        vec![format!("--window-size={w},{h}"), "--virtual-time-budget=3000".into(), format!("--screenshot={}", png.to_string_lossy()), render::file_url(&html)];
    run(browser, args, &format!("l'image {}", i + 1)).await?;
    if !png.is_file() {
        bail!("Le navigateur n'a pas pu faire l'image {}", i + 1);
    }
    if jpeg {
        let img = image::open(&png).with_context(|| format!("Lecture de {}", png.display()))?.to_rgb8();
        let mut w = std::io::BufWriter::new(std::fs::File::create(file)?);
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut w, 92).encode_image(&img).context("Image JPEG de la story")?;
        std::fs::remove_file(&png)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    /// Une story et un post image passent par le dessin en Rust : des JPEG et un PNG à la bonne taille, sans
    /// navigateur (aucune page HTML écrite pour lui).
    #[tokio::test]
    async fn images_are_drawn_without_a_browser() {
        let real = Workspace::locate().unwrap();
        let tmp = std::env::temp_dir().join(format!("tm-export-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("config/games")).unwrap();
        fs::copy(real.config().join("studio.json"), tmp.join("config/studio.json")).unwrap();
        let ws = Workspace::at(&tmp).unwrap();
        let mut form = super::super::super::editor::blank_form();
        form.name = "Essai".into();
        form.kind = "perso".into();
        form.formats = vec!["text".into()];
        form.platforms = vec!["instagram".into()];
        let project = super::super::super::editor::save(&ws, &form).unwrap();

        let story = super::super::create(&ws, &project, None, "story").unwrap();
        let design = r#"{"ratio":"9:16","slides":[
          {"layout":"texte","background":"vive","effect":"halo","elements":[{"type":"text","role":"title","text":"Un **écran**","x":8,"y":40,"w":84}]},
          {"layout":"texte","elements":[{"type":"shape","shape":"coeur","x":30,"y":30,"w":40,"h":20,"rot":8}]}
        ]}"#;
        fs::write(super::super::design_file(&ws, &project, &story), design).unwrap();
        let files = story_images(&ws, &project, &story).await.unwrap();
        assert_eq!(files.iter().map(|f| f.file_name().unwrap().to_string_lossy().into_owned()).collect::<Vec<_>>(), ["01.jpg", "02.jpg"]);
        for f in &files {
            assert_eq!(image::image_dimensions(f).unwrap(), (1080, 1920));
        }

        let post = super::super::create(&ws, &project, None, "image").unwrap();
        let png = post_image(&ws, &project, &post).await.unwrap();
        assert_eq!((png.extension().unwrap().to_string_lossy().as_ref(), image::image_dimensions(&png).unwrap()), ("png", (1080, 1350)));
        for id in [&story, &post] {
            assert!(!ws.data().join("carousels").join(file_name(&project, id)).exists(), "le navigateur n'a pas servi");
        }
        let _ = fs::remove_dir_all(&tmp);
    }
}
