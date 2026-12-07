//! VoiceStudio : l'app de voix IA locale (open source, github.com/debpalash/VoiceStudio) installée
//! sur le Mac. Son serveur répond sur 127.0.0.1:3900 tant que l'app est ouverte, sans clé ; l'app
//! écrit son adresse dans ~/Library/Application Support/VoiceStudio/backend.json.

use anyhow::{anyhow, bail, Context, Result};
use reqwest::multipart::Form;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::designer::Made;
use super::VoiceDef;

const APP: &str = "/Applications/VoiceStudio.app";
const CLI: &str = "Contents/Resources/cli/voicestudio";
const DEFAULT_URL: &str = "http://127.0.0.1:3900";
/// Le temps de démarrer l'app et son serveur.
const START_SECS: u64 = 120;
/// Une phrase prend de 2 à 30 secondes (plus la première fois : le modèle se charge).
const SPEAK_SECS: u64 = 300;
/// Même graine pour toutes les phrases : la voix reste la même d'une scène à l'autre.
const SEED: &str = "7";

pub fn installed() -> bool {
    PathBuf::from(APP).is_dir()
}

fn url() -> String {
    if let Ok(u) = std::env::var("VOICESTUDIO_URL") {
        return u.trim_end_matches('/').to_string();
    }
    let file = std::env::var_os("HOME").map(PathBuf::from).map(|h| h.join("Library/Application Support/VoiceStudio/backend.json"));
    file.and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v["url"].as_str().map(|u| u.trim_end_matches('/').to_string()))
        .filter(|u| u.starts_with("http://127.0.0.1") || u.starts_with("http://localhost"))
        .unwrap_or_else(|| DEFAULT_URL.into())
}

fn http(secs: u64) -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(secs)).build()?)
}

async fn get(path: &str, secs: u64) -> Result<Value> {
    let res = http(secs)?.get(format!("{}{path}", url())).send().await?;
    if !res.status().is_success() {
        bail!("VoiceStudio {path} : {}", res.status());
    }
    Ok(res.json().await?)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub installed: bool,
    pub running: bool,
    pub engine: Option<String>,
    pub device: Option<String>,
    pub version: Option<String>,
}

pub async fn status() -> Status {
    let health = get("/health", 3).await.ok().filter(|h| h["status"] == "ok");
    let field = |k: &str| health.as_ref().and_then(|h| h[k].as_str()).map(String::from);
    Status { installed: installed(), running: health.is_some(), engine: field("engine"), device: field("device"), version: field("version") }
}

/// VoiceStudio prêt à parler : ouvert en arrière-plan s'il ne l'est pas.
pub async fn ensure() -> Result<()> {
    if status().await.running {
        return Ok(());
    }
    if !installed() {
        bail!("VoiceStudio n'est pas installé dans Applications");
    }
    tokio::process::Command::new("open").args(["-g", "-a", APP]).status().await.context("Ouverture de VoiceStudio")?;
    let until = tokio::time::Instant::now() + Duration::from_secs(START_SECS);
    while tokio::time::Instant::now() < until {
        tokio::time::sleep(Duration::from_secs(2)).await;
        if status().await.running {
            return Ok(());
        }
    }
    bail!("VoiceStudio ne répond pas, 2 minutes après son ouverture")
}

/// Fait dire `text` ; renvoie le fichier WAV.
pub async fn speak(voice: &VoiceDef, lang: &str, text: &str) -> Result<Vec<u8>> {
    let mut form = Form::new().text("text", text.to_string()).text("language", lang.to_string()).text("seed", SEED);
    if let Some(p) = &voice.profile {
        form = form.text("profile_id", p.clone());
    }
    if let Some(p) = &voice.preset {
        form = form.text("preset_voice", p.clone());
    }
    if let Some(e) = &voice.engine {
        form = form.text("engine", e.clone());
    }
    if let Some(s) = voice.speed {
        form = form.text("speed", s.to_string());
    }
    generate(form).await
}

