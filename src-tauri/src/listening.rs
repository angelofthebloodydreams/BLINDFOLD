use crate::{db, library::Library};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{sync::Mutex, time::Instant};
use tauri::State;

#[derive(Default)]
pub struct Listening(Mutex<Session>);

#[derive(Default)]
struct Session {
    enabled: bool,
    epoch: u64,
    attempt: u64,
    track: Option<i64>,
    sample: Option<(Instant, f64)>,
    heard: f64,
    counted: bool,
}

pub enum Boundary {
    Sample,
    Seek,
    Restart,
}

#[derive(Clone, Copy)]
struct Sample {
    track: Option<i64>,
    duration: Option<f64>,
    position: f64,
    playing: bool,
}

impl Session {
    fn observe(&mut self, frame: Sample, boundary: Boundary, now: Instant) -> Option<Ticket> {
        if !self.enabled {
            return None;
        }
        if self.track != frame.track || matches!(boundary, Boundary::Restart) {
            self.attempt += 1;
            self.track = frame.track;
            self.heard = 0.;
            self.counted = false;
            self.sample = None;
        }
        let track = self.track?;
        let limit = frame
            .duration
            .filter(|d| *d > 0.)
            .map_or(30., |d| (d * 0.5).min(30.));
        if !matches!(boundary, Boundary::Seek) {
            if let Some((at, position)) = self.sample {
                let elapsed = now.saturating_duration_since(at).as_secs_f64();
                let played = frame.position - position;
                // Ignore discontinuities and long gaps without playback samples.
                if elapsed <= 2. && played > 0. && played <= elapsed + 0.12 {
                    self.heard += played.min(elapsed);
                }
            }
        }
        self.sample = frame.playing.then_some((now, frame.position));
        if self.heard >= limit && !self.counted {
            self.counted = true;
            return Some(Ticket {
                track,
                epoch: self.epoch,
                attempt: self.attempt,
            });
        }
        None
    }
}

pub struct Ticket {
    track: i64,
    epoch: u64,
    attempt: u64,
}

impl Listening {
    pub fn observe(&self, frame: &crate::audio::Snapshot, boundary: Boundary) -> Option<Ticket> {
        self.0.lock().ok()?.observe(
            Sample {
                track: frame.library_id,
                duration: frame.duration(),
                position: frame.position,
                playing: frame.playing,
            },
            boundary,
            Instant::now(),
        )
    }
    pub fn persist(&self, db: &Connection, ticket: Ticket) -> Result<(), String> {
        let mut session = self.0.lock().map_err(|e| e.to_string())?;
        if ticket.epoch != session.epoch || !session.enabled {
            return Ok(());
        }
        let result=db.execute("INSERT INTO listening_history(track,played_at) SELECT id,unixepoch() FROM tracks WHERE id=?",[ticket.track]);
        if result.is_err() && ticket.attempt == session.attempt {
            session.counted = false;
        }
        result.map(|_| ()).map_err(db::error)
    }
}

pub fn save(db_path: std::path::PathBuf, app: tauri::AppHandle, ticket: Option<Ticket>) {
    use tauri::{Emitter, Manager};
    if let Some(ticket) = ticket {
        tauri::async_runtime::spawn_blocking(move || {
            let history = app.state::<Listening>();
            if let Ok(db) = db::connect(&db_path) {
                // A scan can hold the SQLite write lock. Retry on a subsequent sample.
                let _ = db.busy_timeout(std::time::Duration::from_millis(25));
                if history.persist(&db, ticket).is_ok() {
                    let _ = app.emit("listening-changed", ());
                }
            }
        });
    }
}

#[tauri::command]
pub fn listening_enabled(history: State<'_, Listening>, enabled: bool) -> Result<(), String> {
    let mut session = history.0.lock().map_err(|e| e.to_string())?;
    if session.enabled != enabled {
        *session = Session {
            enabled,
            epoch: session.epoch + 1,
            ..Session::default()
        };
    }
    Ok(())
}

