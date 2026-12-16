CREATE TABLE portfolio_data (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE owner_sessions (token_hash TEXT PRIMARY KEY, csrf_token TEXT NOT NULL, expires INTEGER NOT NULL, authenticated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX owner_sessions_expiry ON owner_sessions(expires);
--> statement-breakpoint
CREATE TABLE auth_rate (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE owner_passkeys (id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, transports TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE auth_challenges (id TEXT PRIMARY KEY, challenge TEXT NOT NULL, kind TEXT NOT NULL, binding_hash TEXT NOT NULL, expires INTEGER NOT NULL);
