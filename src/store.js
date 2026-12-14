import { createClient } from '@supabase/supabase-js';
import { get, set } from 'idb-keyval';
import { uid, defaultTasks, transition, localDay } from './domain.js';
import { optimizePhoto, MAX_PHOTO_BYTES } from './images.js';
import { REPORT_PAGE_SIZE, PRINT_BATCH_SIZE, reportMatches, sortReports, reportScope, isAfterCursor } from './report-query.js';
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;
const demoRequested = new URLSearchParams(location.search).get('demo') === '1';
export const cloud = Boolean(import.meta.env.VITE_SUPABASE_URL && publicKey && !demoRequested);
export const supabase = cloud ? createClient(import.meta.env.VITE_SUPABASE_URL, publicKey) : null;
let demo;
let peopleCache = null, peopleVersion = 0;
const photoCache = new Map();
async function userScope() { const { data } = await supabase.auth.getSession(); return data.session?.user.id || ''; }
function seed() { return { fields: [1, 2].map(n => ({ id: uid(), name: `Campo ${n}`, hectares: 0, active: true, tasks: defaultTasks(), current_task: null, cycle: 1, closed: false })), workers: [{ id: uid(), rut: '123456785', name: 'Trabajador de ejemplo', phone: '+56 9 1234 5678', active: true }], reports: [] }; }
function addCycleClosure(field, cycle, recovered = false) {
  if (demo.reports.some(r => r.kind === 'cycle_closed' && r.field_id === field.id && r.cycle === cycle)) return;
  const previousReport = demo.reports.find(r => r.field_id === field.id && r.cycle === cycle);
  demo.reports.unshift({
    id: uid(), kind: 'cycle_closed', recovered, field_id: field.id,
    field_name: recovered ? previousReport?.field_name || field.name : field.name, cycle,
    worker_id: null, worker_name: 'Administrador', rut: '', task_id: null,
    task_name: 'Fin de ciclo', work_day: recovered ? null : localDay(),
    created_at: new Date().toISOString(),
    notes: recovered ? 'Ciclo completado. Cierre recuperado del estado guardado; fecha original no disponible.' : 'Ciclo completado. Campo listo para iniciar un nuevo ciclo.',
  });
}
export async function load({ fresh = false } = {}) {
  if (!cloud) {
    demo = await get('agrocamp-demo') || seed();
    for (const field of demo.fields) {
      const lastClosedCycle = field.closed ? field.cycle : field.cycle - 1;
      for (let cycle = 1; cycle <= lastClosedCycle; cycle++) addCycleClosure(field, cycle, true);
    }
    demo.reports.sort((a, b) => b.created_at.localeCompare(a.created_at));
    await set('agrocamp-demo', demo); return { ...demo, reports: [], profiles: demo.profiles || [] };
  }
  const scope = await userScope(), version = peopleVersion;
  const cached = !fresh && peopleCache?.scope === scope && peopleCache.expires > Date.now();
  const [fields, people] = await Promise.all([
    supabase.from('fields').select('*').order('created_at'),
    cached ? Promise.resolve(peopleCache) : Promise.all([supabase.from('workers').select('*').order('created_at'), supabase.from('profiles').select('*')]).then(([workers, profiles]) => {
      if (workers.error) throw workers.error; if (profiles.error) throw profiles.error;
      return { workers: workers.data.map(w => ({ ...w, role: profiles.data.find(p => p.id === w.user_id)?.role || 'worker' })), profiles: profiles.data };
    }),
  ]);
  if (fields.error) throw fields.error;
  if (await userScope() !== scope) throw new Error('La sesión cambió. Vuelve a ingresar.');
  if (!cached && version === peopleVersion) peopleCache = { ...people, scope, expires: Date.now() + 5 * 60 * 1000 };
  return { fields: fields.data, workers: people.workers, profiles: people.profiles, reports: [] };
}
// HEAD returns only the count: people overview never downloads the report history.
export async function getWorkReportCount() {
  if (!cloud) return demo.reports.filter(r => r.kind !== 'cycle_closed').length;
  const { count, error } = await supabase.from('reports').select('id', { count: 'exact', head: true }).eq('kind', 'work');
  if (error) throw error;
  return count;
}
export async function getDashboardSummary() {
  if (cloud) { const { data, error } = await supabase.rpc('dashboard_summary'); if (error) throw error; return data; }
  const reports = [...demo.reports].sort(sortReports);
  return { fields: demo.fields, workers: demo.workers.filter(w => w.active && w.role !== 'admin').length, today_count: reports.filter(r => r.work_day === localDay()).length, recent: reports.slice(0, 5), last_by_field: demo.fields.filter(f => f.active).map(f => reports.find(r => r.field_id === f.id && r.cycle === f.cycle)).filter(Boolean) };
}
export async function getReportPage(criteria, { page = 0, size = REPORT_PAGE_SIZE, cursor = null, count = true, signal } = {}) {
  page = Math.max(0, Math.floor(page)); size = Math.max(1, Math.min(500, Math.floor(size)));
  if (!cloud) {
    const all = demo.reports.filter(r => reportMatches(r, criteria) && isAfterCursor(r, cursor)).sort(sortReports);
    const rows = all.slice(page * size, (page + 1) * size);
    return { rows, total: count ? all.length : null, hasNext: all.length > (page + 1) * size };
  }
  let query = supabase.from('reports').select('*', count ? { count: 'exact' } : {}).or(reportScope(criteria, cursor)).order('created_at', { ascending: false }).order('id', { ascending: false });
  if (criteria.field) query = query.eq('field_id', criteria.field);
  if (criteria.worker) query = query.eq('worker_id', criteria.worker);
  query = query.range(page * size, (page + 1) * size - 1);
  if (signal) query = query.abortSignal(signal);
  const { data, error, count: total } = await query;
  if (error) throw error;
  return { rows: data, total, hasNext: total == null ? data.length === size : (page + 1) * size < total };
}
export async function getAllReports(criteria, { signal, onProgress } = {}) {
  const rows = [], seen = new Set(); let cursor = null;
  for (;;) {
    const batch = await getReportPage(criteria, { size: PRINT_BATCH_SIZE, cursor, count: false, signal });
    for (const row of batch.rows) {
      if (seen.has(row.id)) throw new Error('El reporte cambió durante la carga. Intenta imprimir nuevamente.');
      seen.add(row.id); rows.push(row);
    }
    onProgress?.(rows.length);
    if (batch.rows.length < PRINT_BATCH_SIZE) return rows;
    const last = batch.rows.at(-1); cursor = { id: last.id, created_at: last.created_at };
  }
}
export async function getPhotoUrl(report, { force = false } = {}) {
  if (!cloud) return report.photo;
  if (!report.photo_path) throw new Error('Este registro no tiene foto.');
  const scope = await userScope(); if (!scope) throw new Error('Vuelve a ingresar para ver la foto.');
  const key = `${scope}:${report.photo_path}`, entry = photoCache.get(key);
  if (!force && entry?.expires > Date.now()) return entry.promise;
  const promise = supabase.storage.from('photos').createSignedUrl(report.photo_path, 3600).then(({ data, error }) => {
    if (error) throw error; if (!data?.signedUrl) throw new Error('No se pudo acceder a la foto.'); return data.signedUrl;
  });
  photoCache.delete(key); photoCache.set(key, { promise, expires: Date.now() + 3500 * 1000 });
  while (photoCache.size > 100) photoCache.delete(photoCache.keys().next().value);
  try { return await promise; } catch (error) { if (photoCache.get(key)?.promise === promise) photoCache.delete(key); throw error; }
}
export async function save(table, item) {
  if (cloud) { const { error } = await supabase.from(table).upsert(item); if (error) throw error; }
  else {
    const index = demo[table].findIndex(x => x.id === item.id);
    const previous = demo[table][index];
    if (table === 'fields' && previous && !previous.closed && item.closed && previous.cycle === item.cycle) addCycleClosure(item, item.cycle);
    if (index < 0) demo[table].push(item); else demo[table][index] = item;
    await set('agrocamp-demo', demo);
  }
}
export async function saveWorker(item, password) {
  if (!cloud) return save('workers', item);
  await invoke('manage-worker', { worker: item, password });
  peopleVersion++; peopleCache = null;
}
async function invoke(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
export async function signInWithRut(rut, password) {
  const tokens = await invoke('login-with-rut', { rut, password });
  const { error } = await supabase.auth.setSession(tokens);
  if (error) throw error;
}
export async function sendReport(report) {
  if (!cloud) {
    if (demo.reports.some(r => r.id === report.id)) return;
    const field = demo.fields.find(f => f.id === report.field_id && f.active);
    const worker = demo.workers.find(w => w.rut === report.rut && w.active && w.role !== 'admin');
    if (!field || !worker) throw new Error('Campo o trabajador no disponible.');
    if (report.cycle !== field.cycle) throw new Error('El registro pertenece a un ciclo anterior. Revisa el pendiente.');
    const updated = transition(field, report.task_id, report.work_day);
    demo.fields[demo.fields.indexOf(field)] = updated;
    demo.reports.unshift({ ...report, worker_id: worker.id, worker_name: worker.name, field_name: field.name, task_name: field.tasks.find(t => t.id === report.task_id).name, cycle: field.cycle, created_at: new Date().toISOString() });
    await set('agrocamp-demo', demo); return;
  }
  const { data: existing, error: lookupError } = await supabase.from('reports').select('id').eq('id', report.id).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) return;
  let path = `${report.user_id}/${report.id}.jpg`;
  let blob = await (await fetch(report.photo)).blob();
  // Compatibilidad con pendientes guardados por versiones anteriores.
  if (blob.size > MAX_PHOTO_BYTES || blob.type !== 'image/jpeg') {
    const optimized = await optimizePhoto(blob);
    blob = optimized.blob; report.photo = optimized.dataUrl;
  }
  const { error: uploadError } = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (uploadError) throw uploadError;
  const { error } = await supabase.rpc('submit_report', { p_id: report.id, p_field: report.field_id, p_task: report.task_id, p_cycle: report.cycle, p_day: report.work_day, p_notes: report.notes, p_photo: path });
  if (error) throw error;
}
export const queue = async () => await get('agrocamp-queue') || [];
export async function enqueue(report) { const pending = await queue(); pending.push(report); await set('agrocamp-queue', pending); }
export async function syncQueue(userId, onProgress) {
  const pending = await queue(); let sent = 0;
  for (const report of [...pending]) {
    if (cloud && report.user_id !== userId) continue;
    try { await sendReport(report); pending.splice(pending.findIndex(r => r.id === report.id), 1); sent++; }
    catch (error) { report.error = error.message; }
    await set('agrocamp-queue', pending);
    onProgress?.();
  }
  return sent;
}
