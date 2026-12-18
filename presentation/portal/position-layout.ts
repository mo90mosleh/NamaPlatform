import { chartNodeSize, chartInsets, type ChartDirection, type ChartItem } from './chart-layout';
type Box = { x: number; y: number; width: number; height: number };
type Card = Box & ChartItem & { row: number };
export type Cluster = Box & {
  header: Box;
  id: string;
  title: string;
  count: number;
  collapsed: boolean;
  anchor: string;
};
type Point = [number, number];

// Unconfigured seats follow reporting depth, bounded by the nearest configured
// descendant. A missing rank never pulls a different department upwards.
export function positionRanks(items: ChartItem[]) {
  const byId = new Map(items.map((n) => [n.id, n]));
  const limits = new Map<string, number>(),
    ranks = new Map<string, number>();
  for (const n of items) {
    if (n.rank === undefined) continue;
    let p: ChartItem | undefined = n;
    const seen = new Set<string>();
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      limits.set(p.id, Math.min(limits.get(p.id) ?? Infinity, n.rank));
      p = byId.get(p.parentId ?? '');
    }
  }
  for (const item of items) {
    let p: ChartItem | undefined = item;
    const chain = new Set<ChartItem>();
    while (p && !ranks.has(p.id) && !chain.has(p)) {
      chain.add(p);
      p = byId.get(p.parentId ?? '');
    }
    for (const n of [...chain].reverse()) {
      const depth = (ranks.get(n.parentId ?? '') ?? -1) + 1;
      ranks.set(n.id, n.rank ?? Math.min(depth, limits.get(n.id) ?? Infinity));
    }
  }
  return ranks;
}

// Use the same packing on the horizontal and vertical axes. A branch owns
// its entire reporting span, even when one report skips an intermediate row.
type Branch<T> = { item: T; width: number; offset: number; children: Branch<T>[] };
function pack<T>(
  items: T[],
  parentOf: (item: T) => T | undefined,
  size: (item: T) => number,
  gap: number,
) {
  // Items are in increasing rank order. Only strictly later ranks can
  // become children. Same-rank links stay lateral and cycles can't recurse.
  const nodes = new Map<T, Branch<T>>();
  const roots: Branch<T>[] = [];
  for (const item of items) {
    const node: Branch<T> = { item, width: size(item), offset: 0, children: [] };
    const parent = parentOf(item);
    const branch = parent && nodes.get(parent);
    (branch ? branch.children : roots).push(node);
    nodes.set(item, node);
  }
  const span = (list: Branch<T>[]) => list.reduce((sum, n) => sum + n.width + gap, -gap);
  const ordered = [...nodes.values()];
  for (const n of ordered.slice().reverse()) n.width = Math.max(n.width, span(n.children));
  function place(list: Branch<T>[], start: number) {
    for (const n of list) {
      n.offset = start + n.width / 2;
      start += n.width + gap;
    }
  }
  place(roots, 0);
  for (const n of ordered) place(n.children, n.offset - span(n.children) / 2);
  return { width: Math.max(0, span(roots)), nodes };
}

