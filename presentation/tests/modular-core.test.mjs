import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveEntitlements, validateEntitlementConfig} from '../modular-core/entitlements.ts';
import {MODULE_REGISTRY, validateRegistry} from '../modular-core/registry.ts';
import {e4uProfile, fullFeatureProfile} from './fixtures/entitlement-profiles.ts';

const scope = ({deploymentId, organizationId}) => ({deploymentId, organizationId});
const resolve = (config, context = scope(e4uProfile)) =>
  resolveEntitlements({...context, mode: 'commercial'}, {load: async () => config});
const available = (policy, classification) => MODULE_REGISTRY
  .filter(entry => entry.classification === classification && policy.availability(entry.id).available)
  .map(entry => entry.id);

test('the full-feature reference profile enables every registered feature', async () => {
  const policy = await resolve(fullFeatureProfile, scope(fullFeatureProfile));
  assert.equal(policy.status, 'configured');
  assert.equal(policy.revision, '1');
  for (const {id} of MODULE_REGISTRY) assert.deepEqual(policy.availability(id), {available: true}, id);
});

test('the E4U profile enables only the approved modules, capabilities and integration', async () => {
  const policy = await resolve(e4uProfile);
  assert.equal(policy.status, 'configured');
  assert.deepEqual(available(policy, 'commercial'), ['org_chart', 'kpi']);
  assert.deepEqual(available(policy, 'supplementary').sort(), [
    'admin.namasaz', 'admin.namasaz.kpi', 'admin.namasaz.org_chart', 'assistant.namayar',
    'core.feedback', 'core.tours', 'kpi.power_bi',
  ]);
  assert.deepEqual(available(policy, 'integration'), ['integration.power_bi']);
  assert.deepEqual(policy.availability('internal.process_access'), {available: true});
});

for (const enabledModules of [['org_chart'], ['kpi'], [], ['process'], ['okr']]) {
  test('independent commercial activation with modules ' + JSON.stringify(enabledModules), async () => {
    const policy = await resolve({
      ...fullFeatureProfile, enabledModules, enabledCapabilities: [], enabledIntegrations: [],
    }, scope(fullFeatureProfile));
    assert.equal(policy.status, 'configured');
    assert.deepEqual(available(policy, 'commercial'), enabledModules);
    assert.deepEqual(available(policy, 'supplementary'), []);
    assert.deepEqual(available(policy, 'core'), MODULE_REGISTRY.filter(entry => entry.classification === 'core').map(entry => entry.id));
  });
}

test('availability and authorization are both required', async () => {
  const policy = await resolve(e4uProfile);
  assert.deepEqual(policy.access('kpi', true), {allowed: true});
  assert.deepEqual(policy.access('kpi', false), {allowed: false, reason: 'user-unauthorized'});
  assert.deepEqual(policy.access('kpi.power_bi', false), {allowed: false, reason: 'user-unauthorized'});
  assert.deepEqual(policy.access('process', true), {allowed: false, reason: 'not-entitled'});
  assert.deepEqual(policy.access('core.accounts', false), {allowed: false, reason: 'user-unauthorized'});
});

const invalidConfigs = [
  ['unknown ID', {entitledModules: ['unknown']}, 'unknown-id'],
  ['duplicate ID', {enabledModules: ['org_chart', 'org_chart']}, 'duplicate-id'],
  ['wrong classification', {enabledModules: ['core.directory']}, 'wrong-classification'],
  ['schema version', {schemaVersion: 999}, 'unsupported-version'],
  ['wrong shape', {enabledCapabilities: 'all'}, 'invalid-config'],
  ['blank revision', {revision: ' '}, 'invalid-config'],
  ['foreign organization', {organizationId: 'another-org'}, 'scope-mismatch'],
  ['foreign deployment', {deploymentId: 'another-deployment'}, 'scope-mismatch'],
  ['client-selected legacy mode', {mode: 'legacy'}, 'invalid-config'],
  ['activation exceeds entitlement', {enabledModules: ['org_chart', 'kpi', 'process']}, 'not-entitled'],
  ['integration dependency', {enabledModules: ['org_chart']}, 'unavailable-dependency'],
  ['supplementary integration dependency', {enabledIntegrations: []}, 'unavailable-dependency'],
  ['supplementary commercial dependency', {enabledCapabilities: ['process.raci']}, 'unavailable-dependency'],
  ['supplementary parent dependency', {enabledCapabilities: ['admin.namasaz.kpi']}, 'unavailable-dependency'],
  ['unrecognized license assertion', {license: {valid: true}}, 'invalid-config'],
];

for (const [name, override, code] of invalidConfigs) {
  test('an invalid commercial configuration fails closed for ' + name, async () => {
    const config = {...e4uProfile, ...override};
    const result = validateEntitlementConfig(config, scope(e4uProfile));
    assert.equal(result.ok, false);
    assert.ok(result.issues.some(issue => issue.code === code));
    const policy = await resolve(config);
    assert.equal(policy.status, 'unavailable');
    assert.equal(policy.revision, null);
    assert.deepEqual(policy.availability('core.directory'), {available: true});
    assert.deepEqual(policy.access('kpi', true), {allowed: false, reason: 'configuration-unavailable'});
  });
}

