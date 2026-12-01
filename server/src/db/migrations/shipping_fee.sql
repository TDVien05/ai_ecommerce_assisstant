-- Mock shipping fee (docs/tools.md, section 3.2). The shop picks the province it ships from;
-- an order keeps the zone and formula version its fee was computed with.
ALTER TABLE shops ADD COLUMN dispatch_province text;
ALTER TABLE orders ADD COLUMN shipping_zone text;
ALTER TABLE orders ADD COLUMN shipping_fee_version text;
