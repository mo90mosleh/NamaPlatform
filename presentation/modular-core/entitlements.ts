import {MODULE_REGISTRY, type ModuleId, type ModuleIdOf} from './registry.ts';

export const ENTITLEMENT_SCHEMA_VERSION = 1;

export interface EntitlementScope {
  readonly deploymentId: string;
  readonly organizationId: string;
}

export interface EntitlementConfig extends EntitlementScope {
  readonly schemaVersion: typeof ENTITLEMENT_SCHEMA_VERSION;
  readonly revision: string;
  readonly entitledModules: readonly ModuleIdOf<'commercial'>[];
  readonly enabledModules: readonly ModuleIdOf<'commercial'>[];
  readonly enabledCapabilities: readonly ModuleIdOf<'supplementary'>[];
  readonly enabledIntegrations: readonly ModuleIdOf<'integration'>[];
  readonly license?: {readonly reference: string};
}

export type EntitlementContext = EntitlementScope & {readonly mode: 'legacy' | 'commercial'};

// Wire this only to a server-owned source. Scope must come from trusted deployment and identity context.
export interface EntitlementProvider {
  load(scope: EntitlementScope): Promise<unknown>;
}

export interface ConfigurationIssue {
  readonly code: 'missing-config' | 'invalid-config' | 'unsupported-version' | 'scope-mismatch' |
    'unknown-id' | 'wrong-classification' | 'duplicate-id' | 'not-entitled' |
    'product-unavailable' | 'unavailable-dependency' | 'provider-failed' | 'invalid-context';
  readonly field: string;
}

export type ConfigValidation = {readonly ok: true; readonly config: EntitlementConfig} |
  {readonly ok: false; readonly issues: readonly ConfigurationIssue[]};

export type Availability = {readonly available: true} |
  {readonly available: false; readonly reason: 'product-unavailable' | 'configuration-unavailable' |
    'not-entitled' | 'organization-disabled' | 'capability-disabled' | 'integration-disabled' | 'dependency-unavailable'};

export type AccessDecision = {readonly allowed: true} |
  {readonly allowed: false; readonly reason: Exclude<Availability, {available: true}>['reason'] | 'user-unauthorized'};

export interface EntitlementPolicy {
  readonly status: 'legacy' | 'configured' | 'unavailable';
  readonly revision: string | null;
  readonly issues: readonly ConfigurationIssue[];
  availability(id: ModuleId): Availability;
  // The caller supplies the existing authorization result for this user, action and resource.
  access(id: ModuleId, userAuthorized: boolean): AccessDecision;
}

// Presentation hint only. Backend decisions must use the authoritative policy and user permission.
export type ModuleAvailability = Readonly<Partial<Record<ModuleId, boolean>>>;

export function projectModuleAvailability(policy: EntitlementPolicy): ModuleAvailability {
  return Object.fromEntries(MODULE_REGISTRY.map(({id}) => [id, policy.availability(id as ModuleId).available]));
}

export function moduleAvailable(projection: ModuleAvailability | undefined, id: ModuleId): boolean {
  return projection === undefined || (projection !== null && Object.hasOwn(projection, id) && projection[id] === true);
}

const definitions = new Map(MODULE_REGISTRY.map(entry => [entry.id, entry]));

function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value === value.trim();
}

function readIds<T extends 'commercial' | 'supplementary' | 'integration'>(
  raw: unknown, classification: T, field: string, issues: ConfigurationIssue[],
): ModuleIdOf<T>[] {
  if (!Array.isArray(raw)) {
    issues.push({code: 'invalid-config', field});
    return [];
  }
  const ids = new Set<string>();
  const values: unknown[] = raw;
  for (const [index, id] of values.entries()) {
    const location = field + '[' + index + ']';
    const definition = typeof id === 'string' ? definitions.get(id) : undefined;
    if (typeof id !== 'string' || !definition) issues.push({code: 'unknown-id', field: location});
    else if (definition.classification !== classification) issues.push({code: 'wrong-classification', field: location});
    else if (ids.has(id)) issues.push({code: 'duplicate-id', field: location});
    else ids.add(id);
  }
  return [...ids] as ModuleIdOf<T>[]; // Membership and classification were checked above.
}

function availabilityFor(id: string, config: EntitlementConfig | null, legacy: boolean): Availability {
  const definition = definitions.get(id);
  if (!definition?.productAvailable) return {available: false, reason: 'product-unavailable'};
  const {classification, requires} = definition;
  if (!legacy && classification !== 'core' && classification !== 'internal') {
    if (!config) return {available: false, reason: 'configuration-unavailable'};
    if (classification === 'commercial') {
      if (!config.entitledModules.some(moduleId => moduleId === id)) return {available: false, reason: 'not-entitled'};
      if (!config.enabledModules.some(moduleId => moduleId === id)) return {available: false, reason: 'organization-disabled'};
    }
    if (classification === 'supplementary' && !config.enabledCapabilities.some(capability => capability === id)) {
      return {available: false, reason: 'capability-disabled'};
    }
    if (classification === 'integration' && !config.enabledIntegrations.some(integration => integration === id)) {
      return {available: false, reason: 'integration-disabled'};
    }
  }
  if (requires?.some(dependency => !availabilityFor(dependency, config, legacy).available)) {
    return {available: false, reason: 'dependency-unavailable'};
  }
  return {available: true};
}