/// Fait dire `text` par une voix seulement décrite (l'essai d'une voix à créer, designer.rs).
pub async fn speak_described(engine: &str, description: &str, lang: &str, text: &str, seed: u64) -> Result<Vec<u8>> {
    let form = Form::new()
        .text("text", text.to_string())
        .text("language", lang.to_string())
        .text("engine", engine.to_string())
        .text("instruct", description.to_string())
        .text("seed", seed.to_string());
    generate(form).await
}

async fn generate(form: Form) -> Result<Vec<u8>> {
    let res = http(SPEAK_SECS)?.post(format!("{}/generate", url())).multipart(form).send().await.context("VoiceStudio injoignable")?;
    let status = res.status();
    let bytes = res.bytes().await?;
    if !status.is_success() {
        let said = serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|v| v["detail"].as_str().map(String::from).or_else(|| Some(v["detail"].to_string())))
            .unwrap_or_else(|| String::from_utf8_lossy(&bytes).chars().take(300).collect());
        bail!("VoiceStudio n'a pas pu dire la phrase ({status}) : {said}");
    }
    if !bytes.starts_with(b"RIFF") {
        bail!("VoiceStudio a renvoyé autre chose qu'un fichier audio");
    }
    Ok(bytes.to_vec())
}

/// Une voix qu'on peut choisir pour un projet.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    pub voice: VoiceDef,
    /// « profile » : enregistrée dans VoiceStudio (copiée, créée d'après une description, la démo) ;
    /// « preset » : fournie par un moteur.
    pub kind: String,
    pub language: Option<String>,
    pub description: Option<String>,
    pub demo: bool,
    /// Moteur réellement utilisé, et son modèle.
    pub engine: String,
    pub model: Option<String>,
    /// Le modèle est déjà sur le Mac (sinon VoiceStudio le télécharge au premier essai).
    pub installed: Option<bool>,
    pub licence: Option<String>,
    /// Usage commercial permis par la licence du modèle (None : à vérifier).
    pub commercial: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub status: Status,
    pub voices: Vec<Choice>,
    /// Le moteur qui sait créer une voix d'après une description, s'il y en a un.
    pub designer: Option<Designer>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Designer {
    pub engine: String,
    pub label: String,
    /// Description libre, puis copie de l'essai gardé (VoxCPM2) ; sinon les mots d'OmniVoice.
    pub freeform: bool,
    pub model: Option<String>,
    pub licence: Option<String>,
    pub commercial: Option<bool>,
}

/// Le moteur qui crée les voix : d'abord un moteur à description libre qui sait aussi copier une
/// voix et dont le modèle est sur le Mac (VoxCPM2) ; sinon le moteur actif s'il crée des voix avec
/// ses mots à lui (OmniVoice).
fn pick_designer(backends: &[Value], active: &str, has_model: impl Fn(&str) -> bool) -> Option<(String, bool)> {
    let yes = |b: &Value, k: &str| b[k].as_bool() == Some(true);
    let freeform = |b: &Value| b["instruct_vocabulary"] == "freeform";
    let free = backends.iter().find(|b| {
        yes(b, "available") && yes(b, "supports_voice_design") && yes(b, "supports_cloning") && freeform(b) && b["id"].as_str().is_some_and(&has_model)
    });
    if let Some(id) = free.and_then(|b| b["id"].as_str()) {
        return Some((id.into(), true));
    }
    let act = backends.iter().find(|b| b["id"] == active)?;
    (yes(act, "supports_voice_design") && !freeform(act)).then(|| (active.to_string(), false))
}

fn engine_label(id: &str, display: Option<&str>) -> String {
    match id {
        "voxcpm2" => "VoxCPM2".into(),
        "omnivoice" => "OmniVoice".into(),
        _ => display.and_then(|d| d.split(" (").next()).unwrap_or(id).to_string(),
    }
}

