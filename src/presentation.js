// Small, shared inline icons: no icon font, runtime package or network requests.
const paths = {
  sprout: '<path d="M12 21v-9M12 15C4 15 3 10 3 5c6 0 9 2 9 7M12 12c0-7 4-9 9-9 0 6-2 9-9 9"/>',
  home: '<path d="m3 10 9-7 9 7M5 9v12h14V9M10 21v-7h4v7"/>',
  people: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 4v3"/>',
  shield: '<path d="m12 3 8 4v5c0 5-8 9-8 9s-8-4-8-9V7zM8 12l3 3 5-6"/>',
  report: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h6"/>',
  process: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4M16 3v4M4 11h16"/>',
  photo: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M5 7a8 8 0 0 1 14-1l1 6M4 12l1 6a8 8 0 0 0 14-1"/>',
  print: '<path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z"/>',
  addPerson: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 10-4M18 13v8M14 17h8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  edit: '<path d="m15 4 5 5M4 15 16 3l5 5L9 20l-6 1z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
};
export function visualIcon(name) {
  return `<svg class="visual-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.sprout}</svg>`;
}
export function metricCards(items, extraClass = '') {
  return `<div class="metrics visual-metrics ${extraClass}">${items.map(([icon, label, value, detail, warm = false]) => `<article class="${warm ? 'metric-warm' : ''}"><div class="metric-icon">${visualIcon(icon)}</div><div class="metric-copy"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div><i class="metric-bars" aria-hidden="true"><b></b><b></b><b></b></i></article>`).join('')}</div>`;
}
export function reportMetrics(result, total) {
  const partial = result.hasNext || result.total == null || result.rows.length < result.total;
  const scope = partial ? 'En esta página' : 'Con actividad en el período';
  return metricCards([
    ['report', 'Total registros', total, 'Registros de actividad en el período'],
    ['sprout', 'Campos con actividad', new Set(result.rows.map(r => r.field_id)).size, scope],
    ['people', 'Trabajadores activos', new Set(result.rows.filter(r => r.kind !== 'cycle_closed' && (r.worker_id || r.rut)).map(r => r.worker_id || r.rut)).size, scope, true],
    ['check', 'Ciclos completados', result.rows.filter(r => r.kind === 'cycle_closed').length, partial ? 'En esta página' : 'Finalizados en el período'],
  ], 'report-metrics');
}
