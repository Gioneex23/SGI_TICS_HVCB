WITH area_fixtures(code, name) AS (
  VALUES ('DEMO-ADM','Admisión · Demo'), ('DEMO-CE','Consulta externa · Demo'),
         ('DEMO-LAB','Laboratorio · Demo')
), new_areas AS (
  INSERT INTO areas(code,name) SELECT code,name FROM area_fixtures
  ON CONFLICT DO NOTHING RETURNING id,code
), demo_areas AS (
  SELECT id,code FROM new_areas
  UNION ALL
  SELECT a.id,a.code FROM areas a JOIN area_fixtures f USING (code) WHERE a.id<>$1::int
), warehouse_types(kind,name) AS (
  VALUES ('equipment','Equipos de demostración'),('supplies','Suministros de demostración')
), new_warehouses AS (
  INSERT INTO warehouses(area_id,name,kind)
  SELECT a.id,w.name,w.kind FROM demo_areas a CROSS JOIN warehouse_types w
  ON CONFLICT DO NOTHING RETURNING id,area_id,kind
), demo_warehouses AS (
  SELECT id,area_id,kind FROM new_warehouses
  UNION ALL
  SELECT w.id,w.area_id,w.kind FROM warehouses w JOIN demo_areas a ON w.area_id=a.id
    JOIN warehouse_types t ON w.name=t.name AND w.kind=t.kind
), fixtures(tag, area, name, category, status, fixed_code) AS (
  VALUES
    ('TIC-ESC-101','DEMO-ADM','Computador de ventanilla','Computador','available','AF-ESC-101'),
    ('TIC-ESC-102','DEMO-ADM','Impresora de comprobantes','Impresora','maintenance','AF-ESC-102'),
    ('TIC-ESC-103','DEMO-ADM','Lector de credenciales','Periférico','available',NULL),
    ('TIC-ESC-104','DEMO-ADM','Escáner anterior','Escáner','retired',NULL),
    ('TIC-ESC-201','DEMO-CE','Portátil de contingencia','Portátil','loaned','AF-ESC-201'),
    ('TIC-ESC-202','DEMO-CE','Monitor de sala técnica','Monitor','loaned',NULL),
    ('TIC-ESC-203','DEMO-CE','Punto de acceso de respaldo','Redes','available',NULL),
    ('TIC-ESC-204','DEMO-CE','Portátil de capacitación','Portátil','available','AF-ESC-204'),
    ('TIC-ESC-301','DEMO-LAB','Computador de estaciones','Computador','maintenance','AF-ESC-301'),
    ('TIC-ESC-302','DEMO-LAB','UPS de almacenamiento','Energía','available',NULL),
    ('TIC-ESC-303','DEMO-LAB','Impresora de etiquetas','Impresora','available','AF-ESC-303'),
    ('TIC-ESC-304','DEMO-LAB','Pantalla de información','Monitor','available',NULL)
), new_fixed AS (
  INSERT INTO fixed_assets(code,name,source) SELECT fixed_code,name,'csv' FROM fixtures WHERE fixed_code IS NOT NULL
  ON CONFLICT DO NOTHING RETURNING id,code
), demo_fixed AS (
  SELECT id,code FROM new_fixed
  UNION ALL
  SELECT f.id,f.code FROM fixed_assets f JOIN fixtures d ON d.fixed_code=f.code
), new_assets AS (
  INSERT INTO assets(tag,name,category,serial,status,area_id,warehouse_id,fixed_asset_id,created_at)
  SELECT f.tag,f.name,f.category,'SER-' || f.tag,f.status,a.id,w.id,af.id,now()-interval '9 days'
  FROM fixtures f JOIN demo_areas a ON a.code=f.area
  JOIN demo_warehouses w ON w.area_id=a.id AND w.kind='equipment'
  LEFT JOIN demo_fixed af ON af.code=f.fixed_code
  ON CONFLICT (tag) DO NOTHING RETURNING id,tag,area_id,status,created_at
), local_clock AS (
  SELECT (now() AT TIME ZONE 'America/Guayaquil')::date AS day
), loan_fixtures(tag, borrower, days_elapsed, due_offset, returned) AS (
  VALUES ('TIC-ESC-201','Soporte de visita (demo)',2,7,false),
         ('TIC-ESC-202','Puesto auxiliar (demo)',8,-2,false),
         ('TIC-ESC-204','Capacitación interna (demo)',6,-1,true)
), new_loans AS (
  INSERT INTO loans(asset_id,area_id,borrower,note,due_on,checked_out_at,returned_at,return_note)
  SELECT a.id,a.area_id,f.borrower,'Entrega de demostración',c.day+f.due_offset,
    now()-f.days_elapsed*interval '1 day',
    CASE WHEN f.returned THEN now()-interval '2 days' END,
    CASE WHEN f.returned THEN 'Se comprobó la devolución.' END
  FROM new_assets a JOIN loan_fixtures f USING (tag) CROSS JOIN local_clock c
  RETURNING id,asset_id,borrower,checked_out_at,returned_at
), ticket_fixtures(tag,title,description,kind,priority,status,resolution) AS (
  VALUES
    ('TIC-ESC-101','Configurar acceso a la red de pruebas','Validar el punto de red de la ventanilla.','support','normal','open',NULL),
    ('TIC-ESC-102','Impresora no arrastra el papel','Revisar rodillos y bandeja antes de devolver el equipo.','repair','high','in_progress',NULL),
    ('TIC-ESC-203','Verificar cobertura de red inalámbrica','Confirmar alcance en el área de demostración.','support','low','resolved','Se reubicó el punto de acceso.'),
    ('TIC-ESC-301','Computador se apaga al iniciar','Comprobar fuente y ventilación en la mesa técnica.','repair','urgent','in_progress',NULL),
    ('TIC-ESC-303','Etiquetas con impresión tenue','Revisar alineación y material de impresión.','repair','normal','resolved','Se sustituyó el cabezal y se verificó una impresión.'),
    ('TIC-ESC-304','Activar pantalla de información','Revisar entrada de vídeo y configuración.','support','high','open',NULL)
), new_tickets AS (
  INSERT INTO tickets(area_id,asset_id,title,description,kind,priority,status,created_by,resolution,created_at,resolved_at)
  SELECT a.area_id,a.id,t.title,t.description,t.kind,t.priority,t.status,$2::int,t.resolution,
    now()-interval '3 days',CASE WHEN t.status='resolved' THEN now()-interval '1 day' END
  FROM new_assets a JOIN ticket_fixtures t USING (tag)
  RETURNING id,area_id,asset_id,title,kind,status,resolution,created_at,resolved_at
), ticket_events AS (
  INSERT INTO ticket_history(ticket_id,actor_id,status,detail,created_at)
  SELECT t.id,$2,e.status,e.detail,e.at FROM new_tickets t
  CROSS JOIN LATERAL (VALUES
    ('open','Solicitud recibida.',t.created_at),
    ('in_progress','Se inició la atención.',CASE WHEN t.status<>'open' THEN t.created_at+interval '1 day' END),
    ('resolved',t.resolution,t.resolved_at)
  ) e(status,detail,at)
  WHERE e.at IS NOT NULL
), cost_fixtures(tag,kind,amount,description) AS (
  VALUES ('TIC-ESC-102','repair',28.75,'Rodillo de alimentación'),
         ('TIC-ESC-301','other',12.50,'Diagnóstico de fuente'),
         ('TIC-ESC-303','replacement',66.00,'Cabezal de impresión de repuesto')
), new_costs AS (
  INSERT INTO costs(area_id,asset_id,ticket_id,actor_id,kind,amount,description,incurred_on)
  SELECT t.area_id,a.id,t.id,$2,f.kind,f.amount,f.description,c.day
  FROM new_assets a JOIN new_tickets t ON a.id=t.asset_id
  JOIN cost_fixtures f USING (tag) CROSS JOIN local_clock c
  RETURNING id,asset_id,description
), supply_fixtures(sku,name,unit,area,received,issued,minimum) AS (
  VALUES ('ESC-SUM-101','Tóner compatible de prueba','unidad','DEMO-ADM',12,9,4),
         ('ESC-SUM-102','Papel para comprobantes','rollo','DEMO-ADM',24,4,8),
         ('ESC-SUM-201','Adaptador USB-C','unidad','DEMO-CE',8,3,5),
         ('ESC-SUM-202','Cable HDMI','unidad','DEMO-CE',15,2,4),
         ('ESC-SUM-301','Etiquetas térmicas','rollo','DEMO-LAB',16,16,3),
         ('ESC-SUM-302','Regleta eléctrica','unidad','DEMO-LAB',10,3,2)
), new_supplies AS (
  INSERT INTO supplies(sku,name,unit) SELECT sku,name,unit FROM supply_fixtures
  ON CONFLICT (sku) DO NOTHING RETURNING id,sku
), new_stock AS (
  INSERT INTO stock(warehouse_id,supply_id,quantity,minimum)
  SELECT w.id,s.id,f.received-f.issued,f.minimum
  FROM new_supplies s JOIN supply_fixtures f USING (sku)
  JOIN demo_areas a ON a.code=f.area
  JOIN demo_warehouses w ON w.area_id=a.id AND w.kind='supplies'
  RETURNING warehouse_id,supply_id,quantity
), stock_events AS (
  INSERT INTO stock_movements(warehouse_id,supply_id,actor_id,delta,balance,reason,created_at)
  SELECT s.warehouse_id,s.supply_id,$2,m.delta,m.balance,m.reason,m.at
  FROM new_stock s JOIN new_supplies p ON p.id=s.supply_id JOIN supply_fixtures f USING (sku)
  CROSS JOIN LATERAL (VALUES
    (f.received,f.received,'Entrada inicial de escenario',now()-interval '3 days'),
    (-f.issued,s.quantity,'Entrega a servicio de prueba',now()-interval '1 day')
  ) m(delta,balance,reason,at)
)
INSERT INTO asset_history(asset_id,area_id,actor_id,kind,detail,created_at)
SELECT a.id,a.area_id,$2,e.kind,e.detail,e.at
FROM new_assets a LEFT JOIN new_loans l ON a.id=l.asset_id
LEFT JOIN new_tickets t ON a.id=t.asset_id LEFT JOIN new_costs c ON a.id=c.asset_id
CROSS JOIN LATERAL (VALUES
  ('registered','Alta inicial de escenario.',a.created_at),
  ('retired','Equipo de prueba retirado.',CASE WHEN a.status='retired' THEN now()-interval '1 day' END),
  ('loaned',l.borrower,l.checked_out_at),
  ('returned','Devolución de demostración.',l.returned_at),
  ('ticket_created',t.title,t.created_at),
  ('repair_started','Diagnóstico técnico iniciado.',CASE WHEN t.kind='repair' AND t.status<>'open' THEN t.created_at+interval '1 day' END),
  ('repair_completed',t.resolution,CASE WHEN t.kind='repair' THEN t.resolved_at END),
  ('cost_recorded',c.description,CASE WHEN c.id IS NOT NULL THEN now() END)
) e(kind,detail,at)
WHERE e.at IS NOT NULL;
