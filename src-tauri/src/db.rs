use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

pub fn connect(path: &Path) -> Result<Connection, String> {
    let db = Connection::open(path).map_err(error)?;
    db.busy_timeout(Duration::from_secs(5)).map_err(error)?;
    db.pragma_update(None, "foreign_keys", true)
        .map_err(error)?;
    Ok(db)
}

pub fn initialize(path: &Path) -> Result<(), String> {
    connect(path)?.execute_batch("
        PRAGMA journal_mode=WAL;
        BEGIN;
        CREATE TABLE IF NOT EXISTS roots (path TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS covers (id INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB UNIQUE NOT NULL);
        CREATE TABLE IF NOT EXISTS tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, album_artist TEXT NOT NULL,
            genre TEXT NOT NULL, year INTEGER, disc INTEGER, number INTEGER,
            duration REAL NOT NULL, cover INTEGER REFERENCES covers(id), search TEXT NOT NULL,
            modified TEXT NOT NULL, bytes INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS membership (
            root TEXT NOT NULL REFERENCES roots(path), track INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
            PRIMARY KEY (root, track)
        );
        CREATE INDEX IF NOT EXISTS track_membership ON membership (track);
        CREATE INDEX IF NOT EXISTS album_tracks ON tracks (album, album_artist);
        CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL);
        INSERT OR IGNORE INTO lists VALUES(1,'Очередь'),(2,'Избранное');
        CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY AUTOINCREMENT,list INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,track INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE, UNIQUE(list,track));
        CREATE TABLE IF NOT EXISTS last_track(slot INTEGER PRIMARY KEY CHECK(slot=1),path TEXT NOT NULL,track INTEGER REFERENCES tracks(id) ON DELETE SET NULL);
        CREATE TABLE IF NOT EXISTS removed_queue_position(slot INTEGER PRIMARY KEY CHECK(slot=1),track INTEGER NOT NULL,position INTEGER NOT NULL);
        CREATE TRIGGER IF NOT EXISTS remember_removed_queue_position BEFORE DELETE ON entries
        WHEN OLD.list=1 AND OLD.track=(SELECT track FROM last_track WHERE slot=1)
        BEGIN INSERT OR REPLACE INTO removed_queue_position VALUES(1,OLD.track,OLD.id); END;
        CREATE TRIGGER IF NOT EXISTS reset_queue_position AFTER INSERT ON last_track
        BEGIN DELETE FROM removed_queue_position; END;
        PRAGMA user_version=3;
        COMMIT;
    ").map_err(error)
}

pub fn error(e: rusqlite::Error) -> String {
    format!("Ошибка медиатеки: {e}")
}

pub fn track_path(db: &Connection, id: i64) -> Result<PathBuf, String> {
    db.query_one("SELECT path FROM tracks WHERE id=?1", [id], |r| {
        r.get::<_, String>(0)
    })
    .map(PathBuf::from)
    .map_err(error)
}

pub fn cover(db: &Connection, id: i64) -> Result<Vec<u8>, String> {
    db.query_one("SELECT data FROM covers WHERE id=?1", [id], |r| r.get(0))
        .map_err(error)
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sort {
    Title,
    Artist,
    Album,
    Genre,
    Year,
}

#[derive(Serialize)]
pub struct TrackRow {
    id: i64,
    pub title: String,
    pub artist: String,
    album: String,
    genre: String,
    year: Option<u32>,
    duration: f64,
    pub cover: Option<i64>,
}

#[derive(Serialize)]
pub struct Album {
    pub title: String,
    pub artist: String,
    pub cover: Option<i64>,
    pub count: u32,
}

pub fn tracks(
    db: &Connection,
    query: String,
    album: Option<(String, String)>,
    sort: Sort,
    offset: u32,
) -> Result<Vec<TrackRow>, String> {
    let order = track_order(sort, album.is_some());
    let (album, artist) = album.map_or((None, None), |(a, b)| (Some(a), Some(b)));
    let mut statement = db
        .prepare(&format!(
            "SELECT id,title,artist,album,genre,year,duration,cover FROM tracks
        WHERE instr(search,?1)>0 AND (?2 IS NULL OR (album=?2 AND album_artist=?3))
        ORDER BY {order}, id LIMIT 61 OFFSET ?4"
        ))
        .map_err(error)?;
    let rows = statement
        .query_map(
            params![query.trim().to_lowercase(), album, artist, offset],
            read_track,
        )
        .map_err(error)?;
    rows.collect::<Result<_, _>>().map_err(error)
}

pub fn albums(db: &Connection, query: String, offset: u32) -> Result<Vec<Album>, String> {
    let mut statement = db.prepare("SELECT album,album_artist,MAX(cover),COUNT(*) FROM tracks
        WHERE instr(search,?1)>0 GROUP BY album,album_artist
        ORDER BY album COLLATE NOCASE,album_artist COLLATE NOCASE,album,album_artist LIMIT 61 OFFSET ?2").map_err(error)?;
    let rows = statement
        .query_map(params![query.trim().to_lowercase(), offset], |r| {
            Ok(Album {
                title: r.get(0)?,
                artist: r.get(1)?,
                cover: r.get(2)?,
                count: r.get(3)?,
            })
        })
        .map_err(error)?;
    rows.collect::<Result<_, _>>().map_err(error)
}

pub fn known_track(
    db: &Connection,
    path: &str,
    modified: &str,
    bytes: i64,
) -> rusqlite::Result<Option<i64>> {
    db.query_row(
        "SELECT id FROM tracks WHERE path=?1 AND modified=?2 AND bytes=?3",
        params![path, modified, bytes],
        |r| r.get(0),
    )
    .optional()
}

pub fn read_track(r: &rusqlite::Row<'_>) -> rusqlite::Result<TrackRow> {
    Ok(TrackRow {
        id: r.get(0)?,
        title: r.get(1)?,
        artist: r.get(2)?,
        album: r.get(3)?,
        genre: r.get(4)?,
        year: r.get(5)?,
        duration: r.get(6)?,
        cover: r.get(7)?,
    })
}

pub fn track_order(sort: Sort, in_album: bool) -> &'static str {
    match sort {
        Sort::Title if in_album => "disc, number, title COLLATE NOCASE",
        Sort::Title => "title COLLATE NOCASE",
        Sort::Artist => "artist COLLATE NOCASE, title COLLATE NOCASE",
        Sort::Album => "album COLLATE NOCASE, album_artist COLLATE NOCASE, disc, number",
        Sort::Genre => "genre COLLATE NOCASE, title COLLATE NOCASE",
        Sort::Year => "year DESC, album COLLATE NOCASE, disc, number",
    }
}
