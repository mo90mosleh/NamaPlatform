import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, sep} from 'node:path';
import {chromium, expect} from '@playwright/test';
import {compileEntitlementPublication} from '../server/entitlement-publication.ts';
import {e4uProfile, fullFeatureProfile} from './fixtures/entitlement-profiles.ts';
import {isoToJalaliInput, normalizePersianDigits} from '../portal/persian-dates.ts';

const rest = new URL(process.env.NAMA_TEST_REST);
assert.equal(rest.hostname,'127.0.0.1');
const container = process.env.NAMA_TEST_PG_CONTAINER;
assert.match(container,/^[0-9a-f]{64}$/);
const deploymentId = 'commercial-fixture';
const organizationId = 'a0000000-0000-4000-8000-000000000001';
const orgUnit = 'e0000000-0000-4000-8000-000000000001';
const historicKpi = 'd0000000-0000-4000-8000-000000000001';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function session(index, label) {
  const sub = 'b0000000-0000-4000-8000-00000000000'+index;
  const session_id = 'c0000000-0000-4000-8000-00000000000'+index;
  const exp = Math.floor(Date.now()/1000)+3600;
  const unsigned = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({role:'authenticated',sub,session_id,exp});
  const signature = createHmac('sha256',process.env.NAMA_TEST_JWT_SECRET).update(unsigned).digest('base64url');
  return {access_token:unsigned+'.'+signature,refresh_token:'fixture-refresh',expires_at:exp,token_type:'bearer',
    user:{id:sub,email:label+'@example.test',role:'authenticated',aud:'authenticated',app_metadata:{},user_metadata:{}}};
}
const admin = session(1,'admin'), viewer = session(2,'viewer'), outsider = session(3,'outsider');
function request(path, who, args) {
  return fetch(new URL(path,rest), {method:args===undefined?'GET':'POST',signal:AbortSignal.timeout(8000),
    headers:{...(who && {authorization:'Bearer '+who.access_token}),'content-type':'application/json'},
    body:args===undefined?undefined:JSON.stringify(args)});
}
const snapshot = who => request('/rpc/nama_commercial_snapshot',who,{});
function sql(input) {
  const result = spawnSync('docker',['exec','-i',container,'psql','-q','-v','ON_ERROR_STOP=1','-U','postgres'],{input,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
}
let generation = 0;
async function publish(profile, mode = 'commercial') {
  const scope = {deploymentId,organizationId,mode};
  const source = profile && {...profile,deploymentId,organizationId,revision:String(generation+1)};
  const publication = await compileEntitlementPublication(scope, async () => source);
  const sqlString = value => value === null ? 'null' : "'" + value.replaceAll("'","''") + "'";
  sql('select nama_commercial.publish_policy('+
    [sqlString(deploymentId),sqlString(organizationId),generation,sqlString(publication.status),
      sqlString(publication.revision),sqlString(JSON.stringify(publication.modules))].join(',')+');');
  generation++;
}
async function data(who) {
  const response = await snapshot(who);
  assert.equal(response.status,200,await response.clone().text());
  assert.equal(response.headers.get('cache-control'),'no-store, private');
  return response.json();
}

assert.equal((await snapshot()).status,401);
assert.equal((await snapshot(outsider)).status,403);
assert.equal((await data(admin)).kpiMonitoring,null);
await publish({...e4uProfile, enabledModules:['okr']});
assert.equal((await data(admin)).kpiMonitoring,null);
await publish(e4uProfile);
let payload = await data(admin);
assert.equal(payload.nodes.length,0);
assert.equal(payload.links.length,0);
assert.equal(payload.okr,null);
assert.equal(payload.policyGeneration,String(generation));
for (const path of ['/process_nodes','/nama_demo_okr','/legacy_process_view','/rpc/nama_demo_authenticated_snapshot']) {
  assert.ok(!(await request(path,admin)).ok,'Restricted REST path returned success '+path);
}
assert.ok(!(await fetch(new URL('/process_nodes',rest),{method:'PATCH',headers:{
  authorization:'Bearer '+admin.access_token,'content-type':'application/json'},body:'{"name":"blocked"}'})).ok);
assert.equal((await request('/rpc/nama_commercial_save_kpi',viewer,{p_profile:{name:'Unauthorized'}})).status,403);

const response = await request('/rpc/nama_commercial_save_kpi',admin,{p_profile:{
  name:'Shared KPI',code:'SHARED',org_unit_id:orgUnit,readiness_status:'READY',frequency:'ماهانه'}});
assert.equal(response.status,200,await response.clone().text());
const kpiId = await response.json();
const record = (who, kind, value, expected) => request('/rpc/nama_commercial_record_kpi',who,
  {p_kpi:kpiId,p_kind:kind,p_start:'2026-03-15',p_end:'2026-03-15',p_value:value,p_expected:expected,
    ...(kind==='target' && {p_direction:'HIGHER'})});
assert.equal((await record(admin,'target',85,0)).status,200);
assert.equal((await record(viewer,'actual',90,0)).status,403);
assert.equal((await record(admin,'actual',80,0)).status,200);
const edits = await Promise.all([record(admin,'actual',95,1),record(admin,'actual',96,1)]);
assert.deepEqual(edits.map(res=>res.status).sort(),[200,409]);
assert.equal((await data(viewer)).kpiMonitoring.measurements.find(row=>row.kpiId===kpiId).revisions.length,2);

const kpiOnly = {...e4uProfile,entitledModules:['kpi'],enabledModules:['kpi'],enabledCapabilities:[],enabledIntegrations:[]};
await publish(kpiOnly);
payload = await data(viewer);
assert.equal(payload.moduleAvailability.org_chart,false);
assert.equal(payload.positions.length,1);
assert.ok(payload.kpis.find(kpi=>kpi.id===kpiId));
await publish({...kpiOnly,entitledModules:['org_chart'],enabledModules:['org_chart']});
assert.equal((await data(admin)).kpiMonitoring,null);
assert.equal((await record(admin,'target',100,1)).status,403);
await publish(fullFeatureProfile);
payload = await data(admin);
assert.equal(payload.nodes.length,2);
assert.equal(payload.links[0].kpi_id,historicKpi);
assert.equal(payload.okr.portfolio.keyResults[0].kpiId,historicKpi);
assert.equal((await data(viewer)).nodes.length,1);
assert.equal((await data(viewer)).okr,null);
await publish(null,'legacy');
assert.equal((await data(admin)).nodes.length,2);
await publish(e4uProfile);
assert.equal((await data(viewer)).kpiMonitoring.targets[0].revisions[0].value,85);
console.log('Real PostgREST passed: JWT scope, grants, snapshots, six policy modes, shared KPI history and concurrent edit rejection.');

const root = resolve('pages');
const gateway = createServer(async (req,res) => {
  try {
    const path = new URL(req.url,'http://127.0.0.1').pathname;
    if (path.startsWith('/rest/v1/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const response = await fetch(new URL(path.slice('/rest/v1'.length),rest),{
        method:req.method,signal:AbortSignal.timeout(8000),headers:{authorization:req.headers.authorization ?? '', 'content-type':'application/json'},
        ...(req.method!=='GET' && {body:Buffer.concat(chunks)}),
      });
      res.writeHead(response.status,{'content-type':'application/json','cache-control':'no-store'});
      res.end(await response.text());
      return;
    }
    const asset = resolve(root,'.'+(path==='/'?'/index.html':path));
    if (!asset.startsWith(root+sep)) {res.writeHead(404).end();return;}
    const bytes = await readFile(asset);
    if (asset.endsWith('.html')) {
      const url = 'http://127.0.0.1:'+gateway.address().port;
      const config = {commercial:true,authEnabled:true,mode:'public',url,publishableKey:'fixture-public',adminUrl:'/login'};
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
      res.end(bytes.toString().replace(/(window\.__PORTAL_CONFIG__=)\{[^;]*\}(;)/,(_,prefix,suffix)=>prefix+JSON.stringify(config)+suffix));
    } else {
      const type = asset.endsWith('.js')?'application/javascript':asset.endsWith('.css')?'text/css':'application/octet-stream';
      res.writeHead(200,{'content-type':type}).end(bytes);
    }
  } catch {res.writeHead(404).end();}
});
await new Promise(ok=>gateway.listen(0,'127.0.0.1',ok));
const browser = await chromium.launch({executablePath:process.env.NAMA_CHROMIUM_PATH || '/usr/bin/chromium'});
try {
  const context = who => browser.newContext().then(async context => {
    await context.addInitScript(session => {
      if(!localStorage.getItem('nama-commercial-auth-v1')) localStorage.setItem('nama-commercial-auth-v1',JSON.stringify(session));
    },who);
    return context;
  });
  const url = 'http://127.0.0.1:'+gateway.address().port;
  const editor = await (await context(admin)).newPage();
  const reader = await (await context(viewer)).newPage();
  await editor.clock.setFixedTime(new Date('2026-05-15T12:00:00Z'));
  await editor.goto(url+'/#/kpis?tab=profiles');
  await editor.getByRole('button',{name:'تعریف شاخص',exact:true}).click();
  const definition = editor.getByRole('dialog',{name:'تعریف شاخص'});
  for (const [label,value] of [
    ['نام شاخص','Browser KPI'],['کد شاخص','BROWSER'],['تعریف شاخص','Browser acceptance'],
    ['فرمول محاسبه','Actual'],['واحد سنجش','درصد'],['تناوب','ماهانه'],
  ]) await definition.getByLabel(label,{exact:true}).fill(value);
  await definition.getByLabel('آمادگی داده').selectOption('READY');
  await definition.getByLabel('سمت مرتبط').selectOption('e0000000-0000-4000-8000-000000000002');
  await definition.getByRole('button',{name:'ذخیره',exact:true}).click();
  const profileLink = editor.getByRole('link',{name:'Browser KPI'});
  await expect(profileLink).toBeVisible();
  const detail = await profileLink.getAttribute('href');
  const browserKpi = detail.split('/').at(-1);
  await editor.getByRole('button',{name:'هدف‌های شاخص'}).click();
  const dialog = editor.getByRole('dialog',{name:'هدف‌های شاخص'});
  await dialog.getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
  await dialog.getByLabel('تاریخ دورهٔ هدف').fill(isoToJalaliInput('2026-05-15'));
  await dialog.getByLabel('مقدار هدف').fill('120');
  await dialog.getByRole('button',{name:'ذخیرهٔ هدف'}).click();
  await expect(dialog.getByRole('status')).toContainText('هدف دوره ذخیره شد');
  await editor.keyboard.press('Escape');
  await editor.getByRole('button',{name:'ثبت مقادیر'}).click();
  const actual = editor.locator('form.kpi-form');
  await actual.getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
  await actual.locator('.kpi-date-picker summary').click();
  const day = Number(normalizePersianDigits(isoToJalaliInput('2026-05-15')).split('/').at(-1));
  await actual.getByRole('button',{name:new RegExp('^'+new Intl.NumberFormat('fa-IR').format(day)+' ')}).click();
  await actual.getByLabel(/مقدار واقعی/).fill('132');
  await actual.getByRole('button',{name:'ثبت مقدار',exact:true}).click();
  await expect(editor.getByRole('status')).toContainText('مقدار شاخص ذخیره شد');
  await reader.goto(url+'/'+detail);
  await expect(reader.getByRole('heading',{name:'آخرین مقدار ثبت‌شده'})).toBeVisible();
  await expect(reader.getByText('۱۳۲ درصد',{exact:true})).toBeVisible();
  await editor.getByRole('button',{name:'هدف‌های شاخص'}).click();

  await reader.goto(url+'/#/kpis?tab=profiles');
  await reader.getByRole('button',{name:'هدف‌های شاخص'}).click();
  const history = reader.getByRole('dialog',{name:'هدف‌های شاخص'});
  await history.getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
  await expect(history.locator('summary').first()).toContainText('۱۲۰');
  await reader.reload();
  await reader.getByRole('button',{name:'هدف‌های شاخص'}).click();
  await history.getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
  await expect(history.locator('summary').first()).toContainText('۱۲۰');
  assert.equal(await reader.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith('nama-kpi-monitoring-v1:'))),false);

  // Simulate entitlement deactivation after the editor loaded the form.
  await dialog.getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
  await publish({...kpiOnly,entitledModules:['org_chart'],enabledModules:['org_chart']});
  await dialog.getByLabel('تاریخ دورهٔ هدف').fill(isoToJalaliInput('2026-07-15'));
  await dialog.getByLabel('مقدار هدف').fill('180');
  await dialog.getByRole('button',{name:'ذخیرهٔ هدف'}).click();
  await expect(dialog.getByRole('alert')).toContainText('دسترسی لازم');
  await expect(dialog.getByLabel('مقدار هدف')).toHaveValue('180');
  await publish(e4uProfile);
  assert.equal((await data(viewer)).kpiMonitoring.targets.length,2);
  console.log('Chromium passed: independent authorized contexts, reload and denied write retains draft without local fallback.');
} finally {
  await browser.close();
  gateway.close();
}
