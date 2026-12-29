CREATE TABLE releases (
  id TEXT PRIMARY KEY NOT NULL,
  application_id TEXT NOT NULL REFERENCES applications(id),
  artifact_hash TEXT NOT NULL REFERENCES artifacts(hash),
  compatibility_date TEXT NOT NULL,
  compatibility_flags TEXT NOT NULL,
  validation_status TEXT NOT NULL,
  validated_at INTEGER,
  validation_error TEXT,
  validation_detail TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(application_id, artifact_hash, compatibility_date, compatibility_flags)
);
