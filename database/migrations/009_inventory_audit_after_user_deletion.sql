ALTER TABLE asset_history
  ALTER COLUMN actor_id DROP NOT NULL,
  DROP CONSTRAINT asset_history_actor_id_fkey,
  ADD CONSTRAINT asset_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE costs
  ALTER COLUMN actor_id DROP NOT NULL,
  DROP CONSTRAINT costs_actor_id_fkey,
  ADD CONSTRAINT costs_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE stock_movements
  ALTER COLUMN actor_id DROP NOT NULL,
  DROP CONSTRAINT stock_movements_actor_id_fkey,
  ADD CONSTRAINT stock_movements_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL;
