import test from 'node:test';
import assert from 'node:assert/strict';
import { positionLayout, positionRanks, sharedPrefixes } from '../portal/position-layout.ts';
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
          for (const g of clusters) {
            if (!collide(segment, g.header)) continue;
            const target = cards.find((n) => n.id === id);
            assert.equal(g.id, target.unitId, id + ' crosses unrelated header ' + g.id);
            assert.equal(i, path.length - 1, 'only the final drop may pass behind its header');
            assert.equal(x, u);
            assert.equal(x, target.x + target.width / 2);
            assert.equal(v, target.y);
          }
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
  assert.match(rankError(nodes, settings), /«سمت‌ها»/);
  assert.match(rankError(nodes, {...settings,levels:settings.levels.slice(0,1)}), /حذف سطح.*«سمت‌ها»/);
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

for (const direction of ['vertical', 'horizontal']) {
  const vertical = direction === 'vertical';
  function anchors(a, b) {
    return vertical
      ? [
          [a.x + a.width / 2, a.y + a.height],
          [b.x + b.width / 2, b.y],
        ]
      : [
          [a.x, a.y + a.height / 2],
          [b.x + b.width, b.y + b.height / 2],
        ];
  }

  test('centered straight reporting edges regardless of portraits, zoom and folding ' + direction, () => {
    for (const count of [0, 1, 2, 6]) {
      const items = ['ceo', 'manager', 'supervisor', 'expert'].map((id, i, ids) => ({
        ...seat(id, ids[i - 1] ?? null, i ? 'sales' : 'hq', i),
        people: Array.from({ length: count }, () => ({})),
      }));
      for (const closed of [[], ['sales'], []]) {
        const { cards, clusters, routes } = positionLayout(items, true, direction, new Set(closed));
        assert.equal(routes.size, closed.length ? 1 : 3);
        for (const [id, path] of routes) {
          const b = cards.find((n) => n.id === id),
            a = cards.find((n) => n.id === b.parentId);
          assert.deepEqual(path, anchors(a, b));
        }
        if (vertical) {
          const header = clusters[0].header;
          const x = routes.get('manager')[0][0];
          assert.equal(x, header.x + header.width / 2);
          assert.ok(
            header.y > routes.get('manager')[0][1] && header.y + header.height < routes.get('manager')[1][1],
          );
        }
      }
    }
  });

  test('one distribution trunk, centered endpoints and highlight ownership ' + direction, () => {
    const items = [
      seat('root', null, 'hq', 0),
      ...['u', 'v', 'w', 'x', 'y'].map((id) => seat(id, 'root', id, 1)),
    ].map((n) => ({ ...n, people: [{}] }));
    const { cards, routes } = positionLayout(items, true, direction, new Set());
    const root = cards.find((n) => n.id === 'root');
    const axis = vertical ? 1 : 0;
    const bus = routes.get('u')[1][axis];
    for (const [id, path] of routes) {
      const target = cards.find((n) => n.id === id);
      assert.deepEqual([path[0], path.at(-1)], anchors(root, target));
      if (id === 'w') assert.equal(path.length, 2);
      else {
        assert.equal(path.length, 4);
        assert.equal(path[1][axis], bus);
        assert.equal(path[2][axis], bus);
        assert.equal(path[2][1 - axis], path.at(-1)[1 - axis]);
      }
    }
    const trunk = Math.abs(routes.get('u')[0][axis] - bus);
    const arm = Math.abs(routes.get('u')[2][1 - axis] - routes.get('v')[2][1 - axis]);
    for (const id of routes.keys()) {
      const skips = sharedPrefixes(routes, new Set([id]));
      assert.equal(skips.has(id), false);
      assert.equal(skips.size, 4);
      for (const length of skips.values()) assert.ok(length >= trunk);
      if (id === 'u') {
        assert.equal(skips.get('v'), trunk + arm);
        assert.equal(skips.get('w'), trunk);
      }
    }
  });

  test('skips take a free centerline and only divert for an intervening card ' + direction, () => {
    const root = seat('r', null, 'hq', 0),
      leaf = seat('l', 'r', 'sales', 2);
    const sibling = seat('s', 'r', 'next', 1);
    const byId = (layout, id) => layout.cards.find((n) => n.id === id);
    const open = positionLayout([root, leaf, sibling], true, direction, new Set());
    assert.equal(open.routes.get('l').length, 4);
    const blocked = positionLayout([root, leaf, { ...sibling, unitId: 'sales' }], true, direction, new Set());
    const route = blocked.routes.get('l');
    assert.deepEqual([route[0], route.at(-1)], anchors(byId(blocked, 'r'), byId(blocked, 'l')));
    const middle = byId(blocked, 's');
    assert.equal(route.length, 6);
    for (let i = 1; i < route.length; i++) {
      const [x, y] = route[i - 1],
        [u, v] = route[i];
      assert.ok(x === u || y === v);
      assert.ok(
        !collide(
          { x: Math.min(x, u), y: Math.min(y, v), width: Math.abs(u - x), height: Math.abs(v - y) },
          middle,
        ),
      );
    }
    const folded = positionLayout(
      [root, leaf, { ...sibling, unitId: 'sales' }],
      true,
      direction,
      new Set(['sales']),
    );
    assert.deepEqual([...folded.routes.keys()], ['s']);
    assert.deepEqual(folded.routes.get('s'), anchors(byId(folded, 'r'), byId(folded, 's')));
  });
}

