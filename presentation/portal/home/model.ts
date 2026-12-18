import type { Data } from '../types';
import { mayViewOkr, mayViewReports } from '../demo-access';
import { availablePowerBiReports } from '../KpiMonitoring';
import { loadPortfolio } from '../okr/portfolio-storage';
import { normalizeSearch } from '../architecture-navigation';

export * from './pure';
import { titles, create, personalPositions, parse, url, type Ref, type Kind, type Layout } from './pure';
export function choices(d: Data) {
  return {
    process: d.nodes
      .filter((n) => n.kind === 'PROCESS')
      .map((n) => ({ id: n.id, name: n.name, path: '/processes/' + n.id })),
    kpi: d.kpis.filter((k) => !k.archived_at).map((k) => ({ id: k.id, name: k.name, path: '/kpis/' + k.id })),
    objective: mayViewOkr(d)
      ? loadPortfolio(d).objectives.map((g) => ({ id: g.id, name: g.title, path: '/okr/' + g.id }))
      : [],
    powerBi: mayViewReports(d)
      ? availablePowerBiReports(d).map((r) => ({ id: r.id, name: r.name, path: '/kpis/power-bi/' + r.id }))
      : [],
    url: [],
  };
}
export function resolve(d: Data, r: Ref) {
  if (r.kind === 'url') {
    const path = url(r.id);
    return path ? { path, name: r.title || path } : null;
  }
  const c = choices(d)[r.kind].find((c) => c.id === r.id);
  return c ? { path: c.path, name: r.title || c.name } : null;
}
export function kinds(d: Data): Kind[] {
  return (Object.keys(titles) as Kind[]).filter((k) => k !== 'goals' || mayViewOkr(d) || !!d.myGoals);
}
export function defaults(d: Data, legacy: unknown): Layout {
  const widgets = kinds(d).map(create);
  const links = widgets.find((w) => w.kind === 'links')!;
  if (Array.isArray(legacy))
    links.links = legacy
      .filter((r): r is Ref => r && typeof r.id === 'string' && resolve(d, r) != null)
      .filter((r, i, all) => all.findIndex((v) => v.kind === r.kind && v.id === r.id) === i);
  return { version: 1, revision: 0, widgets };
}
export function search(text: string, q: string) {
  return normalizeSearch(text).includes(normalizeSearch(q));
}
