import test from 'node:test';
import assert from 'node:assert/strict';
import { positionLayout, positionRanks } from '../portal/position-layout.ts';
import { rankError } from '../portal/chart-levels.ts';
import { visibleChartItems } from '../portal/chart-layout.ts';
import { plan, review, freq, clean } from '../portal/kpi-workbook.ts';
import { jalaliInputToIso as iso } from '../portal/persian-dates.ts';

const seat = (id, parentId, unitId, rank) => ({
  id,
  parentId,
  unitId,
  rank,
  kind: 'position',
  label: id,
  people: id.length % 2 ? [{}, {}] : [{}],
});
const seats = [
  seat('root', null, 'hq', 0),
  seat('a', 'root', 'a', 1),
  seat('b', 'root', 'b', 2),
  seat('c', 'a', 'a', 1),
  seat('d', 'a', 'b', 3),
  seat('e', 'c', 'a'),
  seat('f', 'e', 'a', 3),
  seat('g', null, 'g', 0),
  seat('h', 'g', 'a', 3),
];
const collide = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
for (const direction of ['vertical', 'horizontal'])
  test('rank, unit bounds and connector clearance ' + direction, () => {
    for (const closed of [[], ['a'], ['b'], ['a', 'b']]) {
      const { cards, clusters, routes } = positionLayout(seats, true, direction, new Set(closed));
      const coord = direction === 'vertical' ? 'y' : 'x';
      const rank = new Map();
      for (const n of cards) {
        if (rank.has(n.row)) assert.equal(rank.get(n.row), n[coord]);
        rank.set(n.row, n[coord]);
        for (const other of cards) if (other !== n) assert.ok(!collide(n, other));
      }
      assert.ok(cards.find((n) => n.id === 'b'));
      for (const group of clusters)
        for (const other of clusters) if (group !== other) assert.ok(!collide(group, other));
      for (const [id, path] of routes) {
        const parent = cards.find((n) => n.id === id).parentId;
        assert.ok(cards.some((n) => n.id === parent));
        for (let i = 1; i < path.length; i++) {
          const [x, y] = path[i - 1],
            [u, v] = path[i];
          assert.ok(x === u || y === v);
          const segment = {
            x: Math.min(x, u),
            y: Math.min(y, v),
            width: Math.abs(u - x),
            height: Math.abs(v - y),
          };
          for (const n of cards)
            if (n.id !== id && n.id !== parent) assert.ok(!collide(segment, n), id + ' crosses ' + n.id);
          for (const g of clusters) assert.ok(!collide(segment, g.header), id + ' crosses header ' + g.id);
        }
      }
    }
  });
test('unranked reporting depth, wide and deep branches, partial hierarchy and cycles', () => {
  const deep = Array.from({ length: 300 }, (_, i) => seat(String(i), i ? String(i - 1) : null, 'x'));
  assert.equal(positionRanks(deep).get('299'), 299);
  assert.equal(visibleChartItems(deep, new Set(['5']), null).length, 6);
  const wide = deep.map((n) => ({ ...n, parentId: n.id === '0' ? null : '0' }));
  assert.equal(positionLayout(wide, false, 'vertical', new Set()).routes.size, 299);
  const settings = {
    levels: [
      { id: 'one', title: 'A' },
      { id: 'two', title: 'B' },
    ],
    bindings: { a: 'two', b: 'one' },
  };
  const nodes = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B', reports_to_position_id: 'a' },
  ];
  assert.match(rankError(nodes, settings), /بالاتر/);
  settings.bindings.a = 'one';
  assert.equal(rankError(nodes, settings), '');
  nodes[0].reports_to_position_id = 'b';
  assert.match(rankError(nodes, settings), /حلقه/);
});
test('mixed Jalali period plan, leap day, duplicate/empty/unauthorized and corrections', () => {
  const choices = freq.map((f, i) => ({ id: 's' + i, name: 'مشترک', unit: 'واحد', person: '', f }));
  const { groups, rows } = plan(choices, iso('۱۴۰۵/۰۱/۰۱'), iso('۱۴۰۵/۰۲/۱۰'));
  assert.deepEqual(
    groups.map((g) => g.days.length),
    [41, 6, 2, 1, 1],
  );
  assert.equal(new Date(iso(groups[1].days[0])).getUTCDay(), 6);
  assert.equal(iso('۱۴۰۳/۱۲/۳۰'), '2025-03-20');
  assert.equal(iso('۱۴۰۴/۱۲/۳۰'), null);
  assert.equal(clean('كی پي آي ۲'), clean('کی‌پی آی2'));
  const lines = rows.slice(0, 5).map((r, i) => [...r.slice(0, 5), ['۱۲٫۵', 0, 'xx', '', 1][i]]);
  lines.push(lines[0], ['unknown', ...lines[0].slice(1)], [], [...lines[0].slice(0, 4), '۱۴۰۴/۱۲/۳۰', 8]);
  const actuals = [{ key: 's0', period: iso(lines[0][4]), value: 2, expected: 3 }];
  const out = review(lines, rows, actuals);
  assert.deepEqual(
    out.slice(0, 2).map((r) => r.value),
    [12.5, 0],
  );
  assert.equal(out[0].expected, 3);
  assert.deepEqual(
    out.filter((r) => r.error).map((r) => r.line),
    [4, 5, 7, 8, 10],
  );
  assert.throws(() => review([], rows, []));
  assert.ok(plan(Array(14).fill(choices[0]), iso('۱۴۰۳/۰۱/۰۱'), iso('۱۴۰۳/۱۲/۳۰')).error);
});
