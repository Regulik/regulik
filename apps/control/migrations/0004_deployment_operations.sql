CREATE TABLE deployment_operations (
  operation_key TEXT PRIMARY KEY NOT NULL,
  application_id TEXT NOT NULL REFERENCES applications(id),
  kind TEXT NOT NULL,
  artifact_hash TEXT,
  compatibility_date TEXT,
  base_revision INTEGER NOT NULL,
  deployment_id TEXT REFERENCES deployments(id)
);