export function validateEntitlementConfig(input: unknown, scope: EntitlementScope): ConfigValidation {
  if (input == null) return {ok: false, issues: [{code: 'missing-config', field: 'configuration'}]};
  if (!record(input)) return {ok: false, issues: [{code: 'invalid-config', field: 'configuration'}]};

  const {schemaVersion, deploymentId, organizationId, revision, license} = input;
  const issues: ConfigurationIssue[] = [];
  const fields = ['schemaVersion', 'deploymentId', 'organizationId', 'revision', 'entitledModules',
    'enabledModules', 'enabledCapabilities', 'enabledIntegrations', 'license'];
  if (Object.keys(input).some(key => !fields.includes(key))) {
    issues.push({code: 'invalid-config', field: 'configuration'});
  }
  if (schemaVersion !== ENTITLEMENT_SCHEMA_VERSION) issues.push({code: 'unsupported-version', field: 'schemaVersion'});
  for (const field of ['deploymentId', 'organizationId', 'revision']) {
    if (!identifier(input[field])) issues.push({code: 'invalid-config', field});
  }
  if (deploymentId !== scope.deploymentId || organizationId !== scope.organizationId) {
    issues.push({code: 'scope-mismatch', field: 'scope'});
  }
  let licenseMetadata: EntitlementConfig['license'];
  if (license !== undefined) {
    if (record(license) && Object.keys(license).length === 1 && identifier(license.reference)) {
      licenseMetadata = {reference: license.reference};
    } else {
      issues.push({code: 'invalid-config', field: 'license'});
    }
  }
  const entitledModules = readIds(input.entitledModules, 'commercial', 'entitledModules', issues);
  const enabledModules = readIds(input.enabledModules, 'commercial', 'enabledModules', issues);
  const enabledCapabilities = readIds(input.enabledCapabilities, 'supplementary', 'enabledCapabilities', issues);
  const enabledIntegrations = readIds(input.enabledIntegrations, 'integration', 'enabledIntegrations', issues);

  if (issues.length || typeof revision !== 'string') return {ok: false, issues};
  const config: EntitlementConfig = {
    schemaVersion: ENTITLEMENT_SCHEMA_VERSION, deploymentId: scope.deploymentId, organizationId: scope.organizationId, revision,
    entitledModules, enabledModules, enabledCapabilities, enabledIntegrations,
    ...(licenseMetadata && {license: licenseMetadata}),
  };
  for (const id of entitledModules) {
    if (!definitions.get(id)?.productAvailable) issues.push({code: 'product-unavailable', field: 'entitledModules.' + id});
  }
  for (const id of [...enabledModules, ...enabledCapabilities, ...enabledIntegrations]) {
    const availability = availabilityFor(id, config, false);
    if (!availability.available) {
      const code = availability.reason === 'not-entitled' ? 'not-entitled' :
        availability.reason === 'product-unavailable' ? 'product-unavailable' : 'unavailable-dependency';
      issues.push({code, field: id});
    }
  }
  return issues.length ? {ok: false, issues} : {ok: true, config};
}

function policy(
  status: EntitlementPolicy['status'], config: EntitlementConfig | null, issues: readonly ConfigurationIssue[] = [],
): EntitlementPolicy {
  const availability = (id: ModuleId) => availabilityFor(id, config, status === 'legacy');
  return {
    status, revision: config?.revision ?? null, issues, availability,
    access(id, userAuthorized) {
      const decision = availability(id);
      if (!decision.available) return {allowed: false, reason: decision.reason};
      return userAuthorized === true ? {allowed: true} : {allowed: false, reason: 'user-unauthorized'};
    },
  };
}

export async function resolveEntitlements(context: EntitlementContext, provider?: EntitlementProvider): Promise<EntitlementPolicy> {
  const {deploymentId, organizationId, mode} = context;
  if (!identifier(deploymentId) || !identifier(organizationId) || (mode !== 'legacy' && mode !== 'commercial')) {
    return policy('unavailable', null, [{code: 'invalid-context', field: 'scope'}]);
  }
  if (mode === 'legacy') return policy('legacy', null);
  const scope = {deploymentId, organizationId};
  let input: unknown;
  try {
    input = await provider?.load({...scope});
  } catch {
    return policy('unavailable', null, [{code: 'provider-failed', field: 'configuration'}]);
  }
  const result = validateEntitlementConfig(input, scope);
  return result.ok ? policy('configured', result.config) : policy('unavailable', null, result.issues);
}