/// Langue d'une voix Kokoro, d'après la première lettre de son nom (ff_siwis : française).
fn kokoro_language(name: &str) -> Option<&'static str> {
    Some(match name.chars().next()? {
        'a' | 'b' => "en",
        'f' => "fr",
        'e' => "es",
        'i' => "it",
        'p' => "pt",
        'j' => "ja",
        'z' => "zh",
        'h' => "hi",
        _ => return None,
    })
}

/// Ce que dit une licence de l'usage commercial.
pub fn commercial(licence: &str) -> Option<bool> {
    let l = licence.to_ascii_lowercase();
    if l.contains("-nc") || l.contains(" nc") || l.contains("non-commercial") || l.contains("noncommercial") || l.contains("research only") {
        return Some(false);
    }
    if ["apache", "mit", "bsd", "cc-by-4", "cc-by 4", "cc0", "mpl"].iter().any(|k| l.contains(k)) {
        return Some(true);
    }
    None
}

/// Les voix de VoiceStudio utilisables dans la langue `lang` (code : fr, en…) ; `made` : les voix
/// créées par l'app, avec leur moteur.
pub async fn catalog(lang: &str, made: &BTreeMap<String, Made>) -> Result<Catalog> {
    let status = status().await;
    if !status.running {
        return Ok(Catalog { status, voices: vec![], designer: None });
    }
    let engines = get("/engines/tts", 10).await?;
    let profiles = get("/profiles", 10).await?;
    let models = get("/models", 10).await.unwrap_or(Value::Null);
    let active = engines["active"].as_str().unwrap_or("omnivoice").to_string();
    let backends: Vec<Value> = engines["backends"].as_array().cloned().unwrap_or_default();
    let backend = |id: &str| backends.iter().find(|b| b["id"] == id).cloned().unwrap_or(Value::Null);
    let model_list: Vec<Value> = models.as_array().or_else(|| models["models"].as_array()).cloned().unwrap_or_default();
    let installed_model = |engine: &str| -> Option<String> {
        model_list.iter().find(|m| m["installed"].as_bool() == Some(true) && m["engines"].as_array().is_some_and(|e| e.iter().any(|x| x == engine))).and_then(|m| m["repo_id"].as_str()).map(String::from)
    };
    // Le modèle d'un moteur : celui qu'il a chargé, sinon celui qui est sur le Mac, sinon le premier qu'il propose.
    let model_of = |id: &str| -> Option<String> {
        if id == active {
            if let Some(m) = engines["active_model"].as_str() {
                return Some(m.to_string());
            }
        }
        installed_model(id).or_else(|| backend(id)["curated_models"][0]["repo_id"].as_str().map(String::from))
    };
    let installed_models: BTreeMap<String, bool> =
        model_list.iter().filter_map(|m| Some((m["repo_id"].as_str()?.to_string(), m["installed"].as_bool()?))).collect();
    let mut designer = pick_designer(&backends, &active, |e| installed_model(e).is_some()).map(|(engine, freeform)| Designer {
        label: engine_label(&engine, backend(&engine)["display_name"].as_str()),
        model: model_of(&engine),
        engine,
        freeform,
        licence: None,
        commercial: None,
    });

    let mut voices = Vec::new();
    for p in profiles.as_array().into_iter().flatten() {
        let Some(id) = p["id"].as_str() else { continue };
        // Une voix créée par l'app garde son moteur ; les autres prennent le moteur actif.
        let mine = made.get(id);
        let engine = mine.map(|m| m.engine.clone()).or_else(|| p["engine"].as_str().filter(|e| !e.is_empty()).map(String::from)).unwrap_or_else(|| active.clone());
        let text = |k: &str| p[k].as_str().filter(|d| !d.is_empty()).map(String::from);
        voices.push(Choice {
            voice: VoiceDef { profile: Some(id.into()), engine: mine.map(|m| m.engine.clone()), name: p["name"].as_str().unwrap_or(id).into(), ..Default::default() },
            kind: "profile".into(),
            language: p["language"].as_str().map(String::from),
            description: mine.map(|m| m.description.clone()).filter(|d| !d.is_empty()).or_else(|| text("description")).or_else(|| text("instruct")),
            demo: p["is_demo"].as_i64() == Some(1) || p["is_demo"].as_bool() == Some(true),
            model: model_of(&engine),
            engine,
            installed: None,
            licence: None,
            commercial: None,
        });
    }
    for b in backends.iter().filter(|b| b["available"].as_bool() == Some(true)) {
        let Some(engine) = b["id"].as_str() else { continue };
        for name in b["preset_voices"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            let language = match engine {
                "mlx-audio" => kokoro_language(name),
                "kittentts" => Some("en"),
                _ => None,
            };
            if language.is_some_and(|l| !lang.starts_with(l)) {
                continue;
            }
            voices.push(Choice {
                voice: VoiceDef { preset: Some(name.into()), engine: Some(engine.into()), name: name.into(), ..Default::default() },
                kind: "preset".into(),
                language: language.map(String::from),
                description: None,
                demo: false,
                model: model_of(engine),
                engine: engine.into(),
                installed: None,
                licence: None,
                commercial: None,
            });
        }
    }
    // Une licence par modèle.
    let mut licences: BTreeMap<String, Option<String>> = BTreeMap::new();
    for repo in voices.iter().filter_map(|v| v.model.clone()).chain(designer.iter().filter_map(|d| d.model.clone())) {
        if licences.contains_key(&repo) {
            continue;
        }
        let found = get(&format!("/models/licenses/details/{}", repo.replace('/', "%2F")), 10).await.ok().and_then(|d| d["info"]["license"].as_str().map(String::from));
        licences.insert(repo, found);
    }
    for v in &mut voices {
        if let Some(repo) = &v.model {
            v.installed = installed_models.get(repo).copied();
            v.licence = licences.get(repo).cloned().flatten();
            v.commercial = v.licence.as_deref().and_then(commercial);
        }
    }
    if let Some(d) = designer.as_mut() {
        d.licence = d.model.as_ref().and_then(|m| licences.get(m).cloned().flatten());
        d.commercial = d.licence.as_deref().and_then(commercial);
    }
    Ok(Catalog { status, voices, designer })
}

