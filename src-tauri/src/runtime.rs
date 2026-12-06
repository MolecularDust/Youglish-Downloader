//! Shell boundary: the media engine runs without any Tauri/WebView dependencies in Electron.
#[cfg(all(feature = "electron-worker", not(feature = "tauri-shell")))]
pub use crate::worker::{AppHandle, Emitter, Manager, State};
#[cfg(feature = "tauri-shell")]
pub use tauri::*;
#[cfg(all(feature = "electron-worker", not(feature = "tauri-shell")))]
pub mod async_runtime {
    pub use tokio::task::spawn_blocking;
}
