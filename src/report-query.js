export const REPORT_PAGE_SIZE = 25;
export const PRINT_BATCH_SIZE = 250;

export function sortReports(a, b) {
  return Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}
export function reportMatches(report, criteria) {
  return ((report.work_day >= criteria.start && report.work_day <= criteria.end) || (report.kind === 'cycle_closed' && report.work_day == null))
    && (!criteria.field || report.field_id === criteria.field)
    && (!criteria.worker || report.worker_id === criteria.worker);
}
export function isAfterCursor(report, cursor) {
  return !cursor || Date.parse(report.created_at) < Date.parse(cursor.created_at)
    || (Date.parse(report.created_at) === Date.parse(cursor.created_at) && report.id < cursor.id);
}
export function reportScope(criteria, cursor) {
  if (![criteria.start, criteria.end].every(day => /^\d{4}-\d{2}-\d{2}$/.test(day))) throw new Error('Selecciona un período válido.');
  let continuation = '';
  if (cursor) {
    if (!/^[\da-f-]{36}$/i.test(cursor.id) || !Number.isFinite(Date.parse(cursor.created_at)) || /[(),"]/.test(cursor.created_at)) throw new Error('No se pudo continuar el reporte.');
    continuation = `,or(created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id}))`;
  }
  return `and(work_day.gte.${criteria.start},work_day.lte.${criteria.end}${continuation}),and(kind.eq.cycle_closed,work_day.is.null${continuation})`;
}
