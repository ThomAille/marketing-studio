//! Les modèles d'IA qui tournent sur ce Mac : la voix off (VoxCPM2), la musique (ACE-Step 1.5) et les
//! clips animés (LTX-2.3). Chacun s'installe à la demande, depuis Réglages › Modèles IA, dans
//! ~/Library/Application Support/Marketing Studio/models/<id>/ : son code et son environnement Python
//! (uv), puis ses poids. Ils tournent un par un, le temps d'un travail, puis rendent la mémoire.

pub mod music;
pub mod setup;
pub mod video;
pub mod voice;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ModelId {
    Voice,
    Music,
    Video,
}

impl ModelId {
    pub const ALL: [ModelId; 3] = [ModelId::Voice, ModelId::Music, ModelId::Video];

    pub fn key(self) -> &'static str {
        match self {
            ModelId::Voice => "voice",
            ModelId::Music => "music",
            ModelId::Video => "video",
        }
    }

    pub fn spec(self) -> &'static Spec {
        SPECS.iter().find(|s| s.id == self).expect("chaque modèle a sa fiche")
    }
}

/// La fiche d'un modèle, telle que la page des Réglages la montre.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Spec {
    pub id: ModelId,
    pub name: &'static str,
    pub role: &'static str,
    pub about: &'static str,
    pub licence: &'static str,
    /// Ce que la licence demande pour des vidéos qui font la promotion d'un produit.
    pub conditions: &'static str,
    /// Téléchargement et place prise une fois installé, en Go (estimations mesurées sur un Mac M5).
    pub download_gb: f64,
    pub disk_gb: f64,
    /// Mémoire conseillée, en Go.
    pub memory_gb: u32,
    pub speed: &'static str,
    /// Le modèle ne tourne que sur une puce Apple (MLX).
    pub apple_silicon: bool,
    /// Change quand l'installation change (code épinglé, dépendances) : l'app propose de la refaire.
    pub version: &'static str,
}

pub const SPECS: [Spec; 3] = [
    Spec {
        id: ModelId::Voice,
        name: "VoxCPM2",
        role: "Voix off",
        about: "Lit les vidéos. Crée une voix d’après une description, puis la garde d’une vidéo à l’autre ; parle 30 langues, dont le français.",
        licence: "Apache 2.0",
        conditions: "Usage commercial permis.",
        download_gb: 5.0,
        disk_gb: 6.7,
        memory_gb: 8,
        speed: "10 à 25 s par phrase",
        apple_silicon: false,
        version: "voxcpm-2.0.3",
    },
    Spec {
        id: ModelId::Music,
        name: "ACE-Step 1.5",
        role: "Musique",
        about: "Compose les morceaux des vidéos d’après un style décrit : instrumental, de 10 s à 10 min, unique à chaque fois (pas de réclamation de droits sur YouTube).",
        licence: "MIT",
        conditions: "Usage commercial de la musique créée permis.",
        download_gb: 17.2,
        disk_gb: 18.5,
        memory_gb: 16,
        speed: "2 min 30 environ par morceau de 30 s",
        apple_silicon: true,
        version: "ace-step-ca1e85f",
    },
    Spec {
        id: ModelId::Video,
        name: "LTX-2.3",
        role: "Clips animés",
        about: "Anime une image : un personnage qui marche, qui parle sur la voix off. Version 8 bits, faite pour les Mac Apple.",
        licence: "LTX-2 Community License",
        conditions: "Gratuit sous 10 millions de dollars de chiffre d’affaires par an. Les vidéos générées doivent être signalées comme faites par une IA ; pas d’imitation d’une personne réelle.",
        download_gb: 37.9,
        disk_gb: 38.5,
        memory_gb: 32,
        speed: "4 à 7 min par clip de 4 s",
        apple_silicon: true,
        version: "ltx-2-mlx-fb838fb",
    },
];

