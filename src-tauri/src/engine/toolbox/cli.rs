//! La commande `studio` (data/bin/studio lance l'app avec `--outil`) : ce que l'assistant lance pour
//! composer une musique, faire dire une phrase, animer une image ou monter une vidéo. Les travaux
//! tournent à part (jobs.rs) ; la commande attend leur fin 9 min au plus.

use anyhow::{anyhow, bail, Context, Result};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;

use super::jobs::{self, Job, State, Work};
use crate::engine::config::{self, Game};
use crate::engine::models::{self, video, ModelId};
use crate::engine::soundtrack::{self, Track};
use crate::engine::voice::{self, designer};
use crate::engine::workspace::Workspace;

/// Ce qu'une commande attend, sous les 10 min où l'assistant coupe une commande.
const BUDGET: Duration = Duration::from_secs(540);
const TEXT_MAX: usize = 600;

fn help() -> String {
    let state = [ModelId::Music, ModelId::Voice, ModelId::Video]
        .iter()
        .map(|&id| {
            let s = id.spec();
            format!("{} ({}) {}", s.role, s.name, if models::installed(id) { "installé" } else { "pas installé (Réglages › Installation)" })
        })
        .collect::<Vec<_>>()
        .join(" ; ");
    format!(
        "studio : les outils de création de Marketing Studio sur ce Mac.

  studio musique <projet> [nombre]                 compose dans le style du projet (soundtrack.json), rangé parmi ses morceaux
  studio musique <projet> --style \"<anglais>\" [--secondes 30] [--bpm 90] [--sortie <nom.mp3>]
                                                   un morceau d'essai, à faire écouter
  studio musique <projet> --garder <essai.mp3>     range un essai parmi les morceaux du projet
  studio voix <projet> \"<texte>\" [--voix <id> | --decrire \"<voix, en anglais>\"] [--sortie <nom.wav>]
  studio voix --liste                              les voix de l'app
  studio clip <projet> <image> \"<mouvement, en anglais>\" [--secondes 4] [--format 9:16|3:4|1:1|16:9]
              [--parole <voix.wav>] [--sortie <nom.mp4>]
  studio morceau <projet> <contenu> \"<titre>\" \"<artiste>\" [--pourquoi \"<phrase>\"] [--lien <url>] [--ecran <n>]
                                                   le morceau choisi avec l'utilisateur, à ajouter en publiant
                                                   (story : --ecran <n> pour chaque écran, 1 pour le premier)
  studio morceau <projet> <contenu> --retirer [--ecran <n>]
                                                   retire le morceau proposé
  studio attendre [<fichier>…]                     attend la fin d'un travail (tous ceux en cours sans fichier)
  studio monter <projet>/<post> […]                monte des vidéos de posts.json
  studio contenus <projet>                         les contenus comme l'utilisateur les voit : colonne, date, légende
  studio quand <projet> <contenu> maintenant|libre|stock|2026-12-18T18:00
                                                   note quand il partira une fois validé par l'utilisateur
  studio retirer <projet> <contenu>                retire un contenu, à sa demande (corbeille de l'app)

Les fichiers arrivent dans config/games/<projet>/generated/essais/ ; --sortie est relatif à generated/.
Modèles : {state}.
"
    )
}

/// `tool-marketing --outil …`
pub fn run(args: &[String]) -> i32 {
    let ws = match Workspace::locate() {
        Ok(ws) => ws,
        Err(e) => {
            eprintln!("{e:#}");
            return 1;
        }
    };
    let rest = args.get(1..).unwrap_or_default();
    let result = match args.first().map(String::as_str) {
        None | Some("aide" | "--help" | "-h" | "help") => {
            print!("{}", help());
            Ok(0)
        }
        Some("--travail") => match rest.first() {
            Some(id) => jobs::work(&ws, id).map(|_| 0),
            None => Err(anyhow!("--travail <id>")),
        },
        Some("musique") => music(&ws, rest),
        Some("morceau") => super::song::run(&ws, rest),
        Some("voix") => speech(&ws, rest),
        Some("clip") => clip(&ws, rest),
        Some("attendre") => wait_for(&ws, rest),
        Some("contenus") => super::content::list(&ws, rest),
        Some("quand") => super::content::when(&ws, rest),
        Some("retirer") => super::content::withdraw(&ws, rest),
        Some("monter") => Ok(crate::run_render_cli(rest)),
        Some(other) => Err(anyhow!("Commande inconnue : {other}\n\n{}", help())),
    };
    result.unwrap_or_else(|e| {
        eprintln!("{e:#}");
        1
    })
}

#[derive(Default)]
pub(super) struct Parsed {
    pub(super) pos: Vec<String>,
    pub(super) opts: BTreeMap<String, String>,
    pub(super) flags: Vec<String>,
}

pub(super) fn parse(args: &[String], valued: &[&str], bare: &[&str]) -> Result<Parsed> {
    let mut p = Parsed::default();
    let mut it = args.iter();
    while let Some(a) = it.next() {
        match a.strip_prefix("--") {
            Some(name) if valued.contains(&name) => {
                let v = it.next().ok_or_else(|| anyhow!("--{name} attend une valeur"))?;
                p.opts.insert(name.into(), v.clone());
            }
            Some(name) if bare.contains(&name) => p.flags.push(name.into()),
            Some(_) => bail!("Option inconnue : {a}"),
            None => p.pos.push(a.clone()),
        }
    }
    Ok(p)
}

fn number<T: std::str::FromStr>(p: &Parsed, name: &str) -> Result<Option<T>> {
    p.opts.get(name).map(|v| v.replace(',', ".").parse::<T>().map_err(|_| anyhow!("--{name} : un nombre (reçu « {v} »)"))).transpose()
}

pub(super) fn project(ws: &Workspace, id: Option<&String>, usage: &str) -> Result<Game> {
    let Some(id) = id else { bail!("Usage : {usage}") };
    let ok = !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    match ok.then(|| config::load_game(ws, id)) {
        Some(Ok(game)) => Ok(game),
        _ => {
            let known = config::load_studio(ws).map(|s| s.games.join(", ")).unwrap_or_default();
            bail!("Projet inconnu : {id} (projets : {known})")
        }
    }
}

fn need(id: ModelId) -> Result<()> {
    if models::installed(id) {
        Ok(())
    } else {
        bail!(models::missing(id))
    }
}

/// Le chemin tel que l'assistant le lit : relatif au dossier de travail.
fn shown(ws: &Workspace, path: &Path) -> String {
    path.strip_prefix(&ws.root).unwrap_or(path).display().to_string()
}

/// Un chemin donné par l'assistant : absolu, ou relatif au dossier de travail.
fn given(ws: &Workspace, what: &str) -> PathBuf {
    let p = Path::new(what);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        ws.root.join(p)
    }
}

