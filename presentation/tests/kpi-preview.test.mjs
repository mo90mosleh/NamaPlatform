import test from 'node:test';
import assert from 'node:assert/strict';
import { assignments, definitions, eligibleKrs, scope, period } from '../portal/kpi-preview/model.ts';
import { jalaliToIso } from '../portal/persian-dates.ts';
test('Jalali periods begin on the Jalali boundary and Saturday', () => {
  const day = jalaliToIso(1405, 5, 20);
  for (const [f, m] of [
    ['ماهانه', 5],
    ['فصلی', 4],
    ['سالانه', 1],
  ])
    assert.equal(period(day, f), jalaliToIso(1405, m, 1));
  assert.equal(new Date(period(day, 'هفتگی')).getUTCDay(), 6);
});
test('subject-level preview permissions distinguish viewing and entry', () => {
  const a = assignments(definitions),
    staff = a.find((v) => v.employee === 'one'),
    ceo = a.find((v) => v.employee === 'director'),
    dept = a.find((v) => !v.employee && v.dept === 'ops');
  assert.equal(scope('one', staff).own, true);
  assert.equal(scope('one', staff).enter, false);
  assert.equal(scope('lead', staff).direct, true);
  assert.equal(scope('manager', staff).below, true);
  assert.equal(scope('lead', dept).enter, false);
  assert.equal(scope('manager', dept).enter, true);
  assert.equal(scope('director', ceo).enter, true);
  assert.equal(scope('admin', ceo).enter, true);
  assert.equal(eligibleKrs(false, 'admin', 'k0').length, 0);
  assert.equal(eligibleKrs(true, 'one', 'k0').length, 0);
  assert.equal(eligibleKrs(true, 'admin', 'k0').length, 2);
  assert.equal(eligibleKrs(true, 'admin', 'k1').length, 0);
});

test('Excel template keeps 40 KPIs and 60 employee assignments distinct without resampling', async () => {
  const { templateRows } = await import('../portal/kpi-preview/model.ts');
  const defs = Array.from({ length: 40 }, (_, i) => ({ ...definitions[0], id: String(i) }));
  const subjects = defs.flatMap(({ id }) =>
    Array.from({ length: 60 }, (_, j) => ({
      kpi: id,
      key: id + '/' + j,
      employee: String(j),
      label: 'نمونه ' + j + ' · سمت',
    })),
  );
  const day = period('2026-12-14', 'ماهانه');
  const rows = templateRows(defs, subjects, day, day);
  assert.equal(rows.length, 2400);
  assert.equal(new Set(rows.map((r) => r[0])).size, 2400);
  assert.throws(() => templateRows(defs, subjects, '2026-01-01', day), /۵۰۰۰/);
});
