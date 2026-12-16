#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod analysis;
mod appearance;
mod audio;
mod collections;
mod db;
mod migration;
mod file_identity;
mod catalog;
mod eq;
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

#[cfg(any(debug_assertions, test))]
fn verify_isolated_data_dir(
    actual: &std::path::Path,
    expected: Option<&std::ffi::OsStr>,
) -> Result<(), String> {
    if let Some(expected_dir) = expected {
        let expected_path = std::path::Path::new(expected_dir);
        if actual != expected_path {
            return Err(format!(
                "Isolated dev data dir mismatch: expected {}, got {}",
                expected_path.display(),
                actual.display()
            ));
        }
    }
    Ok(())
}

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
            #[cfg(debug_assertions)]
            verify_isolated_data_dir(
                &directory,
                std::env::var_os("BLINDFOLD_EXPECT_LOCAL_DATA_DIR").as_deref(),
            )
            .map_err(std::io::Error::other)?;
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
            ipc::eq_state,
            ipc::set_eq,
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

#[cfg(test)]
mod isolation_tests {
    use super::verify_isolated_data_dir;
    use std::{ffi::OsStr, path::Path};

    #[test]
    fn isolated_data_dir_guard_blocks_mismatch_and_allows_match() {
        let prod = Path::new(r"C:\Users\test\AppData\Local\audio.blindfold.player");
        let isolated = Path::new(r"C:\Users\test\AppData\Local\audio.blindfold.player.eq-dev");

        assert!(verify_isolated_data_dir(prod, None).is_ok());
        assert!(verify_isolated_data_dir(isolated, Some(isolated.as_os_str())).is_ok());
        assert!(verify_isolated_data_dir(prod, Some(OsStr::new(isolated))).is_err());
    }
}