/// Où va le fichier : generated/essais/<type>-<id>.<ext>, ou `--sortie`, relatif à generated/.
fn output(ws: &Workspace, project: &str, sortie: Option<&String>, kind: &str, ext: &str, id: &str) -> Result<PathBuf> {
    let base = config::generated_dir(ws, project);
    let rel = match sortie {
        None => PathBuf::from(format!("essais/{kind}-{id}.{ext}")),
        Some(s) => {
            let p = Path::new(s);
            let from_root = base.strip_prefix(&ws.root).unwrap_or(&base);
            if p.is_absolute() {
                p.strip_prefix(&base).map_err(|_| anyhow!("--sortie : un fichier de {}", from_root.display()))?.to_path_buf()
            } else {
                p.strip_prefix(from_root).unwrap_or(p).to_path_buf()
            }
        }
    };
    let plain = rel.components().all(|c| matches!(c, Component::Normal(_)));
    if !plain || rel.as_os_str().is_empty() || rel.extension().and_then(|e| e.to_str()) != Some(ext) {
        bail!("--sortie : un fichier .{ext}, relatif à config/games/{project}/generated/ (par exemple essais/essai.{ext})");
    }
    let out = base.join(rel);
    if out.exists() {
        bail!("{} existe déjà : choisis un autre nom", shown(ws, &out));
    }
    Ok(out)
}

