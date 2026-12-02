import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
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
  const adminEmail = 'admin@example.test';
  const adminCedula = '0100000001';
  const techPassword = randomBytes(24).toString('hex');
  const env = { ...process.env, DATABASE_URL: url.href,
    DEMO_DATA: 'true', HOST: '127.0.0.1', PORT: String(port), COOKIE_SECURE: 'false' };

  function runDatabase(command, commandEnv = env) {
    const result = spawnSync(process.execPath, ['../database/database.mjs', command],
      { env: commandEnv, encoding: 'utf8', timeout: 15000 });
    assert.equal(result.status, 0, result.error?.message ?? result.stderr);
  }
  runDatabase('migrate');
  runDatabase('migrate');
  runDatabase('seed-on-start');
  const usersTable = schema + '.users';
  assert.equal((await pool.query(`SELECT 1 FROM ${usersTable}`)).rowCount,0);
  assert.equal((await pool.query(`SELECT 1 FROM ${schema}.tickets`)).rowCount,0);
  const createAdmin = () => spawnSync(process.execPath, ['../database/admin.mjs'], {
    input: `Administrador de pruebas\n${adminEmail}\n${adminCedula}\n${password}\n${password}\n`, env, encoding:'utf8', timeout:15000,
  });
  const createdAdmin = createAdmin();
  assert.equal(createdAdmin.status,0,createdAdmin.error?.message ?? createdAdmin.stderr);
  assert.doesNotMatch(createdAdmin.stdout,new RegExp(password));
  assert.match(createAdmin().stderr,/Ya existe un administrador/);
  runDatabase('seed');
  runDatabase('seed');
  assert.deepEqual((await pool.query(`SELECT email FROM ${usersTable}`)).rows,[{ email:adminEmail }]);

  let output = '';
  function startApi() {
    const child = spawn(process.execPath, ['dist/main.js'], { env, stdio: ['ignore','pipe','pipe'], windowsHide: true });
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    return { child, exited: new Promise(resolve => child.once('close', resolve)) };
  }
  let running = startApi();
  async function stopApi() {
    const { child, exited } = running;
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
  t.after(stopApi);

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

  async function waitForApi() {
    for (let attempt = 0; attempt < 35 && running.child.exitCode === null; attempt++) {
      try {
        const response = await request('/health', { status: null });
        if (response.status === 200) return;
      } catch {}
      await delay(150);
    }
    assert.fail(output);
  }
  await waitForApi();
  const home = await fetch(origin);
  assert.equal(home.status, 404);

  await request('/assets', { status: 401 });
  const signedIn = await post('/auth/login', { email: adminEmail, password }, 200);
  assert.match(signedIn.cookie, /HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(signedIn.cookie, /\b(?:Max-Age|Expires)=/i);
  cookie = signedIn.cookie.split(';')[0];
  const { data: me } = await request('/auth/me');
  assert.equal(me.role, 'admin');
  const confirmDelete = { method:'DELETE',body:{ confirmation:'confirmar' },status:204 };
  await request('/users/'+me.id,{ ...confirmDelete,status:409 });
  const submitSignIn = (credentials, source) => fetch(origin + '/api/auth/sign-in', {
    method: 'POST', redirect: 'manual', headers: { Origin: source },
    body: new URLSearchParams(credentials), signal: AbortSignal.timeout(5000),
  });
  const credentials = { email: adminEmail, password };
  const foreign = await submitSignIn(credentials,'https://outside.example.test');
  assert.equal(foreign.status,403);
  assert.equal(foreign.headers.get('set-cookie'),null);
  const invalidForm = await submitSignIn({ ...credentials,password:'incorrecta' },origin);
  assert.equal(invalidForm.status,303);
  assert.match(invalidForm.headers.get('location'),/^\/\?acceso=invalido$/);
  assert.equal(invalidForm.headers.get('set-cookie'),null);
  const validForm = await submitSignIn(credentials,origin);
  assert.equal(validForm.status,303);
  assert.equal(validForm.headers.get('location'),'/');
  assert.match(validForm.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  const formSession = validForm.headers.get('set-cookie').split(';')[0];
  const openBrowser = { method:'POST',body:{} };
  await request('/auth/browser-session',{ ...openBrowser,session:null,status:204 });
  await request('/auth/me',{ session:formSession,status:401 });
  const opened = await request('/auth/browser-session',{ ...openBrowser,session:formSession });
  assert.equal(opened.data.id,me.id);
  assert.match(opened.data.logout_guard,/^[a-f0-9]{64}$/);
  assert.equal((await request('/auth/me',{ session:formSession })).data.id,me.id);
  const staleClose = await request('/auth/logout',{ method:'POST',body:{ guard:opened.data.logout_guard },status:204 });
  assert.equal(staleClose.cookie,null);
  await request('/auth/me');
  const depart = { method:'POST',body:{ guard:opened.data.logout_guard },status:204 };
  await request('/auth/browser-session/depart',{ ...depart,session:formSession });
  await request('/auth/me',{ session:formSession,status:401 });
  const reloaded = await request('/auth/browser-session',{
    ...openBrowser,session:formSession,body:{ reload_guard:opened.data.logout_guard },
  });
  assert.equal(reloaded.data.id,me.id);
  assert.notEqual(reloaded.data.logout_guard,opened.data.logout_guard);
  const reloadedSession = reloaded.cookie.split(';')[0];
  assert.notEqual(reloadedSession,formSession);
  await request('/auth/me',{ session:formSession,status:401 });
  await request('/auth/browser-session/depart',{ ...depart,session:reloadedSession });
  await request('/auth/logout',{ method:'POST',body:{ guard:opened.data.logout_guard },session:reloadedSession,status:204 });
  await request('/auth/me',{ session:reloadedSession });
  const restoredSession = await request('/auth/browser-session',{ ...openBrowser,session:reloadedSession,status:204 });
  assert.match(restoredSession.cookie,/^hvc_session=;/);
  await request('/auth/me',{ session:reloadedSession,status:401 });
  const { data: { items: areas } } = await request('/areas');
  const { data: { items: warehouses } } = await request('/warehouses');
  const tic = areas.find(area => area.code === 'TIC').id;
  assert.equal(me.area_id,tic);
  assert.ok(!('cedula' in me));
  assert.equal((await request('/users?q=' + adminCedula)).data.items[0].cedula,adminCedula);
  await request('/areas/'+tic,{ ...confirmDelete,status:409 });
  const consultationAccount = { email:'consulta@example.test',name:'Consulta',role:'consultation',password,area_id:tic };
  await post('/users',consultationAccount,400);
  await post('/users',{ ...consultationAccount,cedula:'0100-00001' },400);
  await post('/users',{ ...consultationAccount,cedula:adminCedula },409);
  for (const role of ['operator','viewer','requester']) {
    await post('/users',{ ...consultationAccount,role,cedula:'0100000002' },400);
  }
  await post('/users', { ...consultationAccount,cedula:'0100000002' });
  const reader = await request('/auth/login', {
    method: 'POST', body: { email: consultationAccount.email, password }, session: null, status: 200,
  });
  const readerSession = reader.cookie.split(';')[0];
  for (const resource of ['/dashboard','/assets','/loans','/costs','/stock','/fixed-assets','/areas','/warehouses',
    '/tickets','/tickets/assignees','/reports?type=inventory','/reports/export?type=inventory','/users']) {
    await request(resource, { session: readerSession, status:403 });
  }
  await request('/areas', { method: 'POST', body: { code: 'TEST', name: 'Consulta' }, session: readerSession, status: 403 });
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
    const first = (await request('/' + resource)).data;
    assert.deepEqual([first.total,first.pageSize,first.items.length],[total,10,10]);
    assert.equal((await request('/' + resource + '?page=2')).data.items.length,10);
    assert.equal((await request('/' + resource + '?page=' + Math.ceil(total / 10))).data.items.length,total % 10);
  }
  for (const size of [20,30,40,50]) {
    const result = (await request('/assets?pageSize=' + size)).data;
    assert.deepEqual([result.pageSize,result.items.length],[size,Math.min(size,36)]);
  }
  assert.equal((await request('/assets?page=2&pageSize=30')).data.items.length,6);
  assert.equal((await request('/assets?page=2&pageSize=20')).data.items.length,16);
  await request('/assets?pageSize=25',{status:400});
  await request('/tickets?priority=desconocida',{status:400});
  for (const title of ['Primero en cola','Segundo en cola']) {
    await post('/tickets',{ area_id:tic,asset_id:null,title,description:'Prueba de orden de llegada',
      kind:'support',priority:'normal' });
  }
  for (const filters of [{ status:'open' },{ priority:'normal' },{ status:'open',priority:'normal' }]) {
    const query = new URLSearchParams({ ...filters,pageSize:'30' });
    const { items } = (await request('/tickets?' + query)).data;
    assert.ok(items.length > 1);
    assert.ok(items.every(item=>Object.entries(filters).every(([name,value])=>item[name]===value)));
    assert.deepEqual(items.map(item=>item.id),
      [...items].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||a.id-b.id).map(item=>item.id));
  }
  for (const resource of ['assets','tickets','loans','costs','stock','stock/movements','fixed-assets','areas','warehouses','users',
    'reports?type=inventory','reports?type=stock']) {
    const join = resource.includes('?') ? '&' : '?';
    assert.equal((await request('/' + resource + join + 'from=2090-01-01')).data.total,0);
    await request('/' + resource + join + 'from=2090-02-01&to=2090-01-01',{status:400});
  }

  const { data: nursing } = await post('/areas',{ code:'DEMO-ENF',name:'Enfermería · Demo' });
  const laboratory = areas.find(area => area.code === 'DEMO-LAB');
  await post('/users',{ email:'solicitante2@example.test',name:'Solicitante de Enfermería',role:'consultation',
    password,cedula:'0100000003',area_id:nursing.id });
  await post('/users',{ email:'solicitante3@example.test',name:'Solicitante de Laboratorio',role:'consultation',
    password,cedula:'0100000004',area_id:laboratory.id });
  await post('/users',{ email:'admin2@example.test',name:'Administrador de soporte',role:'admin',
    password:techPassword,cedula:'0100000005',area_id:laboratory.id });
  const loginAs = async (email, accountPassword = password) => {
    const result = await request('/auth/login',{ method:'POST',body:{ email,password:accountPassword },session:null });
    return { ...result.data, cookie: result.cookie.split(';')[0] };
  };
  const owner = await loginAs('solicitante2@example.test');
  const other = await loginAs('solicitante3@example.test');
  const tech = await loginAs('admin2@example.test', techPassword);
  assert.equal(tech.role, 'admin');
  assert.equal(tech.area_id,tic);
  await request('/auth/login', { method: 'POST', body: { email: 'admin2@example.test', password }, session: null, status: 401 });
  assert.notEqual(owner.area_id,other.area_id);
  const peerInput = { email:'peer@example.test',name:'Solicitante del mismo servicio',role:'consultation',password,cedula:'0100000006' };
  await post('/users',peerInput,400);
  const { data: peerAccount } = await post('/users',{ ...peerInput,area_id:owner.area_id });
  const peer = await loginAs(peerAccount.email);
  await request('/assets',{ session:owner.cookie,status:403 });
  await request('/tickets',{ session:owner.cookie,status:403 });
  await request('/portal/tickets',{ session:tech.cookie,status:403 });
  await request('/areas/options',{ session:owner.cookie,status:403 });
  await request('/portal/tickets?area=' + tic,{ session:owner.cookie,status:400 });
  await request('/notifications',{session:readerSession});
  const clearCompleted = session => request('/notifications/clear-completed',{method:'POST',body:{},session});
  assert.deepEqual((await clearCompleted(readerSession)).data,{ cleared:0 });
  const requestBody = {
    title:'Fallo de red de prueba',description:'La conexión del equipo es intermitente.',
    category:'network',impact:'high',
  };
  await request('/portal/tickets',{ method:'POST',status:400,session:owner.cookie,body:{ ...requestBody,area_id:tic } });
  await request('/portal/tickets',{ method:'POST',status:400,session:owner.cookie,body:{ ...requestBody,urgency:'high' } });
  const { data: reported } = await request('/portal/tickets',{ method:'POST',status:201,session:owner.cookie,body:requestBody });
  assert.equal(reported.area_id,owner.area_id);
  assert.deepEqual([reported.reported_impact,reported.priority],['high','normal']);
  assert.equal(new Date(reported.response_due_at) - new Date(reported.created_at),8*60*60*1000);
  const portal = '/portal/tickets/' + reported.id;
  const staff = '/tickets/' + reported.id;
  assert.equal((await request('/portal/tickets',{session:owner.cookie})).data.total,1);
  assert.equal((await request('/portal/tickets?from=2090-01-01',{session:owner.cookie})).data.total,0);
  const peerSummary = (await request('/portal/tickets',{session:peer.cookie})).data.items.find(item => item.id === reported.id);
  assert.deepEqual([peerSummary.owned,peerSummary.title,peerSummary.description,peerSummary.assignee_name],[false,null,null,null]);
  assert.ok(!(await request('/portal/tickets',{session:other.cookie})).data.items.some(item => item.id === reported.id));
  await request(portal,{session:other.cookie,status:404});
  await request(portal,{session:peer.cookie,status:404});
  await request('/ticket-messages/' + reported.id,{session:other.cookie,status:404});
  await request('/ticket-messages/' + reported.id,{session:peer.cookie,status:404});
  const newTicket = (await request('/notifications',{session:tech.cookie})).data.items.find(item => item.ticket_id === reported.id);
  assert.deepEqual([newTicket.kind,newTicket.read,newTicket.title],['ticket',false,requestBody.title]);
  const peerNotice = (await request('/notifications',{session:peer.cookie})).data.items.find(item => item.ticket_id === reported.id);
  assert.deepEqual([peerNotice.can_open,peerNotice.title],[false,null]);
  await request('/notifications/' + newTicket.id + '/read',{method:'PATCH',body:{},session:other.cookie,status:404});
  const unread = (await request('/notifications/unread',{session:tech.cookie})).data.count;
  await request('/notifications/' + newTicket.id + '/read',{method:'PATCH',body:{},session:tech.cookie});
  await request('/notifications/' + newTicket.id + '/read',{method:'PATCH',body:{},session:tech.cookie});
  assert.equal((await request('/notifications/unread',{session:tech.cookie})).data.count,unread-1);
  assert.ok((await request('/notifications',{session:tech.cookie})).data.items.find(item => item.id === newTicket.id).read);
  assert.ok(!(await request('/notifications',{session:peer.cookie})).data.items.find(item => item.id === newTicket.id).read);
  await request(staff + '/status',{method:'PATCH',body:{status:'resolved',detail:'Sin permisos'},session:owner.cookie,status:403});
  const estimate = '2030-01-03';
  const triage = { category:'network',priority:'high',assigned_to:tech.id };
  const beforeAssignment = (await request('/notifications/unread',{session:owner.cookie})).data;
  await request(staff + '/triage',{method:'PATCH',body:{ ...triage,estimated_resolution_on:'2030-02-31' },status:400});
  await patch(staff + '/triage',{ ...triage,estimated_resolution_on:estimate });
  await patch(staff + '/triage',triage);
  const assignmentNotices = async session => (await request('/notifications?pageSize=30',{session})).data.items
    .filter(item=>item.ticket_id===reported.id && item.kind==='assignment');
  assert.deepEqual((await assignmentNotices(owner.cookie)).map(item=>item.assignee_name),[tech.name]);
  assert.deepEqual(await assignmentNotices(peer.cookie),[]);
  assert.deepEqual(await assignmentNotices(tech.cookie),[]);
  const incomingAssignment = (await request('/notifications/unread?after=' + (beforeAssignment.latest_id ?? '0'),
    { session:owner.cookie })).data;
  assert.equal(incomingAssignment.new_count,1);
  assert.equal(incomingAssignment.latest_id,(await assignmentNotices(owner.cookie))[0].id);
  assert.equal((await request('/notifications/unread?after=' + incomingAssignment.latest_id,{session:owner.cookie})).data.new_count,0);
  const classified = (await request(staff)).data;
  assert.deepEqual([classified.reported_impact,classified.priority],['high','high']);
  assert.equal((await request(portal,{session:owner.cookie})).data.estimated_resolution_on,estimate);
  const ownCard = (await request('/portal/tickets',{session:owner.cookie})).data.items.find(item => item.id === reported.id);
  assert.deepEqual([ownCard.description,ownCard.assignee_name],[requestBody.description,tech.name]);
  assert.equal((await request(staff + '/history')).data.items.filter(event => event.detail.includes(estimate)).length,1);
  const staffUnread = (await request('/notifications/unread')).data.count;
  await patch(staff + '/status',{ status:'in_progress',detail:null });
  assert.equal((await request('/notifications/unread')).data.count,staffUnread-1);
  assert.ok(!(await request('/notifications',{session:tech.cookie})).data.items.some(item => item.id === newTicket.id));
  await request('/notifications/' + newTicket.id + '/read',{method:'PATCH',body:{},session:tech.cookie,status:404});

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
  const ownerNotices = (await request('/notifications',{session:owner.cookie})).data.items.filter(item => item.ticket_id === reported.id);
  assert.deepEqual(ownerNotices.map(item => [item.kind,item.event_status]),[['message',null],['status','in_progress'],['assignment',null]]);
  await request('/notifications/' + ownerNotices[1].id + '/read',{method:'PATCH',body:{},session:peer.cookie,status:404});
  assert.deepEqual((await request('/notifications',{session:peer.cookie})).data.items
    .filter(item => item.ticket_id === reported.id).map(item => item.kind),['ticket']);

  const pendingNote = 'Confirma el punto de red afectado.';
  await patch(staff + '/status',{ status:'waiting_user',detail:null },400);
  await patch(staff + '/status',{ status:'waiting_user',detail:pendingNote });
  await patch(staff + '/triage',{ ...triage,priority:'normal' });
  const pending = (await request(portal,{session:owner.cookie})).data;
  assert.deepEqual([pending.status,pending.wait_reason],['waiting_user',pendingNote]);
  const resumed = onNextMessage(staffSocket);
  assert.equal((await clientSocket.timeout(3000).emitWithAck('ticket:send',{
    ...room,body:'Es el punto de red junto a recepción.',clientId:randomUUID(),
  })).ok,true);
  assert.equal((await resumed)?.resumed,true);
  const resumedTicket = (await request(portal,{session:owner.cookie})).data;
  assert.deepEqual([resumedTicket.status,resumedTicket.wait_reason],['in_progress',null]);
  const feedFor = async session => (await request('/notifications',{session})).data.items.filter(item => item.ticket_id === reported.id);
  assert.ok(!(await feedFor(owner.cookie)).some(item => item.kind === 'message'));
  assert.ok((await feedFor(tech.cookie)).some(item => item.kind === 'message'));
  assert.equal((await staffSocket.timeout(3000).emitWithAck('ticket:send',{
    ...room,body:'Gracias, lo revisaremos en recepción.',clientId:randomUUID(),
  })).ok,true);
  assert.ok(!(await feedFor(tech.cookie)).some(item => item.kind === 'message'));
  assert.ok((await feedFor(cookie)).some(item => item.kind === 'message'));
  assert.equal((await feedFor(owner.cookie)).filter(item => item.kind === 'message').length,1);
  assert.equal((await request('/ticket-messages/' + reported.id,{session:owner.cookie})).data.total,3);
  const externalNote = 'Estamos esperando al proveedor.';
  await patch(staff + '/status',{ status:'waiting_external',detail:null },400);
  await patch(staff + '/status',{ status:'waiting_external',detail:externalNote });
  assert.equal((await request(portal,{session:owner.cookie})).data.wait_reason,externalNote);
  const waitHistory = (await request(portal + '/history',{session:owner.cookie})).data.items;
  assert.ok(waitHistory.some(event => event.status === 'waiting_external' && event.detail === externalNote));
  await patch(staff + '/status',{ status:'resolved',detail:'Se reemplazó el cableado defectuoso.' });
  assert.ok((await request('/portal/tickets',{session:owner.cookie})).data.items.some(item => item.id === reported.id));
  assert.ok(!(await request('/portal/tickets',{session:peer.cookie})).data.items.some(item => item.id === reported.id));
  const { data: activeTicket } = await request('/portal/tickets',{method:'POST',status:201,session:owner.cookie,body:{
    ...requestBody,title:'Otra solicitud activa',impact:'low',
  }});
  assert.deepEqual([activeTicket.reported_impact,activeTicket.priority],['low','normal']);
  const staffCompleted = await feedFor(cookie);
  const staffUnreadBeforeClear = (await request('/notifications/unread')).data.count;
  assert.ok(staffCompleted.length > 0);
  assert.equal((await clearCompleted(cookie)).data.cleared,staffCompleted.length);
  assert.deepEqual(await feedFor(cookie),[]);
  assert.equal((await request('/notifications/unread')).data.count,
    staffUnreadBeforeClear-staffCompleted.filter(item => !item.read).length);
  assert.ok((await request('/notifications')).data.items.some(item => item.ticket_id === activeTicket.id));
  const ownerCompleted = await feedFor(owner.cookie);
  assert.ok(ownerCompleted.some(item => item.event_status === 'resolved'));
  assert.equal((await clearCompleted(owner.cookie)).data.cleared,ownerCompleted.length);
  assert.deepEqual(await feedFor(owner.cookie),[]);
  await request(portal + '/status',{ method:'PATCH',session:owner.cookie,body:{ status:'closed',detail:null },status:404 });
  await request(staff + '/status',{ method:'PATCH',session:owner.cookie,body:{ status:'closed',detail:null },status:403 });
  await patch(staff + '/status',{ status:'closed',detail:null });
  assert.deepEqual((await feedFor(owner.cookie)).map(item => item.event_status),['closed']);
  assert.equal((await clearCompleted(owner.cookie)).data.cleared,1);
  assert.equal((await clearCompleted(owner.cookie)).data.cleared,0);
  assert.deepEqual(await feedFor(owner.cookie),[]);
  assert.ok(!(await request('/portal/tickets',{session:owner.cookie})).data.items.some(item => item.id === reported.id));
  assert.ok(!(await request('/notifications',{session:tech.cookie})).data.items.some(item => item.ticket_id === reported.id));
  assert.ok((await request(portal,{session:owner.cookie})).data.closed_at);
  assert.equal((await clientSocket.timeout(3000).emitWithAck('ticket:send',{
    ...room,body:'Caso cerrado.',clientId:randomUUID(),
  })).ok,false);
  const reopen = { status:'open',detail:'El problema reapareció.' };
  await request(portal + '/status',{ method:'PATCH',session:owner.cookie,body:reopen,status:404 });
  await request(staff + '/status',{ method:'PATCH',session:owner.cookie,body:reopen,status:403 });
  await patch(staff + '/status',reopen);
  const reopened = (await request(portal,{session:owner.cookie})).data;
  assert.deepEqual([reopened.status,reopened.resolution,reopened.closed_at],['open',null,null]);
  assert.deepEqual(await feedFor(owner.cookie),[]);
  assert.equal((await request('/ticket-messages/' + reported.id,{session:owner.cookie})).data.total,3);
  assert.ok(!(await feedFor(tech.cookie)).some(item => item.kind === 'ticket'));
  assert.ok((await request(staff + '/history')).data.items.some(item => item.detail === reopen.detail));
  await patch('/users/' + peer.id + '/area',{ area_id:other.area_id });
  assert.equal((await request('/auth/me',{session:peer.cookie})).data.area_id,other.area_id);
  assert.ok(!(await request('/portal/tickets',{session:peer.cookie})).data.items.some(item => item.id === reported.id));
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
  const loan = { asset_id: asset.id, area_id:owner.area_id, borrower_id:owner.id, issued_by_id:tech.id, due_on:future, note:null };
  const { data: receivers } = await request('/loans/people?area=' + owner.area_id);
  assert.ok(receivers.some(person => person.id === owner.id));
  assert.ok(receivers.every(person => person.id !== other.id && person.id !== tech.id && !('cedula' in person)));
  const { data: issuers } = await request('/loans/people');
  assert.ok(issuers.some(person => person.id === tech.id));
  assert.ok(issuers.every(person => person.id !== owner.id && !('cedula' in person)));
  await request('/loans/people',{ session:other.cookie,status:403 });
  await post('/loans',{ ...loan,area_id:tic },400);
  await post('/loans',{ ...loan,issued_by_id:other.id },400);
  await post('/loans',{ ...loan,borrower_id:undefined },400);
  const concurrent = await Promise.all(Array.from({ length: 2 }, () => request('/loans', { method: 'POST', body: loan, status: null })));
  assert.deepEqual(concurrent.map(result => result.status).sort(), [201,409]);
  const loanId = concurrent.find(result => result.status === 201).data.id;
  const received = (await request('/loans?area=' + owner.area_id)).data.items.find(item => item.id === loanId);
  assert.deepEqual((await request('/loans/' + loanId)).data, received);
  await request('/loans/' + loanId, { session:readerSession,status:403 });
  assert.deepEqual([received.area_id,received.borrower,received.issued_by_name],[owner.area_id,owner.name,tech.name]);
  assert.ok(!(await request('/loans?area=' + tic)).data.items.some(item => item.id === loanId));
  const { data: inventoryDuringLoan } = await request('/assets?q=QA-1');
  assert.equal(inventoryDuringLoan.items[0].area_id,tic);
  const { data: checkoutHistory } = await request('/assets/' + asset.id + '/history');
  const checkout = checkoutHistory.items.find(event => event.kind === 'loaned');
  assert.equal(checkout.actor_name,me.name);
  assert.ok(checkout.detail.includes(tech.name));
  await patch('/assets/' + asset.id, { ...equipmentBody, area_id: ward.id, warehouse_id: null }, 409);

  const { data: ticket } = await post('/tickets', { area_id: tic, asset_id: asset.id, title: 'Reparación de prueba',
    description: 'Falla de encendido', kind: 'repair', priority: 'high' });
  const change = '/tickets/' + ticket.id + '/status';
  await patch(change, { status: 'resolved', detail: 'Cierre antes de comenzar' }, 409);
  await patch(change, { status: 'in_progress', detail: null }, 409);
  await post(`/loans/${loanId}/return`, { note: 'Entregado' });
  const { data: returnedLoan } = await request('/loans/' + loanId);
  assert.ok(returnedLoan.returned_at);
  assert.equal(returnedLoan.return_note,'Entregado');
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
  const movementPath = '/stock/movements/' + movements.find(result => result.status === 201).data.id;
  const { data: issuedSupply } = await request(movementPath);
  assert.deepEqual([issuedSupply.delta,issuedSupply.unit,issuedSupply.actor_name],[-2,'unidad',me.name]);
  await request(movementPath,{ session:readerSession,status:403 });
  await request('/stock/movements/invalido',{ status:400 });
  const openingStock = { name:'Cable de apertura',unit:'caja',area_id:tic,minimum:4,quantity:9 };
  await post('/supplies',{ ...openingStock,warehouse_id:equipment },400);
  await post('/supplies',{ ...openingStock,area_id:ward.id },400);
  assert.equal((await request('/supplies?q=apertura')).data.total,0);
  const { data: stocked } = await post('/supplies',openingStock);
  assert.match(stocked.sku,/^SUM-/);
  assert.deepEqual([stocked.warehouse_id,stocked.minimum,stocked.quantity],[supplies,4,9]);
  const stored = (await request('/stock?q=apertura')).data.items[0];
  assert.deepEqual([stored.supply_id,stored.area_id,stored.minimum,stored.quantity],[stocked.id,tic,4,9]);
  const openingMovement = (await request('/stock/movements?q=apertura')).data.items[0];
  assert.equal(stocked.movement_id,openingMovement.id);
  assert.deepEqual([openingMovement.delta,openingMovement.balance,openingMovement.reason],[9,9,'Existencia inicial']);
  assert.equal(openingMovement.area_name,areas.find(area => area.id === tic).name);
  const { data: secondWarehouse } = await post('/warehouses',{ area_id:tic,name:'Bodega adicional de suministro',kind:'supplies' });
  await post('/supplies',{ ...openingStock,name:'Sin bodega elegida' },400);
  const { data: emptySupply } = await post('/supplies',{ ...openingStock,name:'Suministro vacío',warehouse_id:secondWarehouse.id,quantity:0 });
  assert.equal(emptySupply.movement_id,null);
  assert.equal((await request('/stock/movements?q=Suministro vacío')).data.total,0);

  for (const type of ['inventory','loans','tickets','costs','history','stock','movements']) {
    const { data: report } = await request('/reports?type=' + type);
    assert.ok(report.rows.length);
    assert.ok(report.rows.every(row => row.length === report.columns.length));
    const { data: filtered } = await request(`/reports?type=${type}&area=${tic}`);
    const areaColumn = filtered.columns.indexOf('Área');
    const ticName = areas.find(area => area.id === tic).name;
    assert.ok(filtered.rows.length && filtered.rows.every(row => row[areaColumn] === ticName));
    const csv = await fetch(`${origin}/api/reports/export?type=${type}&area=${tic}`, {
      headers:{ Cookie:cookie },signal:AbortSignal.timeout(5000),
    });
    assert.equal(csv.status,200);
    const contents = await csv.text();
    assert.ok(contents.includes(ticName) && !contents.includes(demoArea.name));
  }
  const loanReport = (await request('/reports?type=loans&area=' + owner.area_id)).data;
  const loanRow = loanReport.rows.find(row => row[0] === loanId);
  assert.equal(loanRow[loanReport.columns.indexOf('Entregado por TIC')],tech.name);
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
  const { data: thirdPage } = await request(path + '&page=999');
  assert.deepEqual([firstPage.page, firstPage.pageSize, firstPage.total, firstPage.items.length], [1,10,24,10]);
  assert.deepEqual([secondPage.page, secondPage.total, secondPage.items.length], [2,24,10]);
  assert.deepEqual([thirdPage.page, thirdPage.total, thirdPage.items.length], [3,24,4]);
  assert.equal(new Set([...firstPage.items, ...secondPage.items, ...thirdPage.items].map(item => item.id)).size, 24);
  await request(path + '&page=0', { status: 400 });
  const { data: foundPage } = await request(path + '&q=formula');
  assert.deepEqual(foundPage.items.map(item => item.tag), ['PAGES-24']);
  const picker = '/assets/options?purpose=ticket&area=' + scale.id;
  assert.equal((await request(picker)).data.length, 10);
  assert.equal((await request(picker + '&q=formula')).data[0].label, 'PAGES-24 · =FÓRMULA');
  await post('/assets/' + foundPage.items[0].id + '/retire', { reason: 'Validar opciones de tickets' });
  assert.equal((await request(picker + '&q=formula')).data.length, 0);

  const preview = '/reports?type=inventory&area=' + scale.id;
  assert.equal((await request(preview + '&page=2')).data.rows.length, 10);
  assert.equal((await request(preview + '&page=3')).data.rows.length, 4);
  assert.equal((await request(preview + '&pageSize=30')).data.rows.length,24);
  const exported = await fetch(origin + '/api/reports/export?type=inventory&area=' + scale.id, {
    headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000),
  });
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition'), /attachment/);
  const csv = await exported.text();
  assert.equal(csv.trimEnd().split('\r\n').length, 25);
  assert.match(csv, /"'=FÓRMULA"/);

  const groupedEquipment = [
    ['PC','PORTÁTIL','computers'],
    ['RED','Redes','network'],
    ['VIDEO','Cámara de red','surveillance'],
    ['PRINT','Impresora de red','printers'],
    ['OTHER','Energía',null],
    ['OUTSIDE','Computadora',null],
  ];
  for (const [suffix,category] of groupedEquipment) {
    await post('/assets',{ ...equipmentBody,tag:'QA-BODEGA-'+suffix,category,fixed_asset_id:null,
      warehouse_id:suffix === 'OUTSIDE' ? null : equipment });
  }
  const storedEquipment = '/assets?stored=true&q=qa-bodega&area=' + tic;
  assert.equal((await request(storedEquipment)).data.total,5);
  for (const [suffix,,group] of groupedEquipment.filter(([, , group]) => group)) {
    const { data } = await request(storedEquipment + '&equipment_group=' + group);
    assert.equal(data.total,1,group);
    assert.equal(data.items[0].tag,'QA-BODEGA-'+suffix);
  }
  await request(storedEquipment + '&equipment_group=other',{ status:400 });

  const computerProfile = {
    brand:'Marca de prueba',model:'Modelo QA',type:'Escritorio',disk_size:'500 GB',ram:'8 GB',
    serial:'SERIE-FICHA-001',fixed_asset_code:'MSP-QA-001',funded_by:'Fondos propios',purchase_order:'ORD-QA',
    purchase_date:'2025-01-15',warranty_end:'2028-01-15',supplier:'Proveedor de prueba',
    equipment_condition:'Bueno',has_network_card:false,monitor_condition:'Intermedio',monitor_notes:'Observación del monitor',
  };
  const computerInput = { group:'computers',profile:computerProfile };
  await post('/assets/warehouse',{ ...computerInput,profile:{...computerProfile,serial:undefined} },400);
  await post('/assets/warehouse',{ ...computerInput,profile:{...computerProfile,equipment_condition:undefined} },400);
  await post('/assets/warehouse',{ ...computerInput,profile:{...computerProfile,monitor_condition:'Operativo'} },400);
  await post('/assets/warehouse',{ ...computerInput,area_id:scale.id },400);
  await request('/assets/warehouse',{ method:'POST',body:computerInput,session:readerSession,status:403 });
  const { data: computer } = await post('/assets/warehouse',computerInput);
  assert.deepEqual([computer.area_id,computer.warehouse_id,computer.category,computer.status],[tic,equipment,'Computadora','available']);
  assert.match(computer.tag,/^TIC-[A-F0-9-]+$/);
  assert.equal(computer.name,'Marca de prueba Modelo QA');
  const profilePath = '/assets/' + computer.id + '/computer-profile';
  assert.deepEqual((await request(profilePath)).data,computerProfile);
  const { monitor_notes: _monitor, monitor_condition: _monitorCondition, ...computerCommon } = computerProfile;
  const laptopProfile = { ...computerCommon, type:'Laptop', serial:'SERIE-LAPTOP-001', screen_size:'14 pulgadas',
    integrated_keyboard_condition:'Bueno', touchpad_condition:'No tiene', battery_condition:'Intermedio', has_charger:false };
  await post('/assets/warehouse',{ group:'computers',profile:{ ...laptopProfile,monitor_brand:'Marca externa' } },400);
  await post('/assets/warehouse',{ group:'computers',profile:{ ...laptopProfile,network_card_condition:'Bueno' } },400);
  await post('/assets/warehouse',{ group:'computers',profile:{ ...computerProfile,screen_size:'14 pulgadas' } },400);
  const { data: laptop } = await post('/assets/warehouse',{ group:'computers',profile:laptopProfile });
  assert.deepEqual((await request('/assets/'+laptop.id+'/computer-profile')).data,laptopProfile);
  await request(profilePath,{ session:readerSession,status:403 });
  const { data: storedComputer } = await request('/assets?stored=true&equipment_group=computers&q=SERIE-FICHA-001');
  assert.equal(storedComputer.items[0].has_computer_profile,true);
  assert.equal(storedComputer.items[0].computer_profile,undefined);
  const networkProfile = {
    type:'Switch',brand:'Marca de prueba',model:'Red QA',port_count:8,equipment_condition:'Bueno',
    serial:'SERIE-RED-QA',fixed_asset_code:'MSP-RED-QA',department:'Área de prueba',notes:'Registro de prueba',
  };
  await post('/assets/warehouse',{ group:'network',profile:{...networkProfile,port_count:-1} },400);
  await post('/assets/warehouse',{ group:'network',profile:{...networkProfile,equipment_condition:'Regular'} },400);
  const { data: network } = await post('/assets/warehouse',{ group:'network',profile:networkProfile });
  assert.deepEqual([network.category,network.warehouse_id,network.serial],['Red',equipment,networkProfile.serial]);
  const networkPath = '/assets/' + network.id + '/network-profile';
  assert.deepEqual((await request(networkPath)).data,networkProfile);
  await request(networkPath,{ session:readerSession,status:403 });
  const { data: storedNetwork } = await request('/assets?stored=true&equipment_group=network&q=SERIE-RED-QA');
  assert.deepEqual(storedNetwork.items.map(item=>[item.id,item.has_network_profile,item.network_profile]),[[network.id,true,undefined]]);

  const surveillanceProfile = {
    camera_count:12,operating_condition:'Intermedio',output_type:'IP',
    camera_brands:'Marca de prueba',camera_models:'Domo y bala',camera_locations:'Zona de prueba 1\nZona de prueba 2',
  };
  const surveillanceInput = { group:'surveillance',profile:surveillanceProfile };
  await post('/assets/warehouse',{ ...surveillanceInput,profile:{...surveillanceProfile,operating_condition:'Operativo'} },400);
  await post('/assets/warehouse',{ ...surveillanceInput,profile:{...surveillanceProfile,camera_count:1.5} },400);
  await post('/assets/warehouse',{ ...surveillanceInput,
    profile:{...surveillanceProfile,has_recording:false,recording_brand:'Marca QA'} },400);
  const { data: monitoringOnly } = await post('/assets/warehouse',{ ...surveillanceInput,
    profile:{...surveillanceProfile,has_recording:false} });
  assert.deepEqual((await request('/assets/'+monitoringOnly.id+'/surveillance-profile')).data,
    {...surveillanceProfile,has_recording:false});
  const withRecording = { ...surveillanceProfile,has_recording:true,recording_brand:'Grabador QA',recording_model:'Modelo QA' };
  const { data: monitoring } = await post('/assets/warehouse',{ ...surveillanceInput,profile:withRecording });
  assert.deepEqual([monitoring.category,monitoring.warehouse_id,monitoring.serial],['Videovigilancia',equipment,null]);
  assert.deepEqual((await request('/assets/'+monitoring.id+'/surveillance-profile')).data,withRecording);
  const { data: storedSurveillance } = await request('/assets?stored=true&equipment_group=surveillance&q=' + monitoring.tag);
  assert.deepEqual(storedSurveillance.items.map(item=>[item.id,item.has_surveillance_profile,item.surveillance_profile]),
    [[monitoring.id,true,undefined]]);
  const { data: legacyAssets } = await request(storedEquipment);
  const legacyNetwork = legacyAssets.items.find(item => item.tag === 'QA-BODEGA-RED');
  assert.equal(legacyNetwork.has_network_profile,false);
  await request('/assets/'+legacyNetwork.id+'/network-profile',{ status:404 });
  const { disk_size: _disk, ram: _ram, has_network_card: _network, ...purchase } = computerCommon;
  const printerProfile = {
    ...purchase,type:'Multifunción',serial:'SERIE-IMP-001',ink_type:'Tóner',equipment_condition:'Bueno',
  };
  const printerInput = { group:'printers',profile:printerProfile };
  await post('/assets/warehouse',{ ...printerInput,profile:{...printerProfile,ink_type:undefined} },400);
  await post('/assets/warehouse',{ ...printerInput,profile:{...printerProfile,equipment_condition:'Regular'} },400);
  const { data: printer } = await post('/assets/warehouse',printerInput);
  assert.deepEqual([printer.category,printer.status,printer.warehouse_id],['Impresora','available',equipment]);
  const printerPath = '/assets/' + printer.id + '/printer-profile';
  assert.deepEqual((await request(printerPath)).data,printerProfile);
  await request(printerPath,{ session:readerSession,status:403 });
  const { data: storedPrinter } = await request('/assets?stored=true&equipment_group=printers&q=SERIE-IMP-001');
  assert.deepEqual(storedPrinter.items.map(item=>[item.id,item.has_printer_profile,item.printer_profile]),[[printer.id,true,undefined]]);
  const detailedPrinter = { ...printerProfile,serial:'SERIE-IMP-002',department:'Admisión',notes:'Prueba de impresión' };
  const { data: secondPrinter } = await post('/assets/warehouse',{ group:'printers',profile:detailedPrinter });
  assert.deepEqual((await request('/assets/' + secondPrinter.id + '/printer-profile')).data,detailedPrinter);

  const updatedArea = { code:'PAGES-EDIT',name:'Área de paginación editada' };
  await request('/areas/'+scale.id,{ method:'PATCH',body:updatedArea,session:readerSession,status:403 });
  assert.equal((await patch('/areas/'+scale.id,updatedArea)).data.code,updatedArea.code);
  const warehouseInput = { area_id:scale.id,name:'Bodega editable',kind:'equipment' };
  const { data: editableWarehouse } = await post('/warehouses',warehouseInput);
  const { data: movedWarehouse } = await patch('/warehouses/'+editableWarehouse.id,
    { area_id:tic,name:'Bodega renombrada',kind:'supplies' });
  assert.deepEqual([movedWarehouse.area_id,movedWarehouse.kind],[tic,'supplies']);
  await patch('/warehouses/'+supplies,{ area_id:scale.id,name:'Bodega con stock',kind:'supplies' },409);
  await request('/warehouses/'+supplies,{ ...confirmDelete,status:409 });
  await request('/warehouses/'+editableWarehouse.id,confirmDelete);
  await request('/warehouses/'+editableWarehouse.id,{ ...confirmDelete,status:404 });
  await request('/areas/'+scale.id,{ ...confirmDelete,status:409 });
  const { data: disposableArea } = await post('/areas',{ code:'DISPOSABLE',name:'Área sin vínculos' });
  await request('/areas/'+disposableArea.id,{ ...confirmDelete,session:readerSession,status:403 });
  await request('/areas/'+disposableArea.id,{ ...confirmDelete,body:{ confirmation:'Confirmar' },status:400 });
  await request('/areas/'+disposableArea.id,confirmDelete);

  const revisedAccount = { email:'consulta-editada@example.test',name:'Usuario editado',role:'consultation',
    cedula:'0100000008',area_id:scale.id };
  await request('/users/'+reader.data.id,{ method:'PATCH',body:revisedAccount,session:readerSession,status:403 });
  await patch('/users/'+reader.data.id,{ ...revisedAccount,cedula:adminCedula },409);
  const { data: updatedAccount } = await patch('/users/'+reader.data.id,revisedAccount);
  assert.deepEqual([updatedAccount.name,updatedAccount.email,updatedAccount.role,updatedAccount.area_id,updatedAccount.cedula],
    [revisedAccount.name,revisedAccount.email,revisedAccount.role,revisedAccount.area_id,revisedAccount.cedula]);
  await patch('/users/'+reader.data.id,{ ...revisedAccount,area_id:null },400);
  assert.equal((await request('/auth/me',{session:readerSession})).data.area_id,scale.id);

  const { rows: [legacyRequester] } = await pool.query(`INSERT INTO ${usersTable}(email,name,role,password_hash)
    SELECT 'consulta-antigua@example.test',name,'consultation',password_hash FROM ${usersTable} WHERE id=$1 RETURNING id`,
    [reader.data.id]);
  const legacyInput = { email:'consulta-antigua@example.test',name:'Solicitante actualizado',role:'consultation',area_id:null };
  const { data: editedLegacy } = await patch('/users/'+legacyRequester.id,
    legacyInput);
  assert.equal(editedLegacy.name,'Solicitante actualizado');
  assert.equal(editedLegacy.area_id,null);
  assert.equal(editedLegacy.cedula,null);
  const { data: promoted } = await patch('/users/'+legacyRequester.id,{ ...legacyInput,role:'admin',area_id:scale.id,cedula:'0100000009' });
  assert.equal(promoted.area_id,tic);
  assert.equal(promoted.cedula,'0100000009');
  await patch('/users/'+legacyRequester.id+'/area',{ area_id:scale.id },404);
  await request('/users/'+owner.id,{ ...confirmDelete,status:409 });
  await request('/users/'+legacyRequester.id,confirmDelete);
  await request('/users/'+legacyRequester.id,{ ...confirmDelete,status:404 });

  const { data: auditAccount } = await post('/users',{
    email:'audit@example.test',name:'Cuenta retirada',role:'admin',password,cedula:'0100000007' });
  const auditOperator = await loginAs(auditAccount.email);
  const { data: auditAsset } = await request('/assets',{ method:'POST',session:auditOperator.cookie,status:201,
    body:{ area_id:tic,tag:'AUDIT-01',name:'Equipo de auditoría',category:'Equipo',serial:null,warehouse_id:null,fixed_asset_id:null } });
  await request('/users/'+auditAccount.id,confirmDelete);
  await request('/auth/me',{ session:auditOperator.cookie,status:401 });
  assert.equal((await request('/assets/'+auditAsset.id+'/history')).data.items[0].actor_name,'Usuario eliminado');

  const ownerSession = (await loginAs(owner.email)).cookie;
  await patch('/users/' + peer.id + '/area',{ area_id:owner.area_id });
  const localDay = new Intl.DateTimeFormat('en-CA',{ timeZone:'America/Guayaquil',dateStyle:'short' }).format(new Date());
  const due = (await post('/loans',{ ...loan,asset_id:auditAsset.id,due_on:localDay })).data;
  const dueToday = (await request('/loans/due-today')).data;
  assert.equal(dueToday.date,localDay);
  assert.ok(dueToday.items.some(loan => loan.id === due.id));
  assert.ok((await request('/loans?status=due_today')).data.items.some(loan => loan.id === due.id));
  await request('/loans/due-today',{ session:ownerSession,status:403 });
  await post('/loans/'+due.id+'/return',{ note:null });
  assert.ok(!(await request('/loans/due-today')).data.items.some(loan => loan.id === due.id));

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9i0AAAAASUVORK5CYII=', 'base64');
  const supplyRequest = { title:'Cambio de tóner',kind:'supply',description:'Recarga del consumible',impact:'medium' };
  async function uploadTicket(path, data, session, files, expected, withHeader = true) {
    const form = new FormData();
    form.append('ticket',JSON.stringify(data));
    for (const file of files) form.append('image',new Blob([file],{ type:'image/png' }),'ticket.png');
    const response = await fetch(origin + '/api' + path,{ method:'POST',body:form,
      headers:{ Cookie:session, ...(withHeader ? { 'X-Ticket-Upload':'1' } : {}) },signal:AbortSignal.timeout(5000) });
    const result = await response.json();
    assert.equal(response.status,expected,JSON.stringify(result));
    return result;
  }
  await uploadTicket('/portal/tickets',supplyRequest,ownerSession,[png],415,false);
  await uploadTicket('/portal/tickets',supplyRequest,ownerSession,[Buffer.from('Archivo de texto')],415);
  await uploadTicket('/portal/tickets',supplyRequest,ownerSession,[png,png],400);
  await uploadTicket('/portal/tickets',supplyRequest,ownerSession,[Buffer.alloc(2 * 1024 * 1024 + 1)],413);
  const supplyTicket = await uploadTicket('/portal/tickets',supplyRequest,ownerSession,[png],201);
  assert.deepEqual([supplyTicket.kind,supplyTicket.asset_id,supplyTicket.area_id],['supply',null,owner.area_id]);
  assert.equal(supplyTicket.category,'general');
  await request('/portal/tickets',{ method:'POST',body:{ ...supplyRequest,kind:'support' },session:ownerSession,status:400 });
  assert.ok((await request('/portal/tickets?kind=supply',{ session:ownerSession })).data.items.some(row => row.id === supplyTicket.id));
  assert.ok(!(await request('/portal/tickets?kind=support',{ session:ownerSession })).data.items.some(row => row.id === supplyTicket.id));
  assert.ok((await request('/tickets?kind=support&q=' + ticket.id)).data.items.some(row => row.id === ticket.id && row.kind === 'repair'));
  const supplyPath = '/portal/tickets/' + supplyTicket.id;
  assert.equal((await request(supplyPath,{ session:ownerSession })).data.has_image,true);
  await request(supplyPath + '/image',{ session:peer.cookie,status:404 });
  await request(supplyPath + '/image',{ session:other.cookie,status:404 });
  await request(supplyPath + '/image',{ session:null,status:401 });
  for (const [path,session] of [[supplyPath,ownerSession],['/tickets/' + supplyTicket.id,cookie]]) {
    const response = await fetch(origin + '/api' + path + '/image',{ headers:{ Cookie:session },signal:AbortSignal.timeout(5000) });
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/png');
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);
  }
  const staffSupply = await uploadTicket('/tickets',{ area_id:tic,asset_id:null,kind:'supply',title:'Recarga de impresora',
    description:'Ticket de suministros de TIC',priority:'normal' },cookie,[png],201);
  assert.equal(staffSupply.category,'general');
  assert.equal((await request('/tickets/' + staffSupply.id)).data.has_image,true);
  await request('/tickets/' + ticket.id + '/image',{status:404});

  assert.ok((await request('/tickets/options?q=' + supplyTicket.id)).data.some(row => row.id === supplyTicket.id));
  const independentCost = (await post('/costs',{ asset_id:auditAsset.id,ticket_id:supplyTicket.id,kind:'replacement',
    amount:'8.00',description:'Costo independiente del ticket',incurred_on:localDay })).data;
  const { items: costMatches } = (await request('/costs?q=Costo independiente')).data;
  const savedCost = costMatches.find(row => row.id === independentCost.id);
  assert.deepEqual([savedCost.asset_id,savedCost.ticket_id,savedCost.area_id],[auditAsset.id,supplyTicket.id,tic]);

  await pool.query(`INSERT INTO ${schema}.ticket_history(ticket_id,actor_id,status,detail)
    SELECT $1,$2,'open','Evento ' || n FROM generate_series(1,14) n`,[supplyTicket.id,owner.id]);
  await pool.query(`INSERT INTO ${schema}.ticket_messages(ticket_id,author_id,client_id,body)
    SELECT $1,$2,gen_random_uuid(),'Mensaje ' || n FROM generate_series(1,15) n`,[supplyTicket.id,owner.id]);
  const fullHistory = (await request(supplyPath + '/history',{ session:ownerSession })).data;
  const fullChat = (await request('/ticket-messages/' + supplyTicket.id,{ session:ownerSession })).data;
  assert.equal(fullHistory.items.length,15);
  assert.equal(fullChat.items.length,15);
  assert.equal(fullChat.items[0].body,'Mensaje 1');
  assert.equal(fullChat.items.at(-1).body,'Mensaje 15');
  assert.ok(!('page' in fullHistory) && !('page' in fullChat));

  const priorUnread = (await request('/notifications/unread',{session:tech.cookie})).data;
  await request('/notifications/' + priorUnread.latest_id + '/read',{ method:'PATCH',body:{},session:tech.cookie });
  const replacementNotice = await post('/tickets',{ area_id:tic,asset_id:null,kind:'support',title:'Aviso nuevo de soporte',
    description:'Detectar una novedad aunque el contador se mantenga.',priority:'normal' });
  const updatedUnread = (await request('/notifications/unread?after=' + priorUnread.latest_id,{ session:tech.cookie })).data;
  assert.equal(updatedUnread.count,priorUnread.count);
  assert.equal(updatedUnread.new_count,1);
  assert.equal((await request('/notifications',{session:tech.cookie})).data.items[0].ticket_id,replacementNotice.data.id);
  await request('/notifications/unread?after=-1',{status:400});

  const currentDemoCount = (await request('/warehouses?pageSize=50')).data.total;
  await patch('/warehouses/'+supplies,{ area_id:tic,name:'Suministros TIC editados',kind:'supplies' });
  runDatabase('seed-on-start');
  assert.equal((await request('/warehouses?pageSize=50')).data.total,currentDemoCount);

  await post('/auth/logout', {}, 204);
  await request('/auth/me', { status: 401 });
  await request('/auth/me', { session: tech.cookie });
  await stopApi();
  running = startApi();
  await waitForApi();
  const expired = await request('/auth/me', { session: tech.cookie, status: 401 });
  assert.match(expired.cookie, /^hvc_session=;/);
  await connect(tech.cookie, undefined, false);
  const replacement = await loginAs(tech.email, techPassword);
  assert.equal((await request('/auth/me',{session:replacement.cookie})).data.id,tech.id);
  const retainedAccount = await loginAs(revisedAccount.email);
  assert.equal(retainedAccount.role,'consultation');
  const newPassword = 'Nueva-clave-de-prueba-2026';
  await request('/users/'+reader.data.id,{ method:'PATCH',body:{ ...revisedAccount,password:newPassword },session:replacement.cookie });
  await request('/auth/me',{session:retainedAccount.cookie,status:401});
  assert.equal((await loginAs(revisedAccount.email,newPassword)).id,reader.data.id);
});

