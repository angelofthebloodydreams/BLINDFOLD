use crate::{db, library::Library};
use rusqlite::{functions::FunctionFlags, params_from_iter, types::Value, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct CatalogQuery {
    scope: Option<CatalogScope>,
    artist: Option<String>,
    album_artist: Option<String>,
    album: Option<String>,
    genre: Option<String>,
    folder: Option<String>,
    year: Option<i64>,
    query: String,
    sort: CatalogSort,
    offset: u32,
}
#[derive(Default, Deserialize)]
#[serde(rename_all = "snake_case")]
enum CatalogSort {
    #[default]
    Title,
    Artist,
    Album,
    Genre,
    Year,
    Recent,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogTrack {
    id: i64,
    title: String,
    artist: String,
    album_artist: String,
    album: String,
    genre: String,
    year: Option<i64>,
    disc: Option<i64>,
    number: Option<i64>,
    duration: f64,
    path: String,
    format: Option<String>,
    folder: Option<String>,
    added_at: Option<i64>,
    modified_at: Option<i64>,
    cover: Option<i64>,
}

pub fn page(db: &Connection, q: CatalogQuery) -> rusqlite::Result<Vec<CatalogTrack>> {
    let mut clauses = Vec::new();
    let mut values = Vec::<Value>::new();
    let in_album = q.album.is_some() || q.scope.as_ref().is_some_and(|s| s.album.is_some());
    if let Some(scope) = q.scope {
        scope.filters(&mut clauses, &mut values);
    }
    for (column, value) in [
        ("artist", q.artist),
        ("album_artist", q.album_artist),
        ("album", q.album),
        ("genre", q.genre),
        ("folder", q.folder),
    ] {
        if let Some(value) = value {
            clauses.push(format!("{column}=?"));
            values.push(value.into());
        }
    }
    if let Some(year) = q.year {
        clauses.push("year=?".into());
        values.push(year.into());
    }
    if !q.query.trim().is_empty() {
        clauses.push("instr(search,?)>0".into());
        values.push(q.query.trim().to_lowercase().into());
    }
    let mut sql=String::from("SELECT id,title,artist,album_artist,album,genre,year,disc,number,duration,path,format,folder,added_at,modified_at,cover FROM tracks");
    if !clauses.is_empty() {
        sql.push_str(" WHERE ");
        sql.push_str(&clauses.join(" AND "));
    }
    let order = match q.sort {
        CatalogSort::Title if in_album => db::track_order(db::Sort::Title, true),
        CatalogSort::Title => "title COLLATE NOCASE",
        CatalogSort::Artist => "artist COLLATE NOCASE,title COLLATE NOCASE",
        CatalogSort::Album => "album COLLATE NOCASE,album_artist COLLATE NOCASE,disc,number",
        CatalogSort::Genre => "genre COLLATE NOCASE,title COLLATE NOCASE",
        CatalogSort::Year => "year DESC,title COLLATE NOCASE",
        CatalogSort::Recent => "added_at DESC",
    };
    sql.push_str(&format!(" ORDER BY {order},id LIMIT 61 OFFSET ?"));
    values.push(i64::from(q.offset).into());
    let mut stmt = db.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(values), |r| {
        Ok(CatalogTrack {
            id: r.get(0)?,
            title: r.get(1)?,
            artist: r.get(2)?,
            album_artist: r.get(3)?,
            album: r.get(4)?,
            genre: r.get(5)?,
            year: r.get(6)?,
            disc: r.get(7)?,
            number: r.get(8)?,
            duration: r.get(9)?,
            path: r.get(10)?,
            format: r.get(11)?,
            folder: r.get(12)?,
            added_at: r.get(13)?,
            modified_at: r.get(14)?,
            cover: r.get(15)?,
        })
    })?;
    rows.collect()
}

#[tauri::command]
pub async fn catalog_tracks(
    library: State<'_, Library>,
    query: CatalogQuery,
) -> Result<Vec<CatalogTrack>, String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        page(&db::connect(&path)?, query).map_err(db::error)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Clone, Default, Deserialize)]
#[serde(default)]
pub struct CatalogScope {
    pub album: Option<(String, String)>,
    pub artist: Option<String>,
    pub genre: Option<String>,
    pub folder: Option<String>,
    pub folder_root: Option<String>,
    pub recursive: bool,
}