#[derive(Serialize)]
pub struct HistoryRow {
    #[serde(flatten)]
    track: db::TrackRow,
    event: i64,
    played_at: i64,
}
fn page(db: &Connection, query: &str, offset: u32) -> rusqlite::Result<Vec<HistoryRow>> {
    let mut stmt = db.prepare(
        "SELECT t.id,title,artist,album,genre,year,duration,cover,h.id,played_at
      FROM listening_history h JOIN tracks t ON t.id=h.track WHERE instr(search,?)>0
      ORDER BY played_at DESC,h.id DESC LIMIT 61 OFFSET ?",
    )?;
    let rows = stmt.query_map(params![query.trim().to_lowercase(), offset], |r| {
        Ok(HistoryRow {
            track: db::read_track(r)?,
            event: r.get(8)?,
            played_at: r.get(9)?,
        })
    })?;
    rows.collect()
}
#[tauri::command]
pub async fn listening_page(
    library: State<'_, Library>,
    query: String,
    offset: u32,
) -> Result<Vec<HistoryRow>, String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        page(&db::connect(&path)?, &query, offset).map_err(db::error)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn listening_remove(
    app: tauri::AppHandle,
    library: State<'_, Library>,
    event: Option<i64>,
) -> Result<(), String> {
    use tauri::{Emitter, Manager};
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let history = app.state::<Listening>();
        let mut state = history.0.lock().map_err(|e| e.to_string())?;
        let db = db::connect(&path)?;
        db.busy_timeout(std::time::Duration::from_millis(25))
            .map_err(db::error)?;
        if let Some(id) = event {
            db.execute("DELETE FROM listening_history WHERE id=?", [id])
                .map_err(db::error)?;
        } else {
            db.execute("DELETE FROM listening_history", [])
                .map_err(db::error)?;
            state.epoch += 1;
        }
        let _ = app.emit("listening-changed", ());
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;
    #[test]
    fn threshold_ignores_seek_and_pause_and_records_a_repeat_separately() {
        let start = Instant::now();
        let mut tracker = Session {
            enabled: true,
            ..Default::default()
        };
        let mut observe = |position, playing, boundary, seconds| {
            tracker.observe(
                Sample {
                    track: Some(7),
                    duration: Some(8.),
                    position,
                    playing,
                },
                boundary,
                start + Duration::from_secs(seconds),
            )
        };
        assert!(observe(0., true, Boundary::Restart, 0).is_none());
        assert!(observe(1., false, Boundary::Sample, 1).is_none());
        assert!(observe(1., false, Boundary::Sample, 2).is_none());
        assert!(observe(7., false, Boundary::Seek, 3).is_none());
        assert!(observe(0., true, Boundary::Seek, 4).is_none());
        assert!(observe(1., true, Boundary::Sample, 5).is_none());
        assert!(observe(2., true, Boundary::Sample, 6).is_none());
        assert!(observe(3., true, Boundary::Sample, 7).is_some());
        assert!(observe(4., true, Boundary::Sample, 8).is_none());
        for pos in 0..4 {
            assert!(observe(
                pos as f64,
                true,
                if pos == 0 {
                    Boundary::Restart
                } else {
                    Boundary::Sample
                },
                9 + pos
            )
            .is_none());
        }
        assert!(observe(4., true, Boundary::Sample, 13).is_some());
    }
    #[test]
    fn long_tracks_need_only_thirty_seconds_and_disabled_sessions_skip_events() {
        let start = Instant::now();
        let mut tracker = Session::default();
        for (enabled, position) in [(false, 0), (false, 30)] {
            tracker.enabled = enabled;
            assert!(tracker
                .observe(
                    Sample {
                        track: Some(7),
                        duration: Some(240.),
                        position: position as f64,
                        playing: true
                    },
                    Boundary::Sample,
                    start + Duration::from_secs(position)
                )
                .is_none());
        }
        tracker.enabled = true;
        for position in 0..=30 {
            let frame = Sample {
                track: Some(9),
                duration: Some(240.),
                position: position as f64,
                playing: true,
            };
            assert_eq!(
                tracker
                    .observe(
                        frame,
                        Boundary::Sample,
                        start + Duration::from_secs(position)
                    )
                    .is_some(),
                position == 30
            );
        }
    }
}
