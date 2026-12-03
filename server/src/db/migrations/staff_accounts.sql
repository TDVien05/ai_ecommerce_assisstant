-- Staff accounts: a shop owner adds people with limited access. Existing accounts are owners.
-- session_version is carried in the JWT; raising it ends every token already issued to the user.
ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'OWNER';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('OWNER', 'STAFF'));
ALTER TABLE users ADD COLUMN disabled_at timestamptz;
ALTER TABLE users ADD COLUMN session_version integer NOT NULL DEFAULT 0;
