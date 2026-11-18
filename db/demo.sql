WITH fixtures(tag, name, category, serial, status) AS (
  VALUES ('TIC-DEMO-001', 'Portátil de estación de enfermería', 'Portátil', 'DEMO-L01', 'available'),
         ('TIC-DEMO-002', 'Impresora de admisión', 'Impresora', 'DEMO-P02', 'maintenance'),
         ('TIC-DEMO-003', 'Monitor de consulta externa', 'Monitor', 'DEMO-M03', 'loaned'),
         ('TIC-DEMO-004', 'Equipo de respaldo', 'Computador', 'DEMO-C04', 'available')
), fixed_fixture AS (
  INSERT INTO fixed_assets(code, name, source) VALUES ('AF-DEMO-001', 'Portátil de estación de enfermería', 'manual')
  ON CONFLICT DO NOTHING RETURNING id
), inserted_assets AS (
  INSERT INTO assets(tag, name, category, serial, status, area_id, warehouse_id, fixed_asset_id)
  SELECT f.*, $1, w.id, fixed_fixture.id FROM fixtures f
  JOIN warehouses w ON w.area_id=$1 AND w.name='Bodega de equipos TIC'
  LEFT JOIN fixed_fixture ON f.tag='TIC-DEMO-001'
  ON CONFLICT (tag) DO NOTHING RETURNING *
), inserted_loans AS (
  INSERT INTO loans(asset_id, area_id, borrower, due_on)
  SELECT id, area_id, 'Mesa de ayuda (demo)', CURRENT_DATE + 7
  FROM inserted_assets WHERE tag='TIC-DEMO-003'
), inserted_tickets AS (
  INSERT INTO tickets(area_id, asset_id, title, description, kind, priority, status, created_by, resolution, resolved_at)
  SELECT area_id, id, 'Atasco recurrente de papel', 'Revisar bandeja y rodillos.',
         'repair', 'high', 'in_progress', $2::int, NULL::text, NULL::timestamptz
  FROM inserted_assets WHERE tag='TIC-DEMO-002'
  UNION ALL
  SELECT area_id, id, 'Configurar perfil de impresión', 'Verificar opciones del área.',
         'support', 'normal', 'open', $2, NULL, NULL
  FROM inserted_assets WHERE tag='TIC-DEMO-004'
  UNION ALL
  SELECT area_id, id, 'Instalar actualización de sistema', 'Actualizar el equipo de la estación.',
         'support', 'low', 'resolved', $2, 'Actualización instalada y comprobada.', now()
  FROM inserted_assets WHERE tag='TIC-DEMO-001'
  RETURNING *
), inserted_ticket_history AS (
  INSERT INTO ticket_history(ticket_id, actor_id, status, detail)
  SELECT id, $2, status, coalesce(resolution, 'Estado inicial de demostración') FROM inserted_tickets
), inserted_costs AS (
  INSERT INTO costs(area_id, asset_id, ticket_id, actor_id, kind, amount, description, incurred_on)
  SELECT area_id, asset_id, id, $2, 'repair', 48.50, 'Rodillos de repuesto', CURRENT_DATE
  FROM inserted_tickets WHERE kind='repair'
), inserted_supplies AS (
  INSERT INTO supplies(sku, name, unit) VALUES ('DEMO-SUM-01','Tóner negro','unidad'),
    ('DEMO-SUM-02','Cable de red Cat 6','unidad')
  ON CONFLICT DO NOTHING RETURNING *
), inserted_stock AS (
  INSERT INTO stock(warehouse_id, supply_id, quantity, minimum)
  SELECT w.id, s.id, CASE s.sku WHEN 'DEMO-SUM-01' THEN 2 ELSE 14 END, 4
  FROM inserted_supplies s JOIN warehouses w ON w.area_id=$1 AND w.name='Bodega de suministros TIC'
  RETURNING *
), inserted_movements AS (
  INSERT INTO stock_movements(warehouse_id, supply_id, actor_id, delta, balance, reason)
  SELECT warehouse_id, supply_id, $2, quantity, quantity, 'Inventario inicial de demostración'
  FROM inserted_stock
)
INSERT INTO asset_history(asset_id, area_id, actor_id, kind, detail)
SELECT id, area_id, $2, 'registered', 'Registro inicial de demostración' FROM inserted_assets
UNION ALL
SELECT id, area_id, $2, 'loaned', 'Préstamo de demostración' FROM inserted_assets WHERE tag='TIC-DEMO-003'
UNION ALL
SELECT id, area_id, $2, 'repair_started', 'Reparación de demostración' FROM inserted_assets WHERE tag='TIC-DEMO-002';
