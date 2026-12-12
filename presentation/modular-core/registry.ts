export type ModuleClassification = 'core' | 'commercial' | 'supplementary' | 'integration' | 'internal';

export interface ModuleDefinition {
  readonly id: string;
  readonly classification: ModuleClassification;
  readonly label: string;
  readonly productAvailable: boolean;
  readonly requires?: readonly string[];
  readonly optional?: readonly string[];
  readonly routes?: readonly string[];
  readonly authorization?: readonly string[];
}

const definitions = [
  {id: 'core.directory', classification: 'core', label: 'People, positions, departments and assignments', productAvailable: true,
    authorization: ['directory.read', 'directory.manage']},
  {id: 'core.accounts', classification: 'core', label: 'Authentication, account lifecycle and user management', productAvailable: true,
    requires: ['core.directory'], routes: ['/login', '/account', '/admin/users'], authorization: ['accounts.manage']},
  {id: 'core.access', classification: 'core', label: 'User authorization', productAvailable: true,
    requires: ['core.directory', 'core.accounts'], routes: ['/admin/access'], authorization: ['access.manage']},
  {id: 'core.settings', classification: 'core', label: 'Organization settings', productAvailable: true,
    routes: ['/settings'], authorization: ['organization.manage']},
  {id: 'core.shell', classification: 'core', label: 'Application shell', productAvailable: true},
  {id: 'core.dashboard', classification: 'core', label: 'Dashboard infrastructure', productAvailable: true, requires: ['core.shell'], routes: ['/dashboard']},
  {id: 'org_chart', classification: 'commercial', label: 'Organizational Chart', productAvailable: true,
    requires: ['core.directory'], optional: ['kpi', 'process'], routes: ['/organization/chart'], authorization: ['chart.read', 'chart.manage']},
  {id: 'kpi', classification: 'commercial', label: 'KPI Management', productAvailable: true,
    requires: ['core.directory'], optional: ['process', 'okr', 'integration.power_bi'],
    routes: ['/kpis', '/kpis/:id'], authorization: ['kpi.read', 'kpi.manage']},
  {id: 'process', classification: 'commercial', label: 'Process Management', productAvailable: true,
    requires: ['core.directory', 'internal.process_access'], optional: ['kpi', 'documents'],
    routes: ['/architecture', '/processes', '/processes/:id', '/process-map'], authorization: ['process.read', 'process.manage']},
  {id: 'okr', classification: 'commercial', label: 'OKR Management', productAvailable: true,
    requires: ['core.directory'], optional: ['kpi'], routes: ['/okr', '/okr/:id'], authorization: ['okr.read', 'okr.manage']},
  {id: 'documents', classification: 'supplementary', label: 'Documents', productAvailable: true,
    optional: ['process'], routes: ['/documents'], authorization: ['documents.read']},
  {id: 'process.apqc', classification: 'supplementary', label: 'APQC', productAvailable: true,
    requires: ['process'], routes: ['/process-governance/apqc']},
  {id: 'process.raci', classification: 'supplementary', label: 'RACI workspace', productAvailable: true,
    requires: ['process'], routes: ['/process-governance/raci']},
  {id: 'process.doa', classification: 'supplementary', label: 'Delegation of Authority workspace', productAvailable: true,
    requires: ['process'], routes: ['/process-governance/doa']},
  {id: 'process.training', classification: 'supplementary', label: 'Process training', productAvailable: true, requires: ['process']},
  {id: 'okr.my_goals', classification: 'supplementary', label: 'My Objectives', productAvailable: true,
    requires: ['okr'], authorization: ['okr.personal.read']},
  {id: 'integration.power_bi', classification: 'integration', label: 'Power BI integration', productAvailable: true, requires: ['kpi']},
  {id: 'kpi.power_bi', classification: 'supplementary', label: 'Power BI reports', productAvailable: true,
    requires: ['integration.power_bi'], routes: ['/kpis?tab=power-bi', '/kpis/power-bi/:id'], authorization: ['reports.read', 'reports.manage']},
  {id: 'integration.namayar_remote', classification: 'integration', label: 'Namayar remote model integration', productAvailable: true},
  {id: 'assistant.namayar', classification: 'supplementary', label: 'Namayar', productAvailable: true,
    requires: ['core.directory'], optional: ['org_chart', 'kpi', 'process', 'okr', 'documents', 'integration.namayar_remote'],
    authorization: ['namayar.use']},
  {id: 'admin.namasaz', classification: 'supplementary', label: 'Namasaz', productAvailable: true,
    requires: ['core.accounts'], routes: ['/namasaz'], authorization: ['namasaz.use']},
  {id: 'admin.namasaz.org_chart', classification: 'supplementary', label: 'Namasaz chart operations', productAvailable: true,
    requires: ['admin.namasaz', 'org_chart'], authorization: ['chart.manage']},
  {id: 'admin.namasaz.kpi', classification: 'supplementary', label: 'Namasaz KPI operations', productAvailable: true,
    requires: ['admin.namasaz', 'kpi'], authorization: ['kpi.manage']},
  {id: 'admin.namasaz.process', classification: 'supplementary', label: 'Namasaz process operations', productAvailable: true,
    requires: ['admin.namasaz', 'process'], authorization: ['process.manage']},
  {id: 'admin.namasaz.okr', classification: 'supplementary', label: 'Namasaz OKR operations', productAvailable: true,
    requires: ['admin.namasaz', 'okr'], authorization: ['okr.manage']},
  {id: 'core.tours', classification: 'supplementary', label: 'Guided tours', productAvailable: true, requires: ['core.shell']},
  {id: 'core.feedback', classification: 'supplementary', label: 'Demo feedback', productAvailable: true, requires: ['core.shell']},
  {id: 'internal.process_access', classification: 'internal', label: 'Process access resolution using RACI and DOA', productAvailable: true,
    requires: ['core.access']},
] as const satisfies readonly ModuleDefinition[];

