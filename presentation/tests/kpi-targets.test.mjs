import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {measurementPeriodBounds, latestPerPeriod} from '../portal/kpi-periods.ts';
import {appendKpiTargetRevision, evaluateKpiAchievement, resolveKpiTarget} from '../portal/kpi-targets.ts';
import {reviewLegacyKpiTargets} from '../portal/okr/kpi-target-review.ts';
import {activeKpiTargets} from '../portal/okr/kpi-targets.ts';
import {keyResultProgress, registerCheckIn, withKeyResult} from '../portal/okr/model.ts';
import {kpiOrganization} from '../portal/kpi-organization.ts';
import {moduleAvailable, projectModuleAvailability, resolveEntitlements} from '../modular-core/entitlements.ts';
import {e4uProfile, fullFeatureProfile} from './fixtures/entitlement-profiles.ts';

const kpi = {id: 'sales', frequency: 'monthly', preferred_direction: 'HIGHER', target_value: 80, unit: '%'};
const period = date => ({kpiId: kpi.id, ...measurementPeriodBounds(date, kpi.frequency)});
const revision = (value, direction = 'HIGHER') => ({value, direction, actor: 'fixture', savedAt: '2026-11-15T12:00:00Z'});

test('target ranges reuse the existing Persian and weekly measurement buckets', () => {
  assert.deepEqual(measurementPeriodBounds('2026-03-21', 'monthly'), {start:'2026-03-21', end:'2026-04-20'});
  assert.deepEqual(measurementPeriodBounds('2026-03-21', 'quarter'), {start:'2026-03-21', end:'2026-06-21'});
  assert.deepEqual(measurementPeriodBounds('2026-03-21', 'annual'), {start:'2026-03-21', end:'2027-03-20'});
  assert.deepEqual(measurementPeriodBounds('2026-03-22', 'weekly'), {start:'2026-03-21', end:'2026-03-27'});
  assert.deepEqual(measurementPeriodBounds('2026-03-22', 'daily'), {start:'2026-03-22', end:'2026-03-22'});
  assert.throws(() => measurementPeriodBounds('2026-02-31', 'monthly'));
});

test('standalone target revisions and different measurement periods survive a storage round trip', () => {
  const prior = period('2026-10-15');
  const current = period('2026-11-15');
  const first = appendKpiTargetRevision([], prior, revision(90), 0);
  const twoPeriods = appendKpiTargetRevision(first, current, revision(100), 0);
  const updated = appendKpiTargetRevision(twoPeriods, current, revision(110), 1);
  const restored = JSON.parse(JSON.stringify(updated));
  assert.equal(first.length, 1);
  assert.deepEqual(restored[1].revisions.map(item => item.value), [100, 110]);
  assert.equal(resolveKpiTarget(kpi, restored, '2026-10-15').value, 90);
  assert.equal(resolveKpiTarget(kpi, restored, '2026-11-15').value, 110);
  assert.deepEqual(resolveKpiTarget(kpi, restored, '2026-01-15'), {value:80, direction:'HIGHER', source:'definition'});
  assert.equal(resolveKpiTarget({...kpi, target_value:null}, restored, '2026-01-15'), null);
});

test('overlap, stale edits and invalid numbers cannot overwrite an existing target', () => {
  const current = period('2026-11-15');
  const saved = appendKpiTargetRevision([], current, revision(100), 0);
  const original = JSON.stringify(saved);
  assert.throws(() => appendKpiTargetRevision(saved, current, revision(90), 0), /تغییر کرده/);
  assert.throws(() => appendKpiTargetRevision(saved, {...current, start:'2026-11-01'}, revision(90), 1), /هم‌پوشان/);
  assert.throws(() => appendKpiTargetRevision(saved, current, revision(Infinity), 1), /بررسی/);
  assert.equal(JSON.stringify(saved), original);
  assert.equal(resolveKpiTarget(kpi, [...saved, ...saved], '2026-11-15'), null);
});

test('achievement evaluates the latest actual in each historical period against its own target', () => {
  const targets = [
    { ...period('2026-10-15'), revisions: [revision(80)] },
    { ...period('2026-11-15'), revisions: [revision(100)] },
  ];
  const actuals = [{date:'2026-10-12', value:50}, {date:'2026-10-15', value:84}, {date:'2026-11-15', value:70}];
  const history = latestPerPeriod(actuals, kpi.frequency).map(({row}) =>
    evaluateKpiAchievement(row.value, resolveKpiTarget(kpi, targets, row.date)));
  assert.deepEqual(history, [{achieved:true, percent:105}, {achieved:false, percent:70}]);
  assert.deepEqual(evaluateKpiAchievement(20, {value:10, direction:'LOWER'}), {achieved:false, percent:50});
  assert.deepEqual(evaluateKpiAchievement(0, {value:10, direction:'LOWER'}), {achieved:true, percent:null});
  assert.deepEqual(evaluateKpiAchievement(-5, {value:0, direction:'LOWER'}), {achieved:true, percent:null});
  assert.equal(evaluateKpiAchievement(10, resolveKpiTarget({...kpi, preferred_direction:'TARGET_RANGE'}, [], '2026-11-15')), null);
});