export function positionLayout(
  items: ChartItem[],
  admin: boolean,
  direction: ChartDirection,
  closed: Set<string>,
) {
  const vertical = direction === 'vertical';
  const ranks = positionRanks(items);
  const rank = (n: ChartItem) => ranks.get(n.id)!;
  const unit = (n: ChartItem) => n.unitId ?? n.id;
  const lookup = new Map(items.map(n => [n.id, n]));
  const heads = items.filter(n => !n.parentId || !lookup.has(n.parentId));
  const head = heads.length === 1 ? heads[0] : undefined;
  const direct = head ? items.filter(n => n.parentId === head.id) : [];
  // A common head is independent of its own department's lane. Its other
  // members (e.g. an assistant) retain their actual unit and supervisor.
  const apex = head && direct.some(n => unit(n) !== unit(head)) &&
    (direct.every(n => rank(n) > rank(head)) || new Set(direct.filter(n => unit(n) !== unit(head)).map(unit)).size > 1)
    ? head : undefined;
  if (apex && direct.some(n => rank(n) === rank(apex))) ranks.set(apex.id, rank(apex) - 1);

  const units = new Map<string, ChartItem[]>();
  for (const n of items) {
    const key = unit(n);
    if (!units.has(key)) units.set(key, []);
    if (n !== apex) units.get(key)!.push(n);
  }
  if (apex && !units.get(unit(apex))!.length) units.delete(unit(apex));
  const plans = Array.from(units, ([id, members]) => {
    const sorted = members.slice().sort((a, b) => rank(a) - rank(b));
    const collapsed = closed.has(id) && members.length > 1;
    const visible = collapsed ? sorted.slice(0, 1) : sorted;
    return { id, members, collapsed, visible, root: members.length === 1 && !members[0].parentId };
  });
  const visible = plans.flatMap(g => g.visible);
  if (apex) visible.unshift(apex);
  const used = [...new Set(visible.map(rank))].sort((a, b) => a - b);
  const rows = new Map(used.map((r, i) => [r, i]));
  const index = (n: ChartItem) => rows.get(rank(n))!;
  const cards: Card[] = [], clusters: Cluster[] = [];
  const rowHeight = Math.max(128, ...visible.map(n => chartNodeSize(n, admin).height));
  const top = Math.max(4, ...visible.map(n => chartInsets(n).top));
  const step = vertical ? rowHeight + top + 112 : 322;
  const cell = vertical ? 212 : rowHeight + top;
  const deptGap = vertical ? 38 : 94;
  function place(n: ChartItem, center: number): Card {
    const size = chartNodeSize(n, admin);
    const row = index(n);
    const x = vertical ? center - size.width / 2 : (used.length - 1 - row) * step;
    const y = vertical ? row * step : center - size.height / 2;
    const card = { ...n, ...size, x, y, row };
    cards.push(card);
    return card;
  }

  const groups = plans.map(plan => {
    const members = new Map(plan.visible.map(n => [n.id, n]));
    const parent = (n: ChartItem) => {
      const p = members.get(n.parentId ?? '');
      return p && rank(p) < rank(n) ? p : undefined;
    };
    // Disconnected runs that occupy disjoint ranks can reuse the same
    // columns. This keeps independent reports and collapsed groups compact.
    const windows = plan.visible.map(index);
    const last = new Map(plan.visible.map(n => [n, index(n)]));
    for (const n of plan.visible.slice().reverse()) {
      const p = parent(n);
      if (p) last.set(p, Math.max(last.get(p)!, last.get(n)!));
    }
    const bands: ChartItem[][] = [];
    let through = -1;
    for (const n of plan.visible) {
      if (index(n) > through) bands.push([]);
      bands[bands.length - 1].push(n);
      through = Math.max(through, last.get(n)!);
    }
    const packed = bands.map(band => pack(band, parent, () => cell, 18));
    const width = Math.max(...packed.map(b => b.width));
    const offsets = new Map<ChartItem, number>();
    for (const b of packed) {
      for (const [n, branch] of b.nodes) offsets.set(n, branch.offset - b.width / 2);
    }
    return { ...plan, width, offsets, first: windows[0], last: windows[windows.length - 1] };
  });
  // An entire department may itself be the branch of another department.
  // Nest it only when the two rectangles occupy disjoint rank ranges and
  // the upstream exit is unambiguous. Keep mixed reporting lines intact.
  const owners = new Map(groups.flatMap(g => g.visible.map(n => [n.id, g] as const)));
  function upstream(g: (typeof groups)[number]) {
    const incoming = g.visible.filter(n => owners.get(n.parentId ?? '') !== g);
    const source = incoming[0]?.parentId;
    if (!source || incoming.some(n => n.parentId !== source)) return undefined;
    const parent = owners.get(source);
    if (!parent || parent.last >= g.first) return undefined;
    const manager = lookup.get(source)!;
    if (index(manager) !== parent.last || parent.offsets.get(manager) !== 0) return undefined;
    return parent;
  }
  // Retain department order across branches and folds, irrespective of how
  // far below the head a department starts.
  const branches = new Map(groups.map(g => [g, upstream(g)]));
  const forest = groups.filter(g => !branches.get(g));
  const queue = [...forest];
  const downstream = new Map<typeof groups[number], typeof groups>();
  for (const g of groups) {
    const p = branches.get(g);
    if (!p) continue;
    if (!downstream.has(p)) downstream.set(p, []);
    downstream.get(p)!.push(g);
  }
  for (const g of queue) queue.push(...(downstream.get(g) ?? []));
  const layout = pack(queue, g => branches.get(g), g => g.width, deptGap);
  if (apex) place(apex, layout.width / 2);
  for (const g of groups) {
    const center = layout.nodes.get(g)!.offset;
    const seats = g.visible.map(n => place(n, center + g.offsets.get(n)!));
    if (g.root) continue;
    const x = Math.min(...seats.map(n => n.x)) - 8;
    const y = Math.min(...seats.map(n => n.y - chartInsets(n).top)) - 52;
    const width = Math.max(...seats.map(n => n.x + n.width)) + 8 - x;
    const headerWidth = vertical ? width - 16 : 212;
    const header = { x: x + width - 8 - headerWidth, y: y + 5, width: headerWidth, height: 39 };
    clusters.push({
      header, id: g.id, title: g.members[0].subtitle ?? '', count: g.members.length,
      collapsed: g.collapsed, anchor: seats[0].id, x, y, width,
      height: Math.max(...seats.map(n => n.y + n.height)) + 9 - y,
    });
  }
  const byId = new Map(cards.map((n) => [n.id, n]));
  const routes = new Map<string, Point[]>();
  const senders = new Map<number, Set<string>>();
  for (const card of cards) {
    const parent = byId.get(card.parentId ?? '');
    if (!parent) continue;
    if (!senders.has(parent.row)) senders.set(parent.row, new Set());
    senders.get(parent.row)!.add(parent.id);
  }

  // Work in (cross-axis, reporting-axis) coordinates. The reporting axis
  // increases down the page or towards the left in the RTL layout.
  const project = ([cross, depth]: Point): Point => (vertical ? [cross, depth] : [-depth, cross]);
  const cross = (c: Box) => (vertical ? c.x : c.y);
  const span = (c: Box) => (vertical ? c.width : c.height);
  const center = (c: Box) => cross(c) + span(c) / 2;
  const start = (c: Box) => (vertical ? c.y : -c.x - c.width);
  const end = (c: Box) => (vertical ? c.y + c.height : -c.x);
  const laneFor = new Map<string, number>();
  for (const ids of senders.values()) {
    let i = 0;
    for (const id of ids) {
      const parent = byId.get(id)!;
      const ratio = ++i / (ids.size + 1);
      laneFor.set(id, vertical ? parent.y + rowHeight + 14 + ratio * 26 : end(parent) + 20 + ratio * 38);
    }
  }

  // Only skipped ranks can obstruct a forward drop. Keep the destination
  // header and portrait out of the obstacle list: they mask the line in the DOM.
  function drop(a: Card, b: Card, bus: number, approach: number) {
    const target = center(b);
    const blocked: [number, number][] = [];
    function reserve(box: Box, overhang = 0) {
      if (end(box) <= bus || start(box) >= approach) return;
      blocked.push([cross(box) - overhang - 6, cross(box) + span(box) + 6]);
    }
    for (const card of cards) {
      if (card.row > a.row && card.row < b.row) reserve(card, vertical ? 0 : chartInsets(card).top);
    }
    for (const g of clusters) {
      if (g.id !== b.unitId && g.id !== a.unitId) reserve(g);
      else reserve(g.header);
    }
    const clear = (x: number) => blocked.every(([l, r]) => x <= l || x >= r);
    if (clear(target)) return target;
    // Pick the shortest detour, preferring fewer bends and then proximity
    // to the destination. Interval boundaries are already padded.
    const origin = center(a);
    const cost = (x: number) => Math.abs(x - origin) + Math.abs(x - target);
    return [origin, ...blocked.flat()]
      .filter(clear)
      .sort(
        (x, y) =>
          cost(x) - cost(y) ||
          Number(y === origin) - Number(x === origin) ||
          Math.abs(x - target) - Math.abs(y - target),
      )[0];
  }

  for (const b of cards) {
    const a = byId.get(b.parentId ?? '');
    // A folded manager must never be replaced with a different parent.
    if (!a) continue;
    const bus = laneFor.get(a.id)!;
    const from = center(a),
      to = center(b);
    let points: Point[];
    if (a.row === b.row) {
      // Neighbours can connect laterally. For a longer hop use the clear
      // rank gutter rather than traversing other positions on this rank.
      const adjacent = !cards.some(
        (n) => n.row === a.row && center(n) > Math.min(from, to) && center(n) < Math.max(from, to),
      );
      const sign = Math.sign(to - from);
      const left = from + (sign * span(a)) / 2,
        right = to - (sign * span(b)) / 2;
      const midA = (start(a) + end(a)) / 2,
        midB = (start(b) + end(b)) / 2;
      // In RTL a lateral edge can run upwards through its own department
      // header. Only a destination header may intentionally mask an arrival.
      const crossesHeader =
        !vertical &&
        clusters.some(
          ({ id, header }) =>
            id !== b.unitId &&
            start(header) < midA &&
            end(header) > midA &&
            cross(header) < Math.max(left, right) &&
            cross(header) + span(header) > Math.min(left, right),
        );
      if (adjacent && !crossesHeader) {
        const half = (left + right) / 2;
        points =
          midA === midB
            ? [
                [left, midA],
                [right, midB],
              ]
            : [
                [left, midA],
                [half, midA],
                [half, midB],
                [right, midB],
              ];
      } else if (vertical) {
        const exit = left + sign * 7,
          entry = right - sign * 7;
        points = [
          [left, midA],
          [exit, midA],
          [exit, bus],
          [entry, bus],
          [entry, midB],
          [right, midB],
        ];
      } else {
        points = [
          [from, end(a)],
          [from, bus],
          [to, bus],
          [to, end(b)],
        ];
      }
    } else {
      const approach = start(b) - (vertical ? top + 60 : 34);
      const lane = b.row > a.row + 1 ? drop(a, b, bus, approach) : to;
      points = [[from, end(a)]];
      if (lane !== from) points.push([from, bus], [lane, bus]);
      if (lane !== to) points.push([lane, approach], [to, approach]);
      points.push([to, start(b)]);
    }
    routes.set(b.id, points.map(project));
  }
  return { cards, clusters, routes };
}

// Each React Flow edge keeps its full path and identity. Paint the common
// prefix once, giving the highlighted relationship ownership on every frame.
export function sharedPrefixes(routes: Map<string, Point[]>, highlighted: Set<string>) {
  const lengths = new Map<string, number>();
  const skips = new Map<string, number>();
  for (const active of [true, false]) {
    for (const [id, path] of routes) {
      if (highlighted.has(id) !== active) continue;
      let skip = 0,
        sharing = true;
      for (let i = 1; i < path.length; i++) {
        const [x, y] = path[i - 1],
          dx = path[i][0] - x,
          dy = path[i][1] - y;
        const key = [x, y, Math.sign(dx), Math.sign(dy)].join(',');
        const length = Math.abs(dx) + Math.abs(dy);
        const painted = lengths.get(key) ?? 0;
        if (sharing) skip += Math.min(painted, length);
        if (painted < length) {
          sharing = false;
          lengths.set(key, length);
        }
      }
      if (skip) skips.set(id, skip);
    }
  }
  return skips;
}
