CREATE TABLE IF NOT EXISTS colleges (
  hostname TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  binding TEXT NOT NULL UNIQUE
);
INSERT OR IGNORE INTO colleges VALUES
  ('north.localhost', 'North College', 'NORTH'),
  ('south.localhost', 'South College', 'SOUTH');
