use crate::{db, metadata};
use rodio::Decoder;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{
    fs::File,
    path::{Path, PathBuf},
    sync::Mutex,
};
use walkdir::WalkDir;

pub struct Library {
    pub path: PathBuf,
    scan: Mutex<()>,
}

#[derive(Default, Serialize)]
pub struct ScanReport {
    indexed: u64,
    skipped: u64,
    unavailable: u32,
}

impl Library {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            scan: Mutex::new(()),
        }
    }

    pub fn scan(&self, added: Option<PathBuf>) -> Result<ScanReport, String> {
        self.scan_paths(added.into_iter().collect())
    }
    pub fn scan_paths(&self, paths: Vec<PathBuf>) -> Result<ScanReport, String> {
        let _guard = self
            .scan
            .lock()
            .map_err(|_| "Ошибка состояния сканирования")?;
        let mut db = db::connect(&self.path)?;
        for path in paths {
            let root = path
                .canonicalize()
                .map_err(|e| format!("Папка недоступна: {e}"))?;
            db.execute(
                "INSERT OR IGNORE INTO roots VALUES (?1)",
                [root.to_string_lossy().as_ref()],
            )
            .map_err(db::error)?;
        }
        let roots = {
            let mut stmt = db
                .prepare("SELECT path FROM roots ORDER BY path")
                .map_err(db::error)?;
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(db::error)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(db::error)?
        };
        let mut report = ScanReport::default();
        for root in roots {
            scan_root(&mut db, &root, &mut report)?;
        }
        Ok(report)
    }
}

fn scan_root(db: &mut Connection, root: &str, report: &mut ScanReport) -> Result<(), String> {
    if !Path::new(root).exists() {
        report.unavailable += 1;
        return Ok(());
    }
    let tx = db.transaction().map_err(db::error)?;
    tx.execute_batch(
        "CREATE TEMP TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY); DELETE FROM seen;",
    )
    .map_err(db::error)?;
    let mut complete = true;
    for entry in WalkDir::new(root).follow_links(false) {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => {
                complete = false;
                report.skipped += 1;
                continue;
            }
        };
        let path = entry.path();
        if !entry.file_type().is_file()
            || !path
                .extension()
                .and_then(|x| x.to_str())
                .is_some_and(|ext| {
                    ["flac", "mp3", "wav"]
                        .iter()
                        .any(|candidate| ext.eq_ignore_ascii_case(candidate))
                })
        {
            continue;
        }
        let Some((path, modified, bytes)) = file_stamp(path) else {
            complete = false;
            report.skipped += 1;
            continue;
        };
        let id = match db::known_track(&tx, &path, &modified, bytes).map_err(db::error)? {
            Some(id) => id,
            None => {
                let Some(tags) = readable_metadata(Path::new(&path)) else {
                    report.skipped += 1;
                    continue;
                };
                upsert(&tx, &path, &modified, bytes, tags).map_err(db::error)?
            }
        };
        tx.execute("INSERT OR IGNORE INTO seen VALUES (?1)", [id])
            .map_err(db::error)?;
        report.indexed += tx
            .execute(
                "INSERT OR IGNORE INTO membership VALUES (?1,?2)",
                params![root, id],
            )
            .map_err(db::error)? as u64;
    }
    if complete {
        tx.execute(
            "DELETE FROM membership WHERE root=?1 AND track NOT IN (SELECT id FROM seen)",
            [root],
        )
        .map_err(db::error)?;
        tx.execute("DELETE FROM tracks WHERE NOT EXISTS (SELECT 1 FROM membership m WHERE m.track=tracks.id)", []).map_err(db::error)?;
    }
    tx.execute(
        "DELETE FROM covers WHERE NOT EXISTS (SELECT 1 FROM tracks WHERE cover=covers.id)",
        [],
    )
    .map_err(db::error)?;
    tx.commit().map_err(db::error)
}

fn file_stamp(path: &Path) -> Option<(String, String, i64)> {
    let stat = path.metadata().ok()?;
    Some((
        path.to_str()?.to_owned(),
        format!("{:?}", stat.modified().ok()?),
        i64::try_from(stat.len()).ok()?,
    ))
}

fn readable_metadata(path: &Path) -> Option<metadata::Metadata> {
    let mut decoder = Decoder::try_from(File::open(path).ok()?).ok()?;
    decoder.next()?;
    metadata::read(path).ok()
}

fn upsert(
    db: &Connection,
    path: &str,
    modified: &str,
    bytes: i64,
    tags: metadata::Metadata,
) -> rusqlite::Result<i64> {
    let cover = if let Some(data) = tags.cover {
        db.execute("INSERT OR IGNORE INTO covers(data) VALUES (?1)", [&data])?;
        Some(
            db.query_one("SELECT id FROM covers WHERE data=?1", [&data], |r| {
                r.get::<_, i64>(0)
            })?,
        )
    } else {
        None
    };
    let year = tags.year.map(|year| year.to_string()).unwrap_or_default();
    let search = format!(
        "{} {} {} {} {} {}",
        tags.title, tags.artist, tags.album, tags.album_artist, tags.genre, year
    )
    .to_lowercase();
    db.query_one("INSERT INTO tracks(path,title,artist,album,album_artist,genre,year,disc,number,duration,cover,search,modified,bytes)
        VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)
        ON CONFLICT(path) DO UPDATE SET title=excluded.title,artist=excluded.artist,album=excluded.album,
        album_artist=excluded.album_artist,genre=excluded.genre,year=excluded.year,disc=excluded.disc,
        number=excluded.number,duration=excluded.duration,cover=excluded.cover,search=excluded.search,
        modified=excluded.modified,bytes=excluded.bytes RETURNING id",
        params![path,tags.title,tags.artist,tags.album,tags.album_artist,tags.genre,tags.year,tags.disc,
            tags.number,tags.duration,cover,search,modified,bytes], |r| r.get(0))
}

#[cfg(test)]
#[path = "library_tests.rs"]
mod tests;
