ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','operator','viewer','requester'));

ALTER TABLE tickets
  DROP CONSTRAINT tickets_status_check,
  DROP CONSTRAINT tickets_check1,
  ADD COLUMN category varchar(20) NOT NULL DEFAULT 'general'
    CHECK (category IN ('general','equipment','network','software','access')),
  ADD COLUMN source varchar(10) NOT NULL DEFAULT 'staff' CHECK (source IN ('staff','portal')),
  ADD COLUMN assigned_to integer REFERENCES users(id),
  ADD COLUMN first_response_at timestamptz,
  ADD COLUMN response_due_at timestamptz,
  ADD COLUMN resolution_due_at timestamptz,
  ADD COLUMN closed_at timestamptz,
  ADD CONSTRAINT tickets_status_check CHECK (status IN ('open','in_progress','waiting_user','waiting_external','resolved','closed')),
  ADD CONSTRAINT tickets_solution_check CHECK (
    CASE WHEN status IN ('resolved','closed') THEN resolved_at IS NOT NULL AND resolution IS NOT NULL
      ELSE resolved_at IS NULL AND resolution IS NULL END
  ),
  ADD CONSTRAINT tickets_closed_check CHECK ((status='closed') = (closed_at IS NOT NULL));

ALTER TABLE ticket_history DROP CONSTRAINT ticket_history_status_check;
ALTER TABLE ticket_history ADD CONSTRAINT ticket_history_status_check
  CHECK (status IN ('open','in_progress','waiting_user','waiting_external','resolved','closed'));

DROP INDEX tickets_one_active_repair;
CREATE UNIQUE INDEX tickets_one_active_repair ON tickets (asset_id)
  WHERE kind = 'repair' AND status IN ('in_progress','waiting_user','waiting_external');
CREATE INDEX tickets_requester_listing ON tickets (created_by,created_at DESC,id DESC);
CREATE INDEX tickets_assignee_listing ON tickets (assigned_to,created_at DESC,id DESC);

CREATE FUNCTION set_ticket_deadlines() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.response_due_at := NEW.created_at + (CASE NEW.priority
    WHEN 'urgent' THEN interval '30 minutes' WHEN 'high' THEN interval '2 hours'
    WHEN 'low' THEN interval '24 hours' ELSE interval '8 hours' END);
  NEW.resolution_due_at := NEW.created_at + (CASE NEW.priority
    WHEN 'urgent' THEN interval '4 hours' WHEN 'high' THEN interval '12 hours'
    WHEN 'low' THEN interval '72 hours' ELSE interval '36 hours' END);
  RETURN NEW;
END;
$$;
CREATE TRIGGER tickets_deadlines BEFORE INSERT OR UPDATE OF priority ON tickets
  FOR EACH ROW EXECUTE FUNCTION set_ticket_deadlines();
UPDATE tickets SET priority=priority, category=CASE WHEN kind='repair' THEN 'equipment' ELSE 'general' END;
ALTER TABLE tickets ALTER COLUMN response_due_at SET NOT NULL, ALTER COLUMN resolution_due_at SET NOT NULL;

CREATE TABLE ticket_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id integer NOT NULL REFERENCES tickets(id),
  author_id integer NOT NULL REFERENCES users(id),
  client_id uuid NOT NULL,
  body varchar(2000) NOT NULL CHECK (btrim(body)<>''),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ticket_id,author_id,client_id)
);
CREATE INDEX ticket_messages_listing ON ticket_messages (ticket_id,created_at DESC,id DESC);
