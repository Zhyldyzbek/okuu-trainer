ALTER TABLE trainer_profiles RENAME COLUMN email TO account;

CREATE TABLE trainer_sessions (
  secret_hash TEXT PRIMARY KEY NOT NULL,
  github_id TEXT NOT NULL,
  login TEXT NOT NULL,
  full_name TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX trainer_sessions_expiry ON trainer_sessions (expires_at);
