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
    crate::catalog::register_functions(&db).map_err(error)?;
    Ok(db)
}

pub fn initialize(path: &Path) -> Result<(), String> {
    crate::migration::initialize(path)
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
    Recent,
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
    key: Option<&str>,
) -> rusqlite::Result<Option<i64>> {
    db.query_row(
        "SELECT id FROM tracks WHERE path=?1 AND modified=?2 AND bytes=?3 AND file_key IS ?4 AND audio_hash IS NOT NULL",
        params![path, modified, bytes,key],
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
        Sort::Title if in_album => "disc IS NULL, disc, number IS NULL, number, title COLLATE NOCASE",
        Sort::Title => "title COLLATE NOCASE",
        Sort::Artist => "artist COLLATE NOCASE, title COLLATE NOCASE",
        Sort::Album => "album COLLATE NOCASE, album_artist COLLATE NOCASE, disc, number",
        Sort::Genre => "genre COLLATE NOCASE, title COLLATE NOCASE",
        Sort::Recent => "added_at DESC",
        Sort::Year => "year DESC, album COLLATE NOCASE, disc, number",
    }
}
