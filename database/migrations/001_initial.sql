CREATE TABLE areas (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code varchar(30) NOT NULL UNIQUE,
  name varchar(120) NOT NULL
);

CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email varchar(254) NOT NULL UNIQUE CHECK (email = lower(email)),
  name varchar(120) NOT NULL,
  password_hash text NOT NULL,
  role varchar(12) NOT NULL CHECK (role IN ('admin', 'operator', 'viewer'))
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiration ON sessions (expires_at);

CREATE TABLE warehouses (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  area_id integer NOT NULL REFERENCES areas(id),
  name varchar(120) NOT NULL,
  kind varchar(12) NOT NULL CHECK (kind IN ('equipment', 'supplies')),
  UNIQUE (area_id, name),
  UNIQUE (id, area_id, kind),
  UNIQUE (id, kind)
);

CREATE TABLE fixed_assets (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code varchar(60) NOT NULL UNIQUE,
  name varchar(160) NOT NULL,
  source varchar(16) NOT NULL CHECK (source IN ('manual', 'csv')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assets (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tag varchar(50) NOT NULL UNIQUE,
  name varchar(140) NOT NULL,
  category varchar(80) NOT NULL,
  serial varchar(100),
  status varchar(16) NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'loaned', 'maintenance', 'retired')),
  area_id integer NOT NULL REFERENCES areas(id),
  warehouse_id integer,
  warehouse_kind varchar(12) GENERATED ALWAYS AS ('equipment') STORED,
  fixed_asset_id integer UNIQUE REFERENCES fixed_assets(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (warehouse_id, area_id, warehouse_kind) REFERENCES warehouses(id, area_id, kind)
);
CREATE INDEX assets_area_status ON assets (area_id, status);

CREATE TABLE asset_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id integer NOT NULL REFERENCES assets(id),
  area_id integer NOT NULL REFERENCES areas(id),
  actor_id integer NOT NULL REFERENCES users(id),
  kind varchar(24) NOT NULL,
  detail text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX asset_history_lookup ON asset_history (asset_id, created_at DESC, id DESC);
CREATE INDEX asset_history_area_date ON asset_history (area_id, created_at DESC);

CREATE TABLE loans (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id integer NOT NULL REFERENCES assets(id),
  area_id integer NOT NULL REFERENCES areas(id),
  borrower varchar(140) NOT NULL,
  note varchar(1000),
  due_on date NOT NULL,
  checked_out_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  return_note varchar(1000)
);
CREATE UNIQUE INDEX loans_one_open_per_asset ON loans (asset_id) WHERE returned_at IS NULL;
CREATE INDEX loans_area_date ON loans (area_id, checked_out_at DESC);

CREATE TABLE tickets (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  area_id integer NOT NULL REFERENCES areas(id),
  asset_id integer REFERENCES assets(id),
  title varchar(160) NOT NULL,
  description varchar(2000) NOT NULL,
  kind varchar(12) NOT NULL CHECK (kind IN ('support', 'repair')),
  priority varchar(12) NOT NULL CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status varchar(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  created_by integer NOT NULL REFERENCES users(id),
  resolution varchar(2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK (kind <> 'repair' OR asset_id IS NOT NULL),
  CHECK ((status = 'resolved') = (resolved_at IS NOT NULL AND resolution IS NOT NULL))
);
CREATE INDEX tickets_area_status ON tickets (area_id, status, created_at DESC);
CREATE UNIQUE INDEX tickets_one_active_repair ON tickets (asset_id)
  WHERE kind = 'repair' AND status = 'in_progress';

CREATE TABLE ticket_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id integer NOT NULL REFERENCES tickets(id),
  actor_id integer NOT NULL REFERENCES users(id),
  status varchar(16) NOT NULL CHECK (status IN ('open', 'in_progress', 'resolved')),
  detail text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_history_lookup ON ticket_history (ticket_id, created_at DESC, id DESC);

CREATE TABLE costs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  area_id integer NOT NULL REFERENCES areas(id),
  asset_id integer NOT NULL REFERENCES assets(id),
  ticket_id integer REFERENCES tickets(id),
  actor_id integer NOT NULL REFERENCES users(id),
  kind varchar(16) NOT NULL CHECK (kind IN ('repair', 'replacement', 'other')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  description varchar(1000) NOT NULL,
  incurred_on date NOT NULL
);
CREATE INDEX costs_area_date ON costs (area_id, incurred_on DESC);

CREATE TABLE supplies (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku varchar(50) NOT NULL UNIQUE,
  name varchar(140) NOT NULL,
  unit varchar(30) NOT NULL
);

CREATE TABLE stock (
  warehouse_id integer NOT NULL,
  warehouse_kind varchar(12) GENERATED ALWAYS AS ('supplies') STORED,
  supply_id integer NOT NULL REFERENCES supplies(id),
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  minimum integer NOT NULL CHECK (minimum >= 0),
  PRIMARY KEY (warehouse_id, supply_id),
  FOREIGN KEY (warehouse_id, warehouse_kind) REFERENCES warehouses(id, kind)
);

CREATE TABLE stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  warehouse_id integer NOT NULL,
  supply_id integer NOT NULL,
  actor_id integer NOT NULL REFERENCES users(id),
  delta integer NOT NULL CHECK (delta <> 0),
  balance integer NOT NULL CHECK (balance >= 0),
  reason varchar(1000) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (warehouse_id, supply_id) REFERENCES stock(warehouse_id, supply_id)
);
CREATE INDEX stock_movements_lookup ON stock_movements (warehouse_id, supply_id, created_at DESC);
