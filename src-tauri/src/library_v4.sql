ALTER TABLE tracks ADD COLUMN file_key TEXT;
ALTER TABLE tracks ADD COLUMN audio_hash BLOB;
ALTER TABLE tracks ADD COLUMN folder TEXT;
ALTER TABLE tracks ADD COLUMN format TEXT;
ALTER TABLE tracks ADD COLUMN added_at INTEGER;
ALTER TABLE tracks ADD COLUMN modified_at INTEGER;
CREATE INDEX tracks_file_key ON tracks(file_key) WHERE file_key IS NOT NULL;
CREATE INDEX tracks_folder ON tracks(folder, title COLLATE NOCASE, id);
CREATE INDEX tracks_artist ON tracks(artist, title COLLATE NOCASE, id);
CREATE INDEX tracks_genre ON tracks(genre, title COLLATE NOCASE, id);
CREATE INDEX tracks_recent ON tracks(added_at DESC, id);
CREATE INDEX tracks_title ON tracks(title COLLATE NOCASE, id);
CREATE INDEX entries_order ON entries(list,id);
CREATE INDEX entries_track ON entries(track);
CREATE TABLE listening_history (
    id INTEGER PRIMARY KEY,
    track INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    played_at INTEGER NOT NULL
);
CREATE INDEX history_time ON listening_history(played_at DESC,id);
CREATE INDEX history_track ON listening_history(track);
CREATE INDEX tracks_cover ON tracks(cover) WHERE cover IS NOT NULL;
PRAGMA user_version=4;
