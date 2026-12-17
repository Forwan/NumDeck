// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() == Some("--hook-bridge") {
        let parent_pid = args
            .next()
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);
        numdeck_lib::hook::run_hook_bridge_process(parent_pid);
        return;
    }
    numdeck_lib::run()
}