type RegisteredModule = typeof definitions[number];
export type ModuleId = RegisteredModule['id'];
export type ModuleIdOf<T extends ModuleClassification> = Extract<RegisteredModule, {classification: T}>['id'];

export interface RegistryIssue {
  readonly code: 'unknown-dependency' | 'duplicate-id' | 'dependency-cycle' | 'base-depends-on-optional';
  readonly moduleId: string;
  readonly dependency?: string;
}

export function validateRegistry(entries: readonly ModuleDefinition[]): readonly RegistryIssue[] {
  const issues: RegistryIssue[] = [];
  const byId = new Map<string, ModuleDefinition>();
  for (const entry of entries) {
    if (byId.has(entry.id)) issues.push({code: 'duplicate-id', moduleId: entry.id});
    byId.set(entry.id, entry);
  }

  for (const entry of entries) {
    for (const dependency of [...(entry.requires ?? []), ...(entry.optional ?? [])]) {
      if (!byId.has(dependency)) issues.push({code: 'unknown-dependency', moduleId: entry.id, dependency});
    }
    if (entry.classification === 'core' || entry.classification === 'internal') {
      for (const dependency of entry.requires ?? []) {
        const target = byId.get(dependency);
        if (target && target.classification !== 'core' && target.classification !== 'internal') {
          issues.push({code: 'base-depends-on-optional', moduleId: entry.id, dependency});
        }
      }
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  function visit(entry: ModuleDefinition) {
    visiting.add(entry.id);
    for (const dependency of entry.requires ?? []) {
      if (visiting.has(dependency)) {
        issues.push({code: 'dependency-cycle', moduleId: entry.id, dependency});
      } else {
        const next = byId.get(dependency);
        if (next && !visited.has(dependency)) visit(next);
      }
    }
    visiting.delete(entry.id);
    visited.add(entry.id);
  }
  for (const entry of byId.values()) {
    if (!visited.has(entry.id)) visit(entry);
  }
  return issues;
}

export const MODULE_REGISTRY: readonly ModuleDefinition[] = Object.freeze(definitions.map(entry => {
  for (const value of Object.values(entry)) {
    if (Array.isArray(value)) Object.freeze(value);
  }
  return Object.freeze(entry);
}));

const registryIssues = validateRegistry(MODULE_REGISTRY);
if (registryIssues.length) throw new Error('Invalid module registry: ' + JSON.stringify(registryIssues));
