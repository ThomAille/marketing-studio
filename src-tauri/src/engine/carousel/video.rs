//! Les diapositives animées en vidéo (anim.rs) : chaque image est dessinée en Rust (raster.rs) et part en PNG
//! dans ffmpeg, qui en fait un MP4 (H.264, 30 images par seconde), sans navigateur. Les images où rien ne
//! bouge (avant la première apparition, après la dernière) ne sont dessinées qu'une fois ; les autres le sont
//! plusieurs à la fois. Le carrousel entier peut aussi devenir une seule vidéo, diapositive après diapositive.
//!
//! Les images passent par `image2pipe` : le ffmpeg livré avec le moteur vidéo (Remotion), le seul d'un Mac
//! sans Homebrew, ne lit pas d'images brutes et n'a presque aucun filtre.

use anyhow::{anyhow, bail, Context, Result};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};

use super::super::bins;
use super::anim::{Timeline, FPS};
use super::model::Design;
use super::raster::{self, Drawn, Raster};

/// Le temps d'une diapositive sans animation dans la vidéo du carrousel, en secondes.
pub const STILL: f32 = 3.0;

/// Le ffmpeg de la machine (Homebrew), sinon celui livré avec le moteur vidéo (Remotion).
pub struct Ffmpeg {
    bin: PathBuf,
    env: Option<(&'static str, PathBuf)>,
}

impl Ffmpeg {
    pub fn find(root: &Path) -> Option<Ffmpeg> {
        let bin = bins::ffmpeg_tool("ffmpeg", root)?;
        let env = bins::ffmpeg_env(&bin);
        Some(Ffmpeg { bin, env })
    }

    /// Les `secs` premières secondes d'une vidéo, sans la réencoder (un écran de story vidéo).
    pub fn cut(&self, src: &Path, dst: &Path, secs: u32) -> Result<()> {
        let mut c = Command::new(&self.bin);
        if let Some((k, v)) = &self.env {
            c.env(k, v);
        }
        let out = c
            .args(["-hide_banner", "-loglevel", "error", "-y", "-i"])
            .arg(src)
            .args(["-t", &secs.to_string(), "-c", "copy", "-movflags", "+faststart"])
            .arg(dst)
            .output()
            .context("Lancement de ffmpeg")?;
        if !out.status.success() {
            bail!("ffmpeg n'a pas pu couper la vidéo : {}", String::from_utf8_lossy(&out.stderr).trim());
        }
        Ok(())
    }
}

/// Un MP4 en cours d'écriture : on lui donne ses images en PNG, dans l'ordre.
struct Encoder {
    child: Child,
    stdin: Option<ChildStdin>,
}

impl Encoder {
    fn start(ff: &Ffmpeg, file: &Path) -> Result<Encoder> {
        let mut c = Command::new(&ff.bin);
        if let Some((k, v)) = &ff.env {
            c.env(k, v);
        }
        let mut child = c
            .args(["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", &FPS.to_string(), "-i", "-"])
            .args(["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", &FPS.to_string(), "-movflags", "+faststart"])
            .arg(file)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .context("Lancement de ffmpeg")?;
        let stdin = child.stdin.take();
        Ok(Encoder { child, stdin })
    }

    fn send(&mut self, png: &[u8]) -> Result<()> {
        self.stdin.as_mut().ok_or_else(|| anyhow!("entrée de ffmpeg fermée"))?.write_all(png).context("Envoi des images à ffmpeg")
    }

