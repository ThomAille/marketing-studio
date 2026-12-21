//! « Passer en ligne » (Réglages) : copier ses projets dans Iris by Nakiros, la version en ligne. Rien ne s'efface ici.
//!
//! Aucun mot de passe dans l'app : elle demande un code au site (`link`), ouvre sa page /relier où la personne connectée
//! compare le code et autorise, puis reçoit une clé qui ne sert qu'à importer, pendant 24 heures. La clé va dans le .env
//! du dossier de travail, le compte relié dans data/online.json.

pub mod bundle;
pub mod client;
pub mod films;
pub mod job;

use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use super::secrets;
use super::workspace::Workspace;

/// L'adresse de la version en ligne ; `IRIS_ONLINE_URL` (environnement ou .env) en vise une autre, pour essayer en local.
pub const DEFAULT_URL: &str = "https://iris.nakiros.com";
const KEY: &str = "IRIS_ONLINE_KEY";

pub fn base_url(ws: &Workspace) -> String {
    secrets::secret(ws, "IRIS_ONLINE_URL").unwrap_or_else(|| DEFAULT_URL.into()).trim_end_matches('/').to_string()
}

/// Le compte relié, tant que sa clé vaut.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub url: String,
    pub email: String,
    pub name: String,
    /// Millisecondes depuis 1970.
    pub expires_at: i64,
}

fn account_file(ws: &Workspace) -> std::path::PathBuf {
    ws.data().join("online.json")
}

/// Le compte relié et sa clé ; rien si la clé a expiré ou vise une autre adresse.
pub fn linked(ws: &Workspace) -> Option<(Account, String)> {
    let account: Account = serde_json::from_str(&fs::read_to_string(account_file(ws)).ok()?).ok()?;
    let key = secrets::secret(ws, KEY)?;
    (account.url == base_url(ws) && account.expires_at > chrono::Utc::now().timestamp_millis()).then_some((account, key))
}

fn remember(ws: &Workspace, account: &Account, key: &str) -> Result<()> {
    fs::create_dir_all(ws.data())?;
    fs::write(account_file(ws), serde_json::to_string_pretty(account)? + "\n")?;
    secrets::save_secret(ws, KEY, key)
}

/// Oublie le compte et sa clé.
pub fn forget(ws: &Workspace) -> Result<()> {
    let _ = fs::remove_file(account_file(ws));
    secrets::save_secret(ws, KEY, "")
}

// --- le lien en cours ------------------------------------------------------------------------------------

/// Le code à comparer dans le navigateur, et l'adresse de la page qui l'autorise.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Linking {
    pub code: String,
    pub url: String,
    #[serde(skip)]
    device: String,
}

#[derive(Default)]
struct State {
    linking: Option<Linking>,
    /// Change à chaque nouveau lien ou annulation : la boucle d'attente d'avant s'arrête.
    generation: u64,
    /// Ce qui s'est passé depuis : « relié », « refusé », « expiré »… (lu une fois).
    notice: Option<String>,
}

fn state() -> &'static Mutex<State> {
    static STATE: OnceLock<Mutex<State>> = OnceLock::new();
    STATE.get_or_init(Default::default)
}

/// Ce que montre la page « Passer en ligne ».
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub url: String,
    pub account: Option<Account>,
    pub linking: Option<Linking>,
    pub notice: Option<String>,
    pub job: Option<job::Job>,
}

pub fn status(ws: &Workspace) -> Status {
    let (linking, notice) = {
        let mut s = state().lock().unwrap();
        (s.linking.clone(), s.notice.take())
    };
    Status { url: base_url(ws), account: linked(ws).map(|(a, _)| a), linking, notice, job: job::current() }
}

fn app_name() -> String {
    format!("Marketing Studio {}", env!("CARGO_PKG_VERSION"))
}

/// Demande un code au site et attend, en fond, que la personne l'autorise dans son navigateur.
pub async fn start_link(ws: &Workspace) -> Result<Linking> {
    let base = base_url(ws);
    let started = client::start(&base, &app_name()).await?;
    let linking = Linking { code: started.code, url: started.url, device: started.device };
    let generation = {
        let mut s = state().lock().unwrap();
        s.generation += 1;
        s.linking = Some(linking.clone());
        s.notice = None;
        s.generation
    };
    let ws = ws.clone();
    let device = linking.device.clone();
    let every = Duration::from_secs(started.every.clamp(2, 10));
    let until = std::time::Instant::now() + Duration::from_secs(started.expires_in.max(60));
    tauri::async_runtime::spawn(async move {
        let notice = wait(&ws, &base, &device, every, until, generation).await;
        let mut s = state().lock().unwrap();
        if s.generation == generation {
            s.linking = None;
            s.notice = notice;
        }
    });
    Ok(linking)
}

/// La réponse du navigateur ; None si un autre lien a pris la place de celui-ci.
async fn wait(ws: &Workspace, base: &str, device: &str, every: Duration, until: std::time::Instant, generation: u64) -> Option<String> {
    loop {
        tokio::time::sleep(every).await;
        if state().lock().unwrap().generation != generation {
            return None;
        }
        if std::time::Instant::now() > until {
            return Some("Le code a expiré avant d’être autorisé : relance « Relier mon compte ».".into());
        }
        // Une coupure du réseau n'arrête rien : on redemande au tour suivant.
        let Ok(p) = client::poll(base, device).await else { continue };
        match p.status.as_str() {
            "waiting" => continue,
            "approved" => {
                let (Some(key), Some(expires_at)) = (p.key, p.expires_at) else {
                    return Some("Le site n’a pas donné de clé : relance « Relier mon compte ».".into());
                };
                let account = Account { url: base.to_string(), email: p.email.unwrap_or_default(), name: p.name.unwrap_or_default(), expires_at };
                return Some(match remember(ws, &account, &key) {
                    Ok(()) => format!("Relié au compte {}.", account.email),
                    Err(e) => format!("La clé n’a pas pu être gardée sur ce Mac : {e:#}"),
                });
            }
            "refused" => return Some("Refusé dans le navigateur : rien n’est relié.".into()),
            _ => return Some("Le code a expiré avant d’être autorisé : relance « Relier mon compte ».".into()),
        }
    }
}

/// Arrête l'attente d'un lien.
pub fn cancel_link() {
    let mut s = state().lock().unwrap();
    s.generation += 1;
    s.linking = None;
}

/// « Délier » : la clé ne vaut plus, ni en ligne ni ici.
pub async fn unlink(ws: &Workspace) -> Result<()> {
    if job::running() {
        anyhow::bail!("Une copie est en cours : attends qu’elle finisse.");
    }
    if let Some((account, key)) = linked(ws) {
        // Hors ligne, la clé expire seule dans les 24 heures.
        let _ = client::revoke(&account.url, &key).await;
    }
    forget(ws)
}
