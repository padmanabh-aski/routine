-- One opaque, client-encrypted blob per sync room.
CREATE TABLE IF NOT EXISTS docs (
  room       TEXT PRIMARY KEY,
  version    INTEGER NOT NULL,
  payload    TEXT    NOT NULL,
  updated_at INTEGER NOT NULL
);
