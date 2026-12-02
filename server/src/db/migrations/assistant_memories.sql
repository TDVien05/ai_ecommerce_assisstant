CREATE TABLE assistant_memories (
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  content text NOT NULL CHECK (char_length(content) BETWEEN 3 AND 300),
  content_hash text NOT NULL,
  source text NOT NULL CHECK (source IN ('owner', 'ai_proposed')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (shop_id, id)
);

CREATE UNIQUE INDEX assistant_memories_active_hash_idx
  ON assistant_memories (shop_id, content_hash) WHERE deleted_at IS NULL;
CREATE INDEX assistant_memories_shop_idx
  ON assistant_memories (shop_id, updated_at DESC) WHERE deleted_at IS NULL;