fn report(ws: &Workspace, jobs: &[Job]) -> i32 {
    let mut code = 0;
    for j in jobs {
        let path = shown(ws, &j.out);
        match j.state {
            State::Done => println!("prêt : {path}"),
            State::Failed => {
                println!("échec : {path} : {}", j.error.as_deref().unwrap_or("raison inconnue"));
                code = 1;
            }
            State::Waiting | State::Running => {
                let minutes = (chrono::Local::now() - j.created).num_minutes();
                println!("en cours depuis {minutes} min : {path} (relance `studio attendre {path}`)");
            }
        }
    }
    code
}

fn finish(ws: &Workspace, ids: &[String]) -> Result<i32> {
    Ok(report(ws, &jobs::wait(ws, ids, BUDGET)?))
}

fn music(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &["style", "secondes", "bpm", "sortie", "garder"], &[])?;
    let game = project(ws, a.pos.first(), "studio musique <projet> [nombre] [--style \"<anglais>\"]")?;
    if let Some(file) = a.opts.get("garder") {
        return keep(ws, &game, file);
    }
    need(ModelId::Music)?;
    let count: usize = a.pos.get(1).map(|n| n.parse().map_err(|_| anyhow!("Nombre de morceaux : 1 à 4 (reçu « {n} »)"))).transpose()?.unwrap_or(1);
    if !(1..=4).contains(&count) {
        bail!("Nombre de morceaux : 1 à 4");
    }
    let mut ids = Vec::new();
    match a.opts.get("style") {
        Some(style) => {
            let style = style.trim();
            if style.is_empty() || style.chars().count() > soundtrack::PROMPT_MAX {
                bail!("--style : le style décrit en anglais, {} caractères au plus", soundtrack::PROMPT_MAX);
            }
            if count > 1 && a.opts.contains_key("sortie") {
                bail!("--sortie ne va qu'avec un seul morceau");
            }
            let seconds = number::<u32>(&a, "secondes")?.unwrap_or(30).clamp(models::music::MIN_SECONDS, models::music::MAX_SECONDS);
            let bpm = number::<u32>(&a, "bpm")?.filter(|b| (30..=300).contains(b));
            for _ in 0..count {
                let id = jobs::new_id()?;
                let out = output(ws, &game.id, a.opts.get("sortie"), "musique", "mp3", &id)?;
                ids.push(jobs::start(ws, id, &game.id, out, Work::Trial { prompt: style.into(), seconds, bpm })?.id);
            }
        }
        None => {
            if ["sortie", "secondes", "bpm"].iter().any(|o| a.opts.contains_key(*o)) {
                bail!("--sortie, --secondes et --bpm vont avec --style ; le style du projet et sa durée sont dans config/games/{}/soundtrack.json", game.id);
            }
            if soundtrack::style(ws, &game.id).prompt.is_empty() {
                bail!(
                    "{} n'a pas encore de style de musique : écris config/games/{}/soundtrack.json ({{\"prompt\": \"<style en anglais>\", \"seconds\": 60}}), ou fais un essai avec --style",
                    game.name,
                    game.id
                );
            }
            for _ in 0..count {
                let name = soundtrack::new_name()?;
                let out = soundtrack::dir(ws, &game.id).join(format!("{name}.mp3"));
                ids.push(jobs::start(ws, jobs::new_id()?, &game.id, out, Work::Track { name })?.id);
            }
        }
    }
    println!("{count} morceau(x) en composition, l'un après l'autre : 3 à 5 min chacun.");
    finish(ws, &ids)
}

