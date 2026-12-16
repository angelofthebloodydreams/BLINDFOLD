use crate::audio::{Action, AudioEngine, RodioEngine, Snapshot};
use crate::listening::{self,Boundary,Listening};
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
    app:AppHandle,
    history:State<'_,Listening>,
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
    use rusqlite::OptionalExtension;
    let db=db::connect(&library.path)?;
    let canonical=file.path().canonicalize().unwrap_or_else(|_|file.path().to_owned());
    let indexed:Option<(i64,String,String,Option<i64>,String)>=db.query_row(
        "SELECT id,title,artist,cover,path FROM tracks WHERE path IN (?1,?2) ORDER BY path=?1 DESC LIMIT 1",
        rusqlite::params![canonical.to_string_lossy(),file.path().to_string_lossy()],
        |r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?)),
    ).optional().map_err(db::error)?;
    let mut engine = locked(&state)?;
    let before=history.observe(&engine.snapshot(),Boundary::Sample);
    let opened=engine.open(file.path().to_owned());
    listening::save(library.path.clone(),app,before);
    opened?;
    if let Some((id,title,artist,cover,path))=indexed {
        engine.library_id=Some(id);
        engine.title=Some(title);
        engine.artist=artist;
        engine.cover=cover;
        remember(&db,std::path::Path::new(&path),Some(id))?;
    } else {
        remember(&db,file.path(),None)?;
    }
    let frame=engine.snapshot();
    history.observe(&frame,Boundary::Restart);
    Ok(Some(frame))
}
#[tauri::command]
pub async fn control(app:AppHandle, library:State<'_,Library>, history:State<'_,Listening>,state: State<'_, Engine>, action: Action) -> Result<Snapshot, String> {
    let mut engine = locked(&state)?;
    let boundary=match action {
        Action::Seek(_)=>Boundary::Seek,
        Action::Stop=>Boundary::Restart,
        Action::Play if engine.starts_new_listen()=>Boundary::Restart,
        _=>Boundary::Sample,
    };
    let before=history.observe(&engine.snapshot(),Boundary::Sample);
    let result=engine.control(action);
    let frame=engine.snapshot();
    let after=result.as_ref().ok().and_then(|_|history.observe(&frame,boundary));
    drop(engine);
    for ticket in [before,after] {listening::save(library.path.clone(),app.clone(),ticket);}
    result?;
    Ok(frame)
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
    app:AppHandle,
    library:State<'_,Library>,
    history:State<'_,Listening>,
    state: State<'_, Engine>,
) -> Result<WindowSnapshot, String> {
    let minimized = window.is_minimized().map_err(|e| e.to_string())?;
    let mut engine = locked(&state)?;
    engine.check_output();
    let audio=engine.snapshot();
    let ticket=history.observe(&audio,Boundary::Sample);
    drop(engine);
    listening::save(library.path.clone(),app,ticket);
    Ok(WindowSnapshot{audio,minimized})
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
    app:AppHandle,
    history:State<'_,Listening>,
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
    let before=history.observe(&engine.snapshot(),Boundary::Sample);
    let opened=engine.open(path.clone());
    listening::save(library.path.clone(),app,before);
    opened?;
    remember(&db, &path, Some(id))?;
    engine.library_id = Some(id);
    engine.title = Some(tags.title);
    engine.artist = tags.artist;
    engine.cover = tags.cover;
    let frame=engine.snapshot();
    history.observe(&frame,Boundary::Restart);
    Ok(frame)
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
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move ||
        crate::collections::from_view(&db::connect(&path)?, view,current,back,shuffle,wrap,&visited).map_err(db::error)
    ).await.map_err(|e|e.to_string())?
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
    eq: Option<crate::eq::EqParams>,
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
    if let Some(eq) = eq {
        let _ = engine.set_eq(eq);
    }
    if !output.is_empty() {
        engine
            .switch_output(&output)
            .map_err(|e| format!("OUTPUT_UNAVAILABLE:{e}"))?;
    }
    engine.control(Action::Volume(volume))?;
    if let Some((path, id)) = saved {
        if matches!(std::fs::metadata(&path), Err(e) if e.kind() == std::io::ErrorKind::NotFound) {
            // A scan may still reconnect this catalog ID to a moved file.
            db.execute("DELETE FROM last_track WHERE slot=1 AND path=? AND track IS NULL", [&path])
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

#[tauri::command]
pub async fn eq_state(state: State<'_, Engine>) -> Result<crate::eq::EqParams, String> {
    Ok(locked(&state)?.eq_params())
}

#[tauri::command]
pub async fn set_eq(
    state: State<'_, Engine>,
    params: crate::eq::EqParams,
) -> Result<crate::eq::EqParams, String> {
    locked(&state)?.set_eq(params)
}
