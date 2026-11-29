-- Product search fields: season/category/tags for the customer bot, plus a normalised
-- search_text so "ao khoac" finds "Áo khoác" without the unaccent extension.
-- The project deliberately does not CREATE EXTENSION in production, so this uses built-ins only.

CREATE OR REPLACE FUNCTION flowy_norm(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT regexp_replace(
    translate(
      lower(value),
      'áàảãạăắằẳẵặâấầẩẫậéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵđ',
      'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'
    ),
    '\s+', ' ', 'g'
  )
$$;

ALTER TABLE products ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE products ADD COLUMN IF NOT EXISTS season text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS category text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_season_check') THEN
    ALTER TABLE products ADD CONSTRAINT products_season_check
      CHECK (season IS NULL OR season IN ('xuan', 'ha', 'thu', 'dong', 'bon_mua'));
  END IF;
END $$;

-- STORED so reads never recompute it; the columns it reads are plain text, all immutable functions.
ALTER TABLE products ADD COLUMN IF NOT EXISTS search_text text GENERATED ALWAYS AS (
  flowy_norm(
    coalesce(name, '') || ' ' || coalesce(sku, '') || ' ' ||
    coalesce(description, '') || ' ' || coalesce(category, '')
  )
) STORED;

CREATE INDEX IF NOT EXISTS products_shop_tags_idx ON products USING GIN (tags);
CREATE INDEX IF NOT EXISTS products_shop_season_idx ON products (shop_id, season);
