export const uid = () => crypto.randomUUID();
export const defaultTasks = () => ['Preparación del terreno', 'Siembra', 'Riego', 'Cosecha'].map(name => ({ id: uid(), name, active: true }));
export function normalizeRut(value) { return value.replace(/[.\s-]/g, '').toUpperCase(); }
export function validRut(value) {
  const rut = normalizeRut(value);
  if (!/^\d{7,8}[\dK]$/.test(rut)) return false;
  let sum = 0, factor = 2;
  for (const digit of rut.slice(0, -1).split('').reverse()) { sum += Number(digit) * factor; factor = factor === 7 ? 2 : factor + 1; }
  const check = 11 - sum % 11;
  return rut.at(-1) === (check === 11 ? '0' : check === 10 ? 'K' : String(check));
}
export const localDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
export function periodRange(period, day) {
  const date = new Date(`${day}T12:00:00Z`); let start = new Date(date), end = new Date(date);
  if (period === 'week') { start.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7); end = new Date(start); end.setUTCDate(start.getUTCDate() + 6); }
  if (period === 'month') { start.setUTCDate(1); end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 12)); }
  if (period === 'year') { start = new Date(Date.UTC(date.getUTCFullYear(), 0, 1, 12)); end = new Date(Date.UTC(date.getUTCFullYear(), 11, 31, 12)); }
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}
export function transition(field, taskId, day) {
  const tasks = field.tasks.filter(t => t.active);
  const next = tasks.findIndex(t => t.id === taskId);
  if (next < 0) throw new Error('La etapa ya no está disponible.');
  if (field.closed) throw new Error('El ciclo está cerrado. El administrador debe iniciar uno nuevo.');
  const current = tasks.findIndex(t => t.id === field.current_task);
  if (field.current_task && next !== current && next !== current + 1) throw new Error('Solo puedes continuar la etapa actual o iniciar la siguiente.');
  if (!field.current_task && next !== 0) throw new Error('Comienza por la primera etapa.');
  if (field.stage_started && day < field.stage_started && taskId !== field.current_task) throw new Error('Un registro anterior no puede cambiar la etapa actual.');
  return { ...field, current_task: taskId, stage_started: taskId === field.current_task ? field.stage_started : day };
}
