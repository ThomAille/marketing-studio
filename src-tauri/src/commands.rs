use serde::Serialize;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};

use crate::engine::chat::{self, rights, ChatAnswer, ChatEvent, ChatStore, LiveStatus, Mode};
use crate::engine::connections::{self, Connected, Connection};
use crate::engine::journal::Logger;
use crate::engine::uploadpost::Profile;
use crate::engine::uploadpost::{Account, Client};
use crate::engine::workspace::Workspace;
use crate::engine::{config, drafts, editor, instagram, linkedin, media, pipeline, projects, review, schedule, skills, strategy, textposts, tiktok, views, xpost, youtube};

pub struct AppState {
    pub ws: Workspace,
    pub chat: Arc<chat::Live>,
}

impl AppState {
    pub fn new(ws: Workspace) -> Self {
        Self { ws, chat: Arc::new(chat::Live::default()) }
    }
}

#[tauri::command]
pub fn chat_history(state: State<'_, AppState>, context: String) -> ChatStore {
    chat::with_defaults(&state.ws, chat::load_store(&state.ws, &context))
}

/// Réglages › Claude : ce qu'il peut faire, son modèle et sa réflexion, par défaut.
#[tauri::command]
pub fn claude_defaults(state: State<'_, AppState>) -> CmdResult<chat::Defaults> {
    chat::defaults(&state.ws).map_err(err)
}

#[tauri::command]
pub fn claude_defaults_save(state: State<'_, AppState>, defaults: chat::Defaults) -> CmdResult<()> {
    chat::save_defaults(&state.ws, &defaults).map_err(err)
}

/// Envoie un message à l'assistant ; la réponse, les demandes et les questions arrivent par
/// événements "chat-event".
#[tauri::command]
pub fn chat_send(
    app: AppHandle,
    state: State<'_, AppState>,
    text: String,
    context: String,
    skill: Option<String>,
    files: Option<Vec<String>>,
) -> CmdResult<()> {
    let text = text.trim().to_string();
    let files = files.unwrap_or_default();
    if text.is_empty() && files.is_empty() {
        return Err("Message vide".into());
    }
    if !state.chat.try_start() {
        return Err("L'assistant répond déjà".into());
    }
    let ws = state.ws.clone();
    let live = state.chat.clone();
    tauri::async_runtime::spawn(async move {
        let handle = app.clone();
        let emit = move |event: ChatEvent| {
            let _ = handle.emit("chat-event", event);
        };
        if let Err(e) = chat::send(&ws, &live, &context, skill.as_deref(), &text, &files, true, emit).await {
            let _ = app.emit("chat-event", ChatEvent::Error { message: format!("{e:#}") });
        }
    });
    Ok(())
}

/// Joint des fichiers au prochain message : copiés tout de suite (data/chat/files) pour les montrer.
#[tauri::command]
pub fn chat_attach(state: State<'_, AppState>, context: String, paths: Vec<String>) -> CmdResult<Vec<String>> {
    chat::check_context(&state.ws, &context).map_err(err)?;
    chat::files::attach(&state.ws, &context, &paths).map_err(err)
}

#[tauri::command]
pub fn chat_stop(state: State<'_, AppState>) {
    state.chat.cancel.notify_waiters();
}

/// Réponse de l'utilisateur à une demande d'autorisation ou à une question de Claude.
#[tauri::command]
pub fn chat_answer(state: State<'_, AppState>, answer: ChatAnswer) -> CmdResult<()> {
    state.chat.answer(answer).map_err(err)
}

/// Le tour en cours et ses demandes ouvertes (pour les remontrer après un rechargement).
#[tauri::command]
pub fn chat_status(state: State<'_, AppState>) -> LiveStatus {
    state.chat.status()
}

#[tauri::command]
pub fn chat_reset(state: State<'_, AppState>, context: String) -> CmdResult<()> {
    if state.chat.is_busy() {
        return Err("Attends la fin de la réponse".into());
    }
    chat::check_context(&state.ws, &context).map_err(err)?;
    chat::reset(&state.ws, &context).map_err(err)
}

