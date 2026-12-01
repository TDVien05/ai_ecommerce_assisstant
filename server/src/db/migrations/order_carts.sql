-- What the bot has collected for an order so far, so nothing is lost between customer messages.
-- One per conversation, removed when the order is made.
CREATE TABLE order_carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  conversation_id uuid NOT NULL UNIQUE,
  items jsonb NOT NULL,
  recipient_name text,
  recipient_phone text,
  recipient_address text,
  province text,
  asked_province text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (shop_id, conversation_id) REFERENCES conversations(shop_id, id) ON DELETE CASCADE
);
