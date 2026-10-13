import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync, unzipSync } from 'fflate';

const files = {};
async function collect(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const archivePath = `${prefix}${entry.name}`;
    if (entry.isDirectory()) await collect(join(directory, entry.name), `${archivePath}/`);
    else if (entry.isFile()) files[archivePath] = new Uint8Array(await readFile(join(directory, entry.name)));
  }
}
await collect('dist');
const archive = zipSync(files, { level: 6 });
const verified = unzipSync(archive);
for (const required of ['index.html', '_redirects', 'manifest.webmanifest', 'sw.js']) {
  if (!verified[required]) throw new Error(`Falta ${required} en la raíz del paquete.`);
}
await writeFile('AgroCamp-Cloudflare.zip', archive);
console.log(`AgroCamp-Cloudflare.zip listo: ${Object.keys(verified).length} archivos, ${(archive.length / 1024).toFixed(1)} KB. Solo incluye la aplicación compilada; index.html está en la raíz.`);
