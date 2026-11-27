ALTER TABLE tickets ADD COLUMN reported_impact varchar(6)
  CHECK (reported_impact IN ('low','medium','high'));

ALTER TABLE ticket_notification_reads ADD COLUMN dismissed_at timestamptz;
