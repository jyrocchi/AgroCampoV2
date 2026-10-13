import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validRut, normalizeRut, periodRange, transition } from '../src/domain.js';
test('RUT chileno: formato, dígito numérico y K', () => {
  assert.equal(normalizeRut('12.345.678-5'), '123456785');
  assert.equal(validRut('12.345.678-5'), true);
  assert.equal(validRut('12.345.678-4'), false);
  assert.equal(validRut('abc'), false);
  assert.equal(validRut('6.000.000-K'), true);
});
test('el riego conserva el estado durante varios días y avanza solo a la siguiente etapa', () => {
  const field = { tasks: ['a','b','c'].map(id => ({ id, active: true })), current_task: null, closed: false };
  const first = transition(field, 'a', '2026-10-10');
  const second = transition(first, 'a', '2026-10-12');
  assert.equal(second.current_task, 'a'); assert.equal(second.stage_started, '2026-10-10');
  const next = transition(second, 'b', '2026-10-13');
  assert.equal(next.current_task, 'b'); assert.equal(next.stage_started, '2026-10-13');
  assert.throws(() => transition(first, 'c', '2026-10-14'));
  assert.throws(() => transition(next, 'a', '2026-10-14'));
  assert.throws(() => transition(next, 'c', '2026-10-11'));
  assert.throws(() => transition({ ...next, closed: true }, 'b', '2026-10-15'));
});
test('filtros: semanas cruzan meses y años, mes bisiesto', () => {
  assert.deepEqual(periodRange('week', '2027-01-01'), ['2026-12-28','2027-01-03']);
  assert.deepEqual(periodRange('month', '2028-02-10'), ['2028-02-01','2028-02-29']);
  assert.deepEqual(periodRange('year', '2026-10-12'), ['2026-01-01','2026-12-31']);
});
