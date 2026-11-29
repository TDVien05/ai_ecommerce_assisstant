ALTER TABLE conversations ADD UNIQUE (shop_id, id);
ALTER TABLE messages ADD COLUMN messenger_page_id text;

CREATE INDEX messages_messenger_inbound_idx ON messages (conversation_id, messenger_page_id, created_at DESC)
  WHERE role = 'user' AND messenger_page_id IS NOT NULL;

CREATE TABLE messenger_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  page_id text NOT NULL,
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 2000),
  source text NOT NULL CHECK (source IN ('bot', 'owner', 'assistant')),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'APPROVED', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN', 'REJECTED', 'EXPIRED')),
  dedupe_key text NOT NULL UNIQUE,
  meta_message_id text UNIQUE,
  failure_reason text,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (shop_id, conversation_id) REFERENCES conversations(shop_id, id) ON DELETE CASCADE,
  CHECK ((status = 'SENT') = (meta_message_id IS NOT NULL AND sent_at IS NOT NULL)),
  CHECK (status NOT IN ('APPROVED', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN') OR approved_at IS NOT NULL)
);

CREATE INDEX messenger_outbox_conversation_idx ON messenger_outbox (shop_id, conversation_id, created_at);
CREATE UNIQUE INDEX messenger_outbox_pending_idx ON messenger_outbox (shop_id, conversation_id) WHERE status = 'DRAFT';
