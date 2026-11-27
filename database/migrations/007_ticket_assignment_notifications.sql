ALTER TABLE ticket_notifications ADD COLUMN assignee_id integer REFERENCES users(id);
ALTER TABLE ticket_notifications ADD CONSTRAINT ticket_notification_assignment_check
  CHECK (assignee_id IS NULL OR (message_id IS NULL AND ticket_status IS NULL));
