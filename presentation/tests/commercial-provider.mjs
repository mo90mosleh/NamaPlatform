import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {extname,resolve,sep} from 'node:path';
import {buildCommercialBrowserFixture} from './fixtures/commercial-browser-package.mjs';

const auth=new URL(process.env.NAMA_TEST_AUTH),rest=new URL(process.env.NAMA_TEST_REST);
assert.equal(auth.hostname,'127.0.0.1');
assert.equal(rest.hostname,'127.0.0.1');
const container=process.env.NAMA_TEST_PG_CONTAINER;
assert.match(container,/^[a-f0-9]{64}$/);
const token=role=>{
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const content=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role,exp:Math.floor(Date.now()/1000)+3600});
  return content+'.'+createHmac('sha256',process.env.NAMA_TEST_JWT_SECRET).update(content).digest('base64url');
};
const anon=token('anon'),service=token('service_role');
const post=(url,body,access=anon)=>fetch(url,{method:'POST',
  headers:{authorization:'Bearer '+access,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
async function success(response) {
  assert.ok(response.ok,'HTTP '+response.status+' for '+new URL(response.url).pathname);
  return response.status===204?null:response.json();
}
const org='a5000000-0000-4000-8000-000000000001',person='a5000000-0000-4000-8000-000000000002';
const email='member@nama-provider.example',username='fixture-member';
const initial='Initial-synthetic-201',subsequent='Changed-synthetic-202',reset='Admin-reset-fixture-203';
const operatorEmail='owner@nama-provider.example', operatorPassword='Operator-fixture-204';
const operator=await success(await post(new URL('/admin/users',auth),{email:operatorEmail,password:operatorPassword,email_confirm:true},service));
assert.match(operator.id,/^[a-f0-9-]{36}$/);
const result=spawnSync('docker',['exec','-i',container,'psql','-q','-v','ON_ERROR_STOP=1','-U','postgres'],{encoding:'utf8',input:
  `insert into public.organizations(id,name) values('${org}','Fixture account provider');
insert into public.persons(id,organization_id,display_name) values('${person}','${org}','Fixture member');
insert into public.portal_memberships values('${org}','${operator.id}','ADMIN');
insert into nama_commercial.deployment(deployment_id,organization_id,account_provider) values('local-provider','${org}',true);
select nama_commercial.publish_policy('local-provider','${org}',0,'configured','1','{"org_chart":true,"kpi":true}');`});
assert.equal(result.status,0,result.stderr);

const appOrigin='https://nama-auth-fixture.example';
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css'};
let portalRoot,edgeEndpoint,portalUrl;
const gateway=createServer(async(req,res)=>{
  try {
    const target=new URL(req.url,'http://127.0.0.1');
    const functionRequest=target.pathname==='/functions/v1/nama-commercial-accounts';
    const prefix=['/auth/v1','/rest/v1'].find(path=>target.pathname.startsWith(path+'/'));
    if(!functionRequest&&!prefix){
      if(!portalRoot){res.writeHead(404).end();return;}
      const asset=resolve(portalRoot,'.'+(target.pathname==='/'?'/index.html':target.pathname));
      if(!asset.startsWith(portalRoot+sep)){res.writeHead(404).end();return;}
      const body=await readFile(asset);
      res.writeHead(200,{'content-type':mime[extname(asset)]??'application/octet-stream','cache-control':'no-store'});
      res.end(body);
      return;
    }
    const upstream=functionRequest?edgeEndpoint:new URL(target.pathname.slice(prefix.length)+target.search,prefix==='/auth/v1'?auth:rest);
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    // The local HTTP browser fixture stands in for the configured HTTPS origin.
    const origin=req.headers.origin===portalUrl?appOrigin:req.headers.origin;
    const response=await fetch(upstream,{method:req.method,
      headers:{authorization:req.headers.authorization??'','content-type':req.headers['content-type']??'application/json',
        ...(functionRequest&&origin?{origin}:{})},
      ...(req.method!=='GET'&&{body:Buffer.concat(chunks)}),signal:AbortSignal.timeout(6000)});
    res.writeHead(response.status,{'content-type':response.headers.get('content-type')??'application/json'});
    res.end(await response.text());
  } catch {res.writeHead(502).end();}
});
await new Promise(resolve=>gateway.listen(0,'127.0.0.1',resolve));
portalUrl='http://127.0.0.1:'+gateway.address().port;
const reserve=createServer();
await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));
const port=String(reserve.address().port);
await new Promise(resolve=>reserve.close(resolve));
edgeEndpoint='http://127.0.0.1:'+port;
const cwd='supabase/functions/nama-commercial-accounts';
const deno=spawn(process.env.NAMA_DENO_PATH||'deno',['run','--frozen','--allow-env','--allow-net=127.0.0.1',
  '--config','deno.json','../../../tests/fixtures/commercial-edge-listener.mjs'],{cwd,env:{...process.env,
  NAMA_TEST_EDGE_PORT:port,NAMA_APP_URL:appOrigin,SUPABASE_URL:portalUrl,
  SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service},stdio:['ignore','pipe','inherit']});
try {
  await Promise.race([once(deno.stdout,'data'),once(deno,'exit').then(()=>{throw Error('Local Edge fixture exited');}),
    new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Local Edge startup timed out')),15000);timer.unref();})]);
  const endpoint='http://127.0.0.1:'+port, edge=(body,access)=>post(endpoint,body,access);
  const admin=(await success(await edge({action:'login',identifier:operatorEmail,password:operatorPassword}))).access_token;
  const rpc=(name,body,access)=>post(new URL('/rpc/nama_commercial_'+name,rest),body,access);
  const provision={action:'create',personId:person,email,username,password:initial,confirm:initial};
  await success(await edge(provision,admin));
  assert.equal((await edge(provision,admin)).status,403);
  const login=password=>edge({action:'login',identifier:username,password});
  assert.equal((await login(initial)).status,403);
  const status=(active,modules=['kpi'])=>rpc('account_status',{p_person:person,p_active:active,p_modules:modules},admin);
  const unavailable=await status(true,['process']);
  assert.equal(unavailable.status,403,(await unavailable.json()).message);
  await success(await status(true));
  const member=await success(await login(initial));
  const snapshot=await success(await rpc('snapshot',{},member.access_token));
  assert.equal(snapshot.user.personId,person);
  assert.equal(snapshot.moduleAvailability.kpi,true);
  assert.notEqual(snapshot.moduleAvailability.org_chart,true);
  await success(await status(true,['org_chart']));
  const activeChanges=await success(await rpc('snapshot',{},member.access_token));
  assert.equal(activeChanges.moduleAvailability.org_chart,true);
  assert.notEqual(activeChanges.moduleAvailability.kpi,true);
  assert.equal((await edge({action:'reset-password',personId:person,password:reset,confirm:reset},member.access_token)).status,403);
  assert.equal((await edge({action:'change-password',current:'wrong',password:subsequent,confirm:subsequent},member.access_token)).status,403);
  await success(await edge({action:'change-password',current:initial,password:subsequent,confirm:subsequent},member.access_token));
  assert.equal((await login(initial)).status,403);
  assert.equal((await rpc('snapshot',{},member.access_token)).status,403);
  const second=await success(await login(subsequent));
  await success(await edge({action:'reset-password',personId:person,password:reset,confirm:reset},admin));
  assert.equal((await rpc('snapshot',{},second.access_token)).status,403);
  const third=await success(await login(reset));
  await success(await status(false));
  assert.equal((await login(reset)).status,403);
  assert.equal((await rpc('snapshot',{},third.access_token)).status,403);
  await success(await status(true,['org_chart']));
  const activated=await success(await login(reset));
  const changed=await success(await rpc('snapshot',{},activated.access_token));
  assert.equal(changed.moduleAvailability.org_chart,true);
  assert.notEqual(changed.moduleAvailability.kpi,true);
  await success(await post(new URL('/logout?scope=local',auth),{},activated.access_token));
  assert.equal((await rpc('snapshot',{},activated.access_token)).status,403);
  const recovery='Recovered-fixture-205';
  const delivery=await success(await post(new URL('/admin/generate_link',auth),{type:'recovery',email},service));
  assert.equal(typeof delivery.hashed_token,'string');
  const finish={action:'finish-recovery',recoveryToken:delivery.hashed_token,password:recovery,confirm:recovery};
  assert.equal((await edge(finish)).status,403);
  const enableRecovery=spawnSync('docker',['exec',container,'psql','-q','-v','ON_ERROR_STOP=1','-U','postgres','-c',
    'update nama_commercial.deployment set account_recovery=true'],{encoding:'utf8'});
  assert.equal(enableRecovery.status,0,enableRecovery.stderr);
  await success(await edge(finish));
  assert.equal((await edge(finish)).status,403);
  assert.equal((await login(reset)).status,403);
  await success(await login(recovery));
  console.log('Local GoTrue, account Edge handler and PostgREST passed: provisioning, username, grants, passwords, recovery proof and session revocation.');

  if(process.env.NAMA_PROVIDER_BROWSER==='1'){
    const buildDir=await mkdtemp(resolve(tmpdir(),'nama-provider-browser-'));
    let browser;
    try {
      portalRoot=await buildCommercialBrowserFixture(buildDir,{url:portalUrl,publishableKey:anon});
      const {chromium,expect}=await import('@playwright/test');
      browser=await chromium.launch({executablePath:process.env.NAMA_CHROMIUM_PATH||'/usr/bin/chromium'});
      const page=await browser.newPage({viewport:{width:390,height:844}});
      const signIn=async password=>{
        await page.getByLabel('ایمیل یا نام کاربری').fill(username);
        await page.getByLabel('رمز عبور',{exact:true}).fill(password);
        await page.getByRole('button',{name:'ورود',exact:true}).click();
        await expect(page.locator('.dashboard-modules-adaptive')).toBeVisible();
      };
      await page.goto(portalUrl+'/#/login');
      await expect(page.getByRole('button',{name:'فراموشی رمز'})).toBeVisible();
      await signIn(recovery);
      await expect(page.locator('.dashboard-modules-adaptive').getByRole('link')).toHaveCount(1);
      await page.getByRole('button',{name:'حساب و بخش‌های بیشتر'}).click();
      await page.getByRole('button',{name:'تغییر رمز عبور',exact:true}).click();
      const form=page.getByRole('dialog',{name:'تغییر رمز عبور'});
      const updated='Browser-password-fixture-206';
      await form.getByLabel('رمز فعلی',{exact:true}).fill(recovery);
      await form.getByLabel('رمز جدید',{exact:true}).fill(updated);
      await form.getByLabel('تکرار رمز جدید',{exact:true}).fill(updated);
      await form.getByRole('button',{name:'ذخیرهٔ رمز'}).click();
      await expect(page.getByRole('heading',{name:'ورود به حساب'})).toBeVisible();
      await signIn(updated);
      await success(await status(false,[]));
      await page.reload();
      await expect(page.getByRole('heading',{name:'ورود به حساب'})).toBeVisible();
      await expect(page.locator('.dashboard-modules-adaptive')).toHaveCount(0);
      console.log('Commercial mobile browser passed: real username login, password change, re-login and revoked-session denial.');
    } finally {
      await browser?.close();
      await rm(buildDir,{recursive:true,force:true});
    }
  }
} finally {
  if(deno.exitCode===null){deno.kill();await once(deno,'exit');}
  gateway.close();
}
