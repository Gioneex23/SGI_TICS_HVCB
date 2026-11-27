ALTER TABLE ticket_notifications ADD COLUMN ticket_status varchar(16);
ALTER TABLE ticket_notifications ADD CONSTRAINT ticket_notification_status_check CHECK (
  ticket_status IS NULL OR (ticket_status IN ('in_progress','resolved','closed') AND message_id IS NULL)
);

CREATE INDEX ticket_messages_replies ON ticket_messages (ticket_id,author_id,id DESC);
