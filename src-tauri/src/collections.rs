use crate::{
    db::{self, TrackRow},
    library::Library,
};
use rusqlite::{params, params_from_iter, types::Value, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize)]
pub struct List {
    id: i64,
    name: String,
    count: i64,
    duration: f64,
}
#[tauri::command]
pub async fn lists(library: State<'_, Library>) -> Result<Vec<List>, String> {
    let db = db::connect(&library.path)?;
    let mut stmt=db.prepare("SELECT lists.id,name,COUNT(entries.id),coalesce(sum(tracks.duration),0.0) FROM lists LEFT JOIN entries ON list=lists.id LEFT JOIN tracks ON tracks.id=entries.track GROUP BY lists.id ORDER BY lists.id").map_err(db::error)?;
    let rows = stmt
        .query_map([], |r| {
            Ok(List {
                id: r.get(0)?,
                name: r.get(1)?,
                count: r.get(2)?,
                duration: r.get(3)?,
            })
        })
        .map_err(db::error)?;
    rows.collect::<Result<_, _>>().map_err(db::error)
}
#[tauri::command]
pub async fn list_tracks(
    library: State<'_, Library>,
    list: i64,
    query: String,
    offset: u32,
) -> Result<Vec<TrackRow>, String> {
    let db = db::connect(&library.path)?;
    let mut stmt=db.prepare("SELECT t.id,title,artist,album,genre,year,duration,cover FROM entries e JOIN tracks t ON e.track=t.id WHERE list=? AND instr(search,?)>0 ORDER BY e.id LIMIT 61 OFFSET ?").map_err(db::error)?;
    let rows = stmt
        .query_map(
            params![list, query.trim().to_lowercase(), offset],
            db::read_track,
        )
        .map_err(db::error)?;
    rows.collect::<Result<_, _>>().map_err(db::error)
}
#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Edit {
    AddSearch(i64, crate::search::Search),
    AddCollection(i64, crate::catalog::CatalogScope),
    Create(String),
    Rename(i64, String),
    Delete(i64),
    Add(i64, i64),
    Remove(i64, i64),
    QueueList(i64),
    QueueAlbum(String, String),
}
#[tauri::command]
pub async fn edit_list(library: State<'_, Library>, edit: Edit) -> Result<(), String> {
    let path=library.path.clone();
    tauri::async_runtime::spawn_blocking(move || apply(&db::connect(&path)?,edit)).await.map_err(|e| e.to_string())?
}
pub fn apply(db: &Connection, edit: Edit) -> Result<(), String> {
    match edit {
        Edit::AddSearch(list, spec)=>spec.add_to(db,list),
        Edit::AddCollection(list,scope)=>{
            let (filter,mut values)=scope.predicate("");
            let order=db::track_order(db::Sort::Title,scope.album.is_some());
            values.insert(0,Value::Integer(list));
            db.execute(&format!("INSERT OR IGNORE INTO entries(list,track) SELECT ?,id FROM tracks WHERE {filter} ORDER BY {order},id"),params_from_iter(values))
        },
        Edit::Create(name) if !name.trim().is_empty()=>db.execute("INSERT INTO lists(name) VALUES(?)",[name.trim()]),
        Edit::Rename(id,name) if id>2 && !name.trim().is_empty()=>db.execute("UPDATE lists SET name=? WHERE id=?",params![name.trim(),id]),
        Edit::Delete(id) if id>2=>db.execute("DELETE FROM lists WHERE id=?",[id]),
        Edit::Add(id,track)=>db.execute("INSERT INTO entries(list,track) VALUES(?,?) ON CONFLICT(list,track) DO NOTHING",[id,track]),
        Edit::Remove(id,track)=>db.execute("DELETE FROM entries WHERE list=? AND track=?",[id,track]),
        Edit::QueueAlbum(album,artist)=>db.execute("INSERT OR IGNORE INTO entries(list,track) SELECT 1,id FROM tracks WHERE album=? AND album_artist=? ORDER BY disc,number,title,id",params![album,artist]),
        Edit::QueueList(id)=>db.execute("INSERT OR IGNORE INTO entries(list,track) SELECT 1,track FROM entries WHERE list=? ORDER BY id",[id]),
        _=>return Err("Проверьте название и выбранный плейлист".into())
    }.map_err(db::error)?;
    Ok(())
}

