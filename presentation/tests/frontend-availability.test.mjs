import assert from 'node:assert/strict';
import test from 'node:test';
import {createAvailability,decideRoute,routeModule,workspaceActive} from '../portal/availability.ts';

const config = {commercial:true,authEnabled:true,moduleAvailability:{process:true,okr:true}};
const data = {organization:{id:'fixture'},user:{role:'ADMIN'},policyGeneration:'2',
  moduleAvailability:{org_chart:true,kpi:true,'kpi.power_bi':true,'assistant.namayar':true,'admin.namasaz':true},
  kpis:[{id:'one'}],nodes:[]};
const permission = {okr:false,reports:true};
const availability = createAvailability(config,data,permission);

test('commercial availability uses the authenticated projection and separates readiness from entitlements', () => {
  assert.equal(availability.generation,'2');
  assert.equal(availability.canView('org_chart'),true);
  assert.equal(availability.canView('kpi'),true);
  assert.equal(availability.canView('process'),false);
  assert.equal(availability.canView('okr'),false);
  for (const id of ['assistant.namayar','admin.namasaz','kpi.power_bi']) {
    assert.equal(availability.entitled(id),true);
    assert.equal(availability.canView(id),false);
  }
  assert.equal(availability.canViewSettings,true);
  assert.equal(availability.canEdit(),false);
});

test('commercial route decisions separate unsupported, missing, unauthorized and invalid destinations', () => {
  assert.equal(routeModule('/kpis?tab=power-bi'),'kpi.power_bi');
  assert.equal(routeModule('/okr/objective/one'),'okr');
  assert.equal(routeModule('/process-governance/apqc'),'process.apqc');
  assert.equal(routeModule('/kpis/one/extra'),undefined);
  assert.equal(decideRoute('/processes/one',availability,data),'module-unavailable');
  assert.equal(decideRoute('/kpis?tab=power-bi',availability,data),'not-operational');
  assert.equal(decideRoute('/kpis/missing',availability,data),'resource-unavailable');
  assert.equal(decideRoute('/kpis/one',availability,data),'allowed');
  assert.equal(decideRoute('/unknown',availability,data),'invalid-route');
  const viewer = {...data,user:{role:'VIEWER'},moduleAvailability:{okr:true}};
  const other = createAvailability(config,viewer,permission);
  assert.equal(decideRoute('/okr',other,viewer),'user-unauthorized');
  assert.equal(decideRoute('/admin',other,viewer),'user-unauthorized');
  assert.equal(workspaceActive('/architecture','/process-map',true),true);
});

test('loading and missing commercial configuration stay closed while shared home remains available', () => {
  assert.equal(decideRoute('/kpis',createAvailability(config,null,permission),null),'loading');
  assert.equal(decideRoute('/kpis',createAvailability(config,null,permission,'failed'),null),'configuration-unavailable');
  const empty = {...data,moduleAvailability:{}};
  const restricted = createAvailability(config,empty,permission,'restricted');
  assert.equal(decideRoute('/dashboard',restricted,empty),'allowed');
  assert.equal(decideRoute('/kpis',restricted,empty),'configuration-unavailable');
  const legacy = createAvailability({demoManagement:true},data,{okr:true,reports:true});
  assert.equal(legacy.canView('process'),true);
  assert.equal(legacy.canView('kpi.power_bi'),true);
  assert.equal(legacy.canEdit(),true);
});
