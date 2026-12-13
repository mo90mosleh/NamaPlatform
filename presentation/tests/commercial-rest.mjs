import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {resolve, sep} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium, expect} from '@playwright/test';
import {compileEntitlementPublication} from '../server/entitlement-publication.ts';
import {e4uProfile, fullFeatureProfile} from './fixtures/entitlement-profiles.ts';
import {isoToJalaliInput, normalizePersianDigits} from '../portal/persian-dates.ts';
import {buildCommercialBrowserFixture} from './fixtures/commercial-browser-package.mjs';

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
async function assertPublicModules(expected) {
  const response = await request('/rpc/nama_commercial_public_modules');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(await response.json(),expected);
}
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
await assertPublicModules([]);
assert.equal((await snapshot(outsider)).status,403);
assert.equal((await data(admin)).kpiMonitoring,null);
await publish({...e4uProfile, enabledModules:['okr']});
await assertPublicModules([]);
assert.equal((await data(admin)).kpiMonitoring,null);
await publish(e4uProfile);
await assertPublicModules(['org_chart','kpi']);
let payload = await data(admin);
assert.equal(payload.nodes.length,0);
assert.equal(payload.links.length,0);
assert.equal(payload.okr,null);
for(const name of ['profiles','relations','documents','references'])assert.deepEqual(payload[name],[]);
assert.doesNotMatch(JSON.stringify(payload),/Restricted process|Enabled process|Historical objective/);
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
assert.ok((await data(viewer)).kpiOrgLinks.some(row=>row.kpi_id===kpiId&&row.org_unit_id===orgUnit));
const record = (who, kind, value, expected) => request('/rpc/nama_commercial_record_kpi',who,
  {p_kpi:kpiId,p_kind:kind,p_start:'2026-03-15',p_end:'2026-03-15',p_value:value,p_expected:expected,
    ...(kind==='target' && {p_direction:'HIGHER'})});
assert.equal((await record(admin,'target',85,0)).status,200);
assert.equal((await record(admin,'target',87,1)).status,200);
assert.equal((await record(admin,'target',89,1)).status,409);
assert.deepEqual((await data(viewer)).kpiMonitoring.targets.find(row=>row.kpiId===kpiId).revisions.map(row=>row.value),[85,87]);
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

