use crate::{db, library::Library};
use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

pub fn prefix(folder: &str) -> String {
    if folder.ends_with(['\\', '/']) {
        folder.into()
    } else {
        format!("{folder}\\")
    }
}

#[derive(Serialize)]
pub struct FolderRow {
    path: String,
    tracks: i64,
    folders: i64,
    file: bool,
}

fn page(
    db: &Connection,
    root: Option<&str>,
    parent: Option<&str>,
    query: &str,
    offset: u32,
) -> rusqlite::Result<Vec<FolderRow>> {
    let query = query.trim().to_lowercase();
    let mut statement;
    let read = |r: &rusqlite::Row<'_>| {
        Ok(FolderRow {
            path: r.get(0)?,
            tracks: r.get(1)?,
            folders: r.get(2)?,
            file: r.get(3)?,
        })
    };
    if let (Some(root), Some(parent)) = (root, parent) {
        statement=db.prepare("WITH relative AS (
           SELECT substr(folder,length(?2)+1) AS tail FROM membership JOIN tracks ON track=id
           WHERE root=?1 AND substr(folder,1,length(?2))=?2 AND length(folder)>length(?2)
         ), children AS (
           SELECT tail, CASE WHEN instr(tail,char(92))>0 THEN substr(tail,1,instr(tail,char(92))-1) ELSE tail END AS child FROM relative
         ) SELECT ?2||child,count(*),count(DISTINCT CASE WHEN tail<>child THEN
           CASE WHEN instr(substr(tail,length(child)+2),char(92))>0 THEN substr(tail,length(child)+2,instr(substr(tail,length(child)+2),char(92))-1)
           ELSE substr(tail,length(child)+2) END END),0
         FROM children WHERE instr(catalog_fold(child),?3)>0 GROUP BY child
         ORDER BY catalog_fold(child),child LIMIT 61 OFFSET ?4")?;
        statement
            .query_map(params![root, prefix(parent), query, offset], read)?
            .collect()
    } else {
        statement = db.prepare(
            "WITH sources AS (
          SELECT path,rtrim(path,char(92))||char(92) AS prefix
          FROM roots WHERE instr(catalog_fold(path),?1)>0
          ORDER BY catalog_fold(path),path LIMIT 61 OFFSET ?2
        ), distinct_folders AS (
          SELECT DISTINCT s.path,s.prefix,t.folder
          FROM sources s JOIN membership m ON s.path=m.root JOIN tracks t ON t.id=m.track
        ), children AS (
          SELECT path,substr(folder,length(prefix)+1) AS tail FROM distinct_folders
          WHERE substr(folder,1,length(prefix))=prefix AND length(folder)>length(prefix)
        ), counts AS (
          SELECT path,count(DISTINCT CASE WHEN instr(tail,char(92))>0
                THEN substr(tail,1,instr(tail,char(92))-1) ELSE tail END) AS folders
          FROM children GROUP BY path
        ) SELECT s.path,(SELECT count(*) FROM membership WHERE root=s.path),
          coalesce(c.folders,0),EXISTS(SELECT 1 FROM tracks t JOIN membership m ON m.track=t.id
            WHERE t.path=s.path AND m.root=s.path)
          FROM sources s LEFT JOIN counts c ON c.path=s.path ORDER BY catalog_fold(s.path),s.path",
        )?;
        statement.query_map(params![query, offset], read)?.collect()
    }
}

#[tauri::command]
pub async fn folder_page(
    library: State<'_, Library>,
    root: Option<String>,
    parent: Option<String>,
    query: String,
    offset: u32,
) -> Result<Vec<FolderRow>, String> {
    let path = library.path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        page(
            &db::connect(&path)?,
            root.as_deref(),
            parent.as_deref(),
            &query,
            offset,
        )
        .map_err(db::error)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::CatalogScope;
    #[test]
    fn tree_counts_descendants_and_keeps_roots_separate() {
        let db = Connection::open_in_memory().unwrap();
        crate::catalog::register_functions(&db).unwrap();
        db.execute_batch(include_str!("library_v3.sql")).unwrap();
        db.execute_batch(include_str!("library_v4.sql")).unwrap();
        let root = r"C:\Коллекция";
        let a = r"C:\Коллекция\Альбом";
        let b = r"C:\Коллекция\Альбом\盤";
        let near = r"C:\Коллекция\Альбомы";
        db.execute("INSERT INTO roots VALUES (?)", [root]).unwrap();
        for (n, folder) in [root, a, b, near].into_iter().enumerate() {
            let id = n as i64 + 1;
            db.execute("INSERT INTO tracks(id,path,title,artist,album,album_artist,genre,duration,search,modified,bytes,folder) VALUES(?,?,'t','','','','',1,'t','x',1,?)",params![id,format!("{folder}\\{id}.wav"),folder]).unwrap();
            db.execute("INSERT INTO membership VALUES(?,?)", params![root, id])
                .unwrap();
        }
        let roots = page(&db, None, None, "", 0).unwrap();
        assert_eq!((roots[0].tracks, roots[0].folders), (4, 2));
        let children = page(&db, Some(root), Some(root), "АЛЬБОМ", 0).unwrap();
        let node = children.iter().find(|f| f.path == a).unwrap();
        assert_eq!((node.tracks, node.folders), (2, 1));
        assert_eq!(page(&db, Some(root), Some(a), "", 0).unwrap()[0].path, b);
        for recursive in [false, true] {
            let (filter, values) = CatalogScope {
                folder: Some(a.into()),
                folder_root: Some(root.into()),
                recursive,
                ..Default::default()
            }
            .predicate("");
            let n: i64 = db
                .query_row(
                    &format!("SELECT count(*) FROM tracks WHERE {filter}"),
                    rusqlite::params_from_iter(values),
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(n, if recursive { 2 } else { 1 });
        }
    }
}
