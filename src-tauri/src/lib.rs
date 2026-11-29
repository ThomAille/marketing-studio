mod commands;
pub mod engine;

use tauri::Manager;

use crate::engine::journal::Logger;
use crate::engine::workspace::Workspace;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let ws = Workspace::locate().map_err(|e| format!("{e:#}"))?;
            // Dossier où déposer les musiques (l'app l'ouvre dans le Finder).
            std::fs::create_dir_all(ws.music())?;
            // Les vidéos, affiches et captures sont lues directement depuis data/.
            app.asset_protocol_scope().allow_directory(ws.data(), true)?;
            // Les images générées par Codex (config/games/<jeu>/generated/), montrées dans l'assistant.
            app.asset_protocol_scope().allow_directory(ws.config().join("games"), true)?;
            app.manage(commands::AppState::new(ws));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::overview,
            commands::health,
            commands::accounts,
            commands::skip_post,
            commands::unskip_post,
            commands::render_post,
            commands::run_daily_now,
            commands::save_api_key,
            commands::install_schedule,
            commands::uninstall_schedule,
            commands::chat_history,
            commands::chat_send,
            commands::chat_stop,
            commands::chat_reset,
            commands::chat_answer,
            commands::chat_status,
            commands::chat_set_mode,
            commands::chat_set_choice,
            commands::chat_agreements,
            commands::chat_agreement_remove,
            commands::projects,
            commands::scan_media,
            commands::set_media_usable,
            commands::skills,
            commands::project_form,
            commands::project_save,
            commands::project_delete,
            commands::product_save,
            commands::project_secret,
            commands::studio_form,
            commands::studio_save,
            commands::upload_profiles,
            commands::create_profile,
            commands::connect_profile,
            commands::drafts,
            commands::draft_mark,
            commands::draft_delete,
            commands::draft_discord,
            commands::draft_publish,
            commands::strategy,
            commands::strategy_task,
            commands::strategy_value,
            commands::strategy_status,
            commands::review_stats,
            commands::save_direct_app,
            commands::connect_direct,
            commands::disconnect_direct,
            commands::connect_x,
            commands::check_x,
        ])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de Marketing Studio");
}

fn cli_context() -> Option<(Workspace, tokio::runtime::Runtime)> {
    let ws = Workspace::locate().map_err(|e| eprintln!("{e:#}")).ok()?;
    let runtime = tokio::runtime::Runtime::new().map_err(|e| eprintln!("{e}")).ok()?;
    Some((ws, runtime))
}

/// Passage quotidien sans interface (`tool-marketing --daily`, lancé par launchd).
pub fn run_daily_cli() -> i32 {
    let Some((ws, runtime)) = cli_context() else { return 1 };
    let summary = runtime.block_on(engine::pipeline::run_daily(&ws, Logger::new(&ws)));
    if summary.errors.is_empty() {
        0
    } else {
        1
    }
}

/// Publication à l'heure (`tool-marketing --publish-due`, lancé par launchd toutes les 15 minutes).
pub fn run_publish_due_cli() -> i32 {
    let Some((ws, runtime)) = cli_context() else { return 1 };
    match runtime.block_on(engine::pipeline::run_publish_due(&ws, Logger::new(&ws))) {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}

/// `tool-marketing --generate <jeu> [nombre] [--dry-run]` : Claude écrit un lot de posts.
pub fn run_generate_cli(args: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else { return 1 };
    let dry_run = args.iter().any(|a| a == "--dry-run");
    let positional: Vec<&String> = args.iter().filter(|a| !a.starts_with("--")).collect();
    let Some(game) = positional.first() else {
        eprintln!("Usage : --generate <jeu> [nombre] [--dry-run]");
        return 1;
    };
    let count = positional.get(1).and_then(|n| n.parse().ok()).unwrap_or(3);
    let mut log = Logger::new(&ws);
    match runtime.block_on(engine::pipeline::generate_batch(&ws, game, count, dry_run, &mut log)) {
        Ok(posts) => {
            println!("{}", serde_json::to_string_pretty(&posts).unwrap_or_default());
            0
        }
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}

/// `tool-marketing --chat "message"` : un échange avec l'assistant, dans le terminal.
pub fn run_chat_cli(args: &[String]) -> i32 {
    use std::io::Write;
    let Some((ws, runtime)) = cli_context() else { return 1 };
    let flag = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    let context = flag("--context").unwrap_or_else(|| "studio".into());
    let skill = flag("--skill");
    let skip: Vec<&String> = ["--context", "--skill"].iter().filter_map(|f| flag(f).map(|_| *f)).flat_map(|f| {
        let i = args.iter().position(|a| a == f).unwrap();
        [&args[i], &args[i + 1]]
    }).collect();
    let text = args.iter().filter(|a| !skip.contains(a)).cloned().collect::<Vec<_>>().join(" ");
    let live = engine::chat::Live::default();
    live.try_start();
    let result = runtime.block_on(engine::chat::send(&ws, &live, &context, skill.as_deref(), &text, false, |event| match event {
        engine::chat::ChatEvent::Delta { text } => {
            print!("{text}");
            let _ = std::io::stdout().flush();
        }
        engine::chat::ChatEvent::Item { item: engine::chat::Item::Tool { action, target } } => println!("\n[{action}] {target}"),
        engine::chat::ChatEvent::Item { item: engine::chat::Item::Plan { plan } } => println!("\n[plan]\n{plan}"),
        engine::chat::ChatEvent::Done { edited } => println!("\n[fin{}]", if edited { " · fichiers modifiés" } else { "" }),
        engine::chat::ChatEvent::Error { message } => eprintln!("\n[erreur] {message}"),
        _ => {}
    }));
    match result {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}

/// `tool-marketing --scan-media <jeu>` : Claude décrit les nouveaux visuels du jeu.
pub fn run_scan_cli(args: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else { return 1 };
    let Some(game) = args.first() else {
        eprintln!("Usage : --scan-media <jeu>");
        return 1;
    };
    let studio = match engine::config::load_studio(&ws) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("{e:#}");
            return 1;
        }
    };
    let mut log = Logger::new(&ws);
    match runtime.block_on(engine::media::scan(&ws, &studio, game, &mut log)) {
        Ok((added, remaining)) => {
            println!("{added} visuel(s) ajoutés, {remaining} restant(s)");
            0
        }
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}

/// Aperçus : `tool-marketing --render qui-a-tue-le-roi/enigme-niveau9 …`
pub fn run_render_cli(keys: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else { return 1 };
    let mut log = Logger::new(&ws);
    let mut code = 0;
    for key in keys {
        let Some((game, post)) = key.split_once('/') else {
            eprintln!("Format attendu : <jeu>/<post> (reçu « {key} »)");
            code = 1;
            continue;
        };
        if let Err(e) = runtime.block_on(engine::pipeline::render_one(&ws, game, post, &mut log)) {
            eprintln!("{key} : {e:#}");
            code = 1;
        }
    }
    code
}
