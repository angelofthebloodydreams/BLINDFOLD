#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod analysis;
mod appearance;
mod audio;
mod collections;
mod db;
mod migration;
mod file_identity;
mod catalog;
mod exclusive;
mod ipc;
mod library;
mod listening;
mod folders;
mod media;
mod metadata;
mod output;
mod search;
mod playlists;
mod updates;
use tauri::{Emitter, Manager};
fn main() -> Result<(), tauri::Error> {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Updates::default())
        .manage(ipc::Engine::default())
        .manage(listening::Listening::default())
        .manage(analysis::Analyzer::default())
        .setup(|app| {
            let controls = app
                .get_webview_window("main")
                .ok_or_else(|| "Окно недоступно".to_string())
                .and_then(|w| w.hwnd().map_err(|e| e.to_string()))
                .and_then(|w| media::bind(w, app.handle().clone()).map_err(|e| e.to_string()));
            app.manage(media::Media(controls));
            let directory = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let path = directory.join("library.sqlite");
            db::initialize(&path).map_err(std::io::Error::other)?;
            app.manage(library::Library::new(path));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                let app = window.app_handle().clone();
                let paths = paths.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    if let Err(error) = ipc::run_scan(&app, paths) {
                        let _ = app.emit("library-import-error", error);
                    }
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            updates::update_info,
            updates::check_update,
            updates::download_update,
            updates::install_update,
            appearance::choose_background,
            appearance::import_theme,
            appearance::read_background,
            appearance::track_detail,
            ipc::open_file,
            ipc::control,
            ipc::snapshot,
            ipc::restore_player,
            media::media_status,
            output::outputs,
            ipc::set_output,
            collections::lists,
            collections::list_tracks,
            collections::edit_list,
            playlists::playlist_batch,
            playlists::playlist_reorder,
            playlists::playlist_import,
            playlists::playlist_export,
            ipc::adjacent_track,
            ipc::visual_frame,
            ipc::export_theme,
            ipc::aero_glass,
            ipc::scan_library,
            ipc::cancel_library_scan,
            ipc::library_albums,
            catalog::catalog_tracks,
            search::search_tracks,
            catalog::catalog_groups,
            folders::folder_page,
            listening::listening_page,
            listening::listening_enabled,
            listening::listening_remove,
            ipc::library_tracks,
            ipc::library_cover,
            ipc::play_library_track
        ])
        .run(tauri::generate_context!())
}
