ALTER TABLE assistant_sessions
  ADD COLUMN summary text,
  ADD COLUMN summary_upto_seq bigint NOT NULL DEFAULT 0 CHECK (summary_upto_seq >= 0),
  ADD COLUMN summary_updated_at timestamptz,
  ADD COLUMN summary_depth integer NOT NULL DEFAULT 0 CHECK (summary_depth BETWEEN 0 AND 3),
  ADD COLUMN summary_attempted_at timestamptz;
