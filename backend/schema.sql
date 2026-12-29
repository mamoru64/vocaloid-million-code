-- ボカロ探偵 MILLION CODE backend schema (Cloudflare D1 / SQLite)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS songs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  producer TEXT NOT NULL,
  title TEXT NOT NULL,
  year INTEGER,
  clue TEXT NOT NULL DEFAULT '',
  video_provider TEXT,
  video_id TEXT,
  source TEXT,
  published_at TEXT,
  view_count INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(producer, title)
);

CREATE TABLE IF NOT EXISTS attributes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,          -- voice / genre / mood / tag / era / ...
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(kind, name)
);

-- weight: -1 (definitely not) .. +1 (definitely yes). No row = unrated/unknown.
CREATE TABLE IF NOT EXISTS song_attributes (
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  attribute_id INTEGER NOT NULL REFERENCES attributes(id) ON DELETE CASCADE,
  weight REAL NOT NULL DEFAULT 1.0 CHECK(weight >= -1 AND weight <= 1),
  confidence REAL NOT NULL DEFAULT 1.0 CHECK(confidence >= 0 AND confidence <= 1),
  votes INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(song_id, attribute_id)
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attribute_id INTEGER REFERENCES attributes(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'attribute',
  text TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  result TEXT NOT NULL CHECK(result IN ('win','lose')),
  guessed_song_id INTEGER REFERENCES songs(id),
  correct_song_id INTEGER REFERENCES songs(id),
  answers TEXT NOT NULL DEFAULT '[]',  -- JSON: [{attribute_id|kind+name, answer:-1..1}]
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_song_attributes_attr ON song_attributes(attribute_id);
CREATE INDEX IF NOT EXISTS idx_attributes_kind ON attributes(kind);
CREATE INDEX IF NOT EXISTS idx_plays_created ON plays(created_at);
