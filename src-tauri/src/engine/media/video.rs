//! Clips vidéo : ffprobe pour les mesurer, ffmpeg pour les images montrées à Claude, l'affiche
//! et la copie prête pour le montage (H.264, 1080 px au plus sur le petit côté, 30 images/s, son AAC).

use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::ffi::OsString;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::UNIX_EPOCH;

use crate::engine::bins;
use crate::engine::workspace::Workspace;

pub const EXTENSIONS: &[&str] = &["mp4", "mov", "m4v", "webm", "mkv", "avi"];
/// Au-delà, mieux vaut couper le passage utile avant de l'ajouter.
pub const MAX_SECONDS: f64 = 600.0;
/// La plus longue scène tirée d'un clip.
pub const MAX_SCENE_SECONDS: f64 = 10.0;
/// La vitesse d'un clip dans une scène, du ralenti à l'accéléré.
pub const MIN_SPEED: f64 = 0.25;
pub const MAX_SPEED: f64 = 4.0;
/// Dossier partagé par les langues d'un projet (data/assets/_clips) : un clip n'est préparé qu'une fois.
pub const CLIPS_DIR: &str = "_clips";

pub fn is_video(path: &Path) -> bool {
    path.extension().and_then(|e| e.to_str()).is_some_and(|e| EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Probe {
    /// Dimensions affichées (rotation du téléphone appliquée).
    pub width: u32,
    pub height: u32,
    pub duration: f64,
    pub audio: bool,
}

fn tool(ws: &Workspace, name: &str) -> Result<PathBuf> {
    bins::ffmpeg_tool(name, &ws.root).ok_or_else(|| anyhow!("{name} introuvable : installe-le avec « brew install ffmpeg »"))
}

fn run(ws: &Workspace, args: Vec<OsString>, what: &str) -> Result<()> {
    let ffmpeg = tool(ws, "ffmpeg")?;
    let out =
        Command::new(&ffmpeg).envs(bins::ffmpeg_env(&ffmpeg)).args(["-y", "-v", "error", "-nostdin"]).args(args).output().with_context(|| what.to_string())?;
    if !out.status.success() {
        // La cause est souvent l'avant-dernière ligne (« no decoder found for… », puis « Error opening output files »).
        let msg = String::from_utf8_lossy(&out.stderr);
        let lines: Vec<&str> = msg.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
        let tail = lines[lines.len().saturating_sub(2)..].join(" — ");
        bail!("{what} : {}", if tail.is_empty() { "échec de ffmpeg" } else { &tail });
    }
    Ok(())
}

pub fn probe(ws: &Workspace, path: &Path) -> Result<Probe> {
    let ffprobe = tool(ws, "ffprobe")?;
    let out = Command::new(&ffprobe)
        .envs(bins::ffmpeg_env(&ffprobe))
        .args(["-v", "error", "-print_format", "json", "-show_format", "-show_streams"])
        .arg(path)
        .output()
        .context("lecture par ffprobe")?;
    if !out.status.success() {
        bail!("vidéo illisible");
    }
    let v: Value = serde_json::from_slice(&out.stdout).context("réponse de ffprobe")?;
    let streams = v["streams"].as_array().cloned().unwrap_or_default();
    let video = streams
        .iter()
        .find(|s| s["codec_type"] == "video" && s["disposition"]["attached_pic"] != 1)
        .ok_or_else(|| anyhow!("pas d'image vidéo dans ce fichier"))?;
    let (mut width, mut height) = (video["width"].as_u64().unwrap_or(0) as u32, video["height"].as_u64().unwrap_or(0) as u32);
    let rotation = video["side_data_list"]
        .as_array()
        .and_then(|list| list.iter().find_map(|d| d["rotation"].as_f64()))
        .or_else(|| video["tags"]["rotate"].as_str().and_then(|r| r.parse().ok()))
        .unwrap_or(0.0);
    if (rotation.round() as i64).rem_euclid(180) == 90 {
        std::mem::swap(&mut width, &mut height);
    }
    let seconds = |x: &Value| x.as_str().and_then(|s| s.parse::<f64>().ok());
    let duration = seconds(&v["format"]["duration"]).or_else(|| seconds(&video["duration"])).unwrap_or(0.0);
    if width == 0 || height == 0 || duration <= 0.0 {
        bail!("vidéo illisible (dimensions ou durée inconnues)");
    }
    Ok(Probe { width, height, duration, audio: streams.iter().any(|s| s["codec_type"] == "audio") })
}

/// Côté le plus long limité à `long` px.
fn scale(long: u32) -> String {
    format!("scale='if(gte(iw,ih),min(iw,{long}),-2)':'if(gte(iw,ih),-2,min(ih,{long}))'")
}

/// Petit côté limité à `short` px, dimensions paires (H.264) : un écran de téléphone garde ses 1080 px de large.
fn scale_short(short: u32) -> String {
    format!("scale='if(gte(iw,ih),-2,trunc(min(iw,{short})/2)*2)':'if(gte(iw,ih),trunc(min(ih,{short})/2)*2,-2)'")
}

/// Une image du clip à `at` secondes, en JPEG.
pub fn still(ws: &Workspace, src: &Path, at: f64, long: u32, dest: &Path) -> Result<()> {
    let args: Vec<OsString> = vec![
        "-ss".into(),
        format!("{:.2}", at.max(0.0)).into(),
        "-i".into(),
        src.into(),
        "-frames:v".into(),
        "1".into(),
        "-vf".into(),
        scale(long).into(),
        "-q:v".into(),
        "3".into(),
        dest.into(),
    ];
    run(ws, args, "image du clip")?;
    if !dest.is_file() {
        bail!("image du clip : rien à {at:.1} s");
    }
    Ok(())
}

/// Le codec de chaque piste audio du fichier, dans l'ordre de `0:a:N` (« none » si ffmpeg ne le connaît pas).
fn audio_codecs(ws: &Workspace, src: &Path) -> Vec<String> {
    let Ok(ffprobe) = tool(ws, "ffprobe") else {
        return Vec::new();
    };
    let out = Command::new(&ffprobe)
        .envs(bins::ffmpeg_env(&ffprobe))
        .args(["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name", "-of", "json"])
        .arg(src)
        .output();
    let Some(v) = out.ok().filter(|o| o.status.success()).and_then(|o| serde_json::from_slice::<Value>(&o.stdout).ok()) else {
        return Vec::new();
    };
    v["streams"].as_array().into_iter().flatten().map(|s| s["codec_name"].as_str().unwrap_or("none").to_string()).collect()
}

/// Les codecs audio que ce ffmpeg sait décoder, lus dans `ffmpeg -codecs` (lettre D, type A).
fn audio_decoders(ffmpeg: &Path) -> Vec<String> {
    let out = Command::new(ffmpeg).envs(bins::ffmpeg_env(ffmpeg)).args(["-hide_banner", "-codecs"]).output();
    out.ok().filter(|o| o.status.success()).map(|o| parse_audio_decoders(&String::from_utf8_lossy(&o.stdout))).unwrap_or_default()
}

fn parse_audio_decoders(listing: &str) -> Vec<String> {
    listing
        .lines()
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let (flags, name) = (words.next()?.as_bytes(), words.next()?);
            (flags.len() == 6 && flags[0] == b'D' && flags[2] == b'A').then(|| name.to_string())
        })
        .collect()
}