/// Nom anglais d'une langue, comme VoiceStudio l'attend pour une voix enregistrée.
fn language_label(lang: &str) -> &'static str {
    match lang.split('-').next().unwrap_or("") {
        "fr" => "French",
        "en" => "English",
        "es" => "Spanish",
        "de" => "German",
        "it" => "Italian",
        "pt" => "Portuguese",
        "ja" => "Japanese",
        "zh" => "Chinese",
        _ => "Auto",
    }
}

/// Les mots que la création de voix comprend, par catégorie (vocabulaire d'OmniVoice).
pub const DESIGN_WORDS: &[(&str, &[&str])] = &[
    ("gender", &["male", "female"]),
    ("age", &["child", "teenager", "young adult", "middle-aged", "elderly"]),
    ("pitch", &["very low pitch", "low pitch", "moderate pitch", "high pitch", "very high pitch"]),
    ("style", &["whisper"]),
];

/// Crée dans VoiceStudio une voix d'après une description faite des mots de `DESIGN_WORDS`.
pub async fn design(name: &str, lang: &str, words: &[String]) -> Result<VoiceDef> {
    let allowed: Vec<&str> = DESIGN_WORDS.iter().flat_map(|(_, w)| w.iter().copied()).collect();
    if let Some(bad) = words.iter().find(|w| !allowed.contains(&w.as_str())) {
        bail!("Mot inconnu pour décrire une voix : {bad}");
    }
    if words.is_empty() {
        bail!("Décris au moins le genre ou l'âge de la voix");
    }
    if name.trim().is_empty() {
        bail!("Donne un nom à la voix");
    }
    let id = create_voice(&["design", "--name", name.trim(), "--language", language_label(lang), "--description", &words.join(", ")]).await?;
    Ok(VoiceDef { profile: Some(id), name: name.trim().into(), ..Default::default() })
}

