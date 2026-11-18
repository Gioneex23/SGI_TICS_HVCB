CREATE INDEX assets_listing_order ON assets (created_at DESC, id DESC);
CREATE INDEX assets_listing_by_area ON assets (area_id, created_at DESC, id DESC);
CREATE INDEX tickets_listing_order ON tickets (created_at DESC, id DESC);
CREATE INDEX tickets_listing_by_asset ON tickets (asset_id, created_at DESC, id DESC) WHERE asset_id IS NOT NULL;
CREATE INDEX stock_movements_listing_order ON stock_movements (created_at DESC, id DESC);