test('Migración de cuentas y asignaciones existentes', { timeout:15000 }, async () => {
  const client = new pg.Client({ connectionString:target,connectionTimeoutMillis:5000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    const schema = 'hvc_profiles_' + randomBytes(8).toString('hex');
    await client.query('CREATE SCHEMA ' + schema);
    await client.query('SET LOCAL search_path TO ' + schema);
    const migrations = new URL('../../database/migrations/',import.meta.url);
    const upgrade = '010_user_profiles_and_cedula.sql';
    for (const filename of (await readdir(migrations)).filter(name => name.endsWith('.sql') && name < upgrade).sort()) {
      await client.query(await readFile(new URL(filename,migrations),'utf8'));
    }
    const { rows: [tic, laboratory] } = await client.query(`INSERT INTO areas(code,name)
      VALUES ('TIC','Tecnologías de la Información'),('LAB','Laboratorio') RETURNING id`);
    const { rows: [admin, operator, viewer, requester] } = await client.query(`INSERT INTO users(email,name,password_hash,role,area_id)
      VALUES ('admin@example.test','Admin','fixture','admin',NULL),
        ('operator@example.test','Operación','fixture','operator',NULL),
        ('viewer@example.test','Consulta','fixture','viewer',NULL),
        ('requester@example.test','Solicitante','fixture','requester',$1) RETURNING id`, [laboratory.id]);
    await client.query(`INSERT INTO tickets(area_id,title,description,kind,priority,status,created_by,assigned_to,resolution,resolved_at)
      VALUES ($1,'Activo','Prueba','support','normal','in_progress',$2,$3,NULL,NULL),
        ($1,'Resuelto','Prueba','support','normal','resolved',$2,$3,'Resuelto',now())`, [laboratory.id,requester.id,operator.id]);
    await client.query("INSERT INTO sessions VALUES ('legacy-session',$1,now()+interval '1 hour')",[admin.id]);
    await client.query(await readFile(new URL(upgrade,migrations),'utf8'));
    const { rows: users } = await client.query('SELECT id,role,area_id,cedula FROM users ORDER BY id');
    assert.deepEqual(users,[
      { id:admin.id,role:'admin',area_id:tic.id,cedula:null },
      { id:operator.id,role:'consultation',area_id:null,cedula:null },
      { id:viewer.id,role:'consultation',area_id:null,cedula:null },
      { id:requester.id,role:'consultation',area_id:laboratory.id,cedula:null },
    ]);
    const { rows: tickets } = await client.query('SELECT status,created_by,assigned_to FROM tickets ORDER BY id');
    assert.deepEqual(tickets,[
      { status:'in_progress',created_by:requester.id,assigned_to:null },
      { status:'resolved',created_by:requester.id,assigned_to:operator.id },
    ]);
    assert.equal((await client.query('SELECT 1 FROM sessions')).rowCount,0);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
