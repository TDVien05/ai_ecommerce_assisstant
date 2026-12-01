-- Orders placed through the Messenger bot. A request starts as the quote the customer is shown;
-- it becomes an order either automatically or after the owner approves it.
CREATE TABLE order_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  page_id text NOT NULL,
  quote_mid text NOT NULL,
  quote_message text NOT NULL,
  confirm_mid text,
  items jsonb NOT NULL,
  recipient_name text NOT NULL,
  recipient_phone text NOT NULL,
  recipient_address text NOT NULL,
  province text NOT NULL,
  subtotal bigint NOT NULL CHECK (subtotal >= 0),
  shipping_fee bigint NOT NULL CHECK (shipping_fee >= 0),
  total bigint NOT NULL CHECK (total >= 0),
  shipping_zone text NOT NULL,
  shipping_fee_version text NOT NULL,
  status text NOT NULL DEFAULT 'QUOTED'
    CHECK (status IN ('QUOTED', 'PENDING', 'ORDERED', 'REJECTED', 'SUPERSEDED')),
  order_id uuid UNIQUE REFERENCES orders(id) ON DELETE SET NULL,
  automatic boolean NOT NULL DEFAULT false,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (shop_id, conversation_id) REFERENCES conversations(shop_id, id) ON DELETE CASCADE
);

-- A conversation has at most one quote or request that is still open.
CREATE UNIQUE INDEX order_requests_open_idx ON order_requests (shop_id, conversation_id)
  WHERE status IN ('QUOTED', 'PENDING');
CREATE INDEX order_requests_daily_auto_idx ON order_requests (shop_id, decided_at) WHERE automatic;

ALTER TABLE shops ADD COLUMN messenger_auto_order boolean NOT NULL DEFAULT false;
ALTER TABLE messenger_reply_mode_audit ADD COLUMN auto_order_before boolean NOT NULL DEFAULT false;
ALTER TABLE messenger_reply_mode_audit ADD COLUMN auto_order_after boolean NOT NULL DEFAULT false;

-- Server-built order messages: the quote, the transfer details and the VietQR image.
ALTER TABLE messenger_outbox ADD COLUMN image_url text;
ALTER TABLE messenger_outbox DROP CONSTRAINT messenger_outbox_source_check;
ALTER TABLE messenger_outbox ADD CONSTRAINT messenger_outbox_source_check
  CHECK (source IN ('bot', 'bot_auto', 'owner', 'assistant', 'order'));
