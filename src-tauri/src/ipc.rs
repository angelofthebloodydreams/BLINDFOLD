use crate::audio::{Action, AudioEngine, RodioEngine, Snapshot};
use std::sync::Mutex;
use tauri::State;

pub type Engine = Mutex<RodioEngine>;
fn locked(state: &Engine) -> Result<std::sync::MutexGuard<'_, RodioEngine>, String> {
    state
        .lock()
        .map_err(|_| "Ошибка состояния аудиодвижка".into())
}
#[tauri::command]
pub async fn open_file(
    library: State<'_, Library>,
    state: State<'_, Engine>,
) -> Result<Option<Snapshot>, String> {
    let selected = rfd::AsyncFileDialog::new()
        .add_filter("Аудио", &["flac", "mp3", "wav"])
        .pick_file()
        .await;
    let Some(file) = selected else {
        return Ok(None);
    };
    let mut engine = locked(&state)?;
    engine.open(file.path().to_owned())?;
    remember(&db::connect(&library.path)?, file.path(), None)?;
    Ok(Some(engine.snapshot()))
}
#[tauri::command]
pub async fn control(state: State<'_, Engine>, action: Action) -> Result<Snapshot, String> {
    let mut engine = locked(&state)?;
    engine.control(action)?;
    Ok(engine.snapshot())
}
#[derive(serde::Serialize)]
pub struct WindowSnapshot {
    #[serde(flatten)]
    audio: Snapshot,
    minimized: bool,
}

#[tauri::command]
pub async fn snapshot(
    window: tauri::Window,
    state: State<'_, Engine>,
) -> Result<WindowSnapshot, String> {
    let minimized = window.is_minimized().map_err(|e| e.to_string())?;
    let mut engine = locked(&state)?;
    engine.check_output();
    Ok(WindowSnapshot {
        audio: engine.snapshot(),
        minimized,
    })
}

use crate::{db, library::Library};
use tauri::{AppHandle, Emitter, Manager};

pub fn run_scan(app: &AppHandle, paths: Vec<std::path::PathBuf>) -> Result<(), String> {
    app.state::<Library>().begin_scan()?.run(paths, |event| {
        let _ = app.emit("library-scan", event);
    });
    Ok(())
}

