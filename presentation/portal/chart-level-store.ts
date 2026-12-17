import { demoAuth, requireDemoAdmin } from './demo-auth';
import type { Data } from './types';
import { rankError, type ChartConfig, type ChartLevels } from './chart-levels';
const key = (org: string) => 'nama-chart-levels:' + org;
function local(org: string): ChartLevels {
  const raw = localStorage.getItem(key(org));
  return raw ? JSON.parse(raw) : { organization: org, levels: [], bindings: {}, revision: 0 };
}
export async function readLevels(data: Data, source: Data): Promise<ChartConfig> {
  const organization = source.organization.id;
  const fallback = { organization, revision: 0, levels: [], bindings: {}, unavailable: true };
  try {
    if (data.organization.id !== organization) return fallback;
    // A deleted browser-only seat must not keep an otherwise unused level locked.
    const seats = new Set([...source.positions, ...data.positions].map((p) => p.id));
    if (!window.__PORTAL_CONFIG__.demoChartShared) {
      const config = local(organization);
      for (const id of Object.keys(config.bindings)) if (!seats.has(id)) delete config.bindings[id];
      return config;
    }
    let cached: Record<string, string> = {};
    try {
      cached = local(organization).bindings ?? {};
    } catch {
      /* The published configuration remains authoritative. */
    }
    const { data: config, error } = await demoAuth.rpc('nama_demo_chart_settings');
    if (error || config?.organization !== organization) return fallback;
    const published = source.positions.map((p) => p.id);
    for (const [id, value] of Object.entries(cached))
      if (seats.has(id) && !published.includes(id) && config.levels.some((l: { id: string }) => l.id === value))
        config.bindings[id] = value;
    return { ...config, published };
  } catch {
    return fallback;
  }
}
export async function saveLevels(data: Data, config: ChartConfig) {
  const { organization, revision, published } = config;
  if (config.unavailable || organization !== data.organization.id || data.user.role !== 'ADMIN')
    throw Error('ذخیرهٔ سطوح مجاز نیست.');
  await requireDemoAdmin();
  const problem = rankError(data.positions, config);
  if (problem) throw Error(problem);
  const levels = config.levels.map((l) => ({ ...l, title: l.title.trim() }));
  // The RPC replaces the entire set. A locally hidden position can still be published.
  const change = { organization, revision, levels, bindings: config.bindings };
  if (published) {
    const bindings = Object.entries(config.bindings);
    change.bindings = Object.fromEntries(bindings.filter(([id]) => published.includes(id)));
    const { data: result, error } = await demoAuth.rpc('nama_demo_chart_settings', { p_change: change });
    if (error?.code === '40001') throw Error('سطوح تغییر کرده‌اند. صفحه را تازه‌سازی کنید.');
    if (error || result?.revision !== revision + 1)
      throw Error('ذخیره نشد. ترتیب سطوح و دسترسی خود را بررسی کنید.');
    change.bindings = Object.fromEntries(bindings.filter(([id]) => !published.includes(id)));
  } else if (local(organization).revision !== revision)
    throw Error('سطوح تغییر کرده‌اند. صفحه را تازه‌سازی کنید.');
  localStorage.setItem(key(organization), JSON.stringify({ ...change, revision: revision + 1 }));
}