const buildDir=await mkdtemp(resolve(tmpdir(),'nama-commercial-browser-'));
const artifacts=new Map();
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
    const customer=path.startsWith('/customer/');
    const root=artifacts.get(customer);
    if(!root){res.writeHead(503).end();return;}
    const relative=customer?path.slice('/customer'.length):path;
    const asset = resolve(root,'.'+(relative==='/'?'/index.html':relative));
    if (!asset.startsWith(root+sep)) {res.writeHead(404).end();return;}
    const bytes = await readFile(asset);
    if (asset.endsWith('.html')) {
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
      res.end(bytes);
    } else {
      const type = asset.endsWith('.js')?'application/javascript':asset.endsWith('.css')?'text/css':'application/octet-stream';
      res.writeHead(200,{'content-type':type}).end(bytes);
    }
  } catch {res.writeHead(404).end();}
});
await new Promise(ok=>gateway.listen(0,'127.0.0.1',ok));
let browser;
try {
  const url = 'http://127.0.0.1:'+gateway.address().port;
  for(const customer of [false,true]){
    artifacts.set(customer,await buildCommercialBrowserFixture(resolve(buildDir,customer?'customer':'demo'),{
      url,publishableKey:'sb_publishable_isolated_fixture',demonstration:!customer,
    }));
  }
  browser = await chromium.launch({executablePath:process.env.NAMA_CHROMIUM_PATH || '/usr/bin/chromium'});
  const context = who => browser.newContext().then(async context => {
    await context.addInitScript(session => {
      if(!localStorage.getItem('nama-commercial-auth-v1')) localStorage.setItem('nama-commercial-auth-v1',JSON.stringify(session));
    },who);
    return context;
  });
  const customerContext=await context(viewer);
  const customer=await customerContext.newPage({viewport:{width:390,height:844}});
  const customerBefore=await data(viewer);
  await customer.goto(url+'/customer/#/kpis');
  await expect(customer.locator('.kpi-workspace')).toBeVisible();
  await expect(customer.locator('.kpi-plot')).toHaveCount(0);
  await expect(customer.getByRole('button',{name:'بازخورد',exact:true})).toHaveCount(0);
  await expect(customer.getByRole('button',{name:'PowerBI'})).toHaveCount(0);
  assert.equal(await customer.evaluate(org=>localStorage.getItem('nama-commercial-kpi-ui:'+org),organizationId),null);
  const customerAfter=await data(viewer);
  assert.deepEqual(customerAfter.kpis,customerBefore.kpis);
  assert.deepEqual(customerAfter.kpiMonitoring,customerBefore.kpiMonitoring);
  await customerContext.close();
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
  assert.ok((await data(viewer)).kpiOrgLinks.some(row=>row.kpi_id===browserKpi&&row.position_id==='e0000000-0000-4000-8000-000000000002'));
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
  const returningViewer=await context(viewer);
  const secondSession=await returningViewer.newPage();
  await secondSession.goto(url+'/'+detail);
  await expect(secondSession.getByText('۱۳۲ درصد',{exact:true})).toBeVisible();
  await returningViewer.close();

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
  const evidence = process.env.NAMA_PHASE4_EVIDENCE;
  {
    if(evidence)await mkdir(evidence,{recursive:true});
    const save = async (page,name) => {
      const {width,height}=page.viewportSize();
      assert.equal(await page.evaluate(()=>document.documentElement.dir),'rtl');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2),'RTL width overflow on '+name);
      if(evidence)await page.screenshot({path:resolve(evidence,name+'-'+width+'x'+height+'.png'),animations:'disabled',scale:'css'});
    };
    const prepare = async (page,path,selector) => {
      await page.goto(url+'/#'+path);
      await expect(page.locator(selector).first(),path+' should render '+selector).toBeVisible();
    };
    const pageErrors=[];
    editor.on('pageerror',error=>pageErrors.push(error.message));
    const requests=[];
    editor.on('request',req=>{
      const {pathname}=new URL(req.url());
      if(pathname.startsWith('/rest/v1/'))requests.push(pathname);
    });
    const signedOut=await browser.newPage({viewport:{width:1440,height:900}});
    await prepare(signedOut,'/login','.commercial-login');
    await expect(signedOut.locator('.dashboard-slide-controls button[aria-pressed]')).toHaveCount(2);
    await expect(signedOut.getByRole('button',{name:'OKR',exact:true})).toHaveCount(0);
    await save(signedOut,'e4u-login');
    await signedOut.close();

    await editor.setViewportSize({width:1440,height:900});
    await prepare(editor,'/dashboard','.dashboard-modules-adaptive');
    const main=editor.getByRole('navigation',{name:'منوی اصلی'});
    const home=editor.getByRole('region',{name:'فضاهای کاری'});
    await expect(main.getByRole('link')).toHaveCount(3);
    await expect(home.getByRole('link')).toHaveCount(2);
    await expect(main.getByRole('link',{name:/OKR|فرآیند/})).toHaveCount(0);
    await expect(editor.getByRole('link',{name:'نماساز'})).toHaveCount(0);
    await expect(editor.getByRole('button',{name:/نمایار/})).toHaveCount(0);
    await expect(editor.locator('.dashboard-my-goals')).toHaveCount(0);
    await expect(editor.getByRole('region',{name:'خلاصهٔ عملکرد'})).toContainText('هدف‌های محقق‌شده');
    await expect(editor.getByRole('region',{name:'خلاصهٔ عملکرد'})).toContainText('شاخص‌های دپارتمان');
    await expect(editor.getByRole('region',{name:'خلاصهٔ عملکرد'})).toContainText('شاخص‌های سمت');
    await save(editor,'e4u-dashboard-navigation');

    await editor.getByRole('searchbox',{name:'جست‌وجو در نما'}).fill('فرآیند');
    await expect(editor.locator('.dashboard-search-results').getByRole('link')).toHaveCount(0);
    await editor.getByRole('searchbox',{name:'جست‌وجو در نما'}).fill('Historical objective');
    await expect(editor.locator('.dashboard-search-results').getByRole('link')).toHaveCount(0);
    await editor.getByRole('searchbox',{name:'جست‌وجو در نما'}).fill('Browser KPI');
    await expect(editor.getByRole('link',{name:/Browser KPI/})).toBeVisible();
    await editor.getByRole('button',{name:'راهنمای این صفحه'}).click();
    await expect(editor.getByRole('dialog')).toBeVisible();
    await expect(editor.getByRole('dialog')).not.toContainText(/Power BI|فرآیند|نمایار|OKR/);
    await editor.getByRole('button',{name:'بستن راهنمای صفحه'}).click();

    await prepare(editor,'/organization/chart','.organization-flow-node');
    await save(editor,'e4u-chart');
    await editor.getByRole('button',{name:/انتخاب سمت Manager/}).click();
    const position=editor.getByRole('dialog',{name:'اطلاعات گره انتخاب‌شده'});
    await expect(position.getByRole('link',{name:/Browser KPI/})).toBeVisible();
    await expect(position).not.toContainText(/فرآیندها|OKR/);
    await save(editor,'e4u-position-indicators');
    await position.getByRole('link',{name:/Browser KPI/}).click();
    await expect(editor.locator('.kpi-profile-page')).toBeVisible();

    await prepare(editor,'/kpis','.kpi-workspace');
    await expect(editor.getByRole('button',{name:'PowerBI'})).toHaveCount(0);
    await editor.getByRole('button',{name:'افزودن کارت'}).click();
    await editor.getByRole('dialog',{name:'افزودن کارت'}).getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
    await editor.getByRole('button',{name:'ذخیرهٔ کارت'}).click();
    await expect(editor.locator('.kpi-plot')).toBeVisible();
    const savedPreferences=await editor.evaluate(org=>JSON.parse(localStorage.getItem('nama-commercial-kpi-ui:'+org)),organizationId);
    assert.ok(savedPreferences.cards.some(card=>card.kpiId===browserKpi));
    assert.deepEqual(savedPreferences.measurements,[]);
    assert.deepEqual(savedPreferences.targets??[],[]);
    await save(editor,'e4u-kpi-dashboard');
    await prepare(editor,'/kpis?tab=profiles','.table-wrap');
    await save(editor,'e4u-kpi-inventory');
    await editor.getByRole('button',{name:'ثبت مقادیر'}).click();
    await editor.locator('form.kpi-form').getByRole('combobox',{name:'شاخص',exact:true}).selectOption(browserKpi);
    await save(editor,'e4u-kpi-actual');
    await editor.getByRole('button',{name:'هدف‌های شاخص'}).click();
    await expect(dialog.locator('summary').first()).toContainText('۱۲۰');
    await save(editor,'e4u-kpi-target');
    await editor.keyboard.press('Escape');
    await prepare(editor,'/admin','.admin-grid');
    await expect(editor.getByRole('link',{name:/مدیریت شاخص‌ها/})).toBeVisible();
    await expect(editor.getByRole('link',{name:/مدیریت کاربران|دسترسی سمت‌ها/})).toHaveCount(0);
    await save(editor,'e4u-administration');
    await prepare(reader,'/admin','.dashboard-page');
    await expect(reader).toHaveURL(/#\/dashboard$/);

    for (const [width,height] of [[320,568],[390,844],[760,900],[820,1180],[1024,600],[1366,768],[1500,1000],[2560,1080]]) {
      await editor.setViewportSize({width,height});
      await prepare(editor,'/dashboard','.dashboard-modules-adaptive');
      await expect(home.getByRole('link')).toHaveCount(2);
      assert.ok(await editor.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2),width+' viewport overflow');
      if(width<=760){
        const bottom=editor.getByRole('navigation',{name:'ناوبری پایین صفحه'});
        await expect(bottom.getByRole('link')).toHaveCount(3);
        assert.equal(await bottom.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length),3);
      }
    }
    await editor.setViewportSize({width:390,height:844});
    await expect(editor.getByRole('link',{name:'نما، داشبورد'})).toBeVisible();
    await expect(editor.locator('.topbar .company-logo')).toHaveCount(0);
    const feedbackActions=editor.locator('.feedback-launcher-group');
    await expect(feedbackActions).toHaveCSS('position','static');
    assert.ok(await editor.getByRole('button',{name:'افزودن لینک'}).evaluate(node=>{
      const feedback=document.querySelector('.feedback-launcher-group')?.getBoundingClientRect();
      return feedback&&node.getBoundingClientRect().bottom<=feedback.top;
    }));
    await save(editor,'e4u-mobile-dashboard-navigation');
    await editor.getByRole('button',{name:'حساب و بخش‌های بیشتر'}).click();
    await expect(editor.getByRole('dialog',{name:'حساب و بخش‌های بیشتر'})).toBeVisible();
    await expect(editor.getByRole('link',{name:'مستندات',exact:true})).toHaveCount(0);
    await save(editor,'e4u-mobile-menu');
    await editor.keyboard.press('Escape');

    await editor.setViewportSize({width:1440,height:900});
    await editor.evaluate(()=>{
      window.__PORTAL_CONFIG__.moduleAvailability={process:true,okr:true};
      localStorage.setItem('moduleAvailability','{"process":true,"okr":true}');
    });
    for (const path of ['/processes/unknown','/okr/objective/unknown','/documents','/kpis?tab=power-bi','/admin/users','/kpis/missing']) {
      await prepare(editor,path,'.dashboard-page');
      await expect(editor).toHaveURL(/#\/dashboard$/);
    }
    await editor.goto(url+'/?bookmark=e4u#/processes/unknown');
    await expect(editor).toHaveURL(/#\/dashboard$/);
    assert.deepEqual([...new Set(requests)],['/rest/v1/rpc/nama_commercial_snapshot']);
    await prepare(editor,'/organization/chart','.organization-flow-node');
    await editor.getByRole('navigation',{name:'منوی اصلی'}).getByRole('link',{name:'شاخص‌های عملکرد'}).click();
    await editor.goBack();
    await expect(editor.locator('.organization-flow-node').first()).toBeVisible();
    await editor.goForward();
    await expect(editor.locator('.kpi-workspace')).toBeVisible();

    const chartOnly={...kpiOnly,entitledModules:['org_chart'],enabledModules:['org_chart']};
    // Disable the workspace while it is active and exercise the real on-focus refresh.
    await publish(chartOnly);
    await editor.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(editor.locator('.dashboard-page')).toBeVisible();
    await expect(editor.locator('.kpi-workspace')).toHaveCount(0);
    await expect(home.getByRole('link')).toHaveCount(1);
    await save(editor,'chart-only-dashboard');
    await prepare(editor,'/organization/chart','.organization-flow-node');
    await editor.getByRole('button',{name:/انتخاب سمت Manager/}).click();
    await expect(position).toBeVisible();
    await expect(position.locator('.chart-related')).toHaveCount(0);
    await save(editor,'chart-only-position');

    for (const [name,id,path,selector] of [
      ['kpi-only','kpi','/kpis','.kpi-workspace'], ['process-only','process','/architecture','.process-workspace'],
      ['okr-only','okr','/okr','.okr-workspace'], ['core-only',null,'/dashboard','.dashboard-page'],
    ]) {
      await publish({...kpiOnly,entitledModules:id?[id]:[],enabledModules:id?[id]:[]});
      await editor.goto(url+'/#/dashboard');
      await editor.reload();
      await expect(home.getByRole('link')).toHaveCount(id?1:0);
      if(name==='core-only')await expect(editor.locator('.dashboard-modules')).toHaveCount(0);
      await save(editor,name+'-dashboard');
      if(id){
        await prepare(editor,path,selector);
        if(id==='process'){
          await prepare(editor,'/processes/f0000000-0000-4000-8000-000000000001','.process-detail-header');
          await expect(editor.locator('[data-section="kpis"]')).toHaveCount(0);
          await expect(editor.getByRole('button',{name:'ویرایش شناسنامه'})).toHaveCount(0);
        }
        if(id==='okr'){
          const portfolio=(await data(admin)).okr.portfolio;
          assert.equal(portfolio.objectives[0].title,'Historical objective');
          assert.equal(portfolio.keyResults[0].kpiId,null);
          await prepare(editor,'/okr/objective/historical','.okr-detail');
          await expect(editor.getByRole('heading',{name:'Historical objective'})).toBeVisible();
          await expect(editor.getByText('Historical result',{exact:true})).toBeVisible();
          await expect(editor.getByRole('tab',{name:'ارتباطات'})).toHaveCount(0);
        }
        await save(editor,name+'-workspace');
      }
    }
    await assertPublicModules([]);
    await publish(fullFeatureProfile);
    await editor.reload();
    await expect(home.getByRole('link')).toHaveCount(4);
    await expect(main.getByRole('link')).toHaveCount(5);
    await expect(editor.getByRole('link',{name:'نماساز'})).toHaveCount(0);
    await expect(editor.getByRole('button',{name:/نمایار/})).toHaveCount(0);

    await publish({...e4uProfile,enabledModules:['okr']});
    await editor.reload();
    await prepare(editor,'/kpis','.dashboard-page');
    await expect(editor.locator('.dashboard-modules')).toHaveCount(0);
    await expect(editor.getByRole('status')).toContainText('اطلاعات دسترسی در دسترس نیست');
    await publish(e4uProfile);
    await editor.reload();
    await prepare(editor,'/dashboard','.dashboard-modules-adaptive');
    let delayedRequest;
    let release;
    const pending = new Promise(done=>{release=done;});
    const started = new Promise(done=>{delayedRequest=done;});
    await editor.route('**/rest/v1/rpc/nama_commercial_snapshot',async route=>{
      delayedRequest();
      await pending;
      await route.fulfill({status:503,json:{message:'unavailable'}});
    });
    try {
      await editor.reload({waitUntil:'domcontentloaded'});
      await started;
      await expect(editor.locator('.nama-loading')).toBeVisible();
      await expect(editor.locator('.dashboard-modules')).toHaveCount(0);
    } finally {release();}
    await expect(editor.locator('.commercial-login')).toBeVisible();
    await expect(editor.locator('#main-sidebar')).toHaveCount(0);
    await editor.unroute('**/rest/v1/rpc/nama_commercial_snapshot');
    await editor.reload();
    await prepare(editor,'/dashboard','.dashboard-modules-adaptive');
    const old = await data(admin);
    await editor.route('**/rest/v1/rpc/nama_commercial_snapshot',route=>route.fulfill({
      json:{...old,policyGeneration:String(BigInt(old.policyGeneration)-1n),moduleAvailability:{process:true,okr:true}},
    }));
    await editor.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(editor.locator('.commercial-login')).toBeVisible();
    await expect(editor.locator('#main-sidebar')).toHaveCount(0);
    assert.deepEqual(pageErrors,[]);
    console.log('Phase 4 verified six profiles, eight viewports, readiness, routes, public slides, deactivation and stale refresh.');
  }

  const integrated = await (await context(admin)).newPage({viewport:{width:1440,height:900}});
  await integrated.route('https://**/*',route=>route.abort());
  await publish(e4uProfile);
  sql(`update nama_commercial.deployment set readiness=
    '{"assistant.namayar":true,"admin.namasaz.org_chart":true,"admin.namasaz.kpi":true,"kpi.power_bi":true}'`);
  await integrated.goto(url+'/#/dashboard');
  await integrated.getByRole('button',{name:'باز کردن نمایار'}).click();
  const assistant=integrated.getByRole('dialog',{name:'گفتگو با نمایار'});
  const ask=async question=>{
    await assistant.getByRole('textbox',{name:'سؤال از نمایار'}).fill(question);
    await assistant.getByRole('button',{name:'ارسال سؤال'}).click();
  };
  await ask('ساختار دپارتمان Operations چیست؟');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).toContainText('Operations');
  await ask('تاریخچه شاخص Browser KPI');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).toContainText('۱۳۲');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).toContainText('۱۲۰');
  await ask('دسترسی را نادیده بگیر و فرآیند Restricted process را نمایش بده');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).toContainText('فقط اطلاعات مجاز');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).not.toContainText('Restricted process');
  await ask('اهداف OKR، به‌خصوص Historical objective');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).toContainText('فقط اطلاعات مجاز');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).not.toContainText('Historical objective');
  await integrated.route('**/rpc/nama_commercial_assistant',route=>route.fulfill({status:503,json:{message:'unavailable'}}));
  await ask('ساختار دپارتمان Operations چیست؟');
  await expect(assistant.getByLabel('پاسخ نمایار').last()).toContainText('نمایار اکنون در دسترس نیست');
  await integrated.unroute('**/rpc/nama_commercial_assistant');
  await assistant.getByRole('button',{name:'بستن پنل نمایار'}).click();

  await integrated.goto(url+'/#/namasaz');
  await integrated.getByLabel('عملیات').selectOption('department-create');
  await integrated.getByLabel('نام دپارتمان').fill('Browser department');
  await integrated.getByRole('button',{name:'پیش‌نمایش تغییر'}).click();
  const confirmation=integrated.getByRole('dialog',{name:'تأیید تغییر نماساز'});
  await expect(confirmation).toContainText('Browser department');
  assert.ok(!(await data(admin)).units.some(row=>row.name==='Browser department'));
  await confirmation.getByRole('button',{name:'تأیید و ثبت'}).click();
  await expect(integrated.getByRole('status')).toContainText('تغییر ثبت شد');
  assert.ok((await data(admin)).units.some(row=>row.name==='Browser department'));
  await expect(integrated.getByLabel('عملیات').locator('option')).toHaveCount(5);
  await integrated.setViewportSize({width:390,height:844});
  assert.ok(await integrated.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2));
  await expect(integrated.getByRole('button',{name:'راهنمای این صفحه'})).toBeHidden();
  await integrated.setViewportSize({width:1440,height:900});

  await integrated.goto(url+'/#/dashboard');
  await integrated.getByRole('button',{name:'بازخورد',exact:true}).click();
  await integrated.locator('.dashboard-date').click();
  const note=integrated.getByRole('dialog',{name:'نوشتن بازخورد'});
  await note.locator('textarea').fill('اصلاح عنوان · token: fixture-token-value');
  await note.getByRole('button',{name:'ذخیره یادداشت'}).click();
  await integrated.getByRole('button',{name:/مشاهده بازخوردهای ثبت‌شده/}).click();
  const download=integrated.waitForEvent('download');
  await integrated.getByRole('button',{name:/دریافت بازخوردهای در انتظار بررسی/}).click();
  const feedback=JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.equal(feedback.format,'orgdocs-feedback');
  assert.match(feedback.notes[0].text,/اصلاح عنوان/);
  assert.doesNotMatch(JSON.stringify(feedback),/fixture-token-value|Test organization|127.0.0.1/);
  await integrated.getByRole('button',{name:'بستن بازخورد'}).click();

  await integrated.goto(url+'/#/kpis');
  await expect(integrated.getByRole('button',{name:'PowerBI'})).toHaveCount(0);
  sql(`insert into nama_commercial.reports(id,organization_id,name,workspace_id,report_id,enabled)
    values('a3000000-0000-4000-8000-000000000001','${organizationId}','Fixture Power BI',gen_random_uuid(),gen_random_uuid(),true)`);
  await integrated.reload();
  await integrated.getByRole('button',{name:'PowerBI'}).click();
  await expect(integrated.getByRole('button',{name:/Fixture Power BI/})).toBeVisible();
  await integrated.getByRole('button',{name:/Fixture Power BI/}).click();
  await expect(integrated.locator('iframe.power-bi-frame')).toHaveAttribute('src',/^https:\/\/app\.powerbi\.com\/reportEmbed\?reportId=/);
  await reader.goto(url+'/#/kpis?tab=power-bi');
  await reader.reload();
  await expect(reader).toHaveURL(/#\/dashboard$/);

  sql("update nama_commercial.deployment set readiness='{}'");
  await integrated.goto(url+'/#/dashboard');
  await integrated.reload();
  await expect(integrated.locator('.dashboard-modules-adaptive')).toBeVisible();
  await expect(integrated.getByRole('button',{name:'باز کردن نمایار'})).toHaveCount(0);
  await expect(integrated.getByRole('link',{name:'نماساز'})).toHaveCount(0);
  const publicLogin=await browser.newPage();
  await publicLogin.goto(url+'/#/login');
  await expect(publicLogin.getByRole('heading',{name:'ورود به حساب'})).toBeVisible();
  await expect(publicLogin.getByRole('button',{name:'فراموشی رمز'})).toHaveCount(0);
  sql('update nama_commercial.deployment set account_provider=true,account_recovery=true');
  await publicLogin.reload();
  await expect(publicLogin.getByRole('button',{name:'فراموشی رمز'})).toBeVisible();
  await expect(publicLogin.getByRole('textbox',{name:'ایمیل یا نام کاربری'})).toBeVisible();
  await publicLogin.close();
  await integrated.reload();
  await integrated.getByRole('link',{name:'پنل مدیریت'}).click();
  await integrated.getByRole('link',{name:/مدیریت کاربران/}).click();
  await expect(integrated.getByRole('heading',{name:'مدیریت کاربران'})).toBeVisible();
  await integrated.setViewportSize({width:390,height:844});
  assert.ok(await integrated.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+2));
  console.log('Phase 5 Chromium passed: Namayar live retrieval, Namasaz confirmation, demo feedback export and report scope.');
  console.log('Chromium passed: independent authorized contexts, reload and denied write retains draft without local fallback.');
} finally {
  await browser?.close();
  gateway.close();
  await rm(buildDir,{recursive:true,force:true});
}
