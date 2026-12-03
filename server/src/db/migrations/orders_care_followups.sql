-- Care after a completed order (docs/MESSENGER.md, "Chăm sóc sau đơn"). The owner turns it on per
-- conversation; the server then asks the customer how the order went and reports the answer.
ALTER TABLE conversations ADD COLUMN care_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE care_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'WAITING', 'ASKED', 'REPLIED', 'FAILED', 'CANCELLED')),
  question text,
  outcome text CHECK (outcome IN ('OK', 'ISSUE', 'UNCLEAR')),
  reply_text text,
  summary text,
  failure_reason text,
  asked_at timestamptz,
  replied_at timestamptz,
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, order_id),
  FOREIGN KEY (shop_id, conversation_id) REFERENCES conversations(shop_id, id) ON DELETE CASCADE
);

CREATE INDEX care_followups_conversation_idx ON care_followups (shop_id, conversation_id, created_at);
CREATE INDEX care_followups_unsent_idx ON care_followups (updated_at) WHERE status IN ('PENDING', 'WAITING');

ALTER TABLE messenger_outbox DROP CONSTRAINT messenger_outbox_source_check;
ALTER TABLE messenger_outbox ADD CONSTRAINT messenger_outbox_source_check
  CHECK (source IN ('bot', 'bot_auto', 'owner', 'assistant', 'order', 'care'));
