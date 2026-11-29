CREATE INDEX webhook_events_messenger_receipt_idx
  ON webhook_events (shop_id, (payload #>> '{entry,0,id}'), received_at DESC)
  WHERE provider = 'messenger' AND type = 'messenger.message';