#[tauri::command]
pub fn chat_set_mode(state: State<'_, AppState>, context: String, mode: Mode) -> CmdResult<()> {
    chat::set_mode(&state.ws, &context, mode).map_err(err)
}

#[tauri::command]
pub fn chat_set_choice(state: State<'_, AppState>, context: String, model: Option<String>, effort: Option<String>) -> CmdResult<()> {
    chat::set_choice(&state.ws, &context, model, effort).map_err(err)
}

/// Les accords « Toujours » donnés aux commandes de l'assistant.
#[tauri::command]
pub fn chat_agreements(state: State<'_, AppState>) -> Vec<rights::Agreement> {
    rights::agreements(&state.ws)
}

#[tauri::command]
pub fn chat_agreement_remove(state: State<'_, AppState>, pattern: String) -> CmdResult<()> {
    rights::remove_agreement(&state.ws, &pattern).map_err(err)
}

#[tauri::command]
pub fn skills(state: State<'_, AppState>) -> Vec<skills::SkillInfo> {
    skills::installed(&state.ws)
}

pub(crate) type CmdResult<T> = Result<T, String>;

pub(crate) fn err(e: anyhow::Error) -> String {
    format!("{e:#}")
}

pub(crate) fn logger(app: &AppHandle, ws: &Workspace) -> Logger {
    let handle = app.clone();
    Logger::new(ws).with_sink(move |line| {
        let _ = handle.emit("run-log", line.to_string());
    })
}

#[tauri::command]
pub fn overview(state: State<'_, AppState>, week_start: Option<String>) -> CmdResult<views::Overview> {
    views::overview(&state.ws, week_start.as_deref()).map_err(err)
}

