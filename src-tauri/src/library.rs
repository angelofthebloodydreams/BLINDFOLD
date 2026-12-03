use crate::{db, metadata};
use rodio::Decoder;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{
    collections::BTreeSet,
    fs::File,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU8, Ordering},
    time::{Duration, Instant},
};
use walkdir::WalkDir;

const IDLE: u8 = 0;
const SCANNING: u8 = 1;
const CANCELLED: u8 = 2;
const COMMITTING: u8 = 3;

pub struct Library {
    pub path: PathBuf,
    scan: AtomicU8,
}

#[derive(Clone, Default, Serialize)]
pub struct ScanReport {
    pub processed: usize,
    indexed: u64,
    skipped: u64,
    unavailable: u32,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ScanStage {
    Discovering,
    Reading,
    Saving,
}

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum ScanEvent {
    Progress {
        stage: ScanStage,
        processed: usize,
        total: Option<usize>,
        found: usize,
    },
    Completed {
        report: ScanReport,
    },
    Cancelled,
    Failed {
        error: String,
    },
}

struct Root {
    path: String,
    files: Vec<PathBuf>,
    complete: bool,
}

enum FileUpdate {
    Unchanged(i64),
    Unreadable(String),
    Read {
        path: String,
        modified: String,
        bytes: i64,
        tags: Box<metadata::Metadata>,
    },
}

pub struct ScanJob<'a>(&'a Library);

impl Drop for ScanJob<'_> {
    fn drop(&mut self) {
        self.0.scan.store(IDLE, Ordering::Release);
    }
}

impl Library {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            scan: AtomicU8::new(IDLE),
        }
    }

    pub fn begin_scan(&self) -> Result<ScanJob<'_>, String> {
        self.scan
            .compare_exchange(IDLE, SCANNING, Ordering::AcqRel, Ordering::Acquire)
            .map_err(|_| "Сканирование уже выполняется".to_owned())?;
        Ok(ScanJob(self))
    }

    pub fn cancel_scan(&self) -> bool {
        self.scan
            .compare_exchange(SCANNING, CANCELLED, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
    }

    #[cfg(test)]
    fn scan(&self, added: Option<PathBuf>) -> Result<ScanReport, String> {
        self.scan_paths(added.into_iter().collect())
    }

    #[cfg(test)]
    fn scan_paths(&self, paths: Vec<PathBuf>) -> Result<ScanReport, String> {
        self.begin_scan()?.index(paths, |_| {})
    }
}

