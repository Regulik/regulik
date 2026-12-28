-- The primary application address moves from applications.hostname to the
-- domains slice. Old data is backfilled; the old column is removed.
CREATE TABLE _applicationHostnames (
  applicationId TEXT PRIMARY KEY NOT NULL,
  hostname TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO _applicationHostnames (applicationId, hostname)
  SELECT id, hostname FROM applications;
--> statement-breakpoint
CREATE TABLE applications_new (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  activeReleaseId TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  tokenGeneration INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
INSERT INTO applications_new (id, name, activeReleaseId, revision, tokenGeneration, createdAt)
  SELECT id, name, activeReleaseId, revision, tokenGeneration, createdAt
  FROM applications;
--> statement-breakpoint
CREATE TABLE credentials_new (
  applicationId TEXT PRIMARY KEY NOT NULL REFERENCES applications_new(id),
  tokenHash TEXT NOT NULL UNIQUE,
  createdAt INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
INSERT INTO credentials_new (applicationId, tokenHash, createdAt)
  SELECT applicationId, tokenHash, createdAt FROM credentials;
--> statement-breakpoint
CREATE TABLE tokenOperations_new (
  operationKey TEXT PRIMARY KEY NOT NULL,
  applicationId TEXT NOT NULL REFERENCES applications_new(id),
  generation INTEGER NOT NULL,
  operation TEXT NOT NULL DEFAULT 'rotate',
  allowCreate INTEGER NOT NULL DEFAULT 0,
  UNIQUE(applicationId, generation)
);
--> statement-breakpoint
INSERT INTO tokenOperations_new (operationKey, applicationId, generation, operation, allowCreate)
  SELECT operationKey, applicationId, generation, operation, allowCreate
  FROM tokenOperations;
--> statement-breakpoint
DROP TABLE credentials;
--> statement-breakpoint
DROP TABLE tokenOperations;
--> statement-breakpoint
DROP TABLE applications;
--> statement-breakpoint
ALTER TABLE applications_new RENAME TO applications;
--> statement-breakpoint
ALTER TABLE credentials_new RENAME TO credentials;
--> statement-breakpoint
ALTER TABLE tokenOperations_new RENAME TO tokenOperations;
--> statement-breakpoint
CREATE TABLE domainBindings (
  id TEXT PRIMARY KEY NOT NULL,
  applicationId TEXT NOT NULL REFERENCES applications(id),
  hostname TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'primary',
  state TEXT NOT NULL DEFAULT 'pending',
  revision INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX domainBindings_applicationId_primary
  ON domainBindings(applicationId)
  WHERE kind = 'primary';
--> statement-breakpoint
INSERT INTO domainBindings (id, applicationId, hostname, kind, state, revision, createdAt)
  SELECT h.applicationId, h.applicationId, h.hostname, 'primary', 'pending', 0, a.createdAt
  FROM _applicationHostnames h
  JOIN applications a ON a.id = h.applicationId;
--> statement-breakpoint
DROP TABLE _applicationHostnames;
