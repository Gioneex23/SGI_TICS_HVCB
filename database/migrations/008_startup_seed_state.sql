CREATE TABLE startup_seed_state (
  mode text PRIMARY KEY CHECK (mode IN ('base','demo'))
);

INSERT INTO startup_seed_state(mode)
SELECT 'base' WHERE EXISTS (SELECT 1 FROM users WHERE role='admin')
  AND EXISTS (SELECT 1 FROM areas WHERE code='TIC');

INSERT INTO startup_seed_state(mode)
SELECT 'demo' WHERE EXISTS (SELECT 1 FROM assets WHERE tag='TIC-PAG-001');
