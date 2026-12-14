import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4176', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  for (let n = 0; n < 50; n++) { try { if ((await fetch('http://127.0.0.1:4176')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  browser = await chromium.launch();
  const context = await browser.newContext();
  const adminId = '10000000-0000-0000-0000-000000000001', workerId = '10000000-0000-0000-0000-000000000002';
  let activeId = null;
  const accounts = [
    { id: adminId, user_id: adminId, rut: '6000000K', name: 'Administrador de prueba', phone: '+56911111111', active: true },
    { id: workerId, user_id: workerId, rut: '123456785', name: 'Trabajador de prueba', phone: '+56922222222', active: true },
  ];
  const profiles = [{ id: adminId, role: 'admin' }, { id: workerId, role: 'worker' }];
  const identity = id => ({ id, aud: 'authenticated', role: 'authenticated', email: `${id}@example.test`, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date().toISOString() });
  const session = id => {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    return { access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', role: 'authenticated', exp: expires })}.mock`, refresh_token: `refresh-${id}`, expires_in: 3600, expires_at: expires, token_type: 'bearer', user: identity(id) };
  };
  const calls = [];
  const uploads = [], registrations = [];
  let releaseUpload;
  const uploadGate = new Promise(resolve => { releaseUpload = resolve; });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (!url.hostname.endsWith('.supabase.co')) return route.continue();
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
    const reply = (body, status = 200) => route.fulfill({ status, headers, body: JSON.stringify(body) });
    if (request.method() === 'OPTIONS') return reply({});
    if (url.pathname === '/functions/v1/login-with-rut') {
      const body = request.postDataJSON(); calls.push(body);
      assert.equal(body.role, undefined);
      const account = accounts.find(a => a.rut === body.rut && a.active);
      if (!account || body.password !== 'Password123!') return reply({ error: 'RUT o contraseña incorrectos, o cuenta no habilitada.' }, 401);
      activeId = account.user_id;
      return reply(session(activeId));
    }
    if (url.pathname === '/auth/v1/user') return reply(identity(activeId));
    if (url.pathname === '/auth/v1/logout') { activeId = null; return reply({}); }
    if (url.pathname === '/auth/v1/token') { activeId = adminId; return reply(session(adminId)); }
    if (url.pathname.startsWith('/storage/v1/object/photos/')) {
      const body = request.postDataBuffer();
      assert.ok(body && body.length <= 300 * 1024 + 4096);
      assert.ok(body.includes(Buffer.from([255, 216])));
      assert.ok(!body.includes(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
      assert.ok(request.headers()['content-type']?.includes('image/jpeg') || body.toString('latin1').includes('image/jpeg'));
      uploads.push(body.length);
      await uploadGate;
      return reply({ Key: url.pathname.replace('/storage/v1/object/', ''), Id: 'mock-photo' });
    }
    if (url.pathname === '/rest/v1/rpc/submit_report') {
      const body = request.postDataJSON();
      assert.equal(profiles.find(p => p.id === activeId)?.role, 'worker');
      assert.ok(body.p_photo.startsWith(`${workerId}/`)); registrations.push(body);
      return reply(null);
    }
    if (url.pathname === '/functions/v1/manage-worker') {
      assert.equal(profiles.find(p => p.id === activeId)?.role, 'admin');
      const { worker } = request.postDataJSON();
      const userId = worker.user_id || worker.id;
      accounts.push({ ...worker, user_id: userId });
      if (!profiles.some(p => p.id === userId)) profiles.push({ id: userId, role: worker.role });
      return reply({ ok: true });
    }
    if (url.pathname === '/rest/v1/profiles') {
      const visible = profiles.filter(p => p.id === activeId || profiles.find(p => p.id === activeId)?.role === 'admin');
      if (request.headers().accept?.includes('vnd.pgrst.object')) return reply(visible.find(p => p.id === activeId));
      return reply(visible);
    }
    if (url.pathname === '/rest/v1/workers') return reply(accounts.filter(a => a.user_id === activeId || profiles.find(p => p.id === activeId)?.role === 'admin'));
    if (url.pathname === '/rest/v1/fields') return reply([{ id: '20000000-0000-0000-0000-000000000001', name: 'Campo de prueba', active: true, tasks: [{ id: '30000000-0000-0000-0000-000000000001', name: 'Riego', active: true }], current_task: null, cycle: 1, closed: false }]);
    if (url.pathname === '/rest/v1/reports' && request.method() === 'HEAD') {
      assert.equal(url.searchParams.get('kind'), 'eq.work');
      assert.equal(url.searchParams.get('select'), 'id');
      assert.ok(request.headers().prefer.includes('count=exact'));
      return route.fulfill({ status: 200, headers: { ...headers, 'Content-Range': '*/37', 'Access-Control-Expose-Headers': 'Content-Range' } });
    }
    if (url.pathname === '/rest/v1/reports') return reply([]);
    throw new Error(`Petición inesperada: ${request.method()} ${url.pathname}`);
  });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4176');
  await page.locator('#login-form').waitFor();
  assert.equal(await page.locator('#login-form select').count(), 0);
  await page.locator('input[name=identity]').fill('12.345.678-5');
  await page.locator('input[name=password]').fill('incorrecta');
  await page.getByRole('button', { name: 'Ingresar', exact: false }).click();
  await page.getByText('RUT o contraseña incorrectos, o cuenta no habilitada.', { exact: true }).waitFor();
  await page.locator('#loading-status').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#login-form button[type=submit]').isEnabled(), true);
  await page.locator('input[name=password]').fill('Password123!');
  await page.getByRole('button', { name: 'Ingresar', exact: false }).click();
  await page.getByRole('heading', { name: 'Mi jornada', exact: true }).waitFor();
  assert.equal(await page.locator('input[name=rut]').inputValue(), '123456785');
  assert.equal(await page.getByRole('link', { name: 'Administradores', exact: false }).count(), 0);
  await page.locator('select[name=field]').selectOption({ label: 'Campo de prueba' });
  await page.locator('select[name=task]').selectOption({ label: 'Riego' });
  await page.locator('input[name=photo]').setInputFiles('public/icon-192.png');
  await page.getByRole('button', { name: 'Enviar registro', exact: false }).click();
  await page.locator('#loading-status').filter({ hasText: 'Enviando registro' }).waitFor();
  assert.equal(await page.locator('#entry-form button[type=submit]').isDisabled(), true);
  assert.equal(await page.locator('#entry-form button[type=submit] .loading-spinner').isVisible(), true);
  assert.equal(await page.locator('#entry-form').getAttribute('aria-busy'), 'true');
  await page.locator('#entry-form').evaluate(form => form.requestSubmit());
  releaseUpload();
  await page.getByRole('status').filter({ hasText: 'Registro recibido' }).waitFor();
  await page.locator('#loading-status').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#entry-form button[type=submit]').isEnabled(), true);
  assert.equal(uploads.length, 1); assert.equal(registrations.length, 1);
  await page.evaluate(() => { location.hash = 'admins'; });
  await page.getByRole('heading', { name: 'Mi jornada', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await page.locator('input[name=identity]').fill('6.000.000-K');
  await page.locator('input[name=password]').fill('Password123!');
  await page.getByRole('button', { name: 'Ingresar', exact: false }).click();
  await page.getByRole('link', { name: 'Administradores', exact: false }).waitFor();
  await page.getByRole('link', { name: 'Trabajadores', exact: true }).click();
  await page.locator('.people-layout[data-page="workers"] .people-panel').waitFor();
  assert.equal(await page.locator('.people-metrics strong').nth(2).textContent(), '37');
  await page.getByRole('link', { name: 'Administradores', exact: false }).click();
  await page.getByRole('button', { name: 'Añadir administrador', exact: false }).click();
  await page.locator('dialog input[name=rut]').fill('11.111.111-1');
  await page.locator('dialog input[name=name]').fill('Segundo administrador');
  await page.locator('dialog input[name=phone]').fill('+56933333333');
  await page.locator('dialog input[name=password]').fill('Password123!');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('cell', { name: 'Segundo administrador', exact: true }).waitFor();
  assert.equal(profiles.find(p => accounts.find(a => a.name === 'Segundo administrador')?.user_id === p.id)?.role, 'admin');
  // Una cuenta administrativa antigua puede asociar RUT sin cambiar su contraseña.
  accounts.splice(accounts.findIndex(a => a.user_id === adminId), 1);
  await page.reload();
  await page.getByRole('button', { name: 'Asociar RUT', exact: true }).click();
  assert.equal(await page.locator('dialog input[name=password]').evaluate(input => input.required), false);
  await page.locator('dialog input[name=rut]').fill('6.000.000-K');
  await page.locator('dialog input[name=name]').fill('Mi administrador asociado');
  await page.locator('dialog input[name=phone]').fill('+56911111111');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByText('Mi administrador asociado', { exact: true }).waitFor();
  assert.equal(accounts.find(a => a.rut === '6000000K').user_id, adminId);
  assert.equal(calls.at(-1).rut, '6000000K');
  assert.deepEqual(errors, []);
  console.log('OK: acceso único RUT/contraseña, error genérico, rol automático, trabajador sin navegación administrativa, creación de administrador y asociación de cuenta existente. Backend simulado; permisos SQL verificados por npm test.');
} finally { await browser?.close(); server.kill(); }