/// ~/Library/Application Support/Marketing Studio/models (MARKETING_MODELS l'emporte), pour l'app
/// de développement comme pour l'app autonome : les modèles ne se téléchargent qu'une fois par Mac.
pub fn home() -> PathBuf {
    if let Some(dir) = std::env::var_os("MARKETING_MODELS").filter(|d| !d.is_empty()) {
        return PathBuf::from(dir);
    }
    super::install::home_dir().join("models")
}

pub fn dir(id: ModelId) -> PathBuf {
    home().join(id.key())
}

const MARKER: &str = ".installed";

/// Le modèle est installé, dans sa version actuelle.
pub fn installed(id: ModelId) -> bool {
    fs::read_to_string(dir(id).join(MARKER)).is_ok_and(|v| v.trim() == id.spec().version)
}

/// Installé, mais par une version précédente de l'app : à refaire.
pub fn outdated(id: ModelId) -> bool {
    !installed(id) && dir(id).join(MARKER).is_file()
}

/// Le cache des modèles de Hugging Face (partagé avec les autres apps du Mac : rien n'est retéléchargé).
pub fn hf_cache() -> PathBuf {
    if let Some(home) = std::env::var_os("HF_HOME").filter(|d| !d.is_empty()) {
        return PathBuf::from(home).join("hub");
    }
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"));
    home.join(".cache/huggingface/hub")
}

pub fn hf_repo_dir(repo: &str) -> PathBuf {
    hf_cache().join(format!("models--{}", repo.replace('/', "--")))
}

/// Les dépôts Hugging Face rangés dans le cache commun, par modèle (retirés avec lui).
pub fn hf_repos(id: ModelId) -> &'static [&'static str] {
    match id {
        ModelId::Voice => &[voice::REPO],
        ModelId::Music => &[],
        ModelId::Video => &[setup::GEMMA],
    }
}

/// Place prise sur le disque : les fichiers, sans suivre les liens (le cache de Hugging Face en est plein).
pub fn dir_size(path: &Path) -> u64 {
    let Ok(meta) = fs::symlink_metadata(path) else { return 0 };
    if meta.is_file() {
        return meta.len();
    }
    if !meta.is_dir() {
        return 0;
    }
    fs::read_dir(path).into_iter().flatten().flatten().map(|e| dir_size(&e.path())).sum()
}

/// Ce qu'un modèle occupe : son dossier et ses dépôts du cache commun.
fn footprint(id: ModelId) -> u64 {
    dir_size(&dir(id)) + hf_repos(id).iter().map(|r| dir_size(&hf_repo_dir(r))).sum::<u64>()
}

/// Tailles déjà mesurées (parcourir un environnement Python prend une seconde) ; oubliées après une
/// installation ou une suppression.
static SIZES: Mutex<Option<HashMap<ModelId, u64>>> = Mutex::new(None);

pub fn size_of(id: ModelId) -> u64 {
    let mut cache = SIZES.lock().unwrap_or_else(|e| e.into_inner());
    *cache.get_or_insert_with(HashMap::new).entry(id).or_insert_with(|| footprint(id))
}

pub fn forget_size(id: ModelId) {
    if let Some(map) = SIZES.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        map.remove(&id);
    }
}

/// Un seul modèle tourne à la fois : deux ensemble ne tiendraient pas en mémoire.
pub static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Le tour d'un modèle, gardé tant qu'il travaille.
pub struct Turn {
    _here: tokio::sync::MutexGuard<'static, ()>,
    _mac: fs::File,
}

/// Attend que plus aucun modèle ne travaille sur ce Mac : ni dans ce processus (RUNNING), ni dans un
/// autre (l'app, son passage quotidien, les commandes `studio` de l'assistant), grâce à un fichier
/// verrouillé dans le dossier des modèles.
pub async fn turn() -> anyhow::Result<Turn> {
    let here = RUNNING.lock().await;
    fs::create_dir_all(home())?;
    let mac = fs::OpenOptions::new().create(true).truncate(false).write(true).open(home().join(".running.lock"))?;
    loop {
        match mac.try_lock() {
            Ok(()) => return Ok(Turn { _here: here, _mac: mac }),
            Err(fs::TryLockError::WouldBlock) => tokio::time::sleep(std::time::Duration::from_secs(2)).await,
            Err(fs::TryLockError::Error(e)) => return Err(e.into()),
        }
    }
}

