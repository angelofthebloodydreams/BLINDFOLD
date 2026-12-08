use super::*;

fn sandbox(label: &str) -> Temp {
    let n = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let t = Temp(std::env::temp_dir().join(format!("blindfold-{label}-{n}")));
    fs::create_dir(&t.0).unwrap();
    t
}

#[test]
fn migration_preserves_rows_and_rolls_back_on_failure() {
    let temp = sandbox("migration");
    let path = temp.0.join("library.sqlite");
    let db = db::connect(&path).unwrap();
    db.execute_batch(include_str!("library_v3.sql")).unwrap();
    db.execute_batch("PRAGMA user_version=3;
      INSERT INTO tracks(id,path,title,artist,album,album_artist,genre,duration,search,modified,bytes) VALUES(37,'C:\\Audio\\曲.FLAC','曲','B','A','VA','G',42,'曲','stamp',80);
      INSERT INTO lists VALUES(8,'Мой список');
      INSERT INTO entries VALUES(41,8,37),(51,2,37),(52,1,37);
      CREATE TRIGGER fail_backfill BEFORE UPDATE ON tracks BEGIN SELECT RAISE(ABORT,'migration interrupted'); END;").unwrap();
    assert!(db::initialize(&path).is_err());
    assert_eq!(
        db.query_one("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        3
    );
    assert!(db.prepare("SELECT added_at FROM tracks").is_err());
    let backup = path.with_extension("v3-backup-0.sqlite");
    let back = db::connect(&backup).unwrap();
    assert_eq!(
        back.query_one("SELECT COUNT(*) FROM entries", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        3
    );
    db.execute_batch("DROP TRIGGER fail_backfill").unwrap();
    db::initialize(&path).unwrap();
    db::initialize(&path).unwrap();
    assert!(!path.with_extension("v3-backup-2.sqlite").exists());
    assert_eq!(
        db.query_one(
            "SELECT format FROM tracks WHERE id=37 AND added_at IS NULL",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        "flac"
    );
    assert_eq!(
        db.query_one("SELECT COUNT(*) FROM entries WHERE track=37", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        3
    );
    db.execute_batch("PRAGMA user_version=99").unwrap();
    assert!(db::initialize(&path).is_err());
    assert_eq!(
        db.query_one("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        99
    );
}

#[test]
fn file_identity_tracks_moves_tags_copies_and_replacement() {
    let temp = sandbox("identity");
    let root = temp.0.join("music");
    let sub = root.join("Альбом");
    fs::create_dir_all(&sub).unwrap();
    let a = root.join("old.flac");
    let b = sub.join("new.flac");
    fs::write(&a, include_bytes!("../tests/fixtures/sample.flac")).unwrap();
    let path = temp.0.join("library.sqlite");
    db::initialize(&path).unwrap();
    let lib = Library::new(path.clone());
    lib.scan(Some(root.clone())).unwrap();
    let db = db::connect(&path).unwrap();
    let id = || {
        db.query_one("SELECT id FROM tracks ORDER BY id LIMIT 1", [], |r| {
            r.get::<_, i64>(0)
        })
        .unwrap()
    };
    let first = id();
    db.execute("UPDATE tracks SET added_at=123 WHERE id=?", [first])
        .unwrap();
    db.execute_batch("INSERT INTO lists(id,name) VALUES(3,'QA');")
        .unwrap();
    for list in [1, 2, 3] {
        db.execute(
            "INSERT INTO entries(list,track) VALUES(?,?)",
            params![list, first],
        )
        .unwrap();
    }
    db.execute(
        "INSERT INTO listening_history(track,played_at) VALUES(?,1)",
        [first],
    )
    .unwrap();
    db.execute(
        "INSERT INTO last_track VALUES(1,?,?)",
        params![a.canonicalize().unwrap().to_str(), first],
    )
    .unwrap();
    fs::rename(&a, &b).unwrap();
    lib.scan(None).unwrap();
    assert_eq!(
        db::track_path(&db, first).unwrap(),
        b.canonicalize().unwrap()
    );
    assert_eq!(
        db.query_one("SELECT path FROM last_track WHERE track=?", [first], |r| {
            r.get::<_, String>(0)
        })
        .unwrap(),
        b.canonicalize().unwrap().to_str().unwrap()
    );
    let mut tag = Tag::new(TagType::VorbisComments);
    tag.set_title("Новая метка".into());
    tag.save_to_path(&b, WriteOptions::default()).unwrap();
    lib.scan(None).unwrap();
    assert_eq!(
        db.query_one("SELECT title FROM tracks WHERE id=?", [first], |r| r
            .get::<_, String>(0))
            .unwrap(),
        "Новая метка"
    );
    assert_eq!(
        db.query_row("SELECT added_at FROM tracks WHERE id=?", [first], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        123
    );
    let c = sub.join("rename.flac");
    fs::rename(&b, &c).unwrap();
    fs::copy(&c, &b).unwrap();
    lib.scan(None).unwrap();
    assert_eq!(
        db::track_path(&db, first).unwrap(),
        c.canonicalize().unwrap()
    );
    assert_eq!(
        db.query_one("SELECT count(*) FROM entries WHERE track=?", [first], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        3
    );
    assert_eq!(
        db.query_one("SELECT track FROM listening_history", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        first
    );
    assert_eq!(
        db.query_one("SELECT count(*) FROM tracks", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
    // Different payload at the same path must not inherit the original lists.
    let mut wav = include_bytes!("../tests/fixtures/sample.wav").to_vec();
    let end = wav.len() - 2;
    wav[end] ^= 64;
    fs::write(&c, wav).unwrap();
    lib.scan(None).unwrap();
    assert!(db::track_path(&db, first).is_err());
}

#[test]
fn ambiguous_hardlinks_are_not_reassociated() {
    let temp = sandbox("hardlinks");
    let root = temp.0.join("music");
    fs::create_dir(&root).unwrap();
    let a = root.join("old.wav");
    fs::write(&a, include_bytes!("../tests/fixtures/sample.wav")).unwrap();
    let path = temp.0.join("library.sqlite");
    db::initialize(&path).unwrap();
    let lib = Library::new(path.clone());
    lib.scan(Some(root.clone())).unwrap();
    let db = db::connect(&path).unwrap();
    let old = db
        .query_one("SELECT id FROM tracks", [], |r| r.get::<_, i64>(0))
        .unwrap();
    fs::rename(&a, root.join("a.wav")).unwrap();
    fs::hard_link(root.join("a.wav"), root.join("b.wav")).unwrap();
    lib.scan(None).unwrap();
    assert!(db::track_path(&db, old).is_err());
    assert_eq!(
        db.query_one("SELECT count(*) FROM tracks", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}