pub fn adjacent(
    db: &Connection,
    current: Option<i64>,
    back: bool,
    shuffle: bool,
    wrap: bool,
    visited: &[i64],
) -> rusqlite::Result<Option<i64>> {
    adjacent_from(db, "entries", current, back, shuffle, wrap, visited)
}

#[derive(Deserialize)]
pub struct PlaybackView {
    pub(crate) search: Option<crate::search::Search>,
    pub(crate) scope: Option<crate::catalog::CatalogScope>,
    pub(crate) query: String,
    pub(crate) album: Option<(String, String)>,
    pub(crate) sort: db::Sort,
    pub(crate) list: Option<i64>,
}

pub fn from_view(
    db: &Connection,
    view: Option<PlaybackView>,
    current: Option<i64>,
    back: bool,
    shuffle: bool,
    wrap: bool,
    visited: &[i64],
) -> rusqlite::Result<Option<i64>> {
    if current.is_none()
        || (view.is_none()
            && db.query_one(
                "SELECT EXISTS(SELECT 1 FROM entries WHERE list=1)",
                [],
                |r| r.get::<_, bool>(0),
            )?)
    {
        return adjacent(db, current, back, shuffle, wrap, visited);
    }
    db.execute_batch("CREATE TEMP TABLE IF NOT EXISTS playback_view(id INTEGER PRIMARY KEY,list INTEGER DEFAULT 1,track INTEGER UNIQUE); DELETE FROM playback_view;")?;
    let fallback_album = if view.is_none() {
        db.query_row(
            "SELECT album,album_artist FROM tracks WHERE id=?",
            [current],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
    } else {
        None
    };
    let view = view.unwrap_or(PlaybackView {
        search: None,
        scope: None,
        query: String::new(),
        sort: db::Sort::Title,
        album: fallback_album,
        list: None,
    });
    let query = view.query.trim().to_lowercase();
    if let Some(spec)=view.search {
        let (filter, values)=spec.predicate();
        db.execute(&format!("INSERT INTO playback_view(track) SELECT id FROM tracks WHERE {filter} ORDER BY {}",spec.ordering()),params_from_iter(values))?;
    } else if let Some(list) = view.list {
        db.execute("INSERT INTO playback_view(id,track) SELECT entries.id,track FROM entries JOIN tracks ON tracks.id=track WHERE list=? AND instr(search,?)>0 ORDER BY entries.id",params![list,query])?;
    } else {
        let scope=view.scope.unwrap_or(crate::catalog::CatalogScope{album:view.album,..Default::default()});
        let order=db::track_order(view.sort,scope.album.is_some());
        let (filter,values)=scope.predicate(&query);
        db.execute(&format!("INSERT INTO playback_view(track) SELECT id FROM tracks WHERE {filter} ORDER BY {order},id"),params_from_iter(values))?;
    }
    if view.list == Some(1) && !shuffle {
        let removed: Option<i64> = db.query_row(
            "SELECT position FROM removed_queue_position WHERE track=? AND NOT EXISTS(SELECT 1 FROM entries WHERE list=1 AND track=?1)",
            [current], |r| r.get(0),
        ).optional()?;
        if let Some(position) = removed {
            let sql = if back {
                "SELECT track FROM playback_view WHERE id<? ORDER BY id DESC LIMIT 1"
            } else {
                "SELECT track FROM playback_view WHERE id>? ORDER BY id LIMIT 1"
            };
            let next = db.query_row(sql, [position], |r| r.get(0)).optional()?;
            if next.is_some() || !wrap {
                return Ok(next);
            }
        }
    }
    adjacent_from(db, "playback_view", current, back, shuffle, wrap, visited)
}
fn adjacent_from(
    db: &Connection,
    table: &str,
    current: Option<i64>,
    back: bool,
    shuffle: bool,
    wrap: bool,
    visited: &[i64],
) -> rusqlite::Result<Option<i64>> {
    if shuffle && !visited.is_empty() {
        let mut query = db.prepare(&format!(
            "SELECT track FROM {table} WHERE list=1 ORDER BY random()"
        ))?;
        let seen: std::collections::HashSet<_> = visited.iter().copied().collect();
        for id in query.query_map([], |row| row.get::<_, i64>(0))? {
            let id = id?;
            if !seen.contains(&id) {
                return Ok(Some(id));
            }
        }
        return Ok(None);
    }
    let ordered = if back { "DESC" } else { "ASC" };
    let cmp = if back { "<" } else { ">" };
    let sql = if shuffle {
        format!(
            "SELECT track FROM {table} WHERE list=1 AND track IS NOT ?1 ORDER BY random() LIMIT 1"
        )
    } else {
        format!("SELECT track FROM {table} WHERE list=1 AND (NOT EXISTS(SELECT 1 FROM {table} WHERE list=1 AND track=?1) OR id {cmp} (SELECT id FROM {table} WHERE list=1 AND track=?1)) ORDER BY id {ordered} LIMIT 1")
    };
    let next = db.query_row(&sql, [current], |r| r.get(0)).optional()?;
    if next.is_some() || !wrap {
        return Ok(next);
    }
    db.query_row(
        &format!("SELECT track FROM {table} WHERE list=1 ORDER BY id {ordered} LIMIT 1"),
        [],
        |r| r.get(0),
    )
    .optional()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_queue_walks_the_full_filtered_view_and_keeps_its_boundaries() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE tracks(id INTEGER PRIMARY KEY,title TEXT,search TEXT,album TEXT,album_artist TEXT,disc INTEGER,number INTEGER);
        CREATE TABLE entries(id INTEGER PRIMARY KEY,list INTEGER,track INTEGER);
        WITH RECURSIVE n(x) AS(VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<74)
        INSERT INTO tracks SELECT x,printf('%03d',x),'hit','test','artist',1,x FROM n;
        INSERT INTO tracks VALUES(75,'other','miss','other','artist',1,1);").unwrap();
        let view = || {
            Some(PlaybackView {
                search: None,
                scope: None,
                query: "hit".into(),
                album: Some(("test".into(), "artist".into())),
                sort: db::Sort::Title,
                list: None,
            })
        };
        for wrap in [false, true] {
            assert_eq!(
                from_view(&db, view(), Some(60), false, false, wrap, &[]).unwrap(),
                Some(61)
            );
        }
        assert_eq!(
            from_view(&db, None, Some(60), true, false, false, &[]).unwrap(),
            Some(59)
        );
        assert_eq!(
            from_view(&db, view(), Some(74), false, false, false, &[]).unwrap(),
            None
        );
        assert_eq!(
            from_view(&db, view(), Some(74), false, false, true, &[]).unwrap(),
            Some(1)
        );
        db.execute_batch("INSERT INTO entries VALUES(1,3,20),(2,3,4)")
            .unwrap();
        let list = PlaybackView {
            list: Some(3),
            ..view().unwrap()
        };
        assert_eq!(
            from_view(&db, Some(list), Some(20), false, false, false, &[]).unwrap(),
            Some(4)
        );
        db.execute("INSERT INTO entries VALUES(3,1,75)", [])
            .unwrap();
        let all_tracks = PlaybackView {
            album: None,
            ..view().unwrap()
        };
        assert_eq!(
            from_view(&db, Some(all_tracks), Some(60), false, false, false, &[]).unwrap(),
            Some(61)
        );
        assert_eq!(
            from_view(&db, view(), Some(60), false, false, false, &[]).unwrap(),
            Some(61)
        );
        assert_eq!(
            from_view(&db, None, Some(60), false, false, false, &[]).unwrap(),
            Some(75)
        );
    }
}
