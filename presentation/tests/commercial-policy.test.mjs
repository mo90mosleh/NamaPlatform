import assert from 'node:assert/strict';
import test from 'node:test';
import {compileEntitlementPublication} from '../server/entitlement-publication.ts';
import {e4uProfile, fullFeatureProfile} from './fixtures/entitlement-profiles.ts';

test('publication compiles a scoped registry decision and excludes license metadata', async () => {
  for (const profile of [e4uProfile,fullFeatureProfile]) {
    const publication = await compileEntitlementPublication({...profile, mode:'commercial'}, async () =>
      ({...profile, license:{reference:'private license reference'}}));
    assert.equal(publication.status,'configured');
    assert.equal(publication.modules.kpi,true);
    assert.equal(publication.modules.process,profile.enabledModules.includes('process'));
    assert.equal(publication.modules.okr,profile.enabledModules.includes('okr'));
    assert.equal(publication.modules['core.directory'],true);
    assert.doesNotMatch(JSON.stringify(publication),/private license/);
  }
});

test('missing, corrupt or foreign configurations produce a closed publication', async () => {
  for (const source of [async () => null, async () => {throw Error('private detail');},
    async () => fullFeatureProfile, async () => ({...e4uProfile, enabledModules:['okr']})]) {
    const publication = await compileEntitlementPublication({...e4uProfile, mode:'commercial'}, source);
    assert.equal(publication.status,'unavailable');
    assert.deepEqual(publication.modules,{});
    assert.ok(publication.issues.length);
    assert.doesNotMatch(JSON.stringify(publication),/private detail/);
  }
  const legacy = await compileEntitlementPublication({...e4uProfile, mode:'legacy'}, async () => assert.fail());
  assert.equal(legacy.status,'legacy');
  assert.equal(legacy.modules.okr,true);
});