/// Les pistes audio à essayer, dans l'ordre : celles que ffmpeg sait lire. Un iPhone met d'abord son
/// audio spatial (APAC), que le ffmpeg de Remotion ne lit pas, puis une piste AAC ; le ffmpeg de
/// Remotion ne lit pas non plus l'ALAC. Liste des décodeurs introuvable : toutes les pistes.
fn audio_tracks(codecs: &[String], decoders: &[String]) -> Vec<usize> {
    (0..codecs.len()).filter(|&i| decoders.is_empty() || decoders.contains(&codecs[i])).collect()
}

/// La copie que lisent l'aperçu et le rendu : H.264 à 30 images/s, son AAC s'il y en a un lisible.
/// Une piste audio après l'autre, puis sans le son : un clip muet vaut mieux qu'un clip absent.
pub fn proxy(ws: &Workspace, src: &Path, dest: &Path) -> Result<()> {
    if let Some(dir) = dest.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = dest.with_extension("tmp.mp4");
    let tracks = audio_tracks(&audio_codecs(ws, src), &audio_decoders(&tool(ws, "ffmpeg")?));
    let mut failed = None;
    for track in tracks.into_iter().take(3).map(Some).chain([None]) {
        match run(ws, proxy_args(src, &tmp, track), "préparation du clip") {
            Ok(()) => {
                fs::rename(&tmp, dest)?;
                return Ok(());
            }
            Err(e) => {
                let _ = fs::remove_file(&tmp);
                failed = Some(e);
            }
        }
    }
    Err(failed.unwrap_or_else(|| anyhow!("préparation du clip : échec de ffmpeg")))
}

