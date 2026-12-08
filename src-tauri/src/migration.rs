use crate::db::{connect, error};
use rusqlite::{Connection, TransactionBehavior};
use std::{fs::OpenOptions, path::Path};

const V4: &str = include_str!("library_v4.sql");

fn integrity(db: &Connection) -> Result<(), String> {
    let result: String = db
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(error)?;
    if result != "ok"
        || db
            .prepare("PRAGMA foreign_key_check")
            .map_err(error)?
            .exists([])
            .map_err(error)?
    {
        return Err(format!("Library integrity check failed: {result}"));
    }
    Ok(())
}

pub fn initialize(path: &Path) -> Result<(), String> {
    let mut db = connect(path)?;
    let version = |db: &Connection| {
        db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
            .map_err(error)
    };
    if version(&db)? == 4 {
        return Ok(());
    }
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(error)?;
    match version(&tx)? {
        4 => return Ok(()),
        0 if !tx
            .prepare("SELECT 1 FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'")
            .map_err(error)?
            .exists([])
            .map_err(error)? =>
        {
            tx.execute_batch(include_str!("library_v3.sql"))
                .map_err(error)?;
        }
        3 => {
            // Reserve a new sibling on each attempt. A separate reader includes committed WAL pages.
            let mut attempt = 0;
            let backup = loop {
                let name = path.with_extension(format!("v3-backup-{attempt}.sqlite"));
                match OpenOptions::new().write(true).create_new(true).open(&name) {
                    Ok(_) => break name,
                    Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => attempt += 1,
                    Err(e) => return Err(e.to_string()),
                }
            };
            connect(path)?
                .execute(
                    "VACUUM INTO ?1",
                    [backup.to_str().ok_or("Invalid backup path")?],
                )
                .map_err(error)?;
            integrity(&connect(&backup)?)?;
        }
        other => return Err(format!("Unsupported library schema: {other}")),
    }
    tx.execute_batch(V4).map_err(error)?;
    {
        let mut read = tx
            .prepare("SELECT id,path,modified FROM tracks")
            .map_err(error)?;
        let mut update = tx
            .prepare("UPDATE tracks SET folder=?1,format=?2,modified_at=?4 WHERE id=?3")
            .map_err(error)?;
        let mut rows = read.query([]).map_err(error)?;
        while let Some(row) = rows.next().map_err(error)? {
            let path: String = row.get(1).map_err(error)?;
            let stamp: String = row.get(2).map_err(error)?;
            let seconds = stamp
                .strip_prefix("SystemTime { intervals: ")
                .and_then(|v| v.strip_suffix(" }"))
                .and_then(|v| v.parse::<u64>().ok())
                .map(|ticks| (ticks / 10_000_000) as i64 - 11_644_473_600);
            let (folder, format) = location(Path::new(&path));
            update
                .execute(rusqlite::params![
                    folder,
                    format,
                    row.get::<_, i64>(0).map_err(error)?,
                    seconds
                ])
                .map_err(error)?;
        }
    }
    integrity(&tx)?;
    tx.commit().map_err(error)?;
    db.execute_batch("PRAGMA journal_mode=WAL").map_err(error)
}

pub fn location(path: &Path) -> (&str, String) {
    (
        path.parent().and_then(Path::to_str).unwrap_or(""),
        path.extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase(),
    )
}