test('missing configuration and provider failures have explicit outcomes', async () => {
  const context = {...scope(e4uProfile), mode: 'commercial'};
  const missing = await resolveEntitlements(context);
  const failed = await resolveEntitlements(context, {async load() { throw new Error('private provider details'); }});
  assert.equal(missing.issues[0].code, 'missing-config');
  assert.equal(failed.issues[0].code, 'provider-failed');
  assert.doesNotMatch(JSON.stringify(failed.issues), /private provider details/);
  for (const policy of [missing, failed]) assert.deepEqual(available(policy, 'commercial'), []);
});

test('unknown modes and invalid scopes cannot select a policy', async () => {
  for (const context of [
    {...scope(e4uProfile), mode: 'unknown'},
    {...scope(e4uProfile), mode: 'legacy', organizationId: ''},
  ]) {
    const policy = await resolveEntitlements(context, {load: async () => assert.fail('Unexpected provider read')});
    assert.equal(policy.status, 'unavailable');
    assert.equal(policy.issues[0].code, 'invalid-context');
    assert.deepEqual(available(policy, 'commercial'), []);
  }
});

test('legacy compatibility is selected explicitly and still requires user authorization', async () => {
  const policy = await resolveEntitlements({...scope(e4uProfile), mode: 'legacy'}, {
    load: async () => assert.fail('Legacy mode must not read commercial entitlements'),
  });
  assert.equal(policy.status, 'legacy');
  assert.deepEqual(available(policy, 'commercial'), ['org_chart', 'kpi', 'process', 'okr']);
  assert.deepEqual(policy.access('okr', false), {allowed: false, reason: 'user-unauthorized'});
});

test('optional integrations never activate a module or capability automatically', async () => {
  const policy = await resolve({...e4uProfile, enabledCapabilities: ['assistant.namayar']});
  assert.equal(policy.status, 'configured');
  assert.deepEqual(policy.availability('process'), {available: false, reason: 'not-entitled'});
  assert.deepEqual(policy.availability('kpi.power_bi'), {available: false, reason: 'capability-disabled'});
  assert.deepEqual(policy.availability('integration.namayar_remote'), {available: false, reason: 'integration-disabled'});
  assert.deepEqual(policy.availability('assistant.namayar'), {available: true});
});

test('provider scope and policy revisions support deactivation and reactivation without writes', async () => {
  const context = {...scope(e4uProfile), mode: 'commercial'};
  const source = structuredClone({...e4uProfile, license: {reference: 'fixture-reference'}});
  const provider = {async load(requestScope) {
    assert.deepEqual(requestScope, scope(e4uProfile));
    return source;
  }};
  const baseline = structuredClone(source);
  const first = await resolveEntitlements(context, provider);
  assert.deepEqual(source, baseline);

  source.revision = '2';
  source.enabledModules.splice(1, 1);
  source.enabledCapabilities = source.enabledCapabilities.filter(id => id !== 'kpi.power_bi' && id !== 'admin.namasaz.kpi');
  source.enabledIntegrations.length = 0;
  const disabled = await resolveEntitlements(context, provider);
  assert.equal(disabled.revision, '2');
  assert.deepEqual(disabled.availability('kpi'), {available: false, reason: 'organization-disabled'});
  assert.deepEqual(first.availability('kpi'), {available: true});
  assert.equal(first.revision, '1');

  Object.assign(source, structuredClone(baseline), {revision: '3'});
  const reactivated = await resolveEntitlements(context, provider);
  assert.equal(reactivated.revision, '3');
  assert.deepEqual(reactivated.availability('kpi'), {available: true});
  assert.deepEqual(reactivated.access('kpi', false), {allowed: false, reason: 'user-unauthorized'});
});

test('registry validation rejects duplicate IDs, unknown dependencies and required cycles', () => {
  const entry = (id, fields = {}) => ({id, classification: 'commercial', label: id, productAvailable: true, ...fields});
  assert.deepEqual(validateRegistry(MODULE_REGISTRY), []);
  assert.deepEqual(validateRegistry([entry('one'), entry('one')]), [{code: 'duplicate-id', moduleId: 'one'}]);
  assert.deepEqual(validateRegistry([entry('one', {optional: ['missing']})]), [
    {code: 'unknown-dependency', moduleId: 'one', dependency: 'missing'},
  ]);
  assert.deepEqual(validateRegistry([entry('one', {requires: ['two']}), entry('two', {requires: ['one']})]), [
    {code: 'dependency-cycle', moduleId: 'two', dependency: 'one'},
  ]);
  assert.deepEqual(validateRegistry([entry('one', {requires: ['one']})]), [
    {code: 'dependency-cycle', moduleId: 'one', dependency: 'one'},
  ]);
  assert.deepEqual(validateRegistry([
    entry('core', {classification: 'core', requires: ['one']}), entry('one'),
  ]), [{code: 'base-depends-on-optional', moduleId: 'core', dependency: 'one'}]);
});
