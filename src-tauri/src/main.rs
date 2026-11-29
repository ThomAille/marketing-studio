#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `--daily` : passage quotidien sans fenêtre (lancé par launchd).
    let args: Vec<String> = std::env::args().collect();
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
    // `--render <jeu>/<post> [...]` : aperçu vidéo sans interface.
    if let Some(pos) = args.iter().position(|arg| arg == "--render") {
        std::process::exit(tool_marketing_lib::run_render_cli(&args[pos + 1..]));
    }
    tool_marketing_lib::run();
}