test('historical review flags overlapping KRs, differing units and existing KPI targets without importing data', () => {
  const cycles = [
    {id:'old', status:'CLOSED', startDate:'2026-03-21', endDate:'2026-06-21'},
    {id:'next', status:'ACTIVE', startDate:'2026-06-20', endDate:'2026-09-22'},
  ];
  const objectives = [{id:'obj1', cycleId:'old'}, {id:'obj2', cycleId:'next'}];
  const keyResults = [
    {id:'a', objectiveId:'obj1', kpiId:kpi.id, target:100, baseline:50, current:75, unit:'%'},
    {id:'b', objectiveId:'obj1', kpiId:kpi.id, target:100, unit:'%'},
    {id:'c', objectiveId:'obj2', kpiId:kpi.id, target:200, unit:'units'},
    {id:'d', objectiveId:'missing', kpiId:'orphan', target:40, unit:'%'},
  ];
  const portfolio = {cycles, objectives, keyResults, checkins:[]};
  const targets = [{...period('2026-05-15'), revisions:[revision(90)]}];
  const original = structuredClone({portfolio, targets});
  const result = reviewLegacyKpiTargets(portfolio, [kpi], targets);
  assert.deepEqual(result[0].overlappingKeyResults, ['b', 'c']);
  assert.ok(result[0].issues.includes('different-period-target'));
  assert.ok(result[2].issues.includes('unit-mismatch'));
  assert.ok(result[2].issues.includes('different-kr-values'));
  assert.deepEqual(result[3].issues, ['missing-kpi', 'invalid-period']);
  assert.deepEqual(reviewLegacyKpiTargets(portfolio, [kpi], targets), result);
  assert.ok(result.every(row => row.disposition === 'retain-as-okr-reference'));
  assert.deepEqual({portfolio, targets}, original);
  assert.equal(keyResultProgress(keyResults[0]), 50);
  assert.deepEqual(activeKpiTargets(portfolio, '2026-06-20').get(kpi.id), [200]);
  assert.deepEqual(activeKpiTargets({...portfolio, cycles:cycles.map(row => ({...row,status:'ACTIVE'}))}, '2026-06-20').get(kpi.id), [100, 200]);
});

test('KPI-only, E4U and full-feature projections retain shared ownership and existing process relationships', async () => {
  const data = JSON.parse(readFileSync(new URL('../data/nama-demo.json', import.meta.url), 'utf8'));
  const department = data.kpiOrgLinks.find(link => link.org_unit_id);
  const position = data.kpiOrgLinks.find(link => link.position_id);
  const originalLinks = structuredClone(data.links);
  const kpiOnly = {...e4uProfile, entitledModules:['kpi'], enabledModules:['kpi'],
    enabledCapabilities:['kpi.power_bi'], enabledIntegrations:['integration.power_bi']};
  for (const profile of [kpiOnly, e4uProfile, fullFeatureProfile]) {
    const policy = await resolveEntitlements({...profile, mode:'commercial'}, {load: async () => profile});
    assert.equal(policy.status, 'configured');
    const availability = projectModuleAvailability(policy);
    assert.equal(moduleAvailable(availability, 'org_chart'), profile.enabledModules.includes('org_chart'));
    assert.equal(moduleAvailable(availability, 'okr'), profile.enabledModules.includes('okr'));
    assert.ok(moduleAvailable(availability, 'core.directory'));
    assert.ok(moduleAvailable(availability, 'kpi.power_bi'));
    assert.equal(policy.access('kpi.power_bi', false).allowed, false);
    assert.equal(kpiOrganization(data, department.kpi_id).scope, 'DEPARTMENT');
    assert.equal(kpiOrganization(data, position.kpi_id).scope, 'POSITION');
    assert.deepEqual(data.links, originalLinks);
  }
  assert.equal(moduleAvailable(undefined, 'okr'), true);
  assert.equal(moduleAvailable({}, 'okr'), false);
});

test('a manual OKR key result can be updated with no KPI resource or link', () => {
  const blank = {cycles:[], objectives:[{id:'objective'}], keyResults:[], checkins:[]};
  const kr = {id:'manual', objectiveId:'objective', title:'Document review', baseline:0,
    target:10, current:0, kpiId:null, unit:'reviews', weight:1};
  const portfolio = withKeyResult(blank, kr);
  const updated = registerCheckIn(portfolio, {keyResultId:kr.id, value:4, note:'First review'}, '2026-11-15T12:00:00Z');
  assert.equal(updated.keyResults[0].kpiId, null);
  assert.equal(keyResultProgress(updated.keyResults[0]), 40);
  assert.equal(updated.checkins.length, 1);
  assert.deepEqual([...activeKpiTargets(updated)], []);
});
