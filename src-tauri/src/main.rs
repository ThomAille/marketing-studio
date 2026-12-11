#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `--daily` : passage quotidien sans fenêtre (lancé par launchd).
    let args: Vec<String> = std::env::args().collect();
    // `--outil …` : la commande `studio` de l'assistant (musique, voix, clip animé, montage).
    if args.get(1).is_some_and(|a| a == "--outil") {
        std::process::exit(tool_marketing_lib::run_tool_cli(&args[2..]));
    }
    if args.iter().any(|arg| arg == "--daily") {
        std::process::exit(tool_marketing_lib::run_daily_cli());
    }
    // `--publish-due` : publication à l'heure d'Instagram et X (launchd, toutes les 15 minutes).
    if args.iter().any(|arg| arg == "--publish-due") {
        std::process::exit(tool_marketing_lib::run_publish_due_cli());
    }
    if let Some(pos) = args.iter().position(|arg| arg == "--scan-media") {
        std::process::exit(tool_marketing_lib::run_scan_cli(&args[pos + 1..]));
    }
    if let Some(pos) = args.iter().position(|arg| arg == "--chat") {
        std::process::exit(tool_marketing_lib::run_chat_cli(&args[pos + 1..]));
    }
    if let Some(pos) = args.iter().position(|arg| arg == "--generate") {
        std::process::exit(tool_marketing_lib::run_generate_cli(&args[pos + 1..]));
    }
    if let Some(pos) = args.iter().position(|arg| arg == "--prepare-language") {
        std::process::exit(tool_marketing_lib::run_prepare_language_cli(&args[pos + 1..]));
    }
    if let Some(pos) = args.iter().position(|arg| arg == "--translate") {
        std::process::exit(tool_marketing_lib::run_translate_cli(&args[pos + 1..]));
    }
    // `--tiktok-music <compte> [pays]` : titres tendance du catalogue musical TikTok (lecture seule).
    if let Some(pos) = args.iter().position(|arg| arg == "--tiktok-music") {
        std::process::exit(tool_marketing_lib::run_tiktok_music_cli(&args[pos + 1..]));
    }
    // `--render <jeu>/<post> [...]` : aperçu vidéo sans interface.
    if let Some(pos) = args.iter().position(|arg| arg == "--render") {
        std::process::exit(tool_marketing_lib::run_render_cli(&args[pos + 1..]));
    }
    tool_marketing_lib::run();
}