/// `track` : la piste audio gardée (`0:a:N`), aucune pour un clip sans son.
fn proxy_args(src: &Path, tmp: &Path, track: Option<usize>) -> Vec<OsString> {
    let words = |list: &[&str]| list.iter().map(OsString::from).collect::<Vec<_>>();
    let mut args = vec!["-i".into(), src.as_os_str().to_owned()];
    args.extend(words(&["-map", "0:v:0"]));
    match track {
        Some(n) => {
            args.extend(words(&["-map", &format!("0:a:{n}")]));
            args.extend(words(&["-c:a", "aac", "-b:a", "160k", "-ac", "2"]));
        }
        None => args.push("-an".into()),
    }
    args.extend(words(&["-vf", &format!("{},format=yuv420p", scale_short(1080))]));
    // 30 images/s par `-r` : le ffmpeg de Remotion n'a pas le filtre fps.
    args.extend(words(&["-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-movflags", "+faststart"]));
    args.push(tmp.as_os_str().to_owned());
    args
}

/// Empreinte rapide d'un gros fichier : taille, date, début et fin.
pub fn fingerprint(path: &Path) -> Option<String> {
    const PART: u64 = 4 << 20;
    let meta = fs::metadata(path).ok()?;
    let mut file = fs::File::open(path).ok()?;
    let mut h = DefaultHasher::new();
    meta.len().hash(&mut h);
    let mut buf = vec![0u8; PART.min(meta.len()) as usize];
    file.read_exact(&mut buf).ok()?;
    buf.hash(&mut h);
    if meta.len() > PART {
        file.seek(SeekFrom::End(-(PART.min(meta.len() - PART) as i64))).ok()?;
        let mut tail = Vec::new();
        file.read_to_end(&mut tail).ok()?;
        tail.hash(&mut h);
    }
    Some(format!("{:016x}-{}", h.finish(), meta.len()))
}

/// Nom stable d'un fichier source dans data/assets/_clips : il change si le fichier change.
pub fn source_key(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    let mut h = DefaultHasher::new();
    path.hash(&mut h);
    meta.len().hash(&mut h);
    meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis().hash(&mut h);
    Some(format!("{:016x}", h.finish()))
}

/// Un clip pas encore analysé : ses mesures et une affiche, gardées dans data/assets/_clips.
pub fn pending(ws: &Workspace, abs: &Path) -> Option<(Probe, PathBuf)> {
    let key = source_key(abs)?;
    let dir = ws.assets().join(CLIPS_DIR);
    let (info, poster) = (dir.join(format!("{key}.json")), dir.join(format!("{key}-attente.jpg")));
    if let Some(p) = fs::read_to_string(&info).ok().and_then(|t| serde_json::from_str::<Probe>(&t).ok()) {
        if poster.is_file() {
            return Some((p, poster));
        }
    }
    fs::create_dir_all(&dir).ok()?;
    let p = probe(ws, abs).ok()?;
    still(ws, abs, (p.duration / 3.0).min(1.5), 720, &poster).ok()?;
    fs::write(&info, serde_json::to_string(&p).ok()?).ok()?;
    Some((p, poster))
}

/// Les instants montrés à Claude : environ un toutes les 2 s, de 6 à 20 images.
pub fn sample_times(duration: f64) -> Vec<f64> {
    let n = ((duration / 2.0).round() as usize).clamp(6, 20);
    (0..n).map(|i| ((i as f64 + 0.5) * duration / n as f64 * 10.0).round() / 10.0).collect()
}

