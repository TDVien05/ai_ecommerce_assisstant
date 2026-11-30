ALTER TABLE shops ADD COLUMN messenger_auto_send boolean NOT NULL DEFAULT false;
ALTER TABLE shops ADD COLUMN messenger_auto_send_payment boolean NOT NULL DEFAULT false;
ALTER TABLE shops ADD CONSTRAINT shops_messenger_payment_mode_check
  CHECK (messenger_auto_send OR NOT messenger_auto_send_payment);

ALTER TABLE messenger_outbox DROP CONSTRAINT messenger_outbox_source_check;
ALTER TABLE messenger_outbox ADD CONSTRAINT messenger_outbox_source_check
  CHECK (source IN ('bot', 'bot_auto', 'owner', 'assistant'));
CREATE INDEX messenger_outbox_daily_auto_idx ON messenger_outbox (shop_id, approved_at)
  WHERE source = 'bot_auto';

CREATE TABLE messenger_reply_mode_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  auto_send_before boolean NOT NULL,
  auto_send_after boolean NOT NULL,
  payment_before boolean NOT NULL,
  payment_after boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
