import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4180', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  for (let n = 0; n < 50; n++) {
    try { if ((await fetch('http://127.0.0.1:4180')).ok) break; } catch { /* wait for preview */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1672, height: 1000 }, serviceWorkers: 'block' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4180/?demo=1');
  await page.getByRole('heading', { name: 'Tu campo, al día' }).waitFor();
  // Only this isolated browser context receives example data; existing local data is untouched.
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('keyval-store'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const data = await new Promise((resolve, reject) => { const request = db.transaction('keyval').objectStore('keyval').get('agrocamp-demo'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    data.workers[0].name = 'Pedro Pedrazo';
    data.workers[0].created_at = new Date().toISOString();
    data.fields.forEach((field, i) => { field.current_task = field.tasks[i ? 3 : 0].id; });
    data.reports = Array.from({ length: 28 }, (_, i) => {
      const field = data.fields[i % 2];
      return { id: crypto.randomUUID(), kind: 'work', worker_id: data.workers[0].id, worker_name: data.workers[0].name, rut: data.workers[0].rut, field_id: field.id, field_name: field.name, task_name: field.tasks[i % 4].name, cycle: 1, work_day: today, notes: ['Preparación del sector norte.', 'Cosecha en buenas condiciones.', 'Riego del sector sur.', 'Siembra completada.'][i % 4], created_at: new Date(Date.now() - i * 60000).toISOString() };
    });
    data.reports.splice(1, 0, { ...data.reports[0], id: crypto.randomUUID(), kind: 'cycle_closed', worker_id: null, worker_name: 'Administrador', rut: '', task_name: 'Fin de ciclo', notes: 'Ciclo completado. Campo listo para iniciar un nuevo ciclo.' });
    await new Promise((resolve, reject) => { const transaction = db.transaction('keyval', 'readwrite'); transaction.objectStore('keyval').put(data, 'agrocamp-demo'); transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error); });
    db.close();
  });
  await page.reload();
  await page.locator('.field-card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [theme, title] of [['dark', 'oscuro'], ['light', 'claro']]) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('[data-action="theme"]').click();
    await page.getByRole('link', { name: 'Resumen', exact: true }).click();
    await page.locator('.field-card').first().waitFor();
    assert.equal(await page.locator('.visual-metrics article').count(), 4);
    await page.screenshot({ path: `AgroCamp-mint-resumen-${title}.png`, fullPage: true });
    await page.getByRole('link', { name: 'Reportes', exact: true }).click();
    await page.locator('#report-results[aria-busy="false"]').waitFor();
    assert.equal(await page.locator('.report-metrics strong').first().textContent(), '29');
    assert.ok(await page.locator('.report-metrics').getByText('En esta página', { exact: true }).count() > 0);
    await page.screenshot({ path: `AgroCamp-mint-reportes-${title}.png`, fullPage: true });
    for (const [view, label] of [['workers', 'Trabajadores'], ['admins', 'Administradores']]) {
      await page.getByRole('link', { name: label, exact: true }).click();
      await page.locator(`.people-layout[data-page="${view}"] .people-panel`).waitFor();
      assert.equal(await page.locator('.people-metrics article').count(), view === 'admins' ? 1 : 3);
      if (view === 'workers') {
        assert.equal(await page.locator('.people-metrics strong').nth(1).textContent(), '1');
        assert.equal(await page.locator('.people-metrics strong').nth(2).textContent(), '28');
      } else assert.equal(await page.locator('.people-empty').isVisible(), true);
      await page.screenshot({ path: `AgroCamp-mint-${view}-${title}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const view of ['dashboard', 'reports', 'workers', 'admins']) {
      await page.goto(`http://127.0.0.1:4180/?demo=1#${view}`);
      if (view === 'reports') await page.locator('#report-results[aria-busy="false"]').waitFor();
      else if (view === 'dashboard') await page.locator('.field-card').first().waitFor();
      else await page.locator('.people-panel').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${view}: sin desbordamiento horizontal de la página`);
      if (view === 'admins') assert.ok(await page.evaluate(() => document.querySelector('.people-empty').getBoundingClientRect().width <= document.querySelector('.people-table').clientWidth + 1), 'Estado vacío sin contenido recortado en móvil');
      await page.locator('#open-menu').click();
      await page.locator('#close-menu').click();
      if (['workers', 'admins'].includes(view)) await page.screenshot({ path: `AgroCamp-movil-${view}-${title}.png`, fullPage: true });
      if (view === 'reports') await page.screenshot({ path: `AgroCamp-movil-reportes-${title}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 1672, height: 1000 });
  }
  // Exercise the illustrated empty state's action and normal edit/archive flow.
  await page.getByRole('button', { name: 'Añadir administrador', exact: false }).last().click();
  await page.locator('dialog input[name=rut]').fill('6.000.000-K');
  await page.locator('dialog input[name=name]').fill('Administradora de ejemplo');
  await page.locator('dialog input[name=phone]').fill('+56911111111');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('cell', { name: 'Administradora de ejemplo', exact: true }).waitFor();
  assert.equal(await page.locator('.people-empty').count(), 0);
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.locator('dialog input[name=name]').fill('Administradora editada');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('cell', { name: 'Administradora editada', exact: true }).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await page.locator('.people-empty').waitFor();
  assert.deepEqual(errors, []);
  console.log('OK: cuatro vistas claro/oscuro, métricas, móvil sin desbordamiento, menú, capturas y alta/edición/baja de administrador desde estado vacío. Datos aislados.');
} finally { await browser?.close(); server.kill(); }
