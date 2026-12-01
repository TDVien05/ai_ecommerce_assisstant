-- The central chat is split into sessions. assistant_messages.conversation_id is now a session ID,
-- a work thread ID, 'alerts' (alert notices pinned in every session) or 'proactive'.
CREATE TABLE assistant_sessions (
  shop_id    uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  id         text NOT NULL,
  title      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (shop_id, id)
);
CREATE INDEX assistant_sessions_shop_updated_idx ON assistant_sessions (shop_id, updated_at DESC) WHERE deleted_at IS NULL;

UPDATE assistant_messages SET conversation_id = 'alerts' WHERE conversation_id = 'hub' AND id LIKE 'notice-%';

-- What each shop already had in the central chat becomes one session.
WITH legacy AS (
  SELECT shop_id, gen_random_uuid()::text AS id, min(created_at) AS created_at, max(created_at) AS updated_at
    FROM (SELECT shop_id, created_at FROM assistant_messages WHERE conversation_id = 'hub'
          UNION ALL SELECT shop_id, created_at FROM assistant_steps WHERE conversation_id = 'hub') old
   GROUP BY shop_id
), added AS (
  INSERT INTO assistant_sessions (shop_id, id, title, created_at, updated_at)
  SELECT shop_id, id, 'Cuộc trò chuyện trước đây', created_at, updated_at FROM legacy
  RETURNING shop_id, id
), moved AS (
  UPDATE assistant_messages m SET conversation_id = a.id FROM added a
   WHERE m.shop_id = a.shop_id AND m.conversation_id = 'hub'
)
UPDATE assistant_steps s SET conversation_id = a.id FROM added a
 WHERE s.shop_id = a.shop_id AND s.conversation_id = 'hub';
