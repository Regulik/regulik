CREATE TABLE installation (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  control_origin TEXT NOT NULL,
  applications_domain TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
);
