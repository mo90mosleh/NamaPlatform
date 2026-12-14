import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixture=JSON.parse(readFileSync(new URL('../data/nama-demo.json',import.meta.url),'utf8'));
const kpi=fixture.kpis[0];
const endpoint=process.env.NAMA_DEMO_FIXTURE_REST;
test.skip(!endpoint,'Uses disposable fixture, never hosted Supabase');
async function newBrowser(browser,identity) {
  const identities={admin:['01','admin@nama-demo.example'],admin2:['01','admin@nama-demo.example'],viewer:['03','viewer@nama-demo.example']};
  const [suffix,email]=identities[identity];
  const token=process.env['NAMA_DEMO_'+identity.toUpperCase()+'_JWT'];
  const user={id:'00000000-0000-0000-0000-0000000000'+suffix,email,aud:'authenticated',
    app_metadata:{nama_demo_admin:identity!=='viewer'},user_metadata:{}};
  const context=await browser.newContext();
  await context.addInitScript(({token,user})=>localStorage.setItem('nama-demo-admin-session-v2',JSON.stringify({
    access_token:token,refresh_token:'fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,user
  })),{token,user});
  const page=await context.newPage();
  await page.route('https://**/*',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    if(!url.hostname.endsWith('.supabase.co')) return route.abort();
    if(path==='/auth/v1/user') return route.fulfill({json:user});
    if(path.startsWith('/rest/v1/rpc/')) {
      const response=await fetch(endpoint+path.slice('/rest/v1'.length)+url.search,{
        method:route.request().method(),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:route.request().postData()??undefined});
      return route.fulfill({status:response.status,body:await response.text(),contentType:'application/json'});
    }
    return route.fulfill({json:[]});
  });
  return {context,page};
}
const button=(page,name)=>page.getByRole('button',{name,exact:true});
test('separate browser sessions see the same shared actual, target and audit history',async({browser})=>{
  const a=await newBrowser(browser,'admin');
  const b=await newBrowser(browser,'admin2');
  const v=await newBrowser(browser,'viewer');
  try {
    await a.page.clock.setFixedTime(new Date('2026-12-15T01:45:00+03:30'));
    await a.page.goto('/#/kpis?tab=profiles');
    await button(a.page,'ثبت مقادیر').click();
    const entry=a.page.locator('.review-entry');
    const form=entry.locator('form').first();
    await form.getByLabel('شاخص',{exact:true}).selectOption(kpi.id);
    await form.locator('summary').click();
    const picker=form.locator('.jalali-calendar');
    await picker.getByLabel('سال',{exact:true}).selectOption('1405');
    await picker.getByLabel('ماه',{exact:true}).selectOption('1');
    await button(picker,'۲۰ فروردین').click();
    await form.getByLabel(/مقدار واقعی/).fill('۱۹');
    await button(form,'ثبت مقدار').click();
    await expect(entry.getByRole('status')).toContainText('مقدار ثبت شد');
    await a.page.goto('/#/kpis/'+kpi.id);
    await button(a.page,'هدف شاخص').click();
    const dialog=a.page.getByRole('dialog',{name:'هدف شاخص'});
    await dialog.locator('summary').first().click();
    const dates=dialog.locator('.jalali-calendar');
    await dates.getByLabel('سال',{exact:true}).selectOption('1405');
    await dates.getByLabel('ماه',{exact:true}).selectOption('1');
    await button(dates,'۲۰ فروردین').click();
    await dialog.getByLabel('مقدار هدف').fill('۲۰');
    await button(dialog,'ذخیرهٔ هدف').click();
    await expect(dialog.getByRole('status')).toContainText('هدف دوره ذخیره شد');
    await a.context.close();
    for(const device of [b,v]) {
      await device.page.goto('/#/kpis/'+kpi.id);
      if(device===v) await expect(button(device.page,'هدف شاخص')).toHaveCount(0);
      await button(device.page,'نمودار پیشنهادی').click();
      const chart=device.page.getByRole('dialog',{name:'نمودار پیشنهادی'});
      await chart.getByLabel('نوع نمودار').selectOption('card');
      await chart.getByLabel('هدف',{exact:true}).selectOption('period');
      await button(chart,'افزودن به داشبورد من').click();
      const card=device.page.locator('.commercial-kpi-dashboard [data-family=card]');
      await expect(card).toContainText('۱۹');
      await expect(card).toContainText('۲۰');
    }
  } finally {await Promise.all([a.context.close(),b.context.close(),v.context.close()]);}
});
test('fresh demo dashboard shows five visual families from shared sample data',async({browser})=>{
  test.skip(process.env.NAMA_SEED_BROWSER!=='1','Requires sample data in the disposable fixture');
  const v=await newBrowser(browser,'viewer');
  try {
    await v.page.goto('/#/kpis');
    const chart=v.page.locator('.commercial-kpi-dashboard');
    for(const family of ['card','line','bar','gauge','combo']) {
      await expect(chart.locator('[data-family='+family+']')).toHaveCount(1);
    }
    await expect(v.page.getByRole('link',{name:'دیدن داشبورد و سوابق قبلی'})).toHaveCount(0);
  } finally {await v.context.close();}
});
