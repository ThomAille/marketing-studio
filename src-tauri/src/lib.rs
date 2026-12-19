mod atelier_commands;
mod blueprint_commands;
mod carousel_commands;
mod chat_commands;
mod commands;
mod comment_commands;
mod identity_commands;
mod media_commands;
mod model_commands;
pub mod engine;
mod moment_commands;
mod post_commands;
mod online_commands;
mod update_commands;
mod voice_commands;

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
            // Les images, vidéos et sons générés (config/games/<jeu>/generated/), montrés dans l'assistant.
            app.asset_protocol_scope().allow_directory(ws.config().join("games"), true)?;
            // App installée seule : le moteur vidéo s'installe dès le premier lancement, en fond.
            if engine::install::STANDALONE && engine::bins::node().is_some() {
                let ws = ws.clone();
                tauri::async_runtime::spawn(async move {
                    let mut log = Logger::new(&ws);
                    match engine::install::ensure_video_engine(&ws, &mut log).await {
                        Err(e) => log.error(format!("Moteur vidéo : {e:#}")),
                        // Un montage retouché à la main, mis de côté par une mise à jour, redevient celui des projets.
                        Ok(()) => engine::montage_rescue::run(&ws, &mut log),
                    }
                });
            }
            // Une mise à jour préparée pour une version déjà installée ne sert plus.
            if engine::install::STANDALONE {
                engine::update::apply::tidy(&ws);
            }
            app.manage(commands::AppState::new(ws));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::overview,
            commands::health,
            commands::skip_post,
            commands::unskip_post,
            commands::render_post,
            commands::resend_x,
            commands::run_daily_now,
            commands::install_schedule,
            commands::uninstall_schedule,
            commands::chat_history,
            commands::chat_send,
            commands::chat_stop,
            commands::chat_attach,
            commands::chat_reset,
            chat_commands::chat_conversations,
            chat_commands::claude_costs,
            chat_commands::chat_new,
            chat_commands::chat_delete,
            chat_commands::chat_media,
            commands::chat_answer,
            commands::chat_status,
            commands::chat_set_mode,
            commands::chat_set_choice,
            commands::claude_defaults,
            commands::claude_defaults_save,
            commands::chat_agreements,
            commands::chat_agreement_remove,
            commands::projects,
            commands::scan_media,
            commands::translate_locale,
            comment_commands::comment_settings,
            comment_commands::analyze_comments,
            comment_commands::draft_comment_send,
            comment_commands::language_form,
            comment_commands::language_save,
            comment_commands::language_add,
            comment_commands::language_options,
            comment_commands::language_prepare,
            comment_commands::language_remove,
            comment_commands::language_active,
            comment_commands::project_publish_mode,
            atelier_commands::video_templates,
            atelier_commands::video_transitions,
            atelier_commands::atelier_list,
            atelier_commands::atelier_create,
            atelier_commands::atelier_open_post,
            atelier_commands::atelier_detail,
            atelier_commands::atelier_save,
            atelier_commands::video_styles,
            atelier_commands::video_style_save,
            atelier_commands::video_style_rename,
            atelier_commands::video_style_remove,
            atelier_commands::video_style_set,
            atelier_commands::video_cover_design,
            atelier_commands::atelier_restore,
            atelier_commands::atelier_note_add,
            atelier_commands::atelier_note_remove,
            atelier_commands::atelier_notes_sent,
            moment_commands::content_when,
            moment_commands::content_unvalidate,
            moment_commands::content_to_phone,
            moment_commands::content_caption,
            moment_commands::content_outside,
            moment_commands::content_published,
            atelier_commands::atelier_remove,
            post_commands::download_video,
            post_commands::mark_published,
            post_commands::mark_x_published,
            post_commands::read_x_stats,
            post_commands::music_pick_save,
            commands::set_media_usable,
            media_commands::media_import,
            media_commands::media_download,
            media_commands::media_candidates,
            media_commands::media_clip_strip,
            media_commands::media_set_moment,
            media_commands::media_remove_moment,
            media_commands::media_folder_save,
            media_commands::media_folder_delete,
            media_commands::media_remove,
            media_commands::media_move,
            media_commands::media_card,
            media_commands::media_folder_cover,
            media_commands::media_retry_sync,
            identity_commands::identity_load,
            identity_commands::identity_save,
            identity_commands::identity_add_font,
            identity_commands::identity_save_charter,
            identity_commands::identity_samples,
            identity_commands::identity_palette,
            voice_commands::voice_library,
            voice_commands::voice_settings,
            voice_commands::voice_set,
            voice_commands::voice_sample,
            voice_commands::voice_try,
            voice_commands::voice_keep,
            voice_commands::voice_remove,
            voice_commands::atelier_voice,
            online_commands::online_status,
            online_commands::online_link,
            online_commands::online_link_cancel,
            online_commands::online_unlink,
            online_commands::online_overview,
            online_commands::online_copy,
            online_commands::online_copy_close,
            update_commands::update_status,
            update_commands::update_dismiss,
            update_commands::update_restart,
            model_commands::setup_status,
            model_commands::setup_install_engine,
            model_commands::models_status,
            model_commands::models_install,
            model_commands::models_uninstall,
            model_commands::music_project,
            model_commands::music_style_save,
            model_commands::music_compose,
            model_commands::music_remove,
            commands::skills,
            commands::project_form,
            commands::project_save,
            commands::project_delete,
            commands::product_save,
            commands::project_secret,
            commands::studio_form,
            commands::studio_save,
            commands::drafts,
            commands::draft_mark,
            commands::draft_delete,
            commands::draft_status,
            commands::draft_save,
            commands::draft_carousel_pdf,
            commands::draft_slide_image,
            carousel_commands::content_create,
            carousel_commands::carousel_create,
            carousel_commands::carousel_detail,
            carousel_commands::carousel_save,
            carousel_commands::carousel_restore,
            carousel_commands::carousel_settings,
            carousel_commands::post_format,
            carousel_commands::story_from,
            carousel_commands::post_add_network,
            carousel_commands::post_to_phone,
            carousel_commands::post_image,
            carousel_commands::carousel_images,
            carousel_commands::carousel_video,
            carousel_commands::carousel_layout_previews,
            carousel_commands::carousel_make_free,
            carousel_commands::layouts_compose,
            carousel_commands::layouts_save_slide,
            carousel_commands::layouts_rename,
            carousel_commands::layouts_remove,
            carousel_commands::layouts_freedom,
            blueprint_commands::blueprints,
            blueprint_commands::blueprint_use,
            blueprint_commands::blueprint_apply,
            blueprint_commands::blueprint_trials,
            blueprint_commands::blueprint_from_content,
            blueprint_commands::blueprint_new,
            blueprint_commands::blueprint_edit,
            blueprint_commands::blueprint_save,
            blueprint_commands::blueprint_close,
            blueprint_commands::blueprint_settings,
            blueprint_commands::blueprint_remove,
            blueprint_commands::blueprint_duplicate,
            blueprint_commands::blueprint_take_slide,
            blueprint_commands::blueprint_save_as,
            blueprint_commands::blueprint_adopt,
            blueprint_commands::blueprint_edit_video,
            blueprint_commands::blueprint_save_video,
            blueprint_commands::blueprint_close_video,
            blueprint_commands::blueprint_from_video,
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
        .build(tauri::generate_context!())
        .expect("erreur au lancement de Marketing Studio")
        .run(|app, event| {
            // En quittant l'app : la nouvelle version prête prend sa place (app installée seulement).
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<commands::AppState>() {
                    engine::update::install_on_exit(&state.ws);
                }
            }
        });
}