/// Enregistre dans VoiceStudio une voix copiée de `audio` (qui dit `text`), dite ensuite par
/// `engine` ; renvoie son identifiant.
pub async fn copy_voice(name: &str, lang: &str, engine: &str, audio: &Path, text: &str) -> Result<String> {
    let audio = audio.to_string_lossy();
    create_voice(&["clone", "--name", name, "--language", language_label(lang), "--engine", engine, "--audio", &audio, "--ref-text", text]).await
}

/// `voicestudio voices <args…>` ; renvoie l'identifiant de la voix créée.
async fn create_voice(args: &[&str]) -> Result<String> {
    ensure().await?;
    let url = url();
    let out = tokio::process::Command::new(PathBuf::from(APP).join(CLI))
        .arg("voices")
        .args(args.first())
        .args(["--json", "--url", &url])
        .args(args.iter().skip(1))
        .kill_on_drop(true)
        .output()
        .await
        .context("Lancement de la commande voicestudio")?;
    let text = String::from_utf8_lossy(&out.stdout);
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        bail!("VoiceStudio n'a pas créé la voix : {}", err.trim().lines().last().unwrap_or("erreur inconnue"));
    }
    let v: Value = serde_json::from_str(text.trim()).map_err(|_| anyhow!("Réponse inattendue de VoiceStudio : {}", text.chars().take(200).collect::<String>()))?;
    let id = [&v["id"], &v["profile"]["id"], &v["profile_id"], &v["voice"]["id"]].into_iter().find_map(|x| x.as_str().map(String::from));
    id.ok_or_else(|| anyhow!("VoiceStudio n'a pas donné l'identifiant de la voix créée"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn licences_say_whether_selling_is_allowed() {
        assert_eq!(commercial("CC-BY-NC (version unspecified); Higgs Audio 2; Meta Llama 3"), Some(false));
        assert_eq!(commercial("apache-2.0"), Some(true));
        assert_eq!(commercial("Custom licence"), None);
    }

    #[test]
    fn a_free_designer_wins_only_with_its_model_on_the_mac() {
        let backends = vec![
            serde_json::json!({ "id": "omnivoice", "available": true, "supports_voice_design": true, "supports_cloning": true, "instruct_vocabulary": { "tags": [] } }),
            serde_json::json!({ "id": "mlx-audio", "available": true, "supports_voice_design": null, "instruct_vocabulary": "freeform" }),
            serde_json::json!({ "id": "voxcpm2", "available": true, "supports_voice_design": true, "supports_cloning": true, "instruct_vocabulary": "freeform" }),
        ];
        assert_eq!(pick_designer(&backends, "omnivoice", |e| e == "voxcpm2"), Some(("voxcpm2".into(), true)));
        assert_eq!(pick_designer(&backends, "omnivoice", |_| false), Some(("omnivoice".into(), false)));
        // VoxCPM2 actif mais sans son modèle : pas de création de voix.
        assert_eq!(pick_designer(&backends, "voxcpm2", |_| false), None);
        assert_eq!(engine_label("voxcpm2", None), "VoxCPM2");
        assert_eq!(engine_label("x", Some("Truc (fast)")), "Truc");
    }

    #[test]
    fn kokoro_names_carry_their_language() {
        assert_eq!(kokoro_language("ff_siwis"), Some("fr"));
        assert_eq!(kokoro_language("af_heart"), Some("en"));
        assert_eq!(language_label("pt-BR"), "Portuguese");
    }
}
