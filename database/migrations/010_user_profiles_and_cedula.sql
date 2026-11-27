ALTER TABLE areas ADD COLUMN is_tic boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX areas_one_tic_area ON areas (is_tic) WHERE is_tic;

INSERT INTO areas(code,name,is_tic) VALUES ('TIC','Tecnologías de la Información',true)
ON CONFLICT (code) DO UPDATE SET is_tic=true;

ALTER TABLE users
  ADD COLUMN cedula varchar(10) UNIQUE CHECK (cedula ~ '^[0-9]{10}$'),
  DROP CONSTRAINT users_role_check;

UPDATE tickets SET assigned_to=NULL
WHERE status NOT IN ('resolved','closed')
  AND assigned_to IN (SELECT id FROM users WHERE role<>'admin');

UPDATE users SET role='consultation' WHERE role<>'admin';
UPDATE users SET area_id=(SELECT id FROM areas WHERE is_tic) WHERE role='admin';

ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('admin','consultation')),
  ADD CONSTRAINT users_admin_area_check CHECK (role<>'admin' OR area_id IS NOT NULL);

DELETE FROM sessions;