pub fn register_functions(db: &Connection) -> rusqlite::Result<()> {
    db.create_scalar_function(
        "catalog_filename",
        1,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| {
            let path = ctx.get::<String>(0)?;
            Ok(path.rsplit(['\\', '/']).next().unwrap_or("").to_lowercase())
        },
    )?;
    db.create_scalar_function(
        "catalog_fold",
        1,
        FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
        |ctx| Ok(ctx.get::<String>(0)?.trim().to_lowercase()),
    )
}

impl CatalogScope {
    fn filters(&self, clauses: &mut Vec<String>, values: &mut Vec<Value>) {
        if let Some((title, artist)) = &self.album {
            clauses.push("album=? AND album_artist=?".into());
            values.extend([title.clone().into(), artist.clone().into()]);
        }
        if let Some(root) = &self.folder_root {
            clauses
                .push("EXISTS(SELECT 1 FROM membership WHERE root=? AND track=tracks.id)".into());
            values.push(root.clone().into());
        }
        if let Some(folder) = &self.folder {
            if self.recursive {
                let prefix = crate::folders::prefix(folder);
                clauses.push("(folder=? OR substr(folder,1,length(?))=?)".into());
                values.extend([folder.clone().into(), prefix.clone().into(), prefix.into()]);
            } else {
                clauses.push("folder=?".into());
                values.push(folder.clone().into());
            }
        }
        for (column, key) in [("artist", &self.artist), ("genre", &self.genre)] {
            if let Some(key) = key {
                clauses.push(format!("catalog_fold({column})=?"));
                values.push(key.clone().into());
            }
        }
    }

