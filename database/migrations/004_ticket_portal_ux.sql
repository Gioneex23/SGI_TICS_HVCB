ALTER TABLE users ADD COLUMN area_id integer REFERENCES areas(id);
ALTER TABLE tickets ADD COLUMN estimated_resolution_on date;
ALTER TABLE users ADD COLUMN created_at timestamptz, ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE areas ADD COLUMN created_at timestamptz, ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE warehouses ADD COLUMN created_at timestamptz, ALTER COLUMN created_at SET DEFAULT now();
CREATE INDEX tickets_active_area_listing ON tickets (area_id,created_at DESC,id DESC)
  WHERE status <> 'closed';

CREATE TABLE ticket_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id integer NOT NULL REFERENCES tickets(id),
  message_id bigint UNIQUE REFERENCES ticket_messages(id),
  actor_id integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_notifications_listing ON ticket_notifications (created_at DESC,id DESC);

CREATE TABLE ticket_notification_reads (
  notification_id bigint NOT NULL REFERENCES ticket_notifications(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id,notification_id)
);