fn cli_context() -> Option<(Workspace, tokio::runtime::Runtime)> {
    let ws = Workspace::locate().map_err(|e| eprintln!("{e:#}")).ok()?;
    let runtime = tokio::runtime::Runtime::new().map_err(|e| eprintln!("{e}")).ok()?;
    Some((ws, runtime))
}

/// Les outils de création de l'assistant (`studio …`, voir engine/toolbox).
pub fn run_tool_cli(args: &[String]) -> i32 {
    engine::toolbox::cli::run(args)
}

/// Passage quotidien sans interface (`tool-marketing --daily`, lancé par launchd).
pub fn run_daily_cli() -> i32 {
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
    let summary = runtime.block_on(engine::pipeline::run_daily(&ws, Logger::new(&ws)));
    if summary.errors.is_empty() {
        0
    } else {
        1
    }
}

/// Publication à l'heure (`tool-marketing --publish-due`, lancé par launchd toutes les 15 minutes).
pub fn run_publish_due_cli() -> i32 {
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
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
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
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
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
    let flag = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    let context = flag("--context").unwrap_or_else(|| "studio".into());
    let skill = flag("--skill");
    let skip: Vec<&String> = ["--context", "--skill"]
        .iter()
        .filter_map(|f| flag(f).map(|_| *f))
        .flat_map(|f| {
            let i = args.iter().position(|a| a == f).unwrap();
            [&args[i], &args[i + 1]]
        })
        .collect();
    let text = args.iter().filter(|a| !skip.contains(a)).cloned().collect::<Vec<_>>().join(" ");
    let live = engine::chat::Live::default();
    live.try_start();
    let result = runtime.block_on(engine::chat::send(&ws, &live, &context, skill.as_deref(), &text, &[], false, |event| match event {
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
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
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
    match runtime.block_on(engine::media::scan(&ws, &studio, game, None, &mut log)) {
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

/// Textes d'une langue écrits par Claude : `tool-marketing --prepare-language qui-a-tue-le-roi es`.
pub fn run_prepare_language_cli(args: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
    let (Some(game), Some(lang)) = (args.first(), args.get(1)) else {
        eprintln!("Usage : --prepare-language <jeu> <langue>");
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
    match runtime.block_on(engine::lang_setup::prepare(&ws, &studio, game, lang, &mut log)) {
        Ok(()) => 0,
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}

/// Transcréation : `tool-marketing --translate qui-a-tue-le-roi en` (aussi pour une langue en pause).
pub fn run_translate_cli(args: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
    let (Some(game), Some(lang)) = (args.first(), args.get(1)) else {
        eprintln!("Usage : --translate <jeu> <langue>");
        return 1;
    };
    let mut log = Logger::new(&ws);
    match runtime.block_on(engine::translate::run_one(&ws, game, lang, &mut log)) {
        Ok(n) => {
            println!("{n} traduction(s) ajoutée(s)");
            0
        }
        Err(e) => {
            eprintln!("{e:#}");
            1
        }
    }
}

/// Catalogue musical TikTok, lecture seule : `tool-marketing --tiktok-music <compte> [pays]`.
pub fn run_tiktok_music_cli(args: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
    let Some(account) = args.first() else {
        eprintln!("Usage : --tiktok-music <compte> [pays]");
        return 1;
    };
    let country = args.get(1).map(String::as_str).unwrap_or("FR");
    runtime.block_on(async {
        let client = match engine::tiktok::Client::for_account(&ws, account).await {
            Ok(c) => c,
            Err(e) => {
                eprintln!("{e:#}");
                return 1;
            }
        };
        println!("Autorisations : {}", client.scopes());
        match client.trending_music(country, "7DAY").await {
            Ok(v) => {
                println!("{}", serde_json::to_string_pretty(&v).unwrap_or_default().chars().take(4000).collect::<String>());
                0
            }
            Err(e) => {
                eprintln!("{e:#}");
                1
            }
        }
    })
}

/// Aperçus : `tool-marketing --render qui-a-tue-le-roi/enigme-niveau9 …`
pub fn run_render_cli(keys: &[String]) -> i32 {
    let Some((ws, runtime)) = cli_context() else {
        return 1;
    };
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