/// Range un essai (et sa fiche) parmi les morceaux du projet.
fn keep(ws: &Workspace, game: &Game, file: &str) -> Result<i32> {
    let from = given(ws, file);
    let inside = from.starts_with(config::generated_dir(ws, &game.id)) && from.extension().is_some_and(|e| e == "mp3");
    let card = from.with_extension("json");
    if !inside || !from.is_file() || !card.is_file() {
        bail!("--garder : un essai de `studio musique {} --style`, dans config/games/{}/generated/", game.id, game.id);
    }
    let mut track: Track = serde_json::from_str(&fs::read_to_string(&card)?).context("Fiche de l'essai")?;
    let name = soundtrack::new_name()?;
    let dir = soundtrack::dir(ws, &game.id);
    fs::create_dir_all(&dir)?;
    let to = dir.join(format!("{name}.mp3"));
    if fs::rename(&from, &to).is_err() {
        fs::copy(&from, &to)?;
        fs::remove_file(&from)?;
    }
    track.file = format!("{name}.mp3");
    track.path = String::new();
    fs::write(to.with_extension("json"), serde_json::to_string_pretty(&track)? + "\n")?;
    let _ = fs::remove_file(card);
    println!("gardé : {} (avec les morceaux du projet {}, page Identité › Musique)", shown(ws, &to), game.id);
    Ok(0)
}

fn speech(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &["voix", "decrire", "sortie"], &["liste"])?;
    if a.flags.iter().any(|f| f == "liste") {
        let all = designer::list(ws);
        if all.is_empty() {
            println!("Aucune voix dans l'app : invente-en une avec --decrire, ou crée-la dans Identité › Voix off.");
        }
        for v in all {
            let used = if v.used_by.is_empty() { String::new() } else { format!(" ; voix de {}", v.used_by.join(", ")) };
            println!("{} : « {} » ({}) {}{used}", v.id, v.made.name, v.made.lang, v.made.description);
        }
        return Ok(0);
    }
    let usage = "studio voix <projet> \"<texte>\" [--voix <id> | --decrire \"<voix>\"]";
    let game = project(ws, a.pos.first(), usage)?;
    let text = voice::spoken(a.pos.get(1).ok_or_else(|| anyhow!("Usage : {usage}"))?);
    if text.is_empty() || text.chars().count() > TEXT_MAX {
        bail!("Le texte à dire : {TEXT_MAX} caractères au plus (fais plusieurs fichiers pour un texte plus long)");
    }
    need(ModelId::Voice)?;
    let (voice, description) = match (a.opts.get("voix"), a.opts.get("decrire")) {
        (Some(_), Some(_)) => bail!("--voix ou --decrire, pas les deux"),
        (Some(id), None) => {
            designer::reference(ws, id).map_err(|_| anyhow!("Voix inconnue : {id} (voir `studio voix --liste`)"))?;
            (Some(id.clone()), None)
        }
        (None, Some(d)) => {
            let d = d.trim();
            if d.is_empty() || d.chars().count() > designer::DESCRIPTION_MAX {
                bail!("--decrire : la voix décrite en anglais, {} caractères au plus", designer::DESCRIPTION_MAX);
            }
            (None, Some(d.to_string()))
        }
        (None, None) => match game.voice.as_ref().filter(|v| v.usable()) {
            Some(v) => (Some(v.id.clone()), None),
            None => bail!(
                "{} n'a pas encore de voix (Identité › Voix off) : passe --voix <id> (voir `studio voix --liste`) ou --decrire \"<voix, en anglais>\"",
                game.name
            ),
        },
    };
    let id = jobs::new_id()?;
    let out = output(ws, &game.id, a.opts.get("sortie"), "voix", "wav", &id)?;
    let job = jobs::start(ws, id, &game.id, out, Work::Speech { text, voice, description })?;
    println!("Voix en cours : 10 à 30 s par phrase, plus le chargement du modèle.");
    finish(ws, &[job.id])
}

