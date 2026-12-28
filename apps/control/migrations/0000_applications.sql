CREATE TABLE applications (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  hostname TEXT NOT NULL UNIQUE,
  activeReleaseId TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  tokenGeneration INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE credentials (
  applicationId TEXT PRIMARY KEY NOT NULL REFERENCES applications(id),
  tokenHash TEXT NOT NULL UNIQUE,
  createdAt INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE tokenOperations (
  operationKey TEXT PRIMARY KEY NOT NULL,
  applicationId TEXT NOT NULL REFERENCES applications(id),
  generation INTEGER NOT NULL,
  operation TEXT NOT NULL DEFAULT 'rotate',
  allowCreate INTEGER NOT NULL DEFAULT 0,
  UNIQUE(applicationId, generation)
);
--> statement-breakpoint
CREATE TABLE "user" (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL,
  image TEXT,
  role TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
--> statement-breakpoint
CREATE TABLE session (
  id TEXT PRIMARY KEY NOT NULL,
  expiresAt DATE NOT NULL,
  token TEXT NOT NULL UNIQUE,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE account (
  id TEXT PRIMARY KEY NOT NULL,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt DATE,
  refreshTokenExpiresAt DATE,
  scope TEXT,
  password TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
--> statement-breakpoint
CREATE TABLE verification (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt DATE NOT NULL,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
--> statement-breakpoint
CREATE INDEX session_userId_idx ON session(userId);
--> statement-breakpoint
CREATE INDEX account_userId_idx ON account(userId);
--> statement-breakpoint
CREATE INDEX verification_identifier_idx ON verification(identifier);
