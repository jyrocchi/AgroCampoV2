import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4178', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  for (let n = 0; n < 50; n++) { try { if ((await fetch('http://127.0.0.1:4178')).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 100)); }
  const width = 2200, height = 1650;
  const pixels = Buffer.alloc(width * height * 3);
  let seed = 123456789;
  for (let n = 0; n < pixels.length; n++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; pixels[n] = seed & 255; }
  const original = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    window.imageDecodeCount = 0;
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = (...args) => { window.imageDecodeCount++; return decode(...args); };
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4178/?demo=1');
  await page.locator('#open-menu').click();
  await page.getByRole('button', { name: 'Vista trabajador', exact: true }).click();
  const fileInput = page.locator('input[name=photo]');
  assert.equal(await fileInput.getAttribute('capture'), null);
  assert.equal(await fileInput.getAttribute('accept'), 'image/*');
  await page.locator('input[name=rut]').fill('12.345.678-5');
  await page.locator('select[name=field]').selectOption({ label: 'Campo 1' });
  await page.locator('select[name=task]').selectOption({ label: 'Preparación del terreno' });
  await fileInput.setInputFiles({ name: 'foto-grande.png', mimeType: 'image/png', buffer: original });
  await page.locator('#photo-status').filter({ hasText: 'Foto optimizada:' }).waitFor();
  const result = await page.evaluate(async () => {
    const image = document.querySelector('#photo-preview'); await image.decode();
    const blob = await (await fetch(image.src)).blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { width: image.naturalWidth, height: image.naturalHeight, bytes: blob.size, type: blob.type, signature: [...bytes.slice(0, 2)], decodes: window.imageDecodeCount, preview: image.src };
  });
  assert.ok(Math.max(result.width, result.height) <= 1280);
  assert.ok(Math.abs(result.width / result.height - width / height) < 0.005);
  assert.ok(result.bytes <= 300 * 1024);
  assert.ok(result.bytes < original.length / 5);
  assert.equal(result.type, 'image/jpeg');
  assert.deepEqual(result.signature, [255, 216]);
  assert.equal(result.decodes, 1);
  await page.getByRole('button', { name: 'Enviar registro', exact: false }).click();
  await page.getByRole('status').filter({ hasText: 'Registro recibido' }).waitFor();
  assert.equal(await page.evaluate(() => window.imageDecodeCount), 1);
  const stored = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('keyval-store');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('keyval', 'readonly').objectStore('keyval').get('agrocamp-demo');
      read.onsuccess = () => { resolve(read.result.reports[0].photo); db.close(); };
      read.onerror = () => { reject(read.error); db.close(); };
    };
  }));
  assert.equal(stored, result.preview);
  // Imagen pequeña/transparente: conserva dimensiones y genera un fondo blanco.
  const transparent = await sharp({ create: { width: 320, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  await fileInput.setInputFiles({ name: 'transparente.png', mimeType: 'image/png', buffer: transparent });
  await page.locator('#photo-status').filter({ hasText: 'Foto optimizada:' }).waitFor();
  const small = await page.evaluate(async () => {
    const image = document.querySelector('#photo-preview'); await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 200;
    const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
    return { width: image.naturalWidth, height: image.naturalHeight, pixel: [...ctx.getImageData(0, 0, 1, 1).data] };
  });
  assert.equal(small.width, 320); assert.equal(small.height, 200);
  assert.ok(small.pixel.slice(0, 3).every(channel => channel >= 250));
  await fileInput.setInputFiles({ name: 'imagen-rota.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await page.locator('#photo-status').filter({ hasText: 'No se pudo abrir la foto' }).waitFor();
  assert.equal(await page.locator('#photo-preview').isVisible(), false);
  assert.equal(await fileInput.evaluate(input => input.files.length), 0);
  assert.deepEqual(errors, []);
  console.log(`OK: selector nativo sin capture, PNG ${(original.length / 1024 / 1024).toFixed(1)} MB → JPEG ${(result.bytes / 1024).toFixed(0)} KB (${result.width}×${result.height}), una decodificación, original no guardado, transparencia e imagen inválida.`);
} finally { await browser?.close(); server.kill(); }
