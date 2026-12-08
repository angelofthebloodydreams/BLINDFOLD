use crate::file_identity::{audio_hash, file_key};
use crate::{db, metadata};
use rusqlite::{params, Connection};
use serde::Serialize;
use std::{
    collections::{BTreeSet, HashMap, HashSet},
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
        modified_at: i64,
        bytes: i64,
        key: Option<String>,
        hash: Vec<u8>,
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
        let mut observed: HashMap<String, HashSet<String>> = HashMap::new();
        for root in &mut discovered {
            let mut files = Vec::with_capacity(root.files.len());
            for file in std::mem::take(&mut root.files) {
                self.check_cancelled()?;
                if let Some((path, modified, modified_at, bytes, key)) = file_stamp(&file) {
                    if let Some(k) = &key {
                        observed.entry(k.clone()).or_default().insert(path.clone());
                    }
                    if let Some(id) = db::known_track(&db, &path, &modified, bytes, key.as_deref())
                        .map_err(db::error)?
                    {
                        files.push(FileUpdate::Unchanged(id));
                    } else if let (Ok(tags), Some(hash)) = (
                        metadata::read(&file),
                        audio_hash(&file, || self.check_cancelled())?,
                    ) {
                        if file_stamp(&file)
                            != Some((
                                path.clone(),
                                modified.clone(),
                                modified_at,
                                bytes,
                                key.clone(),
                            ))
                        {
                            root.complete = false;
                            report.skipped += 1;
                            report.processed += 1;
                            continue;
                        }
                        files.push(FileUpdate::Read {
                            path,
                            modified,
                            modified_at,
                            bytes,
                            key,
                            hash,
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
        let complete: Vec<_> = discovered
            .iter()
            .filter(|r| r.complete)
            .map(|r| PathBuf::from(&r.path))
            .collect();
        // Resolve unique native moves before a replacement at the old name is indexed.
        for file in updates.iter().flatten() {
            self.check_cancelled()?;
            if let FileUpdate::Read {
                path, key, hash, ..
            } = file
            {
                recognize_move(&tx, path, key.as_deref(), hash, &complete, &observed)
                    .map_err(db::error)?;
            }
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
                        modified_at,
                        bytes,
                        key,
                        hash,
                        tags,
                    } => {
                        if tx.prepare_cached("SELECT 1 FROM tracks WHERE path=?1 AND audio_hash IS NOT NULL AND audio_hash<>?2").map_err(db::error)?.exists(params![path,hash]).map_err(db::error)? {
                            tx.execute("DELETE FROM last_track WHERE track=(SELECT id FROM tracks WHERE path=?)",[&path]).map_err(db::error)?;
                            tx.execute("DELETE FROM tracks WHERE path=?",[&path]).map_err(db::error)?;
                        }
                        upsert(
                            &tx,
                            &path,
                            &modified,
                            modified_at,
                            bytes,
                            *tags,
                            key.as_deref(),
                            &hash,
                        )
                        .map_err(db::error)?
                    }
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
        tx.execute("DELETE FROM last_track WHERE track IN (SELECT id FROM tracks WHERE NOT EXISTS (SELECT 1 FROM membership WHERE membership.track=tracks.id))",[]).map_err(db::error)?;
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

fn file_stamp(path: &Path) -> Option<(String, String, i64, i64, Option<String>)> {
    let file = File::open(path).ok()?;
    let stat = file.metadata().ok()?;
    Some((
        path.to_str()?.to_owned(),
        format!("{:?}", stat.modified().ok()?),
        (std::os::windows::fs::MetadataExt::last_write_time(&stat) / 10_000_000) as i64
            - 11_644_473_600,
        i64::try_from(stat.len()).ok()?,
        file_key(&file),
    ))
}

fn recognize_move(
    db: &Connection,
    path: &str,
    key: Option<&str>,
    hash: &[u8],
    complete: &[PathBuf],
    observed: &HashMap<String, HashSet<String>>,
) -> rusqlite::Result<()> {
    let Some(key) = key else { return Ok(()) };
    if observed.get(key).map(HashSet::len) != Some(1) {
        return Ok(());
    }
    let mut statement =
        db.prepare_cached("SELECT id,path,audio_hash FROM tracks WHERE file_key=? LIMIT 2")?;
    let mut rows = statement.query([key])?;
    let Some(row) = rows.next()? else {
        return Ok(());
    };
    let id: i64 = row.get(0)?;
    let old: String = row.get(1)?;
    let saved: Option<Vec<u8>> = row.get(2)?;
    if rows.next()?.is_some() || saved.as_deref() != Some(hash) {
        return Ok(());
    }
    if old == path
        || db
            .prepare_cached("SELECT 1 FROM tracks WHERE path=?")?
            .exists([path])?
    {
        return Ok(());
    }
    let old_path = Path::new(&old);
    let gone = match File::open(old_path) {
        Ok(file) => {
            file_key(&file).is_some_and(|actual| actual != key) || old.eq_ignore_ascii_case(path)
        }
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    };
    if complete
        .iter()
        .any(|root| old_path.starts_with(root) && root.is_dir())
        && gone
    {
        db.execute("UPDATE tracks SET path=? WHERE id=?", params![path, id])?;
        db.execute(
            "UPDATE last_track SET path=? WHERE track=?",
            params![path, id],
        )?;
    }
    Ok(())
}

fn upsert(
    db: &Connection,
    path: &str,
    modified: &str,
    modified_at: i64,
    bytes: i64,
    tags: metadata::Metadata,
    key: Option<&str>,
    hash: &[u8],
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
    let folder = Path::new(path).parent().and_then(Path::to_str);
    db.query_one("INSERT INTO tracks(path,title,artist,album,album_artist,genre,year,disc,number,duration,cover,search,modified,bytes,file_key,audio_hash,folder,format,added_at,modified_at)
        VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,unixepoch(),?19)
        ON CONFLICT(path) DO UPDATE SET title=excluded.title,artist=excluded.artist,album=excluded.album,
        album_artist=excluded.album_artist,genre=excluded.genre,year=excluded.year,disc=excluded.disc,
        number=excluded.number,duration=excluded.duration,cover=excluded.cover,search=excluded.search,
        modified=excluded.modified,bytes=excluded.bytes,file_key=excluded.file_key,audio_hash=excluded.audio_hash,folder=excluded.folder,format=excluded.format,modified_at=excluded.modified_at RETURNING id",
        params![path,tags.title,tags.artist,tags.album,tags.album_artist,tags.genre,tags.year,tags.disc,
            tags.number,tags.duration,cover,search,modified,bytes,key,hash,folder,tags.format,modified_at], |r| r.get(0))
}

#[cfg(test)]
#[path = "library_tests.rs"]
mod tests;
