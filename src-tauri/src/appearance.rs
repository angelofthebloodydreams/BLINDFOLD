use crate::{db, library::Library};
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager, State};

fn background(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("custom-background.img"))
}

#[tauri::command]
pub async fn choose_background(app: AppHandle) -> Result<bool, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("PNG / JPEG / WebP", &["png", "jpg", "jpeg", "webp"])
        .pick_file()
        .await
    else {
        return Ok(false);
    };
    let to = background(&app)?;
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = to.with_extension("new");
    fs::copy(file.path(), &tmp).map_err(|e| e.to_string())?;
    fs::rename(tmp, to).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
pub async fn read_background(app: AppHandle) -> Result<tauri::ipc::Response, String> {
    fs::read(background(&app)?)
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn track_detail(library: State<'_, Library>, id: i64) -> Result<(String, bool), String> {
    db::connect(&library.path)?.query_one("SELECT album,EXISTS(SELECT 1 FROM entries WHERE list=2 AND track=tracks.id) FROM tracks WHERE id=?",[id],|r|Ok((r.get(0)?,r.get(1)?))).map_err(db::error)
}

#[tauri::command]
pub async fn import_theme() -> Result<Option<String>, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    if fs::metadata(file.path()).map_err(|e| e.to_string())?.len() > 65536 {
        return Err("Файл темы слишком велик".into());
    }
    fs::read_to_string(file.path())
        .map(Some)
        .map_err(|e| e.to_string())
}