/// L'image à animer : un id de la médiathèque, un `@generated/…` ou `@medias/…`, ou un chemin.
fn image_file(ws: &Workspace, game: &Game, what: &str) -> Result<PathBuf> {
    let path = match game.images.get(what) {
        Some(def) => config::image_path(ws, game, &def.file),
        None if what.starts_with('@') => config::image_path(ws, game, what),
        None => given(ws, what),
    };
    if !path.is_file() {
        bail!("Image introuvable : {what}");
    }
    Ok(path)
}

/// Recadre l'image au format du clip (le centre est gardé) ; renvoie une remarque s'il y a lieu.
fn fit(src: &Path, width: u32, height: u32, out: &Path) -> Result<Option<String>> {
    let img = image::open(src).with_context(|| format!("Image illisible (PNG ou JPEG) : {}", src.display()))?;
    let (w, h) = (img.width() as f64, img.height() as f64);
    let (ratio, target) = (w / h, width as f64 / height as f64);
    let kept = (ratio / target).min(target / ratio);
    img.resize_to_fill(width, height, image::imageops::FilterType::Lanczos3).save(out).context("Image recadrée")?;
    let mut notes = Vec::new();
    if kept < 0.75 {
        notes.push(format!("l'image ({w}×{h}) n'a pas ce format : le clip n'en garde que le centre ({:.0} %)", kept * 100.0));
    }
    if w.min(h) < (width.min(height) / 2) as f64 {
        notes.push(format!("l'image est petite ({w}×{h}) : le clip sera flou"));
    }
    Ok((!notes.is_empty()).then(|| notes.join(" ; ")))
}

fn clip(ws: &Workspace, args: &[String]) -> Result<i32> {
    let a = parse(args, &["secondes", "format", "parole", "sortie"], &[])?;
    let usage = "studio clip <projet> <image> \"<mouvement, en anglais>\" [--secondes 4] [--format 9:16] [--parole <voix.wav>]";
    let game = project(ws, a.pos.first(), usage)?;
    let (Some(image), Some(prompt)) = (a.pos.get(1), a.pos.get(2)) else { bail!("Usage : {usage}") };
    if prompt.trim().is_empty() {
        bail!("Décris le mouvement, en anglais");
    }
    need(ModelId::Video)?;
    let format = a.opts.get("format").map(String::as_str).unwrap_or("9:16");
    let (width, height) = video::format(format).ok_or_else(|| anyhow!("--format : 9:16, 3:4, 1:1 ou 16:9"))?;
    let src = image_file(ws, &game, image)?;
    let speech = match a.opts.get("parole") {
        Some(f) => {
            let p = given(ws, f);
            if !p.is_file() || p.extension().is_none_or(|e| e != "wav") {
                bail!("--parole : un fichier .wav qui existe (`studio voix` en fait un)");
            }
            Some(p)
        }
        None => None,
    };
    let spoken = speech.as_deref().and_then(voice::wav_seconds);
    let mut notes = Vec::new();
    let seconds = match (number::<f64>(&a, "secondes")?, spoken) {
        (Some(s), _) => s,
        (None, Some(s)) if s > video::MAX_SECONDS => {
            notes.push(format!("la voix dure {s:.1} s : le clip en garde {} s", video::MAX_SECONDS));
            video::MAX_SECONDS
        }
        (None, Some(s)) => s.max(video::MIN_SECONDS),
        (None, None) => 4.0,
    };
    if !(video::MIN_SECONDS..=video::MAX_SECONDS).contains(&seconds) {
        bail!("--secondes : de {} à {}", video::MIN_SECONDS, video::MAX_SECONDS);
    }
    let id = jobs::new_id()?;
    let out = output(ws, &game.id, a.opts.get("sortie"), "clip", "mp4", &id)?;
    let fitted = jobs::scratch(ws, &id, "image.png")?;
    notes.extend(fit(&src, width, height, &fitted)?);
    let work = Work::Clip { image: fitted, prompt: prompt.trim().into(), width, height, seconds, speech: speech.clone() };
    let job = jobs::start(ws, id, &game.id, out, work)?;
    let talking = if speech.is_some() { ", qui parle" } else { "" };
    println!("Clip en cours ({seconds:.1} s en {format}{talking}) : 5 à 8 min pour 4 s, davantage si le Mac manque de mémoire.");
    for n in notes {
        println!("Remarque : {n}.");
    }
    finish(ws, &[job.id])
}

