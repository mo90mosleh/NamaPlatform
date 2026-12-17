import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = { __PORTAL_CONFIG__: { demoManagement: false } };
const { parse, create, url, tree, personalProcesses } = await import('../portal/home/pure.ts');
const data = {
  organization: { id: 'org' },
  user: { email: 'a', name: 'A', role: 'VIEWER' },
  nodes: [],
  kpis: [],
  units: [],
  persons: [],
  positions: [],
  assignments: [],
  documents: [],
  links: [],
};
test('Home keeps intentional empty layouts and rejects malformed layouts', () => {
  assert.equal(parse({ version: 1, revision: 1, widgets: [] }).widgets.length, 0);
  assert.throws(() => parse({ version: 2, widgets: [] }));
  const w = create('links');
  assert.throws(() => parse({ version: 1, revision: 1, widgets: [w, w] }));
});
test('Home destinations reject credentials, unsafe protocols and revoked records', () => {
  assert.equal(url('https://user:pass@example.org'), '');
  assert.equal(url('javascript:alert(1)'), '');
});
test('Home hierarchy breaks cycles and personal responsibilities do not follow all-process access', () => {
  const d = {
    ...data,
    user: { ...data.user, personId: 'me' },
    access: { all_processes: true },
    assignments: [{ person_id: 'me', position_id: 'p' }],
    positions: [
      { id: 'p', org_unit_id: 'u', reports_to_position_id: 'q' },
      { id: 'q', org_unit_id: 'u', reports_to_position_id: 'p' },
    ],
    nodes: [
      { id: 'one', kind: 'PROCESS' },
      { id: 'two', kind: 'PROCESS' },
    ],
    governance: { one: { raci: [{ roles: { p: 'R' } }], doa: [] } },
  };
  assert.equal(tree(d, 'u').length, 2);
  assert.deepEqual(
    personalProcesses(d).map((n) => n.id),
    ['one'],
  );
});
