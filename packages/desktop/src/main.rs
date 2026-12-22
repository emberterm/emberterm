#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;
mod desktop_notify;
mod fonts;
mod fsutil;
mod git;
mod ipc;
mod preview;
mod preview_find;
mod preview_path;
mod profile;
mod releases;
mod session_store;
mod session_write;
mod ssh;
mod state;
mod terminal;
mod watcher;
mod workspaces;

fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("emberterm=debug")),
        )
        .init();

    tauri::Builder::default()
        // First, so a second launch exits before any other plugin runs: two instances would each
        // autosave over the one session.json. The running one comes to the front instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main_window(app)
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        // Size, position and maximized state only: visibility is ours to manage.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .manage(state::AppState::new())
        .setup(|app| {
            if let Err(e) = watcher::setup(app) {
                tracing::warn!("file watcher setup failed: {e}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ipc::session_create,
            session_write::session_write,
            ipc::session_resize,
            ipc::session_close,
            ipc::session_busy,
            ipc::session_ack,
            fonts::font_list,
            ipc::startup_warnings,
            ipc::session_load,
            ipc::session_save,
            ipc::config_get,
            ipc::config_update,
            ipc::profile_list,
            ipc::profile_upsert,
            ipc::profile_delete,
            ipc::git_status,
            ipc::config_is_first_run,
            ipc::detect_builtin_profiles,
            preview::file_preview,
            preview::file_preview_image,
            preview::file_preview_stat,
            preview::preview_resolve,
            releases::releases_fetch,
            ssh::ssh_hosts,
            workspaces::workspace_list,
            workspaces::workspace_save,
            workspaces::workspace_delete,
            desktop_notify::notification_show,
        ])
        .run(tauri::generate_context!())
        .expect("error while running EmberTerm");
}

fn focus_main_window(app: &tauri::AppHandle) {
    use tauri::Manager;

    let Some(window) = app.get_webview_window("main") else {
        tracing::warn!("second launch: no main window to focus");
        return;
    };
    let shown = window
        .unminimize()
        .and_then(|()| window.show())
        .and_then(|()| window.set_focus());
    if let Err(e) = shown {
        tracing::warn!("second launch: could not focus the main window: {e}");
    }
}