/// Extrait les images d'analyse d'un clip dans `dir` : (instant, fichier).
pub fn sample(ws: &Workspace, src: &Path, duration: f64, dir: &Path) -> Result<Vec<(f64, PathBuf)>> {
    fs::create_dir_all(dir)?;
    let mut out = Vec::new();
    for (i, at) in sample_times(duration).into_iter().enumerate() {
        let dest = dir.join(format!("image-{:02}.jpg", i + 1));
        still(ws, src, at, 768, &dest)?;
        out.push((at, dest));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_audio_tracks_ffmpeg_can_read() {
        // Extrait de `ffmpeg -codecs` du ffmpeg de Remotion : pas de décodeur pour l'ALAC ni l'APAC.
        let listing = "Codecs:\n D..... = Decoding supported\n ..A... = Audio codec\n -------\n DEAIL. aac                   (encoders: aac libfdk_aac)\n ..AI.S alac                 \n ..AI.S apac                 \n DEV.L. h264                 \n DEAIL. mp3                   (encoders: libmp3lame)\n";
        let decoders = parse_audio_decoders(listing);
        assert_eq!(decoders, ["aac", "mp3"]);
        // Vidéo d'iPhone : audio spatial puis AAC.
        assert_eq!(audio_tracks(&["apac".into(), "aac".into()], &decoders), [1]);
        assert_eq!(audio_tracks(&["none".into(), "alac".into()], &decoders), Vec::<usize>::new());
        // Liste des décodeurs illisible : on essaie toutes les pistes, comme avant.
        assert_eq!(audio_tracks(&["apac".into(), "aac".into()], &[]), [0, 1]);
        let args = proxy_args(Path::new("in.mov"), Path::new("out.mp4"), Some(1));
        assert!(args.windows(2).any(|w| w[0] == "-map" && w[1] == "0:a:1"));
        assert!(proxy_args(Path::new("in.mov"), Path::new("out.mp4"), None).iter().any(|a| a == "-an"));
    }

    /// Le ffmpeg de Remotion (celui de l'app installée seule) sur un clip dont la première piste audio lui
    /// est illisible (ALAC ici, l'audio spatial d'un iPhone ailleurs) : la copie garde la piste AAC.
    #[test]
    fn remotion_ffmpeg_skips_an_unreadable_first_audio_track() {
        let Ok(ws) = Workspace::locate() else { return };
        let remotion = ws.root.join("node_modules/@remotion/compositor-darwin-arm64/ffmpeg");
        if !remotion.is_file() {
            return;
        }
        let root = std::env::temp_dir().join(format!("clip-pistes-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let src = root.join("deux-pistes.mov");
        let make: Vec<OsString> = [
            "-f",
            "lavfi",
            "-i",
            "testsrc=duration=2:size=320x240:rate=30",
            "-f",
            "lavfi",
            "-i",
            "sine=duration=2",
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-map",
            "1:a",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a:0",
            "alac",
            "-c:a:1",
            "aac",
        ]
        .iter()
        .map(OsString::from)
        .chain([src.clone().into()])
        .collect();
        // Le ffmpeg trouvé ne sait pas écrire d'ALAC (celui de Remotion, en CI) : rien à vérifier ici.
        if run(&ws, make, "clip à deux pistes").is_err() {
            let _ = fs::remove_dir_all(&root);
            return;
        }
        assert_eq!(audio_codecs(&ws, &src), ["alac", "aac"]);
        let tracks = audio_tracks(&audio_codecs(&ws, &src), &audio_decoders(&remotion));
        assert_eq!(tracks, [1]);
        let out = Command::new(&remotion)
            .envs(bins::ffmpeg_env(&remotion))
            .args(["-y", "-v", "error", "-nostdin"])
            .args(proxy_args(&src, &root.join("copie.mp4"), Some(1)))
            .output()
            .unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
        assert!(probe(&ws, &root.join("copie.mp4")).unwrap().audio);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn samples_cover_the_clip() {
        let t = sample_times(5.0);
        assert_eq!(t.len(), 6);
        assert!(t[0] > 0.0 && *t.last().unwrap() < 5.0);
        assert_eq!(sample_times(600.0).len(), 20);
        assert_eq!(sample_times(30.0).len(), 15);
    }

    /// Un vrai clip fabriqué par ffmpeg (l'icône de l'app et un son, ce que sait faire aussi le
    /// ffmpeg réduit de Remotion, celui de la CI) : mesure, copie, images.
    #[test]
    fn probes_and_prepares_a_clip() {
        let root = std::env::temp_dir().join(format!("clip-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let ws = Workspace { root: Workspace::locate().map(|w| w.root).unwrap_or_else(|_| root.clone()) };
        if bins::ffmpeg_tool("ffmpeg", &ws.root).is_none() {
            return;
        }
        let src = root.join("essai.mov");
        let icon = Path::new(env!("CARGO_MANIFEST_DIR")).join("icons/128x128.png");
        let args: Vec<OsString> = ["-loop", "1", "-framerate", "25", "-i"]
            .iter()
            .map(OsString::from)
            .chain([icon.into()])
            .chain(
                ["-f", "lavfi", "-i", "sine=duration=3", "-t", "3", "-vf", "scale=640:360,format=yuv420p", "-c:v", "libx264", "-c:a", "aac"]
                    .iter()
                    .map(OsString::from),
            )
            .chain([OsString::from("-shortest"), src.clone().into()])
            .collect();
        run(&ws, args, "clip d'essai").unwrap();
        let p = probe(&ws, &src).unwrap();
        assert_eq!((p.width, p.height, p.audio), (640, 360, true));
        assert!((p.duration - 3.0).abs() < 0.2);
        let out = root.join("copie.mp4");
        proxy(&ws, &src, &out).unwrap();
        let q = probe(&ws, &out).unwrap();
        assert_eq!((q.width, q.height, q.audio), (640, 360, true));
        let frames = sample(&ws, &src, p.duration, &root.join("images")).unwrap();
        assert_eq!(frames.len(), 6);
        assert!(frames.iter().all(|(_, f)| f.is_file()));
        assert!(fingerprint(&src).is_some());
        let _ = fs::remove_dir_all(&root);
    }
}
