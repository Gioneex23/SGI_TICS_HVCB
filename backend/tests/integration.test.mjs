import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { io } from 'socket.io-client';

const target = process.env.TEST_DATABASE_URL;
if (!target || !/_test(?:_\w+)?$/.test(new URL(target).pathname)) {
  throw new Error('Define TEST_DATABASE_URL con una base desechable cuyo nombre termine en _test (o _test_<sufijo>).');
}

async function getPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

test('Operación del hospital sobre PostgreSQL', { timeout: 60000 }, async t => {
  const schema = 'hvc_it_' + randomBytes(8).toString('hex');
  const url = new URL(target);
  url.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: target, connectionTimeoutMillis: 5000 });
  t.after(() => pool.end());
  await pool.query('CREATE SCHEMA ' + schema);
  t.after(() => {
    const cleanup = new pg.Pool({ connectionString: target });
    return cleanup.query('DROP SCHEMA ' + schema + ' CASCADE').finally(() => cleanup.end());
  });

  const password = 'Temporal-pruebas-2026';
  const port = await getPort();
  const env = { ...process.env, DATABASE_URL: url.href, ADMIN_EMAIL: 'tester@example.test', ADMIN_NAME: 'Usuario de prueba',
    ADMIN_PASSWORD: password, DEMO_ACCOUNT_PASSWORD: password, DEMO_DATA: 'true', HOST: '127.0.0.1', PORT: String(port), COOKIE_SECURE: 'false' };

  for (const [index, command] of ['migrate','migrate','seed','seed'].entries()) {
    const commandEnv = index === 3 ? { ...env, ADMIN_PASSWORD: '' } : env;
    const result = spawnSync(process.execPath, ['../database/database.mjs', command],
      { env: commandEnv, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  }

  const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: ['ignore','pipe','pipe'], windowsHide: true });
  const exited = new Promise(resolve => child.once('close', resolve));
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  });

  let cookie;
  const origin = `http://127.0.0.1:${port}`;
  async function request(path, { method = 'GET', body, session = cookie, status = 200 } = {}) {
    const response = await fetch(origin + '/api' + path, {
      method, headers: { ...(session ? { Cookie: session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000),
    });
    const content = await response.text();
    if (response.status === 500) await delay(60);
    if (status !== null) {
      assert.equal(response.status, status, `${method} ${path}: ${content}\n${response.status === 500 ? output.slice(-2700) : ''}`);
    }
    return { status: response.status, data: content ? JSON.parse(content) : null, cookie: response.headers.get('set-cookie') };
  }
  const post = (path, body, status = 201) => request(path, { method: 'POST', body, status });
  const patch = (path, body, status = 200) => request(path, { method: 'PATCH', body, status });

  let healthy = false;
  for (let attempt = 0; attempt < 35 && child.exitCode === null; attempt++) {
    try {
      const response = await request('/health', { status: null });
      if (response.status === 200) { healthy = true; break; }
    } catch {}
    await delay(150);
  }
  assert.ok(healthy, output);
  const home = await fetch(origin);
  assert.equal(home.status, 404);

  await request('/assets', { status: 401 });
  const signedIn = await post('/auth/login', { email: env.ADMIN_EMAIL, password }, 200);
  assert.match(signedIn.cookie, /HttpOnly; SameSite=Strict/);
  cookie = signedIn.cookie.split(';')[0];
  const { data: me } = await request('/auth/me');
  assert.equal(me.role, 'admin');
  await post('/users', { email: 'viewer@example.test', name: 'Consulta', role: 'viewer', password });
  const reader = await request('/auth/login', {
    method: 'POST', body: { email: 'viewer@example.test', password }, session: null, status: 200,
  });
  const readerSession = reader.cookie.split(';')[0];
  await request('/assets', { session: readerSession });
  await request('/users', { session: readerSession, status: 403 });
  await request('/areas', { method: 'POST', body: { code: 'TEST', name: 'Consulta' }, session: readerSession, status: 403 });

  const { data: { items: areas } } = await request('/areas');
  const { data: { items: warehouses } } = await request('/warehouses');
  const tic = areas.find(area => area.code === 'TIC').id;
  const equipment = warehouses.find(warehouse => warehouse.area_id === tic && warehouse.kind === 'equipment').id;
  const supplies = warehouses.find(warehouse => warehouse.area_id === tic && warehouse.kind === 'supplies').id;
  const { data: initial } = await request('/dashboard?area=' + tic);
  assert.equal(initial.total_assets, 24);
  assert.equal(initial.maintenance, 1);
  assert.equal(initial.open_tickets, 4);
  assert.equal(initial.resolved_tickets, 7);
  assert.equal(initial.low_stock, 1);
  const demoArea = areas.find(area => area.code === 'DEMO-CE');
  assert.ok(demoArea);
  const { data: demo } = await request('/dashboard?area=' + demoArea.id);
  assert.equal(demo.total_assets, 4);
  assert.equal(demo.loaned, 2);
  assert.equal(demo.overdue_loans, 1);
  assert.equal(demo.resolved_tickets, 1);
  assert.equal(demo.low_stock, 1);

  for (const [resource,total] of [['assets',36],['tickets',29],['loans',24]]) {
    assert.equal((await request('/' + resource)).data.total,total);
    assert.equal((await request('/' + resource + '?page=2')).data.items.length,total-20);
  }

  const accounts = (await request('/users')).data.items.filter(user =>
    /^(solicitante[123]|admin\.demo[12])@example\.test$/.test(user.email));
  assert.equal(accounts.filter(user => user.role === 'requester').length,3);
  assert.equal(accounts.filter(user => user.role === 'admin').length,2);
  const loginAs = async email => {
    const result = await request('/auth/login',{ method:'POST',body:{ email,password },session:null });
    return { ...result.data, cookie: result.cookie.split(';')[0] };
  };
  const owner = await loginAs('solicitante2@example.test');
  const other = await loginAs('solicitante3@example.test');
  const tech = await loginAs('admin.demo2@example.test');
  await request('/assets',{ session:owner.cookie,status:403 });
  await request('/tickets',{ session:owner.cookie,status:403 });
  await request('/portal/tickets',{ session:tech.cookie,status:403 });
  await request('/areas/options',{ session:owner.cookie });
  const { data: reported } = await request('/portal/tickets',{ method:'POST',status:201,session:owner.cookie,body:{
    area_id:tic,title:'Fallo de red de prueba',description:'La conexión del equipo es intermitente.',
    category:'network',impact:'high',urgency:'high',
  } });
  assert.equal(reported.priority,'urgent');
  assert.equal(new Date(reported.response_due_at) - new Date(reported.created_at),30*60*1000);
  const portal = '/portal/tickets/' + reported.id;
  const staff = '/tickets/' + reported.id;
  assert.equal((await request('/portal/tickets',{session:owner.cookie})).data.total,1);
  await request(portal,{session:other.cookie,status:404});
  await request('/ticket-messages/' + reported.id,{session:other.cookie,status:404});
  await request(portal + '/status',{method:'PATCH',body:{status:'resolved',detail:'Sin permisos'},session:owner.cookie,status:400});
  await patch(staff + '/triage',{ category:'network',priority:'high',assigned_to:tech.id });
  await patch(staff + '/status',{ status:'in_progress',detail:null });

  const socketFor = (session, socketOrigin = origin) => io(origin,{
    path:'/api/ticket-chat',transports:['websocket'],autoConnect:false,reconnection:false,
    extraHeaders:{ Origin:socketOrigin,Cookie:session },
  });
  async function connect(session, socketOrigin, authorized = true) {
    const socket = socketFor(session,socketOrigin);
    t.after(() => socket.disconnect());
    const outcome = new Promise(resolve => {
      socket.once('connect',() => resolve(true));
      socket.once('connect_error',() => resolve(false));
    });
    socket.connect();
    assert.equal(await Promise.race([outcome,delay(4000,'timeout',{ref:false})]),authorized,output.slice(-1500));
    return socket;
  }
  const clientSocket = await connect(owner.cookie);
  const staffSocket = await connect(tech.cookie);
  const otherSocket = await connect(other.cookie);
  await connect('',undefined,false);
  await connect(owner.cookie,'https://different.example.test',false);
  const room = { ticketId:reported.id };
  assert.equal((await otherSocket.timeout(3000).emitWithAck('ticket:join',room)).ok,false);
  for (const socket of [clientSocket,staffSocket]) {
    assert.equal((await socket.timeout(3000).emitWithAck('ticket:join',room)).ok,true);
  }
  const onNextMessage = socket => Promise.race([
    new Promise(resolve => socket.once('ticket:message',resolve)),delay(4000,null,{ref:false}),
  ]);
  const delivered = onNextMessage(clientSocket);
  const firstMessage = { ...room,body:'Estamos revisando la conexión.',clientId:randomUUID() };
  const ack = await staffSocket.timeout(3000).emitWithAck('ticket:send',firstMessage);
  assert.equal(ack.ok,true);
  assert.equal((await delivered)?.message.body,firstMessage.body);
  assert.equal((await staffSocket.timeout(3000).emitWithAck('ticket:send',firstMessage)).message.id,ack.message.id);
  assert.equal((await request('/ticket-messages/' + reported.id,{session:owner.cookie})).data.total,1);
  assert.ok((await request(portal,{session:owner.cookie})).data.first_response_at);

  await patch(staff + '/status',{ status:'waiting_user',detail:'Confirma el punto de red afectado.' });
  const resumed = onNextMessage(staffSocket);
  assert.equal((await clientSocket.timeout(3000).emitWithAck('ticket:send',{
    ...room,body:'Es el punto de red junto a recepción.',clientId:randomUUID(),
  })).ok,true);
  assert.equal((await resumed)?.resumed,true);
  assert.equal((await request(portal,{session:owner.cookie})).data.status,'in_progress');
  await patch(staff + '/status',{ status:'waiting_external',detail:'Estamos esperando al proveedor.' });
  await patch(staff + '/status',{ status:'resolved',detail:'Se reemplazó el cableado defectuoso.' });
  const requesterStatus = body => request(portal + '/status',{ method:'PATCH',session:owner.cookie,body });
  await requesterStatus({ status:'closed',detail:null });
  assert.ok((await request(portal,{session:owner.cookie})).data.closed_at);
  assert.equal((await clientSocket.timeout(3000).emitWithAck('ticket:send',{
    ...room,body:'Caso cerrado.',clientId:randomUUID(),
  })).ok,false);
  await requesterStatus({ status:'open',detail:'El problema reapareció.' });
  const reopened = (await request(portal,{session:owner.cookie})).data;
  assert.deepEqual([reopened.status,reopened.resolution,reopened.closed_at],['open',null,null]);
  await request('/auth/logout',{ method:'POST',body:{},session:owner.cookie,status:204 });
  assert.equal((await clientSocket.timeout(3000).emitWithAck('ticket:send',{
    ...room,body:'Sesión revocada.',clientId:randomUUID(),
  })).ok,false);
  for (const socket of [clientSocket,staffSocket,otherSocket]) socket.disconnect();

  await post('/fixed-assets/import', { records: [{ code: 'af-qa', name: 'Activo de prueba' }] });
  await post('/fixed-assets/import', { records: [{ code: 'AF-X', name: 'Uno' }, { code: 'af-x', name: 'Dos' }] }, 409);
  const { data: { items: fixed } } = await request('/fixed-assets');
  const fixedId = fixed.find(asset => asset.code === 'AF-QA').id;
  const equipmentBody = { tag: 'qa-1', name: 'Equipo de prueba', category: 'Computador', serial: null,
    area_id: tic, warehouse_id: equipment, fixed_asset_id: fixedId };
  const { data: asset } = await post('/assets', equipmentBody);
  assert.equal(asset.tag, 'QA-1');
  await post('/assets', { ...equipmentBody, tag: 'QA-2' }, 409);
  await post('/assets', { ...equipmentBody, tag: 'QA-3', warehouse_id: supplies, fixed_asset_id: null }, 400);
  const { data: ward } = await post('/areas', { code: 'ADM', name: 'Admisión' });

  const future = new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10);
  const loan = { asset_id: asset.id, borrower: 'Servicio de prueba', due_on: future, note: null };
  const concurrent = await Promise.all(Array.from({ length: 2 }, () => request('/loans', { method: 'POST', body: loan, status: null })));
  assert.deepEqual(concurrent.map(result => result.status).sort(), [201,409]);
  const loanId = concurrent.find(result => result.status === 201).data.id;
  await patch('/assets/' + asset.id, { ...equipmentBody, area_id: ward.id, warehouse_id: null }, 409);

  const { data: ticket } = await post('/tickets', { area_id: tic, asset_id: asset.id, title: 'Reparación de prueba',
    description: 'Falla de encendido', kind: 'repair', priority: 'high' });
  const change = '/tickets/' + ticket.id + '/status';
  await patch(change, { status: 'resolved', detail: 'Cierre antes de comenzar' }, 409);
  await patch(change, { status: 'in_progress', detail: null }, 409);
  await post(`/loans/${loanId}/return`, { note: 'Entregado' });
  await post(`/loans/${loanId}/return`, { note: null }, 409);
  await patch(change, { status: 'in_progress', detail: null });
  await post('/loans', loan, 409);
  await post('/costs', { asset_id: asset.id, ticket_id: ticket.id, kind: 'replacement', amount: '23.50',
    description: 'Fuente de prueba', incurred_on: future });
  await patch(change, { status: 'resolved', detail: 'Fuente sustituida y comprobada' });
  const { data: { items: events } } = await request('/tickets/' + ticket.id + '/history');
  assert.deepEqual(events.map(event => event.status), ['resolved','in_progress','open']);
  await patch('/assets/' + asset.id, { ...equipmentBody, area_id: ward.id, warehouse_id: null });
  const { data: { items: history } } = await request('/assets/' + asset.id + '/history');
  assert.ok(['registered','loaned','returned','repair_started','repair_completed','cost_recorded','transferred','updated']
    .every(kind => history.some(event => event.kind === kind)));
  await post('/assets/' + asset.id + '/retire', { reason: 'Equipo obsoleto' });

  const { data: supply } = await post('/supplies', { sku: 'test-1', name: 'Adaptador de prueba', unit: 'unidad' });
  const item = { warehouse_id: supplies, supply_id: supply.id };
  await post('/stock', { ...item, minimum: 1 });
  await post('/stock/movements', { ...item, quantity: 2, direction: 'in', reason: 'Inventario inicial' });
  const movement = { ...item, quantity: 2, direction: 'out', reason: 'Entrega' };
  const movements = await Promise.all(Array.from({ length: 2 }, () =>
    request('/stock/movements', { method: 'POST', body: movement, status: null })));
  assert.deepEqual(movements.map(result => result.status).sort(), [201,409]);
  const { data: { items: ledger } } = await request('/stock/movements');
  assert.deepEqual(ledger.filter(row => row.supply_id === supply.id).map(row => row.balance), [0,2]);

  for (const type of ['inventory','loans','tickets','costs','history','stock','movements']) {
    const { data: report } = await request('/reports?type=' + type);
    assert.ok(report.rows.length);
    assert.ok(report.rows.every(row => row.length === report.columns.length));
  }
  const { data: dateReport } = await request(`/reports?type=costs&area=${tic}&from=${future}&to=${future}`);
  assert.equal(dateReport.rows.length, 1);
  assert.equal(dateReport.rows[0][5], '23.50');
  await request('/reports?type=costs&from=2026-02-01&to=2026-01-01', { status: 400 });

  const { data: scale } = await post('/areas', { code: 'PAGES', name: 'Área de paginación' });
  const sample = { ...equipmentBody, area_id: scale.id, warehouse_id: null, fixed_asset_id: null };
  for (let n = 1; n <= 24; n++) {
    await post('/assets', { ...sample, tag: 'PAGES-' + String(n).padStart(2,'0'),
      name: n === 24 ? '=FÓRMULA' : 'Equipo de paginación' });
  }
  const path = '/assets?area=' + scale.id;
  const { data: firstPage } = await request(path + '&page=1');
  const { data: secondPage } = await request(path + '&page=2');
  assert.deepEqual([firstPage.page, firstPage.pageSize, firstPage.total, firstPage.items.length], [1,20,24,20]);
  assert.deepEqual([secondPage.page, secondPage.total, secondPage.items.length], [2,24,4]);
  assert.equal(new Set([...firstPage.items, ...secondPage.items].map(item => item.id)).size, 24);
  assert.equal((await request(path + '&page=999')).data.page, 2);
  await request(path + '&page=0', { status: 400 });
  const { data: foundPage } = await request(path + '&q=formula');
  assert.deepEqual(foundPage.items.map(item => item.tag), ['PAGES-24']);
  const picker = '/assets/options?purpose=ticket&area=' + scale.id;
  assert.equal((await request(picker)).data.length, 10);
  assert.equal((await request(picker + '&q=formula')).data[0].label, 'PAGES-24 · =FÓRMULA');
  await post('/assets/' + foundPage.items[0].id + '/retire', { reason: 'Validar opciones de tickets' });
  assert.equal((await request(picker + '&q=formula')).data.length, 0);

  const preview = '/reports?type=inventory&area=' + scale.id;
  assert.deepEqual((await request(preview + '&page=2')).data.rows.length, 4);
  const exported = await fetch(origin + '/api/reports/export?type=inventory&area=' + scale.id, {
    headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000),
  });
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition'), /attachment/);
  const csv = await exported.text();
  assert.equal(csv.trimEnd().split('\r\n').length, 25);
  assert.match(csv, /"'=FÓRMULA"/);

  await post('/auth/logout', {}, 204);
  await request('/auth/me', { status: 401 });
});
