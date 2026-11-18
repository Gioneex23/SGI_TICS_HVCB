WITH local_day AS (
  SELECT (now() AT TIME ZONE 'America/Guayaquil')::date AS date
), demo_owner AS (
  SELECT coalesce((SELECT id FROM users WHERE email='solicitante1@example.test'), $2::int) AS id
), demo_staff AS (
  SELECT coalesce((SELECT id FROM users WHERE email='admin.demo1@example.test'), $2::int) AS id
), new_assets AS (
  INSERT INTO assets(tag,name,category,serial,status,area_id,warehouse_id)
  SELECT 'TIC-PAG-' || to_char(i,'FM000'), 'Equipo TIC de prueba ' || i,
    CASE WHEN i%2=0 THEN 'Portátil' ELSE 'Computador' END,
    'PAG-SER-' || to_char(i,'FM000'), CASE WHEN i%3=0 THEN 'available' ELSE 'loaned' END,
    $1::int, w.id
  FROM generate_series(1,20) s(i)
  JOIN warehouses w ON w.area_id=$1 AND w.name='Bodega de equipos TIC'
  ON CONFLICT (tag) DO NOTHING RETURNING id,tag,area_id,status
), sample AS (
  SELECT *, right(tag,3)::int AS n FROM new_assets
), new_loans AS (
  INSERT INTO loans(asset_id,area_id,borrower,due_on,checked_out_at,returned_at,return_note)
  SELECT a.id,a.area_id,'Servicio de pruebas '||a.n,d.date+CASE WHEN a.n%3=1 THEN -2 ELSE 7 END,
    now()-interval '7 days',CASE WHEN a.status='available' THEN now()-interval '1 day' END,
    CASE WHEN a.status='available' THEN 'Devolución registrada para pruebas.' END
  FROM sample a CROSS JOIN local_day d RETURNING asset_id,checked_out_at,returned_at
), new_tickets AS (
  INSERT INTO tickets(area_id,asset_id,title,description,kind,priority,created_by,category,source,status,assigned_to,
    created_at,first_response_at,resolved_at,resolution,closed_at)
  SELECT a.area_id,a.id,'Ticket TIC de prueba '||a.n,'Validación del flujo de soporte y paginación para '||a.tag||'.',
    'support',(ARRAY['normal','high','low','urgent'])[a.n%4+1],o.id,
    (ARRAY['software','equipment','network','access'])[a.n%4+1],'portal',
    (ARRAY['open','in_progress','waiting_user','waiting_external','resolved','closed'])[a.n%6+1],
    CASE WHEN a.n%6<>0 THEN s.id END,
    now()-interval '4 hours',
    CASE WHEN a.n%6<>0 THEN now()-interval '3 hours' END,
    CASE WHEN a.n%6>=4 THEN now()-interval '2 hours' END,
    CASE WHEN a.n%6>=4 THEN 'Incidencia de prueba revisada y resuelta.' END,
    CASE WHEN a.n%6=5 THEN now()-interval '1 hour' END
  FROM sample a CROSS JOIN demo_owner o CROSS JOIN demo_staff s
  RETURNING id,asset_id,status,created_by,assigned_to,created_at,resolution,resolved_at,closed_at
), recorded_history AS (
  INSERT INTO ticket_history(ticket_id,actor_id,status,detail,created_at)
  SELECT t.id,e.actor_id,e.status,e.detail,e.at FROM new_tickets t
  CROSS JOIN LATERAL (VALUES
    (t.created_by,'open','Solicitud registrada.',t.created_at),
    (t.assigned_to,'in_progress','Atención asignada.',CASE WHEN t.status<>'open' THEN t.created_at+interval '1 hour' END),
    (t.assigned_to,t.status,'Solicitud en espera.',CASE WHEN t.status IN ('waiting_user','waiting_external') THEN t.created_at+interval '2 hours' END),
    (t.assigned_to,'resolved',t.resolution,t.resolved_at),
    (t.created_by,'closed','Solución confirmada.',t.closed_at)
  ) e(actor_id,status,detail,at)
  WHERE e.at IS NOT NULL
), sample_messages AS (
  INSERT INTO ticket_messages(ticket_id,author_id,client_id,body,created_at)
  SELECT t.id,t.assigned_to,gen_random_uuid(),'Recibimos la solicitud y estamos revisando el caso.',t.created_at+interval '1 hour'
  FROM new_tickets t WHERE t.assigned_to IS NOT NULL
)
INSERT INTO asset_history(asset_id,area_id,actor_id,kind,detail,created_at)
SELECT a.id,a.area_id,$2,e.kind,e.detail,e.at
FROM sample a JOIN new_loans l ON l.asset_id=a.id JOIN new_tickets t ON t.asset_id=a.id
CROSS JOIN LATERAL (VALUES
  ('registered','Alta de equipo para paginación.',l.checked_out_at-interval '1 hour'),
  ('loaned','Préstamo de prueba registrado.',l.checked_out_at),
  ('returned','Préstamo de prueba devuelto.',l.returned_at),
  ('ticket_created','Ticket de prueba #'||t.id,t.created_at)
) e(kind,detail,at) WHERE e.at IS NOT NULL;