test('lateral neighbours and longer same-rank hops preserve endpoint identities', () => {
  const parent = seat('p', null, 'hq', 0);
  const target = seat('t', 'p', 'hq', 0);
  const intervening = seat('m', null, 'hq', 0);
  for (const direction of ['vertical', 'horizontal']) {
    const near = positionLayout([parent, target], true, direction, new Set());
    assert.equal(near.routes.get('t').length, 2);
    const far = positionLayout([parent, intervening, target], true, direction, new Set());
    assert.deepEqual([...far.routes.keys()], ['t']);
    const path = far.routes.get('t');
    assert.ok(path.length > 2);
    const middle = far.cards.find((n) => n.id === 'm');
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1],
        [u, v] = path[i];
      assert.ok(x === u || y === v);
      assert.ok(
        !collide(
          { x: Math.min(x, u), y: Math.min(y, v), width: Math.abs(u - x), height: Math.abs(v - y) },
          middle,
        ),
      );
    }
  }
  // A root on its own has no cluster. Add a subordinate so the upper route
  // must clear the manager's actual department header.
  const up = positionLayout(
    [{ ...target, unitId: 'other' }, parent, seat('child', 'p', 'hq', 1)], true, 'horizontal', new Set(),
  );
  const source = up.clusters.find((g) => g.id === 'hq');
  const path = up.routes.get('t');
  assert.equal(path.length, 4);
  assert.ok(path[1][0] < source.header.x && path[2][0] < source.header.x);
});

for (const direction of ['vertical', 'horizontal']) {
  test('shared head and asymmetric reporting branches stay centered ' + direction, () => {
    const raw = [
      seat('director', null, 'central', 0),
      seat('manager', 'director', 'large', 0),
      seat('other', 'director', 'small', 0),
      seat('individual', 'director', 'central', 3),
      seat('left', 'manager', 'large', 2),
      seat('middle', 'manager', 'large', 2),
      seat('right', 'manager', 'large', 2),
      seat('right-report', 'right', 'large', 3),
      seat('b', 'middle', 'large', 3),
      seat('left-report', 'left', 'large', 3),
      seat('direct', 'manager', 'large', 3),
      seat('a', 'middle', 'large', 3),
      seat('sub', 'other', 'small', 1),
      seat('team', 'sub', 'small', 2),
      seat('staff', 'team', 'small', 3),
    ];
    const vertical = direction === 'vertical';
    const center = (n) => vertical ? n.x + n.width / 2 : n.y + n.height / 2;
    const midpoint = (list) => (Math.min(...list.map(center)) + Math.max(...list.map(center))) / 2;
    for (const items of [raw, raw.map(({ rank, ...n }) => n), raw.slice().reverse()]) {
      for (const folded of [[], ['large'], ['small'], ['small', 'large']]) {
        const { cards, clusters, routes } = positionLayout(items, true, direction, new Set(folded));
        const head = cards.find((n) => n.id === 'director');
        assert.equal(routes.size, cards.length - 1);
        assert.equal(center(head), midpoint(cards));
        assert.ok(cards.every((n) => n === head || n.row > head.row));
        assert.equal(clusters.find((g) => g.id === 'central').anchor, 'individual');
        for (const n of cards) {
          const descendants = cards.filter((r) => r.parentId === n.id);
          if (!descendants.length) continue;
          if (descendants.length === 1) {
            assert.equal(center(n), center(descendants[0]));
            assert.equal(routes.get(descendants[0].id).length, 2);
          }
          for (const child of descendants) descendants.push(...cards.filter((r) => r.parentId === child.id));
          assert.equal(center(n), midpoint(descendants), n.id);
        }
        const arms = cards.filter((n) => n.parentId === head.id).map((n) => routes.get(n.id));
        const buses = arms.filter((path) => path.length > 2).map((path) => path[1][vertical ? 1 : 0]);
        assert.equal(new Set(buses).size, 1);
        for (const a of cards) for (const b of cards) if (a !== b) assert.ok(!collide(a, b));
      }
    }
  });
}