fn wait_for(ws: &Workspace, args: &[String]) -> Result<i32> {
    let ids: Vec<String> = if args.is_empty() {
        jobs::all(ws).into_iter().filter(|j| matches!(j.state, State::Waiting | State::Running)).map(|j| j.id).collect()
    } else {
        args.iter().map(|a| jobs::find(ws, a).map(|j| j.id)).collect::<Result<_>>()?
    };
    if ids.is_empty() {
        println!("Aucun travail en cours.");
        return Ok(0);
    }
    finish(ws, &ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn s(v: &[&str]) -> Vec<String> {
        v.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn options_are_read_with_their_value() {
        let p = parse(&s(&["odyssea", "3", "--style", "dark synth", "--liste"]), &["style"], &["liste"]).unwrap();
        assert_eq!(p.pos, ["odyssea", "3"]);
        assert_eq!(p.opts["style"], "dark synth");
        assert_eq!(p.flags, ["liste"]);
        assert!(parse(&s(&["--style"]), &["style"], &[]).is_err());
        assert!(parse(&s(&["--yolo"]), &["style"], &[]).is_err());
        let p = parse(&s(&["--secondes", "4,5"]), &["secondes"], &[]).unwrap();
        assert_eq!(number::<f64>(&p, "secondes").unwrap(), Some(4.5));
    }

    #[test]
    fn outputs_stay_in_the_generated_folder() {
        let root = std::env::temp_dir().join(format!("studio-cli-{}", std::process::id()));
        fs::create_dir_all(root.join("config/games/p/generated")).unwrap();
        let ws = Workspace { root: root.canonicalize().unwrap() };
        let base = config::generated_dir(&ws, "p");
        let out = |s: Option<&str>| output(&ws, "p", s.map(String::from).as_ref(), "voix", "wav", "20261210-1");
        assert_eq!(out(None).unwrap(), base.join("essais/voix-20261210-1.wav"));
        assert_eq!(out(Some("capitaine.wav")).unwrap(), base.join("capitaine.wav"));
        assert_eq!(out(Some("config/games/p/generated/essais/a.wav")).unwrap(), base.join("essais/a.wav"));
        assert_eq!(out(Some(&base.join("b.wav").to_string_lossy())).unwrap(), base.join("b.wav"));
        for bad in ["../x.wav", "/tmp/x.wav", "x.mp3", "essais/", ""] {
            assert!(out(Some(bad)).is_err(), "{bad}");
        }
        fs::write(base.join("pris.wav"), "").unwrap();
        assert!(out(Some("pris.wav")).is_err());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn an_image_is_cropped_to_the_clip_format() {
        let dir = std::env::temp_dir().join(format!("studio-fit-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let src = dir.join("paysage.png");
        image::RgbImage::new(1600, 900).save(&src).unwrap();
        let note = fit(&src, 576, 1024, &dir.join("out.png")).unwrap();
        assert_eq!(image::image_dimensions(dir.join("out.png")).unwrap(), (576, 1024));
        assert!(note.unwrap().contains("le centre"));
        let src = dir.join("portrait.png");
        image::RgbImage::new(1080, 1920).save(&src).unwrap();
        assert_eq!(fit(&src, 576, 1024, &dir.join("out2.png")).unwrap(), None);
        let _ = fs::remove_dir_all(dir);
    }
}
