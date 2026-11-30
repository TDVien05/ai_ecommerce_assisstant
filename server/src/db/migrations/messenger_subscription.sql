ALTER TABLE shops ADD COLUMN fb_page_token_state text;
ALTER TABLE shops ADD COLUMN fb_page_token_expires_at timestamptz;
ALTER TABLE shops ADD COLUMN fb_page_webhook_state text;
ALTER TABLE shops ADD COLUMN fb_page_webhook_error text;