impl ScanJob<'_> {
    pub fn run(self, paths: Vec<PathBuf>, emit: impl Fn(ScanEvent)) {
        let result = self.index(paths, &emit);
        emit(match result {
            Ok(report) => ScanEvent::Completed { report },
            Err(_) if self.0.scan.load(Ordering::Acquire) == CANCELLED => ScanEvent::Cancelled,
            Err(error) => ScanEvent::Failed { error },
        });
    }

    fn check_cancelled(&self) -> Result<(), String> {
        if self.0.scan.load(Ordering::Acquire) == CANCELLED {
            return Err("Сканирование отменено".into());
        }
        Ok(())
    }

    fn index(&self, paths: Vec<PathBuf>, emit: impl Fn(ScanEvent)) -> Result<ScanReport, String> {
        let mut last_emit = Instant::now();
        let mut progress = |stage, processed, total, found, force| {
            if force || last_emit.elapsed() >= Duration::from_millis(100) {
                last_emit = Instant::now();
                emit(ScanEvent::Progress {
                    stage,
                    processed,
                    total,
                    found,
                });
            }
        };
        progress(ScanStage::Discovering, 0, None, 0, true);
        let mut db = db::connect(&self.0.path)?;
        let added = paths
            .into_iter()
            .map(|path| {
                self.check_cancelled()?;
                path.canonicalize()
                    .map(|p| p.to_string_lossy().into_owned())
                    .map_err(|e| format!("Папка недоступна: {e}"))
            })
            .collect::<Result<Vec<_>, _>>()?;
        let mut roots = {
            let mut query = db.prepare("SELECT path FROM roots").map_err(db::error)?;
            let rows = query
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(db::error)?;
            rows.collect::<Result<BTreeSet<_>, _>>()
                .map_err(db::error)?
        };
        roots.extend(added.iter().cloned());

        let mut report = ScanReport::default();
        let mut found = 0;
        let mut discovered = Vec::new();
        for path in roots {
            self.check_cancelled()?;
            if !Path::new(&path).exists() {
                report.unavailable += 1;
                continue;
            }
            let mut root = Root {
                path,
                files: Vec::new(),
                complete: true,
            };
            for entry in WalkDir::new(&root.path).follow_links(false) {
                self.check_cancelled()?;
                match entry {
                    Ok(entry) if entry.file_type().is_file() && supported(entry.path()) => {
                        root.files.push(entry.into_path());
                        found += 1;
                    }
                    Ok(_) => {}
                    Err(_) => {
                        root.complete = false;
                        report.skipped += 1;
                    }
                }
                progress(ScanStage::Discovering, 0, None, found, false);
            }
            discovered.push(root);
        }

        // Decode tags before taking a write lock, so the player can still use the library.
        progress(ScanStage::Reading, 0, Some(found), found, true);
        let mut updates = Vec::with_capacity(discovered.len());
        for root in &mut discovered {
            let mut files = Vec::with_capacity(root.files.len());
            for file in std::mem::take(&mut root.files) {
                self.check_cancelled()?;
                if let Some((path, modified, bytes)) = file_stamp(&file) {
                    if let Some(id) =
                        db::known_track(&db, &path, &modified, bytes).map_err(db::error)?
                    {
                        files.push(FileUpdate::Unchanged(id));
                    } else if let Some(tags) = readable_metadata(&file) {
                        files.push(FileUpdate::Read {
                            path,
                            modified,
                            bytes,
                            tags: Box::new(tags),
                        });
                    } else {
                        report.skipped += 1;
                        files.push(FileUpdate::Unreadable(path));
                    }
                } else {
                    root.complete = false;
                    report.skipped += 1;
                }
                report.processed += 1;
                progress(
                    ScanStage::Reading,
                    report.processed,
                    Some(found),
                    found,
                    false,
                );
            }
            updates.push(files);
        }

        self.check_cancelled()?;
        progress(
            ScanStage::Saving,
            report.processed,
            Some(found),
            found,
            true,
        );
        let tx = db.transaction().map_err(db::error)?;
        tx.execute_batch("CREATE TEMP TABLE seen (id INTEGER PRIMARY KEY);")
            .map_err(db::error)?;
        for path in added {
            tx.execute("INSERT OR IGNORE INTO roots VALUES (?1)", [path])
                .map_err(db::error)?;
        }
        for (root, files) in discovered.into_iter().zip(updates) {
            self.check_cancelled()?;
            tx.execute("DELETE FROM seen", []).map_err(db::error)?;
            for file in files {
                self.check_cancelled()?;
                let id = match file {
                    FileUpdate::Unchanged(id) => id,
                    FileUpdate::Read {
                        path,
                        modified,
                        bytes,
                        tags,
                    } => upsert(&tx, &path, &modified, bytes, *tags).map_err(db::error)?,
                    FileUpdate::Unreadable(path) => {
                        // Keep the existing track and its list memberships during a tag rewrite.
                        tx.execute(
                            "INSERT OR IGNORE INTO seen SELECT id FROM tracks WHERE path=?1",
                            [path],
                        )
                        .map_err(db::error)?;
                        continue;
                    }
                };
                tx.execute("INSERT OR IGNORE INTO seen VALUES (?1)", [id])
                    .map_err(db::error)?;
                report.indexed += tx
                    .execute(
                        "INSERT OR IGNORE INTO membership VALUES (?1,?2)",
                        params![root.path, id],
                    )
                    .map_err(db::error)? as u64;
            }
            if root.complete && Path::new(&root.path).exists() {
                tx.execute(
                    "DELETE FROM membership WHERE root=?1 AND track NOT IN (SELECT id FROM seen)",
                    [&root.path],
                )
                .map_err(db::error)?;
            }
        }
        tx.execute("DELETE FROM tracks WHERE NOT EXISTS (SELECT 1 FROM membership m WHERE m.track=tracks.id)", []).map_err(db::error)?;
        tx.execute(
            "DELETE FROM covers WHERE NOT EXISTS (SELECT 1 FROM tracks WHERE cover=covers.id)",
            [],
        )
        .map_err(db::error)?;
        // A successful cancel is always followed by rollback, including during saving.
        self.0
            .scan
            .compare_exchange(SCANNING, COMMITTING, Ordering::AcqRel, Ordering::Acquire)
            .map_err(|_| "Сканирование отменено".to_owned())?;
        tx.commit().map_err(db::error)?;
        Ok(report)
    }
}

fn supported(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            ["flac", "mp3", "wav"]
                .iter()
                .any(|candidate| ext.eq_ignore_ascii_case(candidate))
        })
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