/// L'état d'un modèle pour la page des Réglages.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    #[serde(flatten)]
    pub spec: &'static Spec,
    pub installed: bool,
    pub outdated: bool,
    /// Place prise sur le disque (0 : rien).
    pub size_bytes: u64,
    pub job: Option<setup::JobView>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub home: String,
    pub free_bytes: Option<u64>,
    pub memory_gb: Option<u64>,
    pub chip: Option<String>,
    pub apple_silicon: bool,
    pub models: Vec<ModelStatus>,
}

pub fn overview() -> Overview {
    let models = ModelId::ALL
        .iter()
        .map(|&id| {
            let job = setup::job(id);
            // Pendant l'installation, la taille change sans cesse : la barre de progression suffit.
            let busy = job.as_ref().is_some_and(|j| j.running);
            ModelStatus { spec: id.spec(), installed: installed(id), outdated: outdated(id), size_bytes: if busy { 0 } else { size_of(id) }, job }
        })
        .collect();
    Overview {
        home: home().to_string_lossy().into_owned(),
        free_bytes: free_bytes(&home()),
        memory_gb: sysctl("hw.memsize").and_then(|m| m.parse::<u64>().ok()).map(|b| b / (1 << 30)),
        chip: sysctl("machdep.cpu.brand_string"),
        apple_silicon: cfg!(target_arch = "aarch64"),
        models,
    }
}

fn sysctl(key: &str) -> Option<String> {
    let out = std::process::Command::new("/usr/sbin/sysctl").args(["-n", key]).output().ok()?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !text.is_empty()).then_some(text)
}

/// Place libre sur le disque qui accueille les modèles (`df` sur le premier dossier qui existe).
pub fn free_bytes(path: &Path) -> Option<u64> {
    let existing = path.ancestors().find(|p| p.exists())?;
    let out = std::process::Command::new("/bin/df").arg("-k").arg(existing).output().ok()?;
    parse_df(&String::from_utf8_lossy(&out.stdout))
}

fn parse_df(text: &str) -> Option<u64> {
    let line = text.lines().nth(1)?;
    line.split_whitespace().nth(3)?.parse::<u64>().ok().map(|k| k * 1024)
}

/// Message d'un modèle absent, pour les pages qui s'en servent.
pub fn missing(id: ModelId) -> String {
    let s = id.spec();
    format!("Le modèle « {} » ({}) n’est pas installé : installe-le dans Réglages › Installation.", s.role, s.name)
}

#[cfg(test)]
mod live_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_model_has_its_card() {
        for id in ModelId::ALL {
            let s = id.spec();
            assert_eq!(s.id, id);
            assert!(s.disk_gb >= s.download_gb && !s.version.is_empty());
        }
        assert_eq!(hf_repo_dir("openbmb/VoxCPM2").file_name().unwrap(), "models--openbmb--VoxCPM2");
    }

    #[test]
    fn reads_the_free_space_from_df() {
        let df = "Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/disk3s5 971350180 789000000 183000000 82% 1 2 0% /System/Volumes/Data\n";
        assert_eq!(parse_df(df), Some(183_000_000 * 1024));
        assert_eq!(parse_df("rien"), None);
    }

    #[test]
    fn sizes_skip_links() {
        let root = std::env::temp_dir().join(format!("models-size-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("blobs")).unwrap();
        fs::write(root.join("blobs/a"), vec![0u8; 1000]).unwrap();
        std::os::unix::fs::symlink(root.join("blobs/a"), root.join("lien")).unwrap();
        assert_eq!(dir_size(&root), 1000);
        let _ = fs::remove_dir_all(&root);
    }
}
