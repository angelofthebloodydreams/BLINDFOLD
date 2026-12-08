use crate::{db, library::Library};
use rusqlite::{params_from_iter, types::Value, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Order {
    #[default]
    Title,
    Artist,
    Album,
    Year,
    Duration,
    Added,
    Format,
}
#[derive(Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Search {
    query: String,
    artist: Option<String>,
    album: Option<String>,
    genre: Option<String>,
    format: Option<String>,
    year_from: Option<i64>,
    year_to: Option<i64>,
    duration_from: Option<f64>,
    duration_to: Option<f64>,
    added_from: Option<i64>,
    added_before: Option<i64>,
    favorite: bool,
    sort: Order,
    descending: bool,
}
impl Search {
    pub fn predicate(&self) -> (String, Vec<Value>) {
        let mut clauses = vec!["1"];
        let mut values = Vec::new();
        for (clause, bound) in [
            ("year>=?", self.year_from.map(Value::from)),
            ("year<=?", self.year_to.map(Value::from)),
            ("duration>=?", self.duration_from.map(Value::from)),
            ("duration<=?", self.duration_to.map(Value::from)),
            ("added_at>=?", self.added_from.map(Value::from)),
            ("added_at<?", self.added_before.map(Value::from)),
        ] {
            if let Some(bound) = bound {
                clauses.push(clause);
                values.push(bound);
            }
        }
        for (clause, tag) in [
            ("format=?", &self.format),
            ("catalog_fold(artist)=?", &self.artist),
            ("catalog_fold(album)=?", &self.album),
            ("catalog_fold(genre)=?", &self.genre),
        ] {
            if let Some(tag) = tag
                .as_ref()
                .map(|t| t.trim().to_lowercase())
                .filter(|t| !t.is_empty())
            {
                clauses.push(clause);
                values.push(tag.into());
            }
        }
        if self.favorite {
            clauses.push("EXISTS(SELECT 1 FROM entries WHERE list=2 AND track=tracks.id)");
        }
        let needle = self.query.trim().to_lowercase();
        if !needle.is_empty() {
            clauses.push("(instr(search,?)>0 OR instr(catalog_filename(path),?)>0)");
            values.extend([needle.clone().into(), needle.into()]);
        }
        (clauses.join(" AND "), values)
    }

    pub fn ordering(&self) -> String {
        let (column, nullable) = match self.sort {
            Order::Title => ("title COLLATE NOCASE", false),
            Order::Artist => ("artist COLLATE NOCASE", false),
            Order::Album => ("album COLLATE NOCASE", false),
            Order::Year => ("year", true),
            Order::Duration => ("duration", false),
            Order::Added => ("added_at", true),
            Order::Format => ("format", true),
        };
        let direction = if self.descending { "DESC" } else { "ASC" };
        if nullable && !self.descending {
            format!("{column} IS NULL,{column} {direction},id")
        } else {
            format!("{column} {direction},id")
        }
    }