#[tauri::command]
pub async fn scan_library(app: AppHandle, choose_folder: bool) -> Result<(), String> {
    let paths = if choose_folder {
        let Some(folder) = rfd::AsyncFileDialog::new().pick_folder().await else {
            return Ok(());
        };
        vec![folder.path().to_owned()]
    } else {
        Vec::new()
    };
    tauri::async_runtime::spawn_blocking(move || run_scan(&app, paths))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancel_library_scan(library: State<'_, Library>) -> bool {
    library.cancel_scan()
}

#[tauri::command]
pub async fn library_albums(
    library: State<'_, Library>,
    query: String,
    offset: u32,
) -> Result<Vec<db::Album>, String> {
    db::albums(&db::connect(&library.path)?, query, offset)
}

#[tauri::command]
pub async fn library_tracks(
    library: State<'_, Library>,
    query: String,
    album: Option<(String, String)>,
    sort: db::Sort,
    offset: u32,
) -> Result<Vec<db::TrackRow>, String> {
    db::tracks(&db::connect(&library.path)?, query, album, sort, offset)
}

#[tauri::command]
pub async fn library_cover(
    library: State<'_, Library>,
    id: i64,
) -> Result<tauri::ipc::Response, String> {
    db::cover(&db::connect(&library.path)?, id).map(tauri::ipc::Response::new)
}

#[tauri::command]
pub async fn play_library_track(
    library: State<'_, Library>,
    state: State<'_, Engine>,
    id: i64,
) -> Result<Snapshot, String> {
    let db = db::connect(&library.path)?;
    let path = db::track_path(&db, id)?;
    let tags = db
        .query_one(
            "SELECT id,title,artist,album,genre,year,duration,cover FROM tracks WHERE id=?",
            [id],
            db::read_track,
        )
        .map_err(db::error)?;
    let mut engine = locked(&state)?;
    engine.open(path.clone())?;
    remember(&db, &path, Some(id))?;
    engine.library_id = Some(id);
    engine.title = Some(tags.title);
    engine.artist = tags.artist;
    engine.cover = tags.cover;
    Ok(engine.snapshot())
}

#[tauri::command]
pub async fn visual_frame(
    state: State<'_, Engine>,
    analyzer: State<'_, crate::analysis::Analyzer>,
) -> Result<Option<crate::analysis::VisualFrame>, String> {
    let samples = locked(&state)?.capture.request();
    Ok(samples.map(|(samples, hz)| analyzer.frame(samples, hz)))
}

#[tauri::command]
pub async fn export_theme(json: String) -> Result<(), String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .set_file_name("blindfold-theme.json")
        .save_file()
        .await
    else {
        return Ok(());
    };
    file.write(json.as_bytes()).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn aero_glass(window: tauri::WebviewWindow, enabled: bool) -> Result<(), String> {
    use tauri::window::{Effect, EffectsBuilder};
    let glass = enabled.then(|| {
        EffectsBuilder::new()
            .effect(Effect::Acrylic)
            .color(tauri::window::Color(75, 150, 170, 20))
            .build()
    });
    window.set_effects(glass).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn adjacent_track(
    library: State<'_, Library>,
    current: Option<i64>,
    back: bool,
    shuffle: bool,
    wrap: bool,
    visited: Vec<i64>,
    view: Option<crate::collections::PlaybackView>,
) -> Result<Option<i64>, String> {
    crate::collections::from_view(
        &db::connect(&library.path)?,
        view,
        current,
        back,
        shuffle,
        wrap,
        &visited,
    )
    .map_err(db::error)
}

fn remember(
    db: &rusqlite::Connection,
    path: &std::path::Path,
    id: Option<i64>,
) -> Result<(), String> {
    db.execute(
        "INSERT OR REPLACE INTO last_track(slot,path,track) VALUES(1,?,?)",
        rusqlite::params![path.to_string_lossy(), id],
    )
    .map_err(db::error)?;
    Ok(())
}
#[tauri::command]
pub async fn restore_player(
    library: State<'_, Library>,
    state: State<'_, Engine>,
    volume: f32,
    position: f64,
    output: String,
) -> Result<Snapshot, String> {
    use rusqlite::OptionalExtension;
    let db = db::connect(&library.path)?;
    let saved = db
        .query_row("SELECT path,track FROM last_track WHERE slot=1", [], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, Option<i64>>(1)?))
        })
        .optional()
        .map_err(db::error)?;
    let mut engine = locked(&state)?;
    if !output.is_empty() {
        engine
            .switch_output(&output)
            .map_err(|e| format!("OUTPUT_UNAVAILABLE:{e}"))?;
    }
    engine.control(Action::Volume(volume))?;
    if let Some((path, id)) = saved {
        if matches!(std::fs::metadata(&path), Err(e) if e.kind() == std::io::ErrorKind::NotFound) {
            db.execute("DELETE FROM last_track WHERE slot=1 AND path=?", [&path])
                .map_err(db::error)?;
            return Ok(engine.snapshot());
        }
        engine.load(path.into(), false)?;
        if let Some(id) = id {
            let tags = db
                .query_one(
                    "SELECT id,title,artist,album,genre,year,duration,cover FROM tracks WHERE id=?",
                    [id],
                    db::read_track,
                )
                .map_err(db::error)?;
            engine.library_id = Some(id);
            engine.title = Some(tags.title);
            engine.artist = tags.artist;
            engine.cover = tags.cover;
        }
        if position > 0.0 {
            engine.control(Action::Seek(position))?;
        }
    }
    Ok(engine.snapshot())
}

#[tauri::command]
pub async fn set_output(state: State<'_, Engine>, id: String) -> Result<Snapshot, String> {
    let mut engine = locked(&state)?;
    engine.switch_output(&id)?;
    Ok(engine.snapshot())
}
