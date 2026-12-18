import type { Data } from '../types';
export const titles = {
  links: 'لینک‌های سریع',
  team: 'همکاران من',
  goals: 'اهداف من',
  kpis: 'شاخص‌های من',
  chart: 'نمودار منتخب',
  processes: 'فرآیندهای من',
  documents: 'اسناد منتخب',
  recents: 'آخرین بازدیدها',
};
export type Kind = keyof typeof titles;
export type Ref = { kind: 'process' | 'kpi' | 'objective' | 'powerBi' | 'url'; id: string; title?: string };
export type Widget = {
  id: string;
  kind: Kind;
  title: string;
  width: 1 | 2 | 4;
  height: 2 | 3 | 4;
  links: Ref[];
  selected: string[];
  department?: string;
  chart?: string;
};
export type Layout = { version: 1; revision: number; widgets: Widget[] };
export const owner = (d: Data) =>
  JSON.stringify([d.organization.id, d.user.personId || d.user.email.toLowerCase() || d.user.name]);
export const storageKey = (d: Data) => 'nama-home-v1:' + owner(d);
export function create(kind: Kind): Widget {
  return { id: crypto.randomUUID(), kind, title: titles[kind], width: 2, height: 3, links: [], selected: [] };
}
export function url(value: string) {
  try {
    const u = new URL(value.trim());
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : '';
  } catch {
    return '';
  }
}
export function personalPositions(d: Data) {
  return new Set(
    d.user.personId
      ? d.assignments.filter((a) => a.person_id === d.user.personId).map((a) => a.position_id)
      : [],
  );
}
export function personalProcesses(d: Data) {
  const ps = personalPositions(d);
  return d.nodes.filter(
    (n) =>
      n.kind === 'PROCESS' &&
      (d.governance?.[n.id]?.raci.some((r) => Object.keys(r.roles).some((id) => ps.has(id))) ||
        d.governance?.[n.id]?.doa.some((r) => ps.has(r.position))),
  );
}
export function departments(d: Data) {
  const ps = personalPositions(d);
  return d.units.filter((u) => d.positions.some((p) => ps.has(p.id) && p.org_unit_id === u.id));
}
export function parse(value: unknown): Layout {
  const v = value as Layout;
  if (
    !v ||
    v.version !== 1 ||
    !Number.isInteger(v.revision) ||
    v.revision < 0 ||
    !Array.isArray(v.widgets) ||
    v.widgets.length > 40
  )
    throw Error('چیدمان معتبر نیست.');
  const ids = new Set<string>();
  for (const w of v.widgets) {
    if (
      !w ||
      typeof w.id !== 'string' ||
      !w.id ||
      w.id.length > 100 ||
      ids.has(w.id) ||
      !Object.hasOwn(titles, w.kind) ||
      typeof w.title !== 'string' ||
      w.title.length > 100 ||
      ![1, 2, 4].includes(w.width) ||
      ![2, 3, 4].includes(w.height) ||
      !Array.isArray(w.links) ||
      !Array.isArray(w.selected)
    )
      throw Error('تنظیمات ویجت معتبر نیست.');
    ids.add(w.id);
  }
  for (const w of v.widgets) {
    if (
      w.links.length > 100 ||
      w.selected.length > 200 ||
      w.selected.some((x) => typeof x !== 'string') ||
      (w.chart !== undefined && typeof w.chart !== 'string') ||
      (w.department !== undefined && typeof w.department !== 'string')
    )
      throw Error('مرجع ویجت معتبر نیست.');
    for (const r of w.links)
      if (
        !r ||
        !['url', 'process', 'kpi', 'objective', 'powerBi'].includes(r.kind) ||
        typeof r.id !== 'string' ||
        r.id.length > 2048 ||
        (r.title !== undefined && (typeof r.title !== 'string' || r.title.length > 100))
      )
        throw Error('لینک معتبر نیست.');
  }
  return v;
}
export function reorder<T>(items: T[], from: number, to: number) {
  const next = [...items];
  const [v] = next.splice(from, 1);
  next.splice(to, 0, v);
  return next;
}
export function tree(d: Data, unit: string) {
  const positions = d.positions.filter((p) => p.org_unit_id === unit),
    ids = new Set(positions.map((p) => p.id));
  const out: { position: (typeof positions)[number]; depth: number }[] = [],
    seen = new Set<string>();
  function visit(id: string, depth: number) {
    if (seen.has(id)) return;
    seen.add(id);
    const p = positions.find((p) => p.id === id)!;
    out.push({ position: p, depth });
    positions.filter((c) => c.reports_to_position_id === id).forEach((c) => visit(c.id, depth + 1));
  }
  positions.filter((p) => !ids.has(p.reports_to_position_id ?? '')).forEach((p) => visit(p.id, 0));
  positions.forEach((p) => visit(p.id, 0));
  return out;
}