    /// Ferme la vidéo ; `sent` : l'envoi des images, dont l'erreur ne passe qu'après celle de ffmpeg.
    fn finish(mut self, sent: Result<()>) -> Result<()> {
        drop(self.stdin.take());
        let out = self.child.wait_with_output().context("ffmpeg")?;
        if !out.status.success() {
            bail!("ffmpeg n'a pas pu faire la vidéo : {}", String::from_utf8_lossy(&out.stderr).trim());
        }
        sent
    }
}

type Frame = Result<Option<Vec<u8>>>;

/// La diapositive `i` au temps `t`, en PNG ; `None` : le dessin la laisse au navigateur.
fn frame(r: &Raster, d: &Design, i: usize, tl: &Timeline, t: f32) -> Frame {
    match r.draw_at(d, i, Some((tl, t)))? {
        Drawn::Image(p) => Ok(Some(raster::encode(&p, false)?)),
        Drawn::Browser(_) => Ok(None),
    }
}

/// Les images d'une diapositive animée, dans l'ordre ; `false` : elle reste au navigateur (rien n'est envoyé).
fn frames(r: &Raster, d: &Design, i: usize, tl: &Timeline, enc: &mut Encoder) -> Result<bool> {
    let (Some(first), Some(last)) = (frame(r, d, i, tl, 0.0)?, frame(r, d, i, tl, tl.total)?) else { return Ok(false) };
    let n = tl.frames();
    let begin = tl.tracks.iter().map(|t| t.start).fold(f32::INFINITY, f32::min);
    let settled = tl.settled();
    let time = |k: u32| k as f32 / FPS as f32;
    let threads = std::thread::available_parallelism().map_or(2, |n| n.get()).clamp(1, 8);
    let mut k = 0;
    while k < n {
        let t = time(k);
        if t <= begin || t >= settled {
            enc.send(if t <= begin { &first } else { &last })?;
            k += 1;
            continue;
        }
        let batch: Vec<u32> = (k..n).take_while(|&j| time(j) < settled).take(threads).collect();
        let drawn: Vec<Frame> = std::thread::scope(|s| {
            let handles: Vec<_> = batch.iter().map(|&j| s.spawn(move || frame(r, d, i, tl, time(j)))).collect();
            handles.into_iter().map(|h| h.join().unwrap_or_else(|_| Err(anyhow!("le dessin a échoué")))).collect()
        });
        for f in drawn {
            enc.send(&f?.ok_or_else(|| anyhow!("dessin interrompu"))?)?;
        }
        k += batch.len() as u32;
    }
    Ok(true)
}

/// La diapositive `i` animée, en MP4 dans `file` ; `false` : le dessin la laisse au navigateur (elle reste une
/// image fixe, dans son état final).
pub fn slide(ff: &Ffmpeg, r: &Raster, d: &Design, i: usize, tl: &Timeline, file: &Path) -> Result<bool> {
    if frame(r, d, i, tl, 0.0)?.is_none() {
        return Ok(false);
    }
    let mut enc = Encoder::start(ff, file)?;
    let sent = frames(r, d, i, tl, &mut enc).map(|_| ());
    enc.finish(sent)?;
    Ok(true)
}

/// Le carrousel en une vidéo dans `file` : chaque diapositive animée joue son animation, les autres restent
/// STILL secondes (`stills` : l'image fixe de chaque diapositive, en PNG, dessinée ou faite par le navigateur).
pub fn whole(ff: &Ffmpeg, r: &Raster, d: &Design, stills: &[PathBuf], file: &Path) -> Result<()> {
    let mut enc = Encoder::start(ff, file)?;
    let sent = (|| {
        for (i, s) in d.slides.iter().enumerate() {
            if let Some(tl) = s.elements.as_deref().and_then(super::anim::timeline) {
                if frames(r, d, i, &tl, &mut enc)? {
                    continue;
                }
            }
            let png = std::fs::read(&stills[i]).with_context(|| format!("Lecture de {}", stills[i].display()))?;
            for _ in 0..(STILL * FPS as f32).round() as u32 {
                enc.send(&png)?;
            }
        }
        Ok(())
    })();
    enc.finish(sent)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::carousel::anim;
    use crate::engine::carousel::model;

    fn probe(file: &Path) -> String {
        let out = Command::new("/opt/homebrew/bin/ffprobe")
            .args([
                "-v",
                "error",
                "-count_frames",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=codec_name,width,height,pix_fmt,nb_read_frames",
                "-of",
                "csv=p=0",
            ])
            .arg(file)
            .output()
            .unwrap();
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    /// Une diapositive animée devient un MP4 avec le ffmpeg de Homebrew comme avec celui de Remotion (le seul
    /// d'un Mac sans Homebrew) ; le carrousel entier aussi, une diapositive fixe y restant trois secondes.
    #[test]
    fn an_animated_slide_becomes_a_video() {
        let root = std::env::current_dir().unwrap().parent().unwrap().to_path_buf();
        let remotion = root.join("node_modules/@remotion/compositor-darwin-arm64/ffmpeg");
        let all: Vec<Ffmpeg> = [PathBuf::from("/opt/homebrew/bin/ffmpeg"), remotion]
            .into_iter()
            .filter(|b| b.is_file())
            .map(|bin| Ffmpeg { env: bins::ffmpeg_env(&bin), bin })
            .collect();
        if all.is_empty() || !Path::new("/opt/homebrew/bin/ffprobe").is_file() {
            eprintln!("pas de ffmpeg ici : essai sauté");
            return;
        }
        let look = crate::engine::carousel::render::Look {
            ink: "#376b58".into(),
            paper: "#e8f9f7".into(),
            vive: "#d0643c".into(),
            accent: "#ffc577".into(),
            shade: "#1f3d34".into(),
            title_font: None,
            text_font: None,
            handle: "@histoire".into(),
            swipe: "Glisse",
            logo: None,
            corner: None,
            title_scale: 1.0,
            text_scale: 1.0,
            backdrops: Vec::new(),
            default_backdrop: None,
        };
        let r = Raster::with(look, Box::new(|_: &str| None), None, false).unwrap();
        let mut d: Design = serde_json::from_str(
            r##"{"ratio":"1:1","slides":[
              {"layout":"texte","background":"clair","elements":[
                {"type":"text","role":"title","text":"Trois raisons","x":8,"y":10,"w":84,"anim":"montee"},
                {"type":"text","text":"- une\n- deux\n- trois","list":true,"x":8,"y":40,"w":84,"anim":{"effect":"fondu","by":"point"}}
              ]},
              {"layout":"texte","background":"vive","elements":[{"type":"text","role":"title","text":"Fixe","x":8,"y":40,"w":84}]}
            ]}"##,
        )
        .unwrap();
        model::normalize(&mut d);
        let tl = anim::timeline(d.slides[0].elements.as_ref().unwrap()).unwrap();
        let tmp = std::env::temp_dir().join(format!("cs-video-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let still = tmp.join("02.png");
        let Drawn::Image(p) = r.draw(&d, 1).unwrap() else { panic!() };
        std::fs::write(&still, raster::encode(&p, false).unwrap()).unwrap();
        for (k, ff) in all.iter().enumerate() {
            let file = tmp.join(format!("slide-{k}.mp4"));
            assert!(slide(ff, &r, &d, 0, &tl, &file).unwrap());
            assert_eq!(probe(&file), format!("h264,1080,1080,yuv420p,{}", tl.frames()), "{}", ff.bin.display());
            let file = tmp.join(format!("whole-{k}.mp4"));
            whole(ff, &r, &d, &[tmp.join("absent.png"), still.clone()], &file).unwrap();
            assert_eq!(probe(&file), format!("h264,1080,1080,yuv420p,{}", tl.frames() + 90), "{}", ff.bin.display());
        }
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
