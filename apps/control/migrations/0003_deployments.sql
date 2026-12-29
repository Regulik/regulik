CREATE TABLE deployments (
  id TEXT PRIMARY KEY NOT NULL,
  application_id TEXT NOT NULL REFERENCES applications(id),
  release_id TEXT NOT NULL REFERENCES releases(id),
  revision INTEGER NOT NULL,
  manifest TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(application_id, revision)
);