    pub fn predicate(&self, query: &str) -> (String, Vec<Value>) {
        let mut clauses = Vec::new();
        let mut values = Vec::new();
        self.filters(&mut clauses, &mut values);
        let query = query.trim().to_lowercase();
        if !query.is_empty() {
            clauses.push("instr(search,?)>0".into());
            values.push(query.into());
        }
        (
            if clauses.is_empty() {
                "1".into()
            } else {
                clauses.join(" AND ")
            },
            values,
        )
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GroupKind {
    Artists,
    Albums,
    Genres,
}

#[derive(Serialize)]
pub struct CatalogGroup {
    key: String,
    title: String,
    album_artist: Option<String>,
    cover: Option<i64>,
    tracks: i64,
    albums: i64,
    artists: i64,
    duration: f64,
    year: Option<i64>,
    discs: i64,
}

fn groups(
    db: &Connection,
    kind: GroupKind,
    scope: CatalogScope,
    query: String,
    offset: u32,
) -> rusqlite::Result<Vec<CatalogGroup>> {
    // Match whole normalized tag values. The separate search field also finds songs inside a group.
    let (filter, mut values) = scope.predicate("");
    let needle = query.trim().to_lowercase();
    let (key, title, artist, group, extra) = match kind {
        GroupKind::Artists => (
            "catalog_fold(artist)",
            "min(trim(artist))",
            "NULL",
            "k",
            "catalog_fold(artist)",
        ),
        GroupKind::Genres => (
            "catalog_fold(genre)",
            "min(trim(genre))",
            "NULL",
            "k",
            "catalog_fold(genre)",
        ),
        GroupKind::Albums => (
            "album",
            "album",
            "album_artist",
            "k, album_artist",
            "catalog_fold(album) || ' ' || catalog_fold(album_artist)",
        ),
    };
    let having = if needle.is_empty() {
        ""
    } else {
        "HAVING max(instr(search,?)>0 OR instr(GROUP_SEARCH,?)>0)=1"
    };
    if !needle.is_empty() {
        values.extend([needle.clone().into(), needle.into()]);
    }
    values.push(i64::from(offset).into());
    let having = having.replace("GROUP_SEARCH", extra);
    // Prefix the title with its length to keep distinct (album, album artist) pairs unambiguous.
    let distinct_albums = match kind {
        GroupKind::Albums => "CASE WHEN trim(album)<>'' THEN 1 ELSE 0 END",
        _ => "count(DISTINCT CASE WHEN trim(album)<>'' THEN length(album)||':'||album||album_artist END)",
    };
    let sql = format!(
        "SELECT {key} AS k,{title} AS name,{artist} AS credited,min(cover),count(*),
        {distinct_albums},count(DISTINCT NULLIF(catalog_fold(artist),'')),sum(duration),min(year),
        count(DISTINCT CASE WHEN disc>0 THEN disc END)
        FROM tracks WHERE {filter} GROUP BY {group} {having}
        ORDER BY k='',catalog_fold(name),name,credited,k LIMIT 61 OFFSET ?"
    );
    let mut statement = db.prepare(&sql)?;
    let rows = statement.query_map(params_from_iter(values), |r| {
        Ok(CatalogGroup {
            key: r.get(0)?,
            title: r.get(1)?,
            album_artist: r.get(2)?,
            cover: r.get(3)?,
            tracks: r.get(4)?,
            albums: r.get(5)?,
            artists: r.get(6)?,
            duration: r.get(7)?,
            year: r.get(8)?,
            discs: r.get(9)?,
        })
    })?;
    rows.collect()
}

#[tauri::command]
pub async fn catalog_groups(
    library: State<'_, Library>,
    kind: GroupKind,
    scope: CatalogScope,
    query: String,
    offset: u32,
) -> Result<Vec<CatalogGroup>, String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        groups(&db::connect(&path)?, kind, scope, query, offset).map_err(db::error)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn groups_scope_pagination_and_bulk_actions_share_membership() {
        use crate::collections::{apply, from_view, Edit, PlaybackView};
        let db = Connection::open_in_memory().unwrap();
        register_functions(&db).unwrap();
        db.execute_batch(include_str!("library_v3.sql")).unwrap();
        db.execute_batch(include_str!("library_v4.sql")).unwrap();
        for n in 1..=68 {
            let artist = if n == 1 { "Волна" } else { "волна" };
            db.execute("INSERT INTO tracks(path,title,artist,album_artist,album,genre,year,disc,number,duration,search,modified,bytes)
              VALUES(?,? ,?,'Сборник','Общее имя','Ambient / Pop',2020,?,?,20,'волна ambient / pop','test',1)",
              rusqlite::params![format!("track{n}"),format!("Track {n:03}"),artist,if n<=60 {1} else {2},n]).unwrap();
        }
        db.execute_batch("INSERT INTO tracks(path,title,artist,album_artist,album,genre,year,duration,search,modified,bytes)
          VALUES('other','Other','Другой','Другой','Общее имя','ambient / pop',2021,12,'другой ambient / pop','test',1),
          ('untagged','Untitled','','','','',NULL,4,'untitled','test',1);
          INSERT INTO lists VALUES(3,'QA');").unwrap();
        let global = CatalogScope::default();
        let artists = groups(&db, GroupKind::Artists, global.clone(), "ВОЛНА".into(), 0).unwrap();
        assert_eq!(
            (artists[0].tracks, artists[0].albums, artists[0].duration),
            (68, 1, 1360.)
        );
        let genres = groups(&db, GroupKind::Genres, global.clone(), String::new(), 0).unwrap();
        assert_eq!(
            (
                genres[0].key.as_str(),
                genres[0].artists,
                genres[0].albums,
                genres[0].tracks
            ),
            ("ambient / pop", 2, 2, 69)
        );
        assert_eq!(genres[1].key, "");
        let genre = CatalogScope {
            genre: Some(genres[0].key.clone()),
            ..global
        };
        let albums = groups(&db, GroupKind::Albums, genre.clone(), String::new(), 0).unwrap();
        assert_eq!(albums.len(), 2);
        let compilation = albums
            .iter()
            .find(|a| a.album_artist.as_deref() == Some("Сборник"))
            .unwrap();
        assert_eq!(
            (compilation.year, compilation.discs, compilation.tracks),
            (Some(2020), 2, 68)
        );
        assert_eq!(
            groups(&db, GroupKind::Albums, genre.clone(), String::new(), 1)
                .unwrap()
                .len(),
            1
        );
        let scope = CatalogScope {
            artist: Some("волна".into()),
            album: Some(("Общее имя".into(), "Сборник".into())),
            ..genre
        };
        let first = page(
            &db,
            CatalogQuery {
                scope: Some(scope.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        let later = page(
            &db,
            CatalogQuery {
                scope: Some(scope.clone()),
                offset: 60,
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!((first.len(), later.len(), later[0].id), (61, 8, 61));
        let view = PlaybackView {
            search: None,
            scope: Some(scope.clone()),
            query: String::new(),
            album: None,
            sort: db::Sort::Title,
            list: None,
        };
        assert_eq!(
            from_view(&db, Some(view), Some(60), false, false, false, &[]).unwrap(),
            Some(61)
        );
        for list in [1, 3] {
            apply(&db, Edit::AddCollection(list, scope.clone())).unwrap();
            apply(&db, Edit::AddCollection(list, scope.clone())).unwrap();
            let tracks: Vec<i64> = db
                .prepare("SELECT track FROM entries WHERE list=? ORDER BY id")
                .unwrap()
                .query_map([list], |r| r.get(0))
                .unwrap()
                .collect::<Result<_, _>>()
                .unwrap();
            assert_eq!(tracks, (1..=68).collect::<Vec<_>>());
        }
    }

    #[test]
    fn album_count_uses_both_parts_of_the_group_key() {
        let db = Connection::open_in_memory().unwrap();
        register_functions(&db).unwrap();
        db.execute_batch(include_str!("library_v3.sql")).unwrap();
        for (i, (album, credit)) in [("ab", "c"), ("a", "bc"), ("a", "bc"), ("", "abc")]
            .into_iter()
            .enumerate()
        {
            db.execute("INSERT INTO tracks(path,title,artist,album_artist,album,genre,duration,search,modified,bytes) VALUES(?, 'Song','Artist',?,?,'Ambient',12,'song','stamp',8)",rusqlite::params![format!("file{i}"),credit,album]).unwrap();
        }
        let row = groups(
            &db,
            GroupKind::Artists,
            CatalogScope::default(),
            String::new(),
            0,
        )
        .unwrap()
        .pop()
        .unwrap();
        assert_eq!((row.tracks, row.albums, row.duration), (4, 2, 48.));
        let albums = groups(
            &db,
            GroupKind::Albums,
            CatalogScope::default(),
            String::new(),
            0,
        )
        .unwrap();
        assert_eq!(albums.iter().map(|row| row.albums).sum::<i64>(), 2);
    }

    #[test]
    fn compilation_filter_keeps_unicode_tags_and_disc_order() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("library_v3.sql")).unwrap();
        db.execute_batch(include_str!("library_v4.sql")).unwrap();
        for (disc, number, artist) in [(2, 1, "Б"), (1, 2, "A"), (1, 1, "Я")] {
            let path = format!("disc{disc}-{number}.flac");
            db.execute("INSERT INTO tracks(path,title,artist,album_artist,album,genre,year,disc,number,duration,search,modified,bytes) VALUES(?, '曲',?,'Сборник','Альбом','Фанк',1999,?,?,2,'曲 сборник','x',1)",rusqlite::params![path,artist,disc,number]).unwrap();
        }
        let query = serde_json::from_str(
            r#"{"album":"Альбом","albumArtist":"Сборник","query":"СБОРНИК","year":1999}"#,
        )
        .unwrap();
        let rows = page(&db, query).unwrap();
        assert_eq!(
            rows.iter()
                .map(|t| (t.disc, t.number, t.artist.as_str()))
                .collect::<Vec<_>>(),
            [
                (Some(1), Some(1), "Я"),
                (Some(1), Some(2), "A"),
                (Some(2), Some(1), "Б")
            ]
        );
        assert!(page(
            &db,
            serde_json::from_str(r#"{"artist":"' OR 1=1 --"}"#).unwrap()
        )
        .unwrap()
        .is_empty());
    }
}
