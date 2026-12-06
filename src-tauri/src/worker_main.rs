#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "console")]
fn main() {
    if let Err(error) = video_downloader_lib::run_worker() {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