#[tauri::command]
pub fn health(state: State<'_, AppState>) -> CmdResult<views::Health> {
    views::health(&state.ws).map_err(err)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAccounts {
    /// Ce qui publie sur ce profil : « Qui a tué le Roi ? », « Odyssea · coulisses »…
    pub game_name: String,
    pub profile: String,
    pub accounts: Vec<Account>,
    pub error: Option<String>,
}

#[tauri::command]
pub async fn accounts(state: State<'_, AppState>) -> CmdResult<Vec<ProfileAccounts>> {
    let ws = &state.ws;
    let Some(key) = config::api_key(ws) else {
        return Ok(Vec::new());
    };
    let client = Client::new(key).map_err(err)?;
    let ctx = pipeline::load_ctx(ws).map_err(err)?;
    // Profil → ce qui y publie, dans l'ordre d'apparition.
    let mut users: Vec<(String, Vec<String>)> = Vec::new();
    let mut add = |profile: Option<String>, label: String| {
        let Some(profile) = profile else { return };
        match users.iter_mut().find(|(p, _)| *p == profile) {
            Some((_, labels)) => labels.push(label),
            None => users.push((profile, vec![label])),
        }
    };
    for (game, _) in ctx.games.iter().filter(|(g, _)| g.active) {
        add(game.upload_post_profile.clone().or_else(|| ctx.studio.studio_profile.clone()), game.name.clone());
    }
    if !ctx.studio.studio_pillars.is_empty() {
        add(ctx.studio.studio_profile.clone(), "coulisses".into());
    }
    let mut out = Vec::new();
    for (profile, labels) in users {
        let (accounts, error) = match client.accounts(&profile).await {
            Ok(a) => (a, None),
            Err(e) => (Vec::new(), Some(format!("{e:#}"))),
        };
        out.push(ProfileAccounts { game_name: labels.join(" · "), profile, accounts, error });
    }
    Ok(out)
}

#[tauri::command]
pub async fn skip_post(state: State<'_, AppState>, game_id: String, post_id: String) -> CmdResult<()> {
    pipeline::skip(&state.ws, &game_id, &post_id).await.map_err(err)
}

#[tauri::command]
pub fn unskip_post(state: State<'_, AppState>, game_id: String, post_id: String) -> CmdResult<()> {
    pipeline::unskip(&state.ws, &game_id, &post_id).map_err(err)
}

#[tauri::command]
pub async fn render_post(app: AppHandle, state: State<'_, AppState>, game_id: String, post_id: String) -> CmdResult<()> {
    let mut log = logger(&app, &state.ws);
    pipeline::render_one(&state.ws, &game_id, &post_id, &mut log).await.map_err(err)
}

/// Lance le passage quotidien en arrière-plan ; l'app reçoit "run-log" puis "run-finished".
#[tauri::command]
pub fn run_daily_now(app: AppHandle, state: State<'_, AppState>) -> CmdResult<()> {
    let ws = state.ws.clone();
    let log = logger(&app, &ws);
    tauri::async_runtime::spawn(async move {
        let summary = pipeline::run_daily(&ws, log).await;
        let _ = app.emit("run-finished", summary);
    });
    Ok(())
}

#[tauri::command]
pub fn save_api_key(state: State<'_, AppState>, key: String) -> CmdResult<()> {
    if key.trim().len() < 10 {
        return Err("Cette clé paraît trop courte".into());
    }
    config::save_api_key(&state.ws, &key).map_err(err)
}

#[tauri::command]
pub fn install_schedule(state: State<'_, AppState>) -> CmdResult<()> {
    let studio = config::load_studio(&state.ws).map_err(err)?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    schedule::install(&state.ws, &exe, &studio.daily_run_time).map_err(err)
}

#[tauri::command]
pub fn uninstall_schedule() -> CmdResult<()> {
    schedule::uninstall().map_err(err)
}

#[tauri::command]
pub fn projects(state: State<'_, AppState>) -> CmdResult<Vec<projects::ProjectView>> {
    projects::projects(&state.ws).map_err(err)
}

/// Claude analyse les nouveaux visuels du projet (ou seulement `files`) ; journal en direct par "run-log",
/// fin par "media-finished".
#[tauri::command]
pub fn scan_media(app: AppHandle, state: State<'_, AppState>, game_id: String, files: Option<Vec<String>>) -> CmdResult<()> {
    let studio = config::load_studio(&state.ws).map_err(err)?;
    crate::media_commands::spawn_scan(app, state.ws.clone(), studio, game_id, files);
    Ok(())
}

/// Claude traduit les posts manquants d'une langue ; fin par "translate-finished".
#[tauri::command]
pub fn translate_locale(app: AppHandle, state: State<'_, AppState>, game_id: String, lang: String) -> CmdResult<()> {
    let ws = state.ws.clone();
    let mut log = logger(&app, &ws);
    tauri::async_runtime::spawn(async move {
        let result = crate::engine::translate::run_one(&ws, &game_id, &lang, &mut log).await;
        let payload = match result {
            Ok(added) => serde_json::json!({ "gameId": game_id, "lang": lang, "added": added }),
            Err(e) => {
                serde_json::json!({ "gameId": game_id, "lang": lang, "error": format!("{e:#}") })
            }
        };
        let _ = app.emit("translate-finished", payload);
    });
    Ok(())
}

#[tauri::command]
pub fn set_media_usable(state: State<'_, AppState>, game_id: String, image_id: String, usable: bool) -> CmdResult<()> {
    media::set_usable(&state.ws, &game_id, &image_id, usable).map_err(err)
}

// ——— Projets ———

#[tauri::command]
pub fn project_form(state: State<'_, AppState>, id: Option<String>) -> CmdResult<editor::ProjectForm> {
    match id {
        Some(id) => editor::load_form(&state.ws, &id).map_err(err),
        None => {
            // Un nouveau projet publie par défaut sur les réseaux du studio.
            let mut form = editor::blank_form();
            if let Ok(studio) = config::load_studio(&state.ws) {
                form.platforms = studio.platforms;
            }
            Ok(form)
        }
    }
}

#[tauri::command]
pub fn project_save(state: State<'_, AppState>, form: editor::ProjectForm) -> CmdResult<String> {
    editor::save(&state.ws, &form).map_err(err)
}

#[tauri::command]
pub fn project_delete(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    editor::delete(&state.ws, &id).map_err(err)
}

#[tauri::command]
pub fn product_save(state: State<'_, AppState>, id: String, markdown: String) -> CmdResult<()> {
    editor::save_product(&state.ws, &id, &markdown).map_err(err)
}

/// Secret d'un projet : webhook Discord, ou mot de passe d'application WordPress d'un site.
#[tauri::command]
pub fn project_secret(state: State<'_, AppState>, id: String, site: Option<String>, value: String) -> CmdResult<()> {
    let name = match &site {
        Some(site) => config::site_secret(&id, site),
        None => {
            let v = value.trim();
            if !v.is_empty() && !v.starts_with("https://discord.com/api/webhooks/") && !v.starts_with("https://discordapp.com/api/webhooks/") {
                return Err("Un webhook Discord commence par https://discord.com/api/webhooks/".into());
            }
            config::discord_secret(&id)
        }
    };
    config::save_secret(&state.ws, &name, &value).map_err(err)
}

// ——— Réglages du studio et comptes ———

#[tauri::command]
pub fn studio_form(state: State<'_, AppState>) -> CmdResult<editor::StudioForm> {
    editor::load_studio_form(&state.ws).map_err(err)
}

#[tauri::command]
pub fn studio_save(state: State<'_, AppState>, form: editor::StudioForm) -> CmdResult<()> {
    editor::save_studio_form(&state.ws, &form).map_err(err)
}

fn client(ws: &Workspace) -> CmdResult<Client> {
    let key = config::api_key(ws).ok_or("Ajoute d'abord ta clé API Upload-Post")?;
    Client::new(key).map_err(err)
}

#[tauri::command]
pub async fn upload_profiles(state: State<'_, AppState>) -> CmdResult<Vec<Profile>> {
    client(&state.ws)?.profiles().await.map_err(err)
}

#[tauri::command]
pub async fn create_profile(state: State<'_, AppState>, username: String, display_name: String) -> CmdResult<()> {
    let username = username.trim().to_string();
    if username.is_empty() || !username.chars().all(|c| c.is_ascii_alphanumeric() || "_@-".contains(c)) {
        return Err("Identifiant : lettres, chiffres, _ @ - seulement".into());
    }
    client(&state.ws)?.create_profile(&username, display_name.trim()).await.map_err(err)
}

/// Lien vers la page Upload-Post où l'on connecte ses réseaux (l'app l'ouvre dans le navigateur).
#[tauri::command]
pub async fn connect_profile(state: State<'_, AppState>, username: String, platforms: Vec<String>) -> CmdResult<String> {
    let platforms: Vec<String> = platforms.into_iter().filter(|p| config::AUTO_PLATFORMS.contains(&p.as_str())).collect();
    client(&state.ws)?.connect_url(&username, &platforms).await.map_err(err)
}

// ——— Brouillons à valider ———

#[tauri::command]
pub fn drafts(state: State<'_, AppState>) -> CmdResult<Vec<drafts::Draft>> {
    drafts::list(&state.ws).map_err(err)
}

#[tauri::command]
pub fn draft_mark(state: State<'_, AppState>, game_id: String, id: String, done: bool) -> CmdResult<()> {
    drafts::mark(&state.ws, &game_id, &id, if done { "done" } else { "draft" }, None).map_err(err)
}

/// Post texte ou carrousel : « ready » (validé, avec son heure), « draft » (à relire) ou « done » (publié).
#[tauri::command]
pub fn draft_status(state: State<'_, AppState>, game_id: String, id: String, status: String, slot: Option<String>, url: Option<String>) -> CmdResult<()> {
    textposts::set_status(&state.ws, &game_id, &id, &status, slot.as_deref(), url.as_deref()).map_err(err)
}

/// Texte retouché d'un brouillon (et son heure, si `slot` est donné ; vide la retire).
#[tauri::command]
pub fn draft_save(state: State<'_, AppState>, game_id: String, id: String, title: String, body: String, slot: Option<String>) -> CmdResult<()> {
    textposts::save(&state.ws, &game_id, &id, &title, &body, slot.as_deref()).map_err(err)
}

/// Carrousel imprimé en PDF dans ~/Downloads ; renvoie le chemin du fichier.
#[tauri::command]
pub async fn draft_carousel_pdf(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<String> {
    crate::engine::carousel::export(&state.ws, &game_id, &id).await.map(|p| p.to_string_lossy().into_owned()).map_err(err)
}

/// Codex dessine l'image d'une diapositive de carrousel (de 30 s à 3 min), ou celle d'un de ses éléments ; renvoie `@generated/…`.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn draft_slide_image(
    state: State<'_, AppState>,
    game_id: String,
    id: String,
    index: usize,
    element: Option<String>,
    wish: Option<String>,
    references: Option<Vec<String>>,
) -> CmdResult<String> {
    crate::engine::slideimage::generate(&state.ws, &game_id, &id, index, element.as_deref(), wish.as_deref(), &references.unwrap_or_default()).await.map_err(err)
}

#[tauri::command]
pub fn draft_delete(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    drafts::remove(&state.ws, &game_id, &id).map_err(err)
}

#[tauri::command]
pub async fn draft_discord(state: State<'_, AppState>, game_id: String, id: String) -> CmdResult<()> {
    drafts::send_discord(&state.ws, &game_id, &id).await.map_err(err)
}

#[tauri::command]
pub async fn draft_publish(state: State<'_, AppState>, game_id: String, id: String, site: String, publish: bool) -> CmdResult<String> {
    drafts::publish_article(&state.ws, &game_id, &id, &site, publish).await.map_err(err)
}

// ——— Sections construites avec OpenClaudia ———

#[tauri::command]
pub fn strategy(state: State<'_, AppState>, game_id: String) -> strategy::Strategy {
    strategy::load(&state.ws, &game_id)
}

#[tauri::command]
pub fn strategy_task(state: State<'_, AppState>, game_id: String, phase: usize, task: String, done: bool) -> CmdResult<()> {
    strategy::set_task(&state.ws, &game_id, phase, &task, done).map_err(err)
}

#[tauri::command]
pub fn strategy_value(state: State<'_, AppState>, game_id: String, field: String, value: String) -> CmdResult<()> {
    strategy::set_value(&state.ws, &game_id, &field, &value).map_err(err)
}

#[tauri::command]
pub fn strategy_status(state: State<'_, AppState>, game_id: String, section: String, id: String, status: String) -> CmdResult<()> {
    strategy::set_status(&state.ws, &game_id, &section, &id, &status).map_err(err)
}

#[tauri::command]
pub async fn review_stats(state: State<'_, AppState>, game_id: String) -> CmdResult<review::ReviewStats> {
    review::with_analytics(&state.ws, &game_id).await.map_err(err)
}

/// Identifiants de l'app Google Cloud (YouTube), TikTok for Developers ou Meta (Instagram, avec
/// l'adresse de retour https de la page de connexion du site de l'utilisateur et le Configuration ID
/// de la connexion unifiée) ; vides = inchangés.
#[tauri::command]
pub fn save_direct_app(
    state: State<'_, AppState>,
    network: String,
    id: String,
    secret: String,
    redirect: Option<String>,
    config_id: Option<String>,
) -> CmdResult<()> {
    let (id_var, secret_var) = connections::app_vars(&network).ok_or("Réseau inconnu")?;
    let (id, secret) = (id.trim(), secret.trim());
    let field = |v: &Option<String>, nets: &[&str]| v.as_deref().map(str::trim).filter(|r| !r.is_empty() && nets.contains(&network.as_str())).map(String::from);
    let (redirect, config_id) = (field(&redirect, &["instagram", "linkedin"]), field(&config_id, &["instagram"]));
    if id.is_empty() && secret.is_empty() && redirect.is_none() && config_id.is_none() {
        return Err("Rien à enregistrer".into());
    }
    // Vérifiée avant tout enregistrement : rien n'est gardé si elle est fausse.
    let secret = if network == "instagram" && !secret.is_empty() { instagram::check_secret(secret).map_err(err)? } else { secret.to_string() };
    if let Some(r) = redirect {
        let r = instagram::check_redirect(&r).map_err(err)?;
        let var = if network == "linkedin" { linkedin::REDIRECT_VAR } else { instagram::REDIRECT_VAR };
        config::save_secret(&state.ws, var, &r).map_err(err)?;
    }
    if let Some(c) = config_id {
        let c = instagram::check_config(&c).map_err(err)?;
        config::save_secret(&state.ws, instagram::CONFIG_VAR, &c).map_err(err)?;
    }
    if !id.is_empty() {
        config::save_secret(&state.ws, id_var, id).map_err(err)?;
    }
    if !secret.is_empty() {
        config::save_secret(&state.ws, secret_var, &secret).map_err(err)?;
    }
    Ok(())
}

/// Connecte une chaîne YouTube, un compte TikTok ou Instagram au compte `account` (jeu ou
/// studio) : ouvre le navigateur et attend le retour (5 minutes au plus).
#[tauri::command]
pub async fn connect_direct(app: AppHandle, state: State<'_, AppState>, network: String, account: String) -> CmdResult<Connected> {
    use tauri_plugin_opener::OpenerExt;
    let account = account.trim().to_string();
    if account.is_empty() {
        return Err("Compte vide".into());
    }
    let open = |url: &str| app.opener().open_url(url, None::<&str>).map_err(|e| anyhow::anyhow!("{e}"));
    match network.as_str() {
        "youtube" => youtube::connect(&state.ws, &account, open).await.map(Connected::from).map_err(err),
        "tiktok" => tiktok::connect(&state.ws, &account, open).await.map(Connected::from).map_err(err),
        "instagram" => {
            let c = instagram::connect(&state.ws, &account, open).await.map_err(err)?;
            // Instagram se publie à l'heure : il faut le passage toutes les 15 minutes.
            schedule::ensure_due(&state.ws).map_err(err)?;
            Ok(c)
        }
        "linkedin" => {
            let c = linkedin::connect(&state.ws, &account, open).await.map_err(err)?;
            // Les posts validés partent à l'heure : il faut le passage toutes les 15 minutes.
            schedule::ensure_due(&state.ws).map_err(err)?;
            Ok(c.into())
        }
        _ => Err("Réseau inconnu".into()),
    }
}

/// Active la publication X par Claude dans Chrome pour ce compte, avec l'@ à vérifier.
#[tauri::command]
pub fn connect_x(state: State<'_, AppState>, account: String, handle: String) -> CmdResult<Connection> {
    let (account, handle) = (account.trim(), handle.trim().trim_start_matches('@'));
    if account.is_empty() {
        return Err("Compte vide".into());
    }
    if handle.is_empty() || !handle.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') || handle.len() > 15 {
        return Err("Indique l'@ du compte X (lettres, chiffres et _, 15 au plus)".into());
    }
    let c = connections::save_x(&state.ws, account, handle).map_err(err)?;
    schedule::ensure_due(&state.ws).map_err(err)?;
    Ok(c)
}

/// Claude ouvre X dans Chrome et dit quel compte il voit, sans rien publier.
#[tauri::command]
pub async fn check_x(state: State<'_, AppState>, account: String) -> CmdResult<String> {
    let handle = connections::get(&state.ws, "x", &account).and_then(|c| c.handle).ok_or("Publication X pas activée pour ce compte")?;
    xpost::check(&state.ws, &handle).await.map_err(err)
}

#[tauri::command]
pub fn disconnect_direct(state: State<'_, AppState>, network: String, account: String) -> CmdResult<()> {
    connections::remove(&state.ws, &network, &account).map_err(err)
}
