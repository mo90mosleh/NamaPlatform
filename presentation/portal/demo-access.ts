import {demoAuth, VIEWER_EMAIL} from './demo-auth';
import {sampleGovernance} from './process-governance';
import {withDemoSamples} from './demo-samples';
import {portfolioIsValid, type OkrPortfolio} from './okr/model';
import type {Data} from './types';

export const accessFields = ['all_processes', 'all_kpis', 'view_okr', 'view_reports', 'all_current_goals'] as const;
export type PositionAccess = Record<typeof accessFields[number], boolean>;
export type MyGoals = OkrPortfolio & {wholeOrg: boolean; unitIds: string[]};
export type AccessRow = PositionAccess & {position_id: string};

export const mayViewOkr = (data: Data) => window.__PORTAL_CONFIG__.commercial
  ? Boolean(data.okr)
  : !window.__PORTAL_CONFIG__.demoManagement || data.user.role === 'ADMIN' || data.user.email === VIEWER_EMAIL || Boolean(data.access?.view_okr);
export const mayViewReports = (data: Data) => window.__PORTAL_CONFIG__.commercial
  ? Boolean(data.commercialReports?.length)
  : (!window.__PORTAL_CONFIG__.demoManagement || data.user.role === 'ADMIN' || data.user.email === VIEWER_EMAIL || Boolean(data.access?.view_reports));

export async function loadDemoAccess(data: Data, source: Data): Promise<Data> {
  // Personal snapshots from the lifecycle migration already contain only permitted rows.
  // Build presentation samples from that response, including when a chart link is missing.
  const canonical = () => ({...withDemoSamples(source), organization:data.organization, persons:data.persons,
    governance:{...sampleGovernance(source), ...source.governance}, user:data.user});
  if (source.access) return canonical();
  if (data.user.role === 'ADMIN' || !data.user.personId) return data;
  // Compatibility with a demo database still running the older snapshot RPC.
  const [positions, grants] = await Promise.all([
    demoAuth.rpc('nama_demo_my_positions'),
    demoAuth.from('nama_demo_position_access').select('*'),
  ]);
  const ids = new Set<string>(positions.error ? [] : positions.data ?? []);
  const rows: AccessRow[] = grants.error ? [] : grants.data ?? [];
  const access: PositionAccess = {
    all_processes: rows.some(row=>ids.has(row.position_id) && row.all_processes),
    all_kpis: rows.some(row=>ids.has(row.position_id) && row.all_kpis),
    view_okr: rows.some(row=>ids.has(row.position_id) && row.view_okr),
    view_reports: rows.some(row=>ids.has(row.position_id) && row.view_reports),
    all_current_goals: rows.some(row=>ids.has(row.position_id) && row.all_current_goals),
  };
  return scopeDemoData({...canonical(), access}, ids, access);
}

export function scopeDemoData(data: Data, positions: ReadonlySet<string>, access: PositionAccess): Data {
  const processes = new Set(data.nodes.filter(node=>node.kind === 'PROCESS' && (
    access.all_processes ||
    data.governance?.[node.id]?.raci.some(row=>Object.keys(row.roles).some(id=>positions.has(id))) ||
    data.governance?.[node.id]?.doa.some(row=>positions.has(row.position))
  )).map(node=>node.id));
  const kpis = new Set(access.all_kpis ? data.kpis.map(item=>item.id) :
    (data.kpiOrgLinks ?? []).filter(link=>link.position_id && positions.has(link.position_id)).map(link=>link.kpi_id));
  const nodes = new Map(data.nodes.map(node=>[node.id,node]));
  const visible = new Set(access.all_processes ? nodes.keys() : processes);
  for (const id of processes) {
    let parent = nodes.get(id)?.parent_id;
    while (parent && !visible.has(parent) && nodes.has(parent)) {
      visible.add(parent);
      parent = nodes.get(parent)?.parent_id;
    }
  }
  return {...data,
    nodes: data.nodes.filter(node=>visible.has(node.id)),
    profiles: data.profiles.filter(item=>processes.has(item.process_id)),
    kpis: data.kpis.filter(item=>kpis.has(item.id)),
    links: data.links.filter(link=>processes.has(link.process_id) && kpis.has(link.kpi_id)),
    kpiOrgLinks: data.kpiOrgLinks?.filter(link=>kpis.has(link.kpi_id)),
    governance: Object.fromEntries(Object.entries(data.governance ?? {}).filter(([id])=>processes.has(id))),
    relations: data.relations?.filter(link=>visible.has(link.source_process_id) && visible.has(link.target_process_id)),
    documents: data.documents.filter(item=>!item.process_id || processes.has(item.process_id)),
    references: data.references?.filter(item=>processes.has(item.process_id)),
    requirements: data.requirements?.filter(item=>kpis.has(item.kpi_id)),
    trainingVideos: data.trainingVideos?.filter(item=>processes.has(item.process_id)),
  };
}

export async function readDemoOkr() {
  const {data, error} = await demoAuth.from('nama_demo_okr').select('portfolio,initial_portfolio').eq('id',1).maybeSingle();
  if (error || !portfolioIsValid(data?.portfolio)) throw Error('دسترسی به داده‌های OKR برقرار نیست.');
  return {portfolio: data.portfolio, initial: data.initial_portfolio as OkrPortfolio};
}

export async function saveDemoOkr(portfolio: OkrPortfolio) {
  const {error} = await demoAuth.from('nama_demo_okr').update({portfolio}).eq('id',1).select('id').single();
  if (error) throw Error('ذخیرهٔ تغییرات OKR انجام نشد.');
}

export async function readMyGoals(): Promise<MyGoals> {
  const {data, error} = await demoAuth.rpc('nama_demo_my_goals');
  if (error || !portfolioIsValid(data)) throw Error('دریافت اهداف من انجام نشد.');
  return data as MyGoals;
}
