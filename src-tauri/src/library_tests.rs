use super::*;
use lofty::{
    config::WriteOptions,
    picture::Picture,
    prelude::{Accessor, TagExt},
    tag::{Tag, TagType},
};
use std::{
    fs,
    io::Cursor,
    time::{SystemTime, UNIX_EPOCH},
};

struct Temp(PathBuf);
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn scan_persists_tags_covers_and_membership() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let temp = Temp(
        std::env::temp_dir().join(format!("blindfold-library-{}-{stamp}", std::process::id())),
    );
    let root = temp.0.join("music");
    let nested = root.join("Вложенная папка");
    fs::create_dir_all(&nested).unwrap();
    let audio = nested.join("Трек.flac");
    fs::write(&audio, include_bytes!("../tests/fixtures/sample.flac")).unwrap();
    fs::write(root.join("broken.flac"), b"broken").unwrap();
    fs::write(
        root.join("untagged.wav"),
        include_bytes!("../tests/fixtures/sample.wav"),
    )
    .unwrap();
    let mut tag = Tag::new(TagType::VorbisComments);
    tag.set_title("Звёздный трек".into());
    tag.set_artist("Исполнитель".into());
    tag.set_album("Альбом".into());
    tag.set_genre("Ambient".into());
    let picture_bytes = include_bytes!("../icons/icon.ico");
    // The picture API identifies PNG from its signature.
    let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
    png.extend_from_slice(&picture_bytes[..32]);
    tag.push_picture(Picture::from_reader(&mut Cursor::new(&png)).unwrap());
    tag.save_to_path(&audio, WriteOptions::default()).unwrap();

    let path = temp.0.join("test.sqlite");
    db::initialize(&path).unwrap();
    let library = Library::new(path.clone());
    let report = library.scan(Some(root.clone())).unwrap();
    assert_eq!(report.indexed, 2);
    assert_eq!(report.skipped, 1);
    assert_eq!(library.scan(Some(root.clone())).unwrap().indexed, 0);
    assert_eq!(library.scan(Some(nested.clone())).unwrap().indexed, 1);
    let db = db::connect(&path).unwrap();
    let albums = db::albums(&db, "ЗВЁЗДНЫЙ".into(), 0).unwrap();
    let album = &albums[0];
    assert_eq!(album.title, "Альбом");
    assert_eq!(album.count, 1);
    let cover = album.cover.unwrap();
    assert_eq!(crate::db::cover(&db, cover).unwrap(), png);
    let tracks = db::tracks(&db, String::new(), None, db::Sort::Genre, 0).unwrap();
    assert_eq!(tracks.len(), 2);
    let audio_id = db
        .query_one(
            "SELECT id FROM tracks WHERE title='Звёздный трек'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .unwrap();
    crate::collections::apply(&db, crate::collections::Edit::Add(2, audio_id)).unwrap();
    let original = fs::read(&audio).unwrap();
    fs::write(&audio, b"incomplete").unwrap();
    library.scan(None).unwrap();
    fs::write(&audio, original).unwrap();
    library.scan(None).unwrap();
    assert_eq!(
        db.query_one("SELECT track FROM entries WHERE list=2", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        audio_id
    );
    drop(db);
    drop(library);

    fs::rename(&root, temp.0.join("offline")).unwrap();
    let library = Library::new(path.clone());
    assert_eq!(library.scan(None).unwrap().unavailable, 2);
    assert_eq!(
        db::albums(&db::connect(&path).unwrap(), "звёздный".into(), 0)
            .unwrap()
            .len(),
        1
    );
    fs::rename(temp.0.join("offline"), &root).unwrap();
    fs::remove_file(audio).unwrap();
    library.scan(None).unwrap();
    let db = db::connect(&path).unwrap();
    assert!(db::albums(&db, "звёздный".into(), 0).unwrap().is_empty());
    assert!(crate::db::cover(&db, cover).is_err());
}

#[test]
fn saved_lists_and_queue_boundaries() {
    use crate::collections::{adjacent, apply, Edit};
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let temp = Temp(std::env::temp_dir().join(format!("blindfold-queue-{stamp}")));
    fs::create_dir(&temp.0).unwrap();
    let path = temp.0.join("library.sqlite");
    db::initialize(&path).unwrap();
    let files = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let library = Library::new(path.clone());
    let report = library
        .scan_paths(vec![files.join("sample.flac"), files.join("sample.wav")])
        .unwrap();
    assert_eq!(report.indexed, 2);
    let conn = db::connect(&path).unwrap();
    let first: i64 = conn
        .query_one("SELECT MIN(id) FROM tracks", [], |r| r.get(0))
        .unwrap();
    let second: i64 = conn
        .query_one("SELECT MAX(id) FROM tracks", [], |r| r.get(0))
        .unwrap();
    apply(&conn, Edit::Create("Тест".into())).unwrap();
    let list = conn.last_insert_rowid();
    apply(&conn, Edit::Add(list, second)).unwrap();
    apply(&conn, Edit::Add(list, first)).unwrap();
    apply(&conn, Edit::Add(2, first)).unwrap();
    apply(&conn, Edit::QueueList(list)).unwrap();
    apply(&conn, Edit::QueueList(list)).unwrap();
    apply(&conn, Edit::Rename(list, "Другой".into())).unwrap();
    drop(conn);
    db::initialize(&path).unwrap();
    let conn = db::connect(&path).unwrap();
    assert_eq!(
        adjacent(&conn, None, false, false, false, &[]).unwrap(),
        Some(second)
    );
    assert_eq!(
        adjacent(&conn, Some(second), false, false, false, &[]).unwrap(),
        Some(first)
    );
    assert_eq!(
        adjacent(&conn, Some(first), false, false, false, &[]).unwrap(),
        None
    );
    assert_eq!(
        adjacent(&conn, Some(first), false, false, true, &[]).unwrap(),
        Some(second)
    );
    assert_eq!(
        adjacent(&conn, Some(first), true, false, false, &[]).unwrap(),
        Some(second)
    );
    assert_eq!(
        adjacent(&conn, Some(first), false, true, false, &[first]).unwrap(),
        Some(second)
    );
    assert_eq!(
        adjacent(&conn, Some(first), false, true, false, &[first, second]).unwrap(),
        None
    );
    assert!(apply(&conn, Edit::Delete(2)).is_err());
    apply(&conn, Edit::Delete(list)).unwrap();
    conn.execute(
        "INSERT INTO last_track(slot,path,track) SELECT 1,path,id FROM tracks WHERE id=?",
        [second],
    )
    .unwrap();
    apply(&conn, Edit::Remove(1, second)).unwrap();
    let view = || {
        Some(crate::collections::PlaybackView {
            search: None,
            scope: None,
            query: String::new(),
            album: None,
            sort: db::Sort::Title,
            list: Some(1),
        })
    };
    assert_eq!(
        crate::collections::from_view(&conn, view(), Some(second), true, false, false, &[])
            .unwrap(),
        None
    );
    assert_eq!(
        crate::collections::from_view(&conn, view(), Some(second), false, false, false, &[])
            .unwrap(),
        Some(first)
    );
    assert_eq!(
        conn.query_one("SELECT COUNT(*) FROM entries", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}

#[test]
fn scan_progress_cancel_error_and_retry_keep_existing_lists() {
    use crate::collections::{apply, Edit};
    use std::cell::RefCell;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let temp = Temp(std::env::temp_dir().join(format!("blindfold-scan-progress-{stamp}")));
    let root = temp.0.join("music");
    fs::create_dir_all(&root).unwrap();
    let path = temp.0.join("library.sqlite");
    db::initialize(&path).unwrap();
    let library = Library::new(path.clone());
    assert_eq!(library.scan(Some(root.clone())).unwrap().processed, 0);

    let audio = include_bytes!("../tests/fixtures/sample.wav");
    let existing = root.join("existing.wav");
    fs::write(&existing, audio).unwrap();
    assert_eq!(library.scan(None).unwrap().indexed, 1);
    let unchanged = library.scan(None).unwrap();
    assert_eq!((unchanged.processed, unchanged.indexed), (1, 0));

    let db = db::connect(&path).unwrap();
    let id = db
        .query_row("SELECT id FROM tracks", [], |row| row.get::<_, i64>(0))
        .unwrap();
    apply(&db, Edit::Create("Preserve me".into())).unwrap();
    for list in [1, 2, db.last_insert_rowid()] {
        apply(&db, Edit::Add(list, id)).unwrap();
    }
    fs::remove_file(existing).unwrap();
    fs::write(root.join("new.wav"), audio).unwrap();
    fs::write(root.join("broken.flac"), b"broken").unwrap();
    let events = RefCell::new(Vec::new());
    library.begin_scan().unwrap().run(Vec::new(), |event| {
        if matches!(
            &event,
            ScanEvent::Progress {
                stage: ScanStage::Reading,
                total: Some(2),
                ..
            }
        ) {
            assert!(library.begin_scan().is_err());
            assert!(library.cancel_scan());
        }
        events.borrow_mut().push(event);
    });
    let events = events.into_inner();
    assert!(matches!(
        events.first(),
        Some(ScanEvent::Progress {
            stage: ScanStage::Discovering,
            total: None,
            ..
        })
    ));
    assert!(matches!(events.last(), Some(ScanEvent::Cancelled)));

    // Abort the save after membership cleanup to verify an error rolls back all writes.
    db.execute_batch("CREATE TRIGGER reject_cleanup BEFORE DELETE ON tracks BEGIN SELECT RAISE(ABORT, 'fixture error'); END;").unwrap();
    let terminal = RefCell::new(None);
    library.begin_scan().unwrap().run(Vec::new(), |event| {
        terminal.replace(Some(event));
    });
    assert!(matches!(
        terminal.into_inner(),
        Some(ScanEvent::Failed { .. })
    ));
    assert_eq!(
        db.query_row("SELECT COUNT(*) FROM entries WHERE track=?", [id], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        3
    );
    assert_eq!(
        db.query_row("SELECT title FROM tracks", [], |r| r.get::<_, String>(0))
            .unwrap(),
        "existing"
    );

    db.execute_batch("DROP TRIGGER reject_cleanup;").unwrap();
    fs::write(root.join("existing.wav"), audio).unwrap();
    let report = library.scan(None).unwrap();
    assert_eq!(
        (report.processed, report.indexed, report.skipped),
        (3, 1, 1)
    );
    assert_eq!(
        db.query_row("SELECT COUNT(*) FROM entries WHERE track=?", [id], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        3
    );
}

#[test]
fn scan_13_files_progresses_past_reading_zero() {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let temp = Temp(
        std::env::temp_dir().join(format!("blindfold-scan13-{}-{stamp}", std::process::id())),
    );
    let root = temp.0.join("music13");
    fs::create_dir_all(&root).unwrap();
    let fixtures = [
        ("flac", include_bytes!("../tests/fixtures/sample.flac").as_slice()),
        ("mp3", include_bytes!("../tests/fixtures/sample.mp3").as_slice()),
        ("wav", include_bytes!("../tests/fixtures/sample.wav").as_slice()),
    ];
    for idx in 0..13 {
        let (ext, bytes) = fixtures[idx % fixtures.len()];
        fs::write(root.join(format!("track_{idx:02}.{ext}")), bytes).unwrap();
    }

    let db_path = temp.0.join("library.sqlite");
    db::initialize(&db_path).unwrap();
    let library = Library::new(db_path);
    let events = std::sync::Mutex::new(Vec::new());
    library
        .begin_scan()
        .unwrap()
        .run(vec![root], |event| events.lock().unwrap().push(event));

    let events = events.into_inner().unwrap();
    let saw_reading_zero = events.iter().any(|ev| {
        matches!(
            ev,
            ScanEvent::Progress {
                stage: ScanStage::Reading,
                processed: 0,
                total: Some(13),
                found: 13
            }
        )
    });
    assert!(saw_reading_zero, "expected initial Reading 0/13 progress event");
    let completed = events.iter().find_map(|ev| match ev {
        ScanEvent::Completed { report } => Some(report.processed),
        _ => None,
    });
    assert_eq!(completed, Some(13));
}

#[path = "library_evolution_tests.rs"]
mod evolution;
