ALTER TABLE customers ADD COLUMN messenger_profile_page_id text;
ALTER TABLE customers ADD COLUMN messenger_profile_name text;
ALTER TABLE customers ADD COLUMN messenger_profile_picture text;
ALTER TABLE customers ADD COLUMN messenger_profile_fetched_at timestamptz;
ALTER TABLE customers ADD COLUMN messenger_profile_attempted_at timestamptz;
ALTER TABLE customers ADD COLUMN messenger_profile_image_retry_at timestamptz;
