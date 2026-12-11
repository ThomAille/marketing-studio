//! Animer une image avec LTX-2.3 (ltx-2-mlx, poids 8 bits, mode rapide « distilled ») : un personnage
//! qui marche, se retourne, ou parle sur une voix donnée (a2v : la bouche suit la voix). Sur un Mac
//! M5, un clip de 4 s prend 4 à 7 min ; le modèle rend sa mémoire à la fin.

use anyhow::{bail, Context, Result};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use super::{dir, installed, missing, setup, ModelId};

/// LTX-2.3 a appris à 24 images par seconde.
pub const FPS: u32 = 24;
pub const MIN_SECONDS: f64 = 1.0;
pub const MAX_SECONDS: f64 = 8.0;

/// Les formats proposés, en pixels (multiples de 64, comme LTX le demande).
pub const FORMATS: &[(&str, u32, u32)] = &[("9:16", 576, 1024), ("3:4", 576, 768), ("1:1", 768, 768), ("16:9", 1024, 576)];

pub fn format(name: &str) -> Option<(u32, u32)> {
    FORMATS.iter().find(|(n, _, _)| *n == name).map(|&(_, w, h)| (w, h))
}

/// Un clip à faire : l'image de départ (déjà au format), le mouvement décrit (en anglais).
#[derive(Debug, Clone)]
pub struct Request {
    pub image: PathBuf,
    pub prompt: String,
    pub width: u32,
    pub height: u32,
    pub seconds: f64,
    /// Une voix à faire dire au personnage (WAV) : le clip la garde pour son.
    pub speech: Option<PathBuf>,
}

/// Nombre d'images du clip : de la forme 8k+1 (contrainte de LTX), au plus près de la durée.
pub fn frames(seconds: f64) -> u32 {
    let seconds = seconds.clamp(MIN_SECONDS, MAX_SECONDS);
    let k = ((seconds * FPS as f64 - 1.0) / 8.0).round().max(1.0) as u32;
    8 * k + 1
}

fn args(req: &Request, weights: &Path, out: &Path) -> Vec<String> {
    let mut a: Vec<String> = vec![if req.speech.is_some() { "a2v" } else { "generate" }.into(), "--distilled".into(), "--low-ram".into()];
    a.extend(["--model".into(), weights.display().to_string(), "--image".into(), req.image.display().to_string()]);
    if let Some(speech) = &req.speech {
        a.extend(["--audio".into(), speech.display().to_string()]);
    }
    a.extend([
        "-H".into(),
        req.height.to_string(),
        "-W".into(),
        req.width.to_string(),
        "-f".into(),
        frames(req.seconds).to_string(),
        "--frame-rate".into(),
        FPS.to_string(),
        "-p".into(),
        req.prompt.trim().to_string(),
        "-o".into(),
        out.display().to_string(),
    ]);
    a
}

/// Fait le clip dans `out` (MP4).
pub async fn animate(req: &Request, out: &Path) -> Result<()> {
    if req.prompt.trim().is_empty() {
        bail!("Décris le mouvement, en anglais : « the captain slowly turns her head toward the camera, static camera »");
    }
    if !installed(ModelId::Video) {
        bail!(missing(ModelId::Video));
    }
    let home = dir(ModelId::Video);
    let bin = home.join("code/.venv/bin/ltx-2-mlx");
    if !bin.is_file() {
        bail!("LTX-2.3 est incomplet ({} absent) : réinstalle-le dans Réglages › Installation", bin.display());
    }
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent)?;
    }
    // LTX écrit à côté puis l'app renomme : un clip à moitié écrit ne se montre jamais.
    let part = out.with_extension("part.mp4");
    let _ = fs::remove_file(&part);
    let _turn = super::turn().await?;
    let log = home.join("clip.log");
    let file = fs::File::create(&log)?;
    let mut cmd = tokio::process::Command::new(&bin);
    cmd.args(args(req, &home.join("weights"), &part))
        .current_dir(home.join("code"))
        .stdin(Stdio::null())
        .stdout(file.try_clone()?)
        .stderr(file)
        .kill_on_drop(true);
    setup::python_env(&mut cmd, &bin);
    // Les poids et le lecteur de texte (Gemma) sont déjà là : pas d'appel à Hugging Face.
    cmd.env("HF_HUB_OFFLINE", "1");
    let mut child = cmd.spawn().with_context(|| format!("Lancement de {}", bin.display()))?;
    // 4 s prennent 4 à 7 min, bien plus quand le Mac manque de mémoire : on laisse large.
    let limit = Duration::from_secs(1200 + 300 * req.seconds.ceil() as u64);
    let status = match tokio::time::timeout(limit, child.wait()).await {
        Ok(s) => s?,
        Err(_) => {
            let _ = child.kill().await;
            bail!("Le clip n’a pas fini en {} min : {}", limit.as_secs() / 60, setup::log_tail(&log));
        }
    };
    if !status.success() || !part.is_file() {
        let _ = fs::remove_file(&part);
        bail!("LTX-2.3 a échoué : {}", setup::log_tail(&log));
    }
    fs::rename(&part, out)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_clip_has_8k_plus_1_frames() {
        assert_eq!(frames(4.0), 97);
        assert_eq!(frames(5.0), 121);
        assert_eq!(frames(0.1), 25);
        assert_eq!(frames(60.0), 193);
        for s in [1.0, 2.5, 3.3, 7.9] {
            assert_eq!(frames(s) % 8, 1);
        }
    }

    #[test]
    fn talking_clips_use_a2v_with_the_voice() {
        let mut req = Request { image: "/i.png".into(), prompt: " a man waves ".into(), width: 576, height: 1024, seconds: 4.0, speech: None };
        let a = args(&req, Path::new("/w"), Path::new("/o.mp4")).join(" ");
        assert!(a.starts_with("generate --distilled --low-ram --model /w --image /i.png -H 1024 -W 576 -f 97"));
        assert!(a.ends_with("-p a man waves -o /o.mp4"));
        req.speech = Some("/v.wav".into());
        let a = args(&req, Path::new("/w"), Path::new("/o.mp4")).join(" ");
        assert!(a.starts_with("a2v --distilled") && a.contains("--audio /v.wav -H"));
    }

    #[test]
    fn formats_are_multiples_of_64() {
        for &(_, w, h) in FORMATS {
            assert_eq!((w % 64, h % 64), (0, 0));
        }
        assert_eq!(format("9:16"), Some((576, 1024)));
        assert_eq!(format("4:5"), None);
    }
}
