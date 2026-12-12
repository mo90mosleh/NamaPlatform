import {moduleAvailable} from '../modular-core/entitlements';
import {MODULE_REGISTRY, type ModuleId} from '../modular-core/registry';
import type {Config, Data} from './types';

export type PolicyStatus = 'loading' | 'ready' | 'restricted' | 'failed';
type Permissions = {okr:boolean; reports:boolean};
const sharedModules = new Set(MODULE_REGISTRY.filter(entry => entry.classification==='core').map(entry => entry.id));
const commercialAdapters = new Set<ModuleId>([
  'org_chart','kpi','process','okr','core.tours','core.feedback',
]);

export function createAvailability(
  config: Pick<Config, 'commercial' | 'moduleAvailability' | 'demoManagement' | 'authEnabled' | 'feedbackEnabled'>,
  data: Data | null,
  permissions: Permissions,
  status: PolicyStatus = data ? 'ready' : 'loading',
  refreshing = false,
) {
  const commercial = config.commercial === true;
  const projection = commercial ? data?.moduleAvailability ?? {} : config.moduleAvailability;
  const admin = data?.user.role === 'ADMIN';
  function entitled(id: ModuleId) {
    return commercial && sharedModules.has(id) || moduleAvailable(projection,id);
  }
  function operational(id: ModuleId) {
    if (commercial && id==='core.feedback') return config.feedbackEnabled===true;
    if (commercial) return sharedModules.has(id) || commercialAdapters.has(id) || data?.readiness?.[id] === true;
    if (id.startsWith('admin.namasaz') || id === 'process.apqc' || id === 'process.raci' || id === 'process.doa') return Boolean(config.demoManagement);
    return id !== 'core.feedback' || config.feedbackEnabled !== false;
  }
  function authorized(id: ModuleId) {
    if (id === 'okr') return permissions.okr;
    if (id === 'kpi.power_bi') return permissions.reports;
    if (id.startsWith('admin.namasaz')) return admin;
    return Boolean(data);
  }
  function canView(id: ModuleId) {
    return entitled(id) && operational(id) && authorized(id)
      && (id !== 'okr.my_goals' || entitled('okr'));
  }
  function canEdit() {
    return admin && !commercial;
  }
  return {
    mode: commercial ? 'commercial' as const : 'legacy' as const,
    status, refreshing, generation:data?.policyGeneration, role:data?.user.role,
    admin, entitled, operational, authorized, canView, canEdit,
    canAdminister: admin && (commercial
      ? canView('core.settings') || canView('kpi')
      : true),
    canViewSettings: admin && (!commercial || canView('core.settings')),
    canSignIn: Boolean(config.authEnabled),
  };
}
export type Availability = ReturnType<typeof createAvailability>;

const routes = MODULE_REGISTRY.flatMap(entry => (entry.routes ?? []).map(pattern => ({id:entry.id as ModuleId,pattern})));
export function routeModule(destination: string): ModuleId | undefined {
  const [path, query] = destination.split('?',2);
  if (path === '/admin') return 'core.settings';
  if (/^\/okr\/objective\/[^/]+$/.test(path)) return 'okr';
  const queryRoute = routes.find(({pattern}) => {
    const [base, required] = pattern.split('?');
    if (!required || base !== path) return false;
    const [name,value] = required.split('=');
    return new URLSearchParams(query).get(name) === value;
  });
  return queryRoute?.id ?? routes.find(({pattern}) => pattern === path)?.id ??
    routes.find(({pattern}) => pattern.endsWith('/:id') && path.startsWith(pattern.slice(0,-3)) &&
      path.length > pattern.length-3 && !path.slice(pattern.length-3).includes('/'))?.id;
}

export type RouteDecision = 'allowed' | 'loading' | 'configuration-unavailable' |
  'module-unavailable' | 'not-operational' | 'user-unauthorized' | 'resource-unavailable' | 'invalid-route';

export function decideRoute(destination: string, availability: Availability, data: Data | null): RouteDecision {
  if (availability.mode === 'legacy') return 'allowed';
  const [path, query] = destination.split('?',2);
  const id = routeModule(destination);
  if (!id) return 'invalid-route';
  if (path === '/login' && availability.canSignIn) return 'allowed';
  if (availability.status === 'loading') return 'loading';
  if (!data || availability.status === 'failed') return 'configuration-unavailable';
  if (path === '/admin') return availability.canAdminister ? 'allowed' : 'user-unauthorized';
  if (!availability.entitled(id)) return availability.status === 'restricted' ? 'configuration-unavailable' : 'module-unavailable';
  if (!availability.operational(id) || path==='/admin/access' || (path==='/admin/users'&&!data.accountProvider)) return 'not-operational';
  if (!availability.authorized(id) || (path === '/settings' && !availability.canViewSettings) || (path === '/admin/users' && !availability.admin)) return 'user-unauthorized';
  if (id === 'kpi.power_bi' && path.startsWith('/kpis/power-bi/') &&
      !data.commercialReports?.some(report=>report.id===path.split('/')[3])) return 'resource-unavailable';
  if (id === 'kpi' && path.startsWith('/kpis/') && !data.kpis.some(row => row.id === path.split('/')[2])) return 'resource-unavailable';
  if (id === 'process' && path.startsWith('/processes/') &&
      !data.nodes.some(row => row.kind === 'PROCESS' && row.id === path.split('/')[2])) return 'resource-unavailable';
  if (id === 'okr') {
    if (new URLSearchParams(query).get('tab') === 'monitor') return 'not-operational';
    if (path.startsWith('/okr/') && !data.okr?.portfolio.objectives.some(row => row.id === path.split('/').at(-1))) return 'resource-unavailable';
  }
  return 'allowed';
}

export function workspaceActive(base: string, path: string, commercial = false) {
  if (base === path) return true;
  if (commercial) {
    const current=routeModule(path);
    return routeModule(base)===current||(base==='/kpis'&&current==='kpi.power_bi');
  }
  return base === '/architecture' && ['/process-map','/processes'].includes(path) ||
    base === '/architecture' && (path.startsWith('/processes/') || path.startsWith('/process-governance/')) ||
    (base === '/kpis' || base === '/okr') && path.startsWith(base+'/');
}
