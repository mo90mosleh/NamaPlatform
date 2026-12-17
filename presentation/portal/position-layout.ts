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

export function positionLayout(
  items: ChartItem[],
  admin: boolean,
  direction: ChartDirection,
  closed: Set<string>,
) {
  const vertical = direction === 'vertical';
  const ranks = positionRanks(items);
  const units = new Map<string, ChartItem[]>();
  for (const n of items) {
    const key = n.unitId ?? n.id;
    if (!units.has(key)) units.set(key, []);
    units.get(key)!.push(n);
  }
  const plans = Array.from(units, ([id, members]) => {
    const sorted = members.slice().sort((a, b) => ranks.get(a.id)! - ranks.get(b.id)!);
    const collapsed = closed.has(id) && members.length > 1;
    const visible = collapsed ? sorted.slice(0, 1) : sorted;
    return { id, members, collapsed, visible, root: members.length === 1 && !members[0].parentId };
  });
  const visible = plans.flatMap((g) => g.visible);
  const used = [...new Set(visible.map((n) => ranks.get(n.id)!))].sort((a, b) => a - b);
  const index = (n: ChartItem) => used.indexOf(ranks.get(n.id)!);
  const cards: Card[] = [],
    clusters: Cluster[] = [];
  const rowHeight = Math.max(128, ...visible.map((n) => chartNodeSize(n, admin).height));
  const top = Math.max(4, ...visible.map((n) => chartInsets(n).top));
  const step = vertical ? rowHeight + top + 112 : 322;
  const groups = plans.map((plan) => {
    const rows = new Map<number, ChartItem[]>();
    for (const n of plan.visible) {
      const row = index(n);
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row)!.push(n);
    }
    const size = (n: ChartItem) => (vertical ? 212 : chartNodeSize(n, admin).height + chartInsets(n).top);
    const span = (nodes: ChartItem[]) => nodes.reduce((sum, n) => sum + size(n) + 18, -18);
    const width = Math.max(...Array.from(rows.values(), span));
    return { ...plan, rows, size, span, width };
  });
  // Singleton roots sit above the grouped departments when the first row is free.
  const floating =
    groups.every((g) => (g.root ? g.rows.has(0) : !g.rows.has(0))) &&
    groups.some((g) => g.root) &&
    used.length > 1;
  const lanes = groups.filter((g) => !floating || !g.root),
    roots = groups.filter((g) => floating && g.root);
  const total = (list: typeof groups) => list.reduce((sum, g) => sum + g.width + (vertical ? 38 : 94), 0);
  const extent = Math.max(total(lanes), total(roots));
  for (const list of [lanes, roots]) {
    let cursor = (extent - total(list)) / 2;
    for (const g of list) {
      const seats: Card[] = [];
      for (const [row, nodes] of g.rows) {
        let cross = cursor + (g.width - g.span(nodes)) / 2;
        for (const n of nodes) {
          const size = chartNodeSize(n, admin);
          const x = vertical ? cross : (used.length - 1 - row) * step;
          const y = vertical ? row * step : cross + chartInsets(n).top;
          seats.push({ ...n, ...size, x, y, row });
          cross += g.size(n) + 18;
        }
      }
      cards.push(...seats);
      if (!g.root) {
        const x = Math.min(...seats.map((n) => n.x)) - 8,
          y = Math.min(...seats.map((n) => n.y - chartInsets(n).top)) - 52;
        const width = Math.max(...seats.map((n) => n.x + n.width)) + 8 - x;
        // Horizontal rank gutters must remain clear even inside a long department.
        const headerWidth = vertical ? width - 16 : 212;
        const header = { x: x + width - 8 - headerWidth, y: y + 5, width: headerWidth, height: 39 };
        clusters.push({
          header,
          id: g.id,
          title: g.members[0].subtitle ?? '',
          count: g.members.length,
          collapsed: g.collapsed,
          anchor: seats[0].id,
          x,
          y,
          width,
          height: Math.max(...seats.map((n) => n.y + n.height)) + 9 - y,
        });
      }
      cursor += g.width + (vertical ? 38 : 94);
    }
  }
  const byId = new Map(cards.map((n) => [n.id, n]));
  const routes = new Map<string, Point[]>();
  // Route only real endpoints. If a parent is folded, its external reports
  // remain visible without drawing a false edge to a different position.
  const parents = new Map<number, string[]>();
  for (const card of cards) {
    const source = byId.get(card.parentId ?? '');
    if (!source) continue;
    if (!parents.has(source.row)) parents.set(source.row, []);
    const senders = parents.get(source.row)!;
    if (!senders.includes(source.id)) senders.push(source.id);
  }
  for (const b of cards) {
    const a = byId.get(b.parentId ?? '');
    if (!a) continue;
    const senders = parents.get(a.row)!;
    const offset = (senders.indexOf(a.id) + 1) / (senders.length + 1);
    const ax = a.x + a.width / 2,
      bx = b.x + b.width / 2,
      ay = a.y + a.height / 2,
      by = b.y + b.height / 2;
    const group = clusters.find((g) => g.id === b.unitId);
    const same = a.row === b.row;
    const skips = b.row > a.row + 1;
    let points: Point[];
    if (vertical) {
      const bus = a.y + rowHeight + 14 + offset * 26;
      const foot = a.y + a.height;
      // Incoming stems use the clear space just to the right of portraits.
      const arrival = bx + (b.people?.length ? 78 : 0);
      const landing =
        b.y -
        Math.max(
          ...cards.filter((n) => n.row === b.row && n.unitId === b.unitId).map((n) => chartInsets(n).top),
        ) -
        4;
      const header = group && group.y > b.y - step;
      if (same) {
        const adjacent = Math.abs(ax - bx) <= 252;
        const sign = Math.sign(bx - ax);
        points = adjacent
          ? [
              [ax + sign * 106, Math.min(ay, by)],
              [bx - sign * 106, Math.min(ay, by)],
            ]
          : [
              [ax, foot],
              [ax, bus],
              [bx, bus],
              [bx, b.y + b.height],
            ];
      } else if (header || skips) {
        const left = group?.x ?? b.x - 8,
          right = left + (group?.width ?? 228);
        const lane = ax < bx ? left - 5 : right + 5;
        points = [
          [ax, foot],
          [ax, bus],
          [lane, bus],
          [lane, landing],
          [arrival, landing],
          [arrival, b.y],
        ];
      } else
        points = [
          [ax, foot],
          [ax, bus],
          [arrival, bus],
          [arrival, b.y],
        ];
    } else {
      const bus = a.x - 20 - offset * 38;
      if (same) {
        points = [
          [a.x, ay],
          [bus, ay],
          [bus, by],
          [b.x, by],
        ];
      } else if (skips) {
        const lane = (group?.y ?? b.y - top - 52) - 10;
        points = [
          [a.x, ay],
          [bus, ay],
          [bus, lane],
          [b.x + 246, lane],
          [b.x + 246, by],
          [b.x + 212, by],
        ];
      } else
        points = [
          [a.x, ay],
          [bus, ay],
          [bus, by],
          [b.x + 212, by],
        ];
    }
    routes.set(b.id, points);
  }
  return { cards, clusters, routes };
}
