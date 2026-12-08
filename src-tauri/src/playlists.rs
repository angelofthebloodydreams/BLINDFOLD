use crate::{db, library::Library};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, io::Read, path::Path};
use tauri::State;

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Selection {
    query: String,
    all: bool,
    ids: Vec<i64>,
    excluded: Vec<i64>,
    range: Option<(i64, i64)>,
}

fn ordered(db: &Connection, list: i64, query: &str) -> rusqlite::Result<Vec<i64>> {
    let mut statement = db.prepare("SELECT track FROM entries JOIN tracks ON tracks.id=track WHERE list=?1 AND instr(search,?2)>0 ORDER BY entries.id")?;
    let rows = statement.query_map(params![list, query.trim().to_lowercase()], |row| row.get(0))?;
    rows.collect()
}

impl Selection {
    fn tracks(&self, db: &Connection, list: i64) -> rusqlite::Result<Vec<i64>> {
        let ordered = ordered(db, list, &self.query)?;
        let ids: HashSet<_> = self.ids.iter().copied().collect();
        let excluded: HashSet<_> = self.excluded.iter().copied().collect();
        let range = self.range.and_then(|(a, b)| {
            let a = ordered.iter().position(|id| *id == a)?;
            let b = ordered.iter().position(|id| *id == b)?;
            Some(a.min(b)..=a.max(b))
        });
        Ok(ordered
            .into_iter()
            .enumerate()
            .filter_map(|(i, id)| {
                ((self.all || ids.contains(&id) || range.as_ref().is_some_and(|r| r.contains(&i)))
                    && !excluded.contains(&id))
                .then_some(id)
            })
            .collect())
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Batch {
    Remove,
    Copy(i64),
    Move(i64),
}

fn valid_list(db: &Connection, list: i64, personal: bool) -> Result<(), String> {
    if (personal && list <= 2)
        || !db
            .prepare("SELECT 1 FROM lists WHERE id=?")
            .map_err(db::error)?
            .exists([list])
            .map_err(db::error)?
    {
        return Err("Проверьте название и выбранный плейлист".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn playlist_batch(
    library: State<'_, Library>,
    list: i64,
    selection: Selection,
    action: Batch,
) -> Result<usize, String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        apply_batch(&mut db::connect(&path)?, list, selection, action)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn apply_batch(
    db: &mut Connection,
    list: i64,
    selection: Selection,
    action: Batch,
) -> Result<usize, String> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(db::error)?;
    valid_list(&tx, list, !matches!(action, Batch::Copy(_)))?;
    let destination = match action {
        Batch::Copy(dest) | Batch::Move(dest) => Some(dest),
        Batch::Remove => None,
    };
    if let Some(dest) = destination {
        valid_list(&tx, dest, matches!(action, Batch::Move(_)))?;
        if dest == list {
            return Err("Проверьте название и выбранный плейлист".into());
        }
    }
    let tracks = selection.tracks(&tx, list).map_err(db::error)?;
    {
        let mut add = tx
            .prepare("INSERT OR IGNORE INTO entries(list,track) VALUES(?,?)")
            .map_err(db::error)?;
        let mut remove = tx
            .prepare("DELETE FROM entries WHERE list=? AND track=?")
            .map_err(db::error)?;
        for id in &tracks {
            if let Some(dest) = destination {
                add.execute(params![dest, id]).map_err(db::error)?;
            }
            if !matches!(action, Batch::Copy(_)) {
                remove.execute(params![list, id]).map_err(db::error)?;
            }
        }
    }
    tx.commit().map_err(db::error)?;
    Ok(tracks.len())
}

#[tauri::command]
pub async fn playlist_reorder(
    library: State<'_, Library>,
    list: i64,
    track: i64,
    target: i64,
    after: bool,
) -> Result<(), String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        reorder(&mut db::connect(&path)?, list, track, target, after)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn reorder(
    db: &mut Connection,
    list: i64,
    track: i64,
    target: i64,
    after: bool,
) -> Result<(), String> {
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(db::error)?;
    valid_list(&tx, list, true)?;
    let mut ids = ordered(&tx, list, "").map_err(db::error)?;
    if track == target {
        return Ok(());
    }
    let old = ids
        .iter()
        .position(|id| *id == track)
        .ok_or("Трек отсутствует в плейлисте")?;
    ids.remove(old);
    let at = ids
        .iter()
        .position(|id| *id == target)
        .ok_or("Трек отсутствует в плейлисте")?;
    ids.insert(at + usize::from(after), track);
    tx.execute("DELETE FROM entries WHERE list=?", [list])
        .map_err(db::error)?;
    {
        let mut insert = tx
            .prepare("INSERT INTO entries(list,track) VALUES(?,?)")
            .map_err(db::error)?;
        for id in ids {
            insert.execute(params![list, id]).map_err(db::error)?;
        }
    }
    tx.commit().map_err(db::error)
}

fn plain_path(path: &str) -> String {
    path.strip_prefix(r"\\?\UNC\")
        .map(|v| format!(r"\\{v}"))
        .or_else(|| path.strip_prefix(r"\\?\").map(str::to_owned))
        .unwrap_or_else(|| path.to_owned())
}
#[derive(Serialize)]
pub struct Imported {
    name: String,
    added: usize,
    missing: usize,
    duplicates: usize,
}

fn import(db: &mut Connection, file: &Path) -> Result<Imported, String> {
    let mut raw = Vec::new();
    std::fs::File::open(file)
        .map_err(|e| e.to_string())?
        .take(16 * 1024 * 1024 + 1)
        .read_to_end(&mut raw)
        .map_err(|e| e.to_string())?;
    if raw.len() > 16 * 1024 * 1024 {
        return Err("Файл плейлиста слишком большой".into());
    }
    let text = if raw.starts_with(&[0xff, 0xfe]) || raw.starts_with(&[0xfe, 0xff]) {
        if raw.len() % 2 != 0 {
            return Err("Неподдерживаемая кодировка плейлиста".into());
        }
        let little = raw[0] == 0xff;
        let words: Vec<_> = raw[2..]
            .chunks_exact(2)
            .map(|p| {
                if little {
                    u16::from_le_bytes([p[0], p[1]])
                } else {
                    u16::from_be_bytes([p[0], p[1]])
                }
            })
            .collect();
        String::from_utf16(&words).map_err(|_| "Неподдерживаемая кодировка плейлиста")?
    } else {
        String::from_utf8(raw).map_err(|_| "Неподдерживаемая кодировка плейлиста")?
    };
    let parent = file
        .parent()
        .ok_or("Не удалось определить папку плейлиста")?;
    let name = file
        .file_stem()
        .and_then(|v| v.to_str())
        .filter(|v| !v.is_empty())
        .unwrap_or("M3U")
        .to_owned();
    let mut paths = Vec::new();
    let mut missing = 0;
    for line in text
        .trim_start_matches('\u{feff}')
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
    {
        let line = line
            .strip_prefix('"')
            .and_then(|v| v.strip_suffix('"'))
            .unwrap_or(line);
        let path = Path::new(line);
        use std::path::{Component, Prefix};
        let remote = matches!(path.components().next(),Some(Component::Prefix(p)) if !matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)));
        if line.contains("://")
            || remote
            || (path.has_root() && !path.is_absolute())
            || (!path.is_absolute()
                && matches!(path.components().next(), Some(Component::Prefix(_))))
        {
            missing += 1;
            continue;
        }
        let path = parent.join(path);
        match path.canonicalize() {
            Ok(canonical) if canonical.is_file() => paths.push(canonical),
            _ => missing += 1,
        }
    }
    let tx = db
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(db::error)?;
    tx.execute("INSERT INTO lists(name) VALUES(?)", [&name])
        .map_err(db::error)?;
    let list = tx.last_insert_rowid();
    let (mut added, mut duplicates) = (0, 0);
    {
        let mut lookup = tx
            .prepare("SELECT id FROM tracks WHERE path IN (?1,?2) ORDER BY path=?1 DESC LIMIT 1")
            .map_err(db::error)?;
        let mut insert = tx
            .prepare("INSERT OR IGNORE INTO entries(list,track) VALUES(?,?)")
            .map_err(db::error)?;
        for canonical in paths {
            let path = canonical.to_string_lossy();
            let id: Option<i64> = lookup
                .query_row(params![path, plain_path(&path)], |r| r.get(0))
                .optional()
                .map_err(db::error)?;
            if let Some(id) = id {
                if insert.execute(params![list, id]).map_err(db::error)? == 0 {
                    duplicates += 1;
                } else {
                    added += 1;
                }
            } else {
                missing += 1;
            }
        }
    }
    tx.commit().map_err(db::error)?;
    Ok(Imported {
        name,
        added,
        missing,
        duplicates,
    })
}

fn export(db: &Connection, list: i64, file: &Path) -> Result<(), String> {
    valid_list(db, list, true)?;
    let mut stmt=db.prepare("SELECT path FROM entries JOIN tracks ON tracks.id=track WHERE list=? ORDER BY entries.id").map_err(db::error)?;
    let rows = stmt
        .query_map([list], |r| r.get::<_, String>(0))
        .map_err(db::error)?;
    let mut body = String::from("#EXTM3U\r\n");
    for path in rows {
        body.push_str(&plain_path(&path.map_err(db::error)?));
        body.push_str("\r\n");
    }
    std::fs::write(file, body.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn playlist_import(library: State<'_, Library>) -> Result<Option<Imported>, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("M3U / M3U8", &["m3u", "m3u8"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    let path = library.path.clone();
    let file = file.path().to_owned();
    tauri::async_runtime::spawn_blocking(move || import(&mut db::connect(&path)?, &file).map(Some))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn playlist_export(library: State<'_, Library>, list: i64) -> Result<(), String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("M3U8", &["m3u8"])
        .add_filter("M3U", &["m3u"])
        .set_file_name("playlist.m3u8")
        .save_file()
        .await
    else {
        return Ok(());
    };
    let path = library.path.clone();
    let file = file.path().to_owned();
    tauri::async_runtime::spawn_blocking(move || export(&db::connect(&path)?, list, &file))
        .await
        .map_err(|e| e.to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("library_v3.sql")).unwrap();
        db.execute_batch(include_str!("library_v4.sql")).unwrap();
        db.execute_batch("INSERT INTO lists VALUES(3,'Original'),(4,'Other');")
            .unwrap();
        db
    }
    fn track(db: &Connection, id: i64, path: &str, search: &str) {
        db.execute("INSERT INTO tracks(id,path,title,artist,album,album_artist,genre,duration,search,modified,bytes) VALUES(?,?,'t','','','','',1,?,'x',1)",params![id,path,search]).unwrap();
        db.execute("INSERT INTO entries(list,track) VALUES(3,?)", [id])
            .unwrap();
    }
    #[test]
    fn reorder_and_batch_keep_playlist_order_and_stable_track_ids() {
        let mut db = fixture();
        for id in 1..=90 {
            track(
                &db,
                id,
                &format!("test{id}.wav"),
                if id % 2 == 0 { "even" } else { "odd" },
            );
        }
        reorder(&mut db, 3, 80, 2, false).unwrap();
        assert_eq!(&ordered(&db, 3, "").unwrap()[..4], &[1, 80, 2, 3]);
        let selection = Selection {
            query: "even".into(),
            all: true,
            excluded: vec![4],
            ..Default::default()
        };
        assert_eq!(
            apply_batch(&mut db, 3, selection, Batch::Copy(4)).unwrap(),
            44
        );
        assert_eq!(&ordered(&db, 4, "").unwrap()[..3], &[80, 2, 6]);
        let selection = Selection {
            range: Some((61, 84)),
            ..Default::default()
        };
        assert_eq!(
            apply_batch(&mut db, 3, selection, Batch::Move(4)).unwrap(),
            23
        );
        assert!(!ordered(&db, 3, "").unwrap().contains(&61));
        assert_eq!(
            db.query_row("SELECT count(*) FROM tracks", [], |row| row
                .get::<_, i64>(0))
                .unwrap(),
            90
        );
    }
    #[test]
    fn utf8_relative_import_export_missing_and_duplicates() {
        let temp = std::env::temp_dir().join(format!("bf-playlist-test-{}", std::process::id()));
        std::fs::create_dir(&temp).unwrap();
        let music = temp.join("夜 — Трек.wav");
        std::fs::write(&music, b"test").unwrap();
        let playlist = temp.join("Local.m3u8");
        std::fs::write(&playlist,"\u{feff}#EXTM3U\r\n.\\夜 — Трек.wav\n夜 — Трек.wav\nmissing.wav\nhttps://example.invalid/a\n").unwrap();
        let mut db = fixture();
        track(
            &db,
            39,
            music.canonicalize().unwrap().to_str().unwrap(),
            "night",
        );
        let result = import(&mut db, &playlist).unwrap();
        assert_eq!((result.added, result.duplicates, result.missing), (1, 1, 2));
        let list: i64 = db
            .query_row("SELECT id FROM lists WHERE name='Local'", [], |row| {
                row.get(0)
            })
            .unwrap();
        let file = temp.join("Export.m3u");
        export(&db, list, &file).unwrap();
        assert!(std::fs::read_to_string(&file)
            .unwrap()
            .contains("夜 — Трек.wav"));
        let roundtrip = import(&mut db, &file).unwrap();
        assert_eq!(roundtrip.added, 1);
        assert!(music.is_file());
        for path in [music, playlist, file] {
            std::fs::remove_file(path).unwrap();
        }
        std::fs::remove_dir(temp).unwrap();
    }
}
