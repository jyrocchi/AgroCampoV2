import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportMatches, reportScope, sortReports, isAfterCursor } from '../src/report-query.js';
test('filtros conservan cierres sin fecha, excluyen trabajadores ajenos y fechas fuera del período', () => {
  const criteria = { start: '2026-10-01', end: '2026-10-31', field: 'a', worker: '' };
  assert.equal(reportMatches({ work_day: '2026-10-13', field_id: 'a', kind: 'work' }, criteria), true);
  assert.equal(reportMatches({ work_day: '2026-09-30', field_id: 'a', kind: 'work' }, criteria), false);
  assert.equal(reportMatches({ work_day: null, field_id: 'a', kind: 'cycle_closed' }, criteria), true);
  assert.equal(reportMatches({ work_day: null, field_id: 'a', kind: 'cycle_closed', worker_id: null }, { ...criteria, worker: 'w' }), false);
  assert.equal(reportMatches({ work_day: '2026-10-13', field_id: 'b' }, criteria), false);
});
test('orden y cursor de impresión no duplican registros con la misma fecha de recepción', () => {
  const created_at = '2026-10-13T08:00:00Z';
  const first = { id: '10000000-0000-0000-0000-000000000002', created_at };
  const second = { id: '10000000-0000-0000-0000-000000000001', created_at };
  assert.deepEqual([second, first].sort(sortReports), [first, second]);
  assert.equal(isAfterCursor(second, first), true);
  assert.equal(isAfterCursor(first, first), false);
  assert.equal(isAfterCursor({ ...second, created_at: '2026-10-13T09:00:00Z' }, first), false);
  const scope = reportScope({ start: '2026-10-01', end: '2026-10-31' }, first);
  assert.ok(scope.includes(`id.lt.${first.id}`));
  assert.ok(scope.includes('kind.eq.cycle_closed,work_day.is.null,or('));
  assert.throws(() => reportScope({ start: '2026-10-01),id.not.is.null', end: '2026-10-31' }));
});