    pub fn add_to(&self, db: &Connection, list: i64) -> rusqlite::Result<usize> {
        let (filter, mut values) = self.predicate();
        values.insert(0, list.into());
        db.execute(&format!("INSERT OR IGNORE INTO entries(list,track) SELECT ?,id FROM tracks WHERE {filter} ORDER BY {}",self.ordering()),params_from_iter(values))
    }
}
#[derive(Serialize)]
pub struct SearchPage {
    tracks: Vec<db::TrackRow>,
    total: Option<i64>,
}
fn page(db: &mut Connection, spec: &Search, offset: u32) -> rusqlite::Result<SearchPage> {
    let tx = db.transaction()?;
    let (filter, mut values) = spec.predicate();
    let total = if offset == 0 {
        Some(tx.query_row(
            &format!("SELECT count(*) FROM tracks WHERE {filter}"),
            params_from_iter(&values),
            |r| r.get(0),
        )?)
    } else {
        None
    };
    values.push(i64::from(offset).into());
    let tracks = {
        let mut statement=tx.prepare(&format!("SELECT id,title,artist,album,genre,year,duration,cover FROM tracks WHERE {filter} ORDER BY {} LIMIT 61 OFFSET ?",spec.ordering()))?;
        let rows = statement.query_map(params_from_iter(values), db::read_track)?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    tx.commit()?;
    Ok(SearchPage { tracks, total })
}

#[tauri::command]
pub async fn search_tracks(
    library: State<'_, Library>,
    spec: Search,
    offset: u32,
) -> Result<SearchPage, String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        page(&mut db::connect(&path)?, &spec, offset).map_err(db::error)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collections::{from_view, PlaybackView};
    use std::time::Instant;

    fn fixture(count: i64) -> Connection {
        let db = Connection::open_in_memory().unwrap();
        crate::catalog::register_functions(&db).unwrap();
        db.execute_batch(include_str!("library_v3.sql")).unwrap();
        db.execute_batch(include_str!("library_v4.sql")).unwrap();
        db.execute("WITH RECURSIVE seq(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM seq WHERE x<?1)
          INSERT INTO tracks(id,path,title,artist,album_artist,album,genre,year,duration,search,modified,bytes,format,added_at)
          SELECT x,printf('music/Файл%05d.wav',x),'Звезда','Борей','Коллектив','Небо',
          CASE WHEN x%4=0 THEN 'Ambient' ELSE 'Jazz' END,2021,100+x%120,
          'звезда борей коллектив небо '||CASE WHEN x%4=0 THEN 'ambient' ELSE 'jazz' END,'stamp',10,
          CASE WHEN x%2=0 THEN 'wav' ELSE 'flac' END,1700000000+x FROM seq",[count]).unwrap();
        db.execute_batch("INSERT INTO lists VALUES(3,'QA'); INSERT INTO entries(list,track) SELECT 2,id FROM tracks WHERE id%2=0; ANALYZE;").unwrap();
        db
    }
    fn spec(json: &str) -> Search {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn search_fields_filters_pages_and_playback_use_same_order() {
        let mut db = fixture(600);
        for term in ["ЗВЕЗ", "БОРЕ", "КОЛЛЕК", "НЕБ", "AMBI", "ФАЙЛ00001"] {
            assert!(
                page(
                    &mut db,
                    &Search {
                        query: term.into(),
                        ..Default::default()
                    },
                    0
                )
                .unwrap()
                .total
                .unwrap()
                    > 0
            );
        }
        let filter = spec(
            r#"{"query":"ФАЙЛ","artist":"БОРЕЙ","album":"НЕБО","genre":"aMbIent","yearFrom":2020,"yearTo":2021,"format":"WAV","durationFrom":100,"durationTo":219,"addedFrom":1700000001,"addedBefore":1700000600,"favorite":true,"sort":"duration","descending":true}"#,
        );
        let mut expected = Vec::new();
        let initial = page(&mut db, &filter, 0).unwrap();
        assert_eq!(initial.total, Some(149));
        for offset in [0, 60, 120] {
            let part = page(&mut db, &filter, offset).unwrap();
            expected.extend(part.tracks.iter().take(60).map(|row| {
                // TrackRow's JSON is also the UI boundary.
                serde_json::to_value(row).unwrap()["id"].as_i64().unwrap()
            }));
        }
        assert_eq!(
            expected
                .iter()
                .collect::<std::collections::BTreeSet<_>>()
                .len(),
            149
        );
        assert_eq!(filter.add_to(&db, 3).unwrap(), 149);
        let ordered = db
            .prepare("SELECT track FROM entries WHERE list=3 ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<Vec<i64>, _>>()
            .unwrap();
        assert_eq!(ordered, expected);
        let view = PlaybackView {
            search: Some(filter),
            scope: None,
            query: String::new(),
            album: None,
            sort: db::Sort::Title,
            list: None,
        };
        assert_eq!(
            from_view(
                &db,
                Some(view),
                Some(expected[59]),
                false,
                false,
                false,
                &[]
            )
            .unwrap(),
            Some(expected[60])
        );
        assert_eq!(
            page(&mut db, &spec(r#"{"query":"' OR 1=1 --"}"#), 0)
                .unwrap()
                .total,
            Some(0)
        );
    }
    #[test]
    fn synthetic_search_timings() {
        for n in [10_000, 50_000] {
            let mut db = fixture(n);
            for (name, data) in [
                ("filename prefix", r#"{"query":"ФАЙЛ00"}"#),
                (
                    "combined",
                    r#"{"query":"ФАЙЛ","genre":"AMBIENT","format":"wav","yearFrom":2020,"yearTo":2022,"durationFrom":170,"addedFrom":1700000100,"favorite":true,"sort":"added","descending":true}"#,
                ),
            ] {
                let s = spec(data);
                let result = page(&mut db, &s, 0).unwrap();
                assert!(result.total.unwrap() > 61);
                let mut times: Vec<_> = (0..15)
                    .map(|_| {
                        let start = Instant::now();
                        let page = page(&mut db, &s, 0).unwrap();
                        assert_eq!(page.tracks.len(), 61);
                        start.elapsed().as_secs_f64() * 1000.
                    })
                    .collect();
                times.sort_by(f64::total_cmp);
                println!(
                    "{n} {name}: {:.2} ms median; {} results",
                    times[7],
                    result.total.unwrap()
                );
            }
        }
    }
}
