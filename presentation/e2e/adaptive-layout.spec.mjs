import {expect, test} from '@playwright/test';
import {readFileSync} from 'node:fs';

const expectedVersion = 'v' + JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const read = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'));
const snapshot = read('nama-demo.json');
const portfolio = read('nama-okr.json');
const sizes = [
  [1024, 600], [1280, 720], [1366, 768], [1440, 900], [1536, 864],
  [1920, 1080], [2560, 1440], [3840, 2160], [1500, 1000], [2560, 1080],
  [1536, 960], [820, 1180], [390, 844], [320, 568],
];

async function mountDemo(page, admin = true, sharedKpi = false, localKpi = false) {
  if (sharedKpi || localKpi) {
    await page.route(url => url.origin === 'http://127.0.0.1:4173' && url.pathname === '/', async route => {
      const response = await route.fetch();
      const html = await response.text();
      await route.fulfill({response,body:html.replace('"demoManagement":true',
        '"demoManagement":true,"demoKpiV110":true,"demoKpiShared":'+String(sharedKpi))});
    });
  }
  // Exercise the real demo UI with repository data. Keep requests local to the test.
  const user = {
    id: '32ed39ec-a99c-49df-a5d4-c804354d0378', email: admin ? 'admin@nama-demo.example' : 'viewer@nama-demo.example',
    aud: 'authenticated', app_metadata: {nama_demo_admin: admin}, user_metadata: {},
  };
  await page.addInitScript(user => localStorage.setItem('nama-demo-admin-session-v2', JSON.stringify({
    access_token: 'fixture-only', refresh_token: 'fixture-only',
    expires_at: Math.floor(Date.now() / 1000) + 3600, user,
  })), user);
  await page.route('https://fntidoyddwhwncplocno.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    const responses = {
      '/auth/v1/user': user,
      '/rest/v1/rpc/nama_demo_claim_account': null,
      '/rest/v1/rpc/nama_home_read': null,
      '/rest/v1/rpc/nama_demo_authenticated_snapshot': snapshot,
      '/rest/v1/rpc/nama_demo_kpi_catalog_v110': {kpis:snapshot.kpis,kpiOrgLinks:snapshot.kpiOrgLinks},
      '/rest/v1/nama_demo_okr': {portfolio, initial_portfolio: portfolio},
    };
    return route.fulfill({json: Object.hasOwn(responses, path) ? responses[path] : []});
  });
  await page.route('https://**/*', route =>
    new URL(route.request().url()).hostname.endsWith('.supabase.co') ? route.fallback() : route.abort());
}

async function mountStandardViewer(page, authEnabled = false) {
  await page.route(url => url.origin === 'http://127.0.0.1:4173' && url.pathname === '/', async route => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({response, body: html.replace(
      '"demoManagement":true',
      `"demoManagement":false,"snapshotPath":"/layout-fixture.json","authEnabled":${authEnabled}`,
    )});
  });
  await page.route('**/layout-fixture.json', route => route.fulfill({json: snapshot}));
}

async function expectNoHorizontalOverflow(page) {
  const overflow = await page.locator('#app, .workspace-content, .layout-page').evaluateAll(elements =>
    elements.filter(element => element.scrollWidth > element.clientWidth + 2)
      .map(element => [element.className, element.scrollWidth, element.clientWidth]));
  expect(overflow).toEqual([]);
  expect(await page.locator('html').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(2);
}

async function capture(page, info, name) {
  const path = info.outputPath(name + '.png');
  await page.screenshot({path, animations: 'disabled', scale: 'css'});
  await info.attach(name, {path, contentType: 'image/png'});
}

test('responsive route /dashboard', async ({page}, info) => {
  test.setTimeout(60_000);
  await mountDemo(page);
  await page.goto('/#/dashboard');
  await expect(page.locator('#main-sidebar .nama-version')).toHaveText(expectedVersion);
  const goal = page.locator('[data-tour="home-goal"]').first();
  await expect(goal).toBeVisible();
  for (const [width, height] of sizes) {
    await page.setViewportSize({width, height});
    await expectNoHorizontalOverflow(page);
    const main = page.locator('#main');
    expect(await main.evaluate(el => getComputedStyle(el).direction)).toBe('rtl');
    if (width >= 1024) {

      await expect(page.getByRole('navigation', {name:'منوی اصلی'})).toBeVisible();
    } else if (width <= 760) {
      await expect(page.locator('.mobile-bottom-nav').first()).toBeVisible();
    }
    const overlaps = await page.locator('.home-grid > *').evaluateAll(elements => {
      const pairs = elements.flatMap((first, index) => elements.slice(index + 1)
        .filter(second => first.parentElement === second.parentElement)
        .map(second => [first.getBoundingClientRect(), second.getBoundingClientRect()]));
      return pairs.some(([a, b]) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1);
    });
    expect(overlaps).toBe(false);
    await goal.click();
    await expect(page.locator('dialog[open] .home-kr').first()).toBeVisible();
    await page.getByRole('button',{name:'بستن',exact:true}).click();
    if ([1024, 1920, 3840, 390].includes(width)) await capture(page, info, 'dashboard-' + width);
  }
});

const process = snapshot.nodes.find(node => node.kind === 'PROCESS');
const routeCases = [
  ['/account', '.home-v6'],
  ['/architecture', '.architecture-page'],
  ['/process-map', '.process-workspace .table-wrap'],
  ['/processes', '.table-wrap'],
  ['/processes/' + process.id, '.process-detail-sections'],
  ['/process-governance/apqc', '.process-workspace-body'],
  ['/process-governance/raci', '.process-workspace-body'],
  ['/process-governance/doa', '.process-workspace-body'],
  ['/kpis', '.kpi-card-grid'],
  ['/kpis?tab=profiles', '.table-wrap'],
  ['/kpis?tab=power-bi', '.power-bi-grid'],
  ['/kpis/power-bi/sample-sales', '.power-bi-dialog[open]'],
  ['/kpis/' + snapshot.kpis[0].id, '.kpi-profile-page'],
  ['/okr', '.okr-overview'],
  ['/okr?tab=goals', '.okr-goals-content'],
  ['/okr?tab=monitor', '.okr-workspace-monitor'],
  ['/okr/objective/' + portfolio.objectives[0].id, '.okr-workspace'],
  ['/admin', '.admin-grid'],
  ['/admin/users', '.workspace-content form, .workspace-content table'],
  ['/admin/access', '.workspace-content form, .workspace-content table'],
  ['/settings', '.settings-panel'],
  ['/namasaz', '.namasaz-grid'],
  ['/documents', '.workspace-content .heading'],
];

for (const [path, content] of routeCases) {
  test('responsive route ' + path, async ({page}) => {
    await mountDemo(page);
    await page.setViewportSize({width: 1024, height: 600});
    await page.goto('/#' + path);
    await expect(page.locator(content).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({width: 390, height: 844});
    await expect(page.locator(content).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
}

test('responsive route /organization/chart', async ({page}, info) => {
  await mountDemo(page);
  await page.setViewportSize({width: 1024, height: 600});
  await page.goto('/#/organization/chart');
  const chart = page.locator('.interactive-chart');
  const viewport = chart.locator('.react-flow__viewport');
  const zoom = () => viewport.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);
  await expect(chart.locator('.react-flow__node').first()).toBeVisible();
  const initial = await chart.boundingBox();
  const before = await zoom();
  await page.getByRole('button', {name:'بزرگ‌نمایی چارت', exact:true}).click();
  await expect.poll(zoom).toBeGreaterThan(before);
  await page.waitForFunction(() => !document.querySelector('.react-flow__viewport')?.getAnimations().length);
  await expect.poll(zoom).toBeCloseTo(before * 1.2, 1);
  const manual = await zoom();
  await page.setViewportSize({width: 1920, height: 1080});
  await expect.poll(async () => (await chart.boundingBox()).height).toBeGreaterThan(initial.height + 250);
  expect(await zoom()).toBeCloseTo(manual, 1);
  await expectNoHorizontalOverflow(page);
  const portrait = chart.locator('.person-avatar-button:has(img)').first();
  await expect(portrait).toBeVisible();
  expect(await portrait.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  await portrait.click();
  const contact = page.getByRole('dialog', {name:'اطلاعات همکار'});
  await expect(contact).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(contact).toHaveCount(0);
  await capture(page, info, 'organization-chart');
  await page.getByRole('radiogroup', {name:'محتوای چارت'})
    .getByRole('radio', {name:'دپارتمان‌ها', exact:true}).click();
  await expect(chart.locator('.flow-department-node').first()).toBeVisible();
  await page.setViewportSize({width: 390, height: 844});
  await expectNoHorizontalOverflow(page);
});

test('login and recovery controls remain accessible in a short mobile viewport', async ({page}, info) => {
  await page.setViewportSize({width: 320, height: 480});
  await page.goto('/');
  await expect(page.locator('.demo-login-page .nama-version')).toHaveText(expectedVersion);
  const slider = page.locator('.demo-login-page .dashboard-tour');
  await expect(slider).toBeVisible();
  await slider.getByRole('button', {name:'توقف اسلایدر'}).click();
  const slide = slider.locator('.dashboard-slide');
  const first = await slide.getAttribute('data-slide');
  await slider.locator('.dashboard-slide-controls button[aria-pressed="false"]').first().click();
  await expect(slide).not.toHaveAttribute('data-slide', first);
  await expect(slide.locator('img')).toBeVisible();
  await page.getByRole('button', {name:'فراموشی رمز عبور', exact:true}).click();
  await expect(page.getByRole('button', {name:'ارسال پیوند بازیابی', exact:true})).toBeInViewport();
  await page.getByRole('button', {name:'بازگشت به ورود', exact:true}).click();
  await expect(page.getByRole('button', {name:'ورود', exact:true})).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, info, 'login-mobile');
});

test('short desktop process catalog scrolls internally and keeps its last row usable', async ({page}) => {
  await mountDemo(page);
  await page.setViewportSize({width: 1024, height: 600});
  await page.goto('/#/processes');
  const table = page.locator('.layout-table');
  const last = table.locator('tbody a').last();
  await expect(last).toBeVisible();
  expect(await table.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(50);
  await last.scrollIntoViewIfNeeded();
  expect(await table.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await last.click();
  await expect(page.locator('.process-detail-sections')).toBeVisible();
});

test('responsive KPI and OKR charts and the report dialog stay usable', async ({page}, info) => {
  await mountDemo(page);
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto('/#/kpis');
  const plot = page.locator('.kpi-plot').first();
  await expect(plot).toBeVisible();
  const small = await plot.boundingBox();
  await page.setViewportSize({width: 1920, height: 1080});
  await expect.poll(async () => (await plot.boundingBox()).height).toBeGreaterThan(small.height);
  await capture(page, info, 'kpi-dashboard');

  await page.goto('/#/okr');
  await expect(page.locator('.okr-comparison-chart').first()).toBeVisible();
  await capture(page, info, 'okr-overview');
  await page.locator('.okr-status-chart button').first().click();
  await expect(page.locator('.okr-detail[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.okr-detail[open]')).toHaveCount(0);

  await page.goto('/#/kpis/power-bi/sample-public-esg');
  const report = page.locator('.power-bi-dialog[open]');
  await expect(report.locator('iframe')).toBeVisible();
  await page.setViewportSize({width: 390, height: 500});
  await expect(report.getByRole('button', {name:'بستن'})).toBeInViewport();
  await report.getByRole('button', {name:'بستن'}).click();
  await expect(report).toHaveCount(0);
});

test('legacy process map opens catalog and related processes retain their direction and profile links', async ({page},info)=>{
  await mountDemo(page);
  await page.goto('/#/process-map');
  await expect(page).toHaveURL(/#\/processes$/);
  await expect(page.locator('.process-workspace-tabs a[href*="process-map"]')).toHaveCount(0);
  const relation=snapshot.relations[0];
  await page.goto('/#/processes/'+relation.source_process_id);
  const section=page.locator('[data-section="relations"]');
  await section.locator('summary').click();
  await section.getByRole('button',{name:'افزودن ارتباط'}).click();
  await expect(page.getByRole('dialog',{name:'ویرایش ارتباطات'})).toBeVisible();
  await page.getByRole('button',{name:'انصراف',exact:true}).click();
  await capture(page,info,'related-processes');
  await section.locator('a[href$="'+relation.target_process_id+'"]').first().click();
  expect(page.url().endsWith(relation.target_process_id)).toBe(true);
});

test('assistant composer stays reachable on a short phone viewport', async ({page}) => {
  await mountDemo(page);
  await page.setViewportSize({width: 390, height: 500});
  await page.goto('/#/dashboard');
  await page.getByRole('button', {name:'باز کردن نمایار', exact:true}).click();
  const panel = page.getByRole('dialog', {name:'گفتگو با نمایار'});
  await expect(panel.locator('textarea')).toBeInViewport();
  await panel.locator('textarea').fill('آزمون چیدمان');
  await expect(panel.locator('textarea')).toHaveValue('آزمون چیدمان');
  await page.keyboard.press('Escape');
  await expect(panel).not.toBeVisible();
});

test('process detail exposes readable RACI and DOA matrices on mobile', async ({page}) => {
  await mountDemo(page);
  await page.setViewportSize({width: 390, height: 844});
  const process = snapshot.nodes.find(node => node.code === 'P-01');
  await page.goto('/#/processes/' + process.id);
  for (const section of ['raci', 'doa']) {
    const details = page.locator(`[data-section="${section}"]`);
    await details.locator('summary').click();
    const matrix = details.getByRole('region', {name:'جدول'});
    await expect(matrix.locator('tbody tr')).not.toHaveCount(0);
    await expect(matrix.locator('tbody button').first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('responsive route /login', async ({page}) => {
  await mountStandardViewer(page, true);
  await page.goto('/#/login');
  for (const viewport of [{width:1280, height:720}, {width:390, height:844}]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('heading', {name:'ورود مدیریتی'})).toBeVisible();
    await expect(page.getByLabel('رمز عبور', {exact:true})).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('Namasaz opens a working operation and feedback history opens and closes', async ({page}) => {
  await mountDemo(page);
  await page.goto('/#/namasaz');
  await page.locator('.namasaz-card').first().click();
  await page.locator('.namasaz-actions button').first().click();
  await expect(page.locator('.namasaz-fields :is(input, select)').first()).toBeEnabled();
  await expect(page.getByRole('button', {name:'پیش‌نمایش تغییر'})).toBeVisible();

  await page.locator('.feedback-history').click();
  const feedback = page.getByRole('dialog', {name:'یادداشت‌های بازخورد'});
  await expect(feedback).toBeVisible();
  await feedback.getByRole('button', {name:'بستن بازخورد'}).click();
  await expect(feedback).toHaveCount(0);
});

test('admin toolbars, goals and organization settings fit the requested viewports', async ({page}, info) => {
  await mountDemo(page);
  for (const viewport of [{width:1368,height:743},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await page.goto('/#/dashboard');
    const goals=page.locator('[data-tour="home-goal"]');
    await expect(goals.first()).toBeVisible();
    await expect(goals.first().locator('progress')).toBeVisible();
    await goals.first().click();
    await expect(page.locator('dialog[open] .home-kr').first()).toBeVisible();
    await page.getByRole('button',{name:'بستن',exact:true}).click();
    await capture(page,info,'goals-'+viewport.width);
    await page.goto('/#/settings');
    const save = page.getByRole('button', {name:'ذخیره تغییرات'});
    await expect(save).toBeVisible();
    if (viewport.width > 760) {
      await expect(save).toBeInViewport();
      expect(await page.locator('#main').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(2);
    } else await save.scrollIntoViewIfNeeded();
    await expectNoHorizontalOverflow(page);
    await capture(page,info,'settings-'+viewport.width);
    await save.click();
    await expect(page.getByRole('status').filter({hasText:'تنظیمات سازمان ذخیره شد.'})).toBeVisible();
  }

  await page.setViewportSize({width:1368,height:743});
  const editors = [
    ['/organization/chart', 'ویرایش چارت', 'ویرایش چارت'],
    ['/architecture', 'ویرایش معماری', 'ویرایش معماری'],
    ['/process-governance/apqc', 'ویرایش APQC', 'ویرایش APQC'],
    ['/kpis/' + snapshot.kpis[0].id, 'ویرایش شاخص', 'ویرایش شاخص'],
    ['/okr', 'تنظیمات OKR', 'تنظیمات OKR'],
  ];
  for (const [url, label, title] of editors) {
    await page.goto('/#' + url);
    const action = page.getByRole('button', {name:label,exact:true});
    await expect(action).toBeVisible();
    if(label!=='تنظیمات OKR')await expect(action).toHaveClass(/primary/);
    const position = await action.boundingBox();
    expect(position.x + position.width / 2).toBeLessThan(1368 / 2);
    if (label === 'ویرایش چارت') await capture(page,info,'chart-edit-1368');
    await action.click();
    const dialog = page.getByRole('dialog',{name:title,exact:true});
    await expect(dialog).toBeVisible();
    if (label === 'ویرایش چارت') {
      await dialog.getByRole('button',{name:'افراد'}).click();
      await expect(dialog.getByRole('button',{name:'افزودن شخص'})).toBeVisible();
    }
    if (label === 'ویرایش شاخص') {
      const field=dialog.getByLabel('نام شاخص',{exact:true});
      await expect(field).toHaveValue(snapshot.kpis[0].name);
      await field.fill('تغییر آزمایشی');
      await dialog.getByRole('button',{name:'انصراف'}).click();
      await action.click();
      await expect(field).toHaveValue(snapshot.kpis[0].name);
      await expect(dialog.locator('.namasaz-grid')).toHaveCount(0);
    }
    if (label === 'تنظیمات OKR') {
      await expect(dialog.getByRole('button',{name:'دوره جدید'})).toBeVisible();
      await dialog.getByRole('button',{name:'مدیریت محورهای استراتژیک'}).click();
      await expect(dialog.getByLabel('نام محور جدید')).toBeVisible();
      const axis = dialog.getByRole('checkbox').first();
      await expect(axis).toBeChecked();
      await axis.click();
      await expect(dialog.getByRole('status')).toHaveText('محور استراتژیک غیرفعال شد.');
      await expect(axis).not.toBeChecked();
      await axis.click();
      await expect(dialog.getByRole('status')).toHaveText('محور استراتژیک فعال شد.');
    }
  }
  await page.goto('/#/processes/' + process.id);
  await expect(page.getByRole('button',{name:'ویرایش شناسنامه',exact:true})).toHaveClass(/primary/);
  await page.getByRole('button',{name:'ویرایش شناسنامه',exact:true}).click();
  await expect(page.getByRole('button',{name:/ذخیره/}).first()).toBeVisible();
  await page.goto('/#/admin');
  await expect(page.locator('.admin-grid a[href="#/organization/chart"], .admin-grid a[href="#/processes"]')).toHaveCount(0);
});

test('Namasaz creates and edits a process over multiple turns and revises only its owner', async ({page}) => {
  await mountDemo(page);
  await page.goto('/#/namasaz');
  await page.locator('.namasaz-card').first().click();
  const send = () => page.getByRole('button',{name:'ارسال پاسخ',exact:true}).click();
  const name = 'فرآیند آزمون مرحله‌ای';
  await page.getByRole('button',{name:'تعریف فرآیند جدید',exact:true}).click();
  await page.getByLabel('نام فرآیند',{exact:true}).fill(name);
  await send();
  await page.getByLabel('کد فرآیند',{exact:true}).fill('P-CI-130');
  await send();
  await page.getByLabel('گروه در معماری فرآیندها').selectOption({index:1});
  await send();
  await page.getByLabel('دپارتمان مالک').selectOption({index:1});
  await send();
  await page.getByLabel('شرح فرآیند').fill('شرح آزمایشی');
  await send();
  await page.getByLabel('درخواست اصلاح').fill('مالکش رو عوض کن');
  await page.getByRole('button',{name:'اعمال درخواست'}).click();
  const [ownerId] = await page.getByLabel('دپارتمان مالک').selectOption({index:2});
  await send();
  await page.getByRole('button',{name:'پیش‌نمایش تغییر'}).click();
  await page.getByRole('button',{name:'ثبت تغییر',exact:true}).click();
  await expect(page.getByRole('heading',{name:/ثبت شد/})).toBeVisible();

  await page.getByRole('button',{name:'ویرایش فرآیند',exact:true}).click();
  await page.getByRole('combobox',{name:'فرآیند',exact:true}).selectOption({label:name});
  await send();
  await expect(page.getByLabel('نام فرآیند',{exact:true})).toHaveValue(name);
  await page.getByLabel('نام فرآیند',{exact:true}).fill(name + ' ویرایش‌شده');
  await send();
  await page.getByRole('button',{name:'شرح فرآیند · شرح آزمایشی',exact:true}).click();
  await page.getByLabel('شرح فرآیند').fill('شرح اصلاح‌شده');
  await send();
  await page.getByRole('button',{name:'پیش‌نمایش تغییر'}).click();
  await page.getByRole('button',{name:'ثبت تغییر',exact:true}).click();
  await expect(page.getByRole('heading',{name:'ثبت شد · ویرایش فرآیند'})).toBeVisible();
  const result = page.getByRole('link',{name:'مشاهدهٔ نتیجه در نما'});
  await result.click();
  await page.reload();
  await expect(page.getByRole('heading',{name:name+' ویرایش‌شده'})).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nama-demo-edits-v1')).nodes.find(node=>node.code==='P-CI-130'));
  expect(saved).toMatchObject({owner_org_unit_id:ownerId,summary:'شرح اصلاح‌شده'});
});

test('Power BI cancel and confirm affect only the registry card and survive reload', async ({page}) => {
  await mountDemo(page);
  await page.goto('/#/kpis?tab=power-bi');
  const add = page.locator('.module-toolbar').getByRole('button',{name:'افزودن داشبورد'});
  await expect(add).toHaveClass(/primary/);
  await expect(add.locator('svg.lucide-plus')).toHaveCount(1);
  await add.click();
  await expect(page.getByLabel('نام داشبورد')).toBeVisible();
  await expect(page.locator('.kpi-inline-background[inert] .power-bi-grid')).toHaveCount(1);
  await page.locator('.module-toolbar').getByRole('button',{name:'انصراف',exact:true}).click();
  await expect(page.getByLabel('نام داشبورد')).toHaveCount(0);
  await expect(page.locator('.kpi-inline-background[inert] .power-bi-grid')).toHaveCount(0);
  const card = 'فروش و سفارش‌ها';
  const remove = page.getByRole('button',{name:'حذف داشبورد '+card});
  const confirm = page.getByRole('dialog',{name:'تأیید حذف داشبورد'});
  await remove.click();
  await expect(confirm.getByText(card,{exact:false})).toBeVisible();
  await expect(page.locator('.power-bi-dialog[open]')).toHaveCount(0);
  await confirm.getByRole('button',{name:'انصراف',exact:true}).click();
  await expect(remove).toBeVisible();

  // An expired/unauthorized server identity blocks changes even in a mounted admin view.
  const denied = '**/auth/v1/user';
  await page.route(denied, route=>route.fulfill({status:403,json:{message:'Access denied'}}));
  await remove.click();
  await confirm.getByRole('button',{name:'حذف',exact:true}).click();
  await expect(confirm.getByRole('alert')).toBeVisible();
  await confirm.getByRole('button',{name:'انصراف',exact:true}).click();
  await expect(remove).toBeVisible();
  await page.unroute(denied);

  await remove.click();
  await confirm.getByRole('button',{name:'حذف',exact:true}).click();
  await expect(remove).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.power-bi-grid')).toBeVisible();
  await expect(page.getByText(card,{exact:true})).toHaveCount(0);
  await expect(page.locator('.power-bi-open').first()).toBeVisible();
});

test('viewer cannot open management actions', async ({page}) => {
  await mountDemo(page,false);
  for (const [url,label] of [
    ['/organization/chart','ویرایش چارت'], ['/architecture','ویرایش معماری'],
    ['/process-governance/apqc','ویرایش APQC'],
    ['/kpis/'+snapshot.kpis[0].id,'ویرایش شاخص'], ['/okr','تنظیمات OKR'],
    ['/kpis?tab=power-bi','افزودن داشبورد'], ['/processes/'+process.id,'ویرایش شناسنامه'],
  ]) {
    await page.goto('/#'+url);
    await expect(page.locator('#main')).toBeVisible();
    await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:/حذف داشبورد/})).toHaveCount(0);
  }
  await page.goto('/#/settings');
  await expect(page.getByRole('heading',{name:'دسترسی محدود'})).toBeVisible();
  await expect(page.getByRole('button',{name:'ذخیره تغییرات'})).toHaveCount(0);
});

test('mobile date control stays on one row and clears only the date filter', async ({page}) => {
  await mountDemo(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#/kpis');
  const controls = page.locator('.kpi-date-filters');
  const start = controls.locator('summary[aria-label^="از تاریخ"]');
  const end = controls.locator('summary[aria-label^="تا تاریخ"]');
  const clear = controls.getByRole('button',{name:'پاک کردن تاریخ',exact:true});
  await expect(clear).toBeDisabled();
  const bounds = await Promise.all([start.boundingBox(),end.boundingBox(),clear.boundingBox()]);
  const centres = bounds.map(({y,height})=>y+height/2);
  expect(Math.max(...centres)-Math.min(...centres)).toBeLessThan(3);
  await start.click();
  await controls.locator('.jalali-calendar-days button').first().click();
  await expect(clear).toBeEnabled();
  await clear.click();
  await expect(clear).toBeDisabled();
  await expect(page.locator('.kpi-card-grid')).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/kpis');
  await expectNoHorizontalOverflow(page);
});

async function lifecycleFixture(page, options = {}) {
  if (options.signedIn !== false) await mountDemo(page, options.admin ?? true);
  const calls = [];
  const accounts = [];
  await page.route('https://fntidoyddwhwncplocno.supabase.co/rest/v1/nama_demo_accounts?*',route=>route.fulfill({json:accounts}));
  await page.route('https://fntidoyddwhwncplocno.supabase.co/functions/v1/nama-accounts', async route=>{
    const {action,personId,username,email,active,recipient,recoveryToken} = route.request().postDataJSON();
    calls.push(action);
    if (action === 'create') {
      accounts.push({person_id:personId,username,email,active:false,user_id:crypto.randomUUID(),sso_provider:null});
    }
    if (action === 'status') accounts.find(item=>item.person_id===personId).active=active;
    if (action === 'provider') return route.fulfill({json:{local:options.local ?? true}});
    if (action === 'change-password') return route.fulfill({status:400,json:{message:'رمز عبور فعلی درست نیست.'}});
    if (action === 'recover') return route.fulfill({status:503,json:{message:'بازیابی ایمیلی در دسترس نیست. با مدیر سامانه تماس بگیرید.'}});
    if (action === 'finish-recovery') {
      if (recoveryToken !== options.recovery || calls.filter(call=>call===action).length !== 1) {
        return route.fulfill({status:400,json:{message:'پیوند بازیابی نامعتبر، منقضی یا استفاده‌شده است.'}});
      }
      return route.fulfill({json:{message:'رمز عبور تغییر کرد. دوباره وارد شوید.'}});
    }
    if (action === 'mail-read') return route.fulfill({json:{passwordConfigured:true,settings:{
      enabled:true,host:'smtp.example.org',port:465,encryption:'tls',auth:true,
      username:'mailer',sender:'sender@example.org',senderName:'نما',
    }}});
    if (action === 'mail-test' && recipient.startsWith('failed')) {
      return route.fulfill({status:400,json:{message:'تحویل SMTP انجام نشد.'}});
    }
    return route.fulfill({json:{}});
  });
  return calls;
}

const disposablePassword = () => 'N'+crypto.randomUUID()+'7';

test('users list keeps photos and initials compact beside long RTL names', async ({page})=>{
  await mountDemo(page);
  await page.addInitScript(()=>{
    const name = 'محمدرضا حسینی نیا '.repeat(5);
    const photo = document.createElement('canvas');
    photo.width = 800;
    photo.height = 400;
    localStorage.setItem('nama-demo-edits-v1', JSON.stringify({persons:[
      {id:'photo',display_name:name,avatar_data_url:photo.toDataURL()},
      {id:'initials',display_name:'مریم کریمی'},
    ]}));
  });
  await page.goto('/#/admin/users');
  const cells = page.locator('.account-person');
  await expect(cells).toHaveCount(2);
  await expect(cells.first().locator('img')).toHaveCSS('object-fit','cover');
  await expect(cells.last().locator('.person-avatar')).toContainText('م‌ک');
  for (const [width,size] of [[1368,56],[820,48],[390,40]]) {
    await page.setViewportSize({width,height:800});
    for (const cell of await cells.all()) {
      const avatar = cell.locator('.person-avatar');
      await expect(avatar).toHaveCSS('width',size+'px');
      await expect(avatar).toHaveCSS('height',size+'px');
      const bounds = await avatar.boundingBox();
      const name = await cell.locator('.account-person-name').boundingBox();
      expect(name.x+name.width).toBeLessThanOrEqual(bounds.x);
      expect(Math.abs(name.y+name.height/2-bounds.y-size/2)).toBeLessThan(1);
    }
    const heights = await page.locator('tbody tr:has(.account-person)').evaluateAll(rows=>rows.map(r=>r.clientHeight));
    expect(heights[0]).toBe(heights[1]);
    expect(heights[0]).toBeLessThanOrEqual(size+32);
    await expectNoHorizontalOverflow(page);
  }
});

test('account creation links person identity and requires explicit activation', async ({page})=>{
  const calls = await lifecycleFixture(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#/admin/users');
  await page.getByRole('button',{name:'ایجاد حساب',exact:true}).first().click();
  const dialog = page.getByRole('dialog',{name:'ایجاد حساب'});
  await dialog.getByLabel('جست‌وجوی شخص').fill(snapshot.persons[0].display_name);
  await dialog.getByRole('combobox',{name:'شخص',exact:true}).selectOption(snapshot.persons[0].id);
  await dialog.getByLabel('نام کاربری',{exact:true}).fill('lifecycle-fixture');
  await dialog.getByLabel('ایمیل ورود',{exact:true}).fill('lifecycle@example.org');
  const password = disposablePassword();
  await dialog.locator('[name=password]').fill(password);
  await dialog.locator('[name=confirm]').fill(password+'x');
  await dialog.getByRole('button',{name:'ذخیره',exact:true}).click();
  await expect(dialog.getByRole('alert')).toHaveText('تکرار رمز عبور با رمز جدید یکسان نیست.');
  expect(calls).not.toContain('create');
  await dialog.locator('[name=confirm]').fill(password);
  await dialog.getByRole('button',{name:'ذخیره',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  const row = page.getByRole('row').filter({hasText:'lifecycle-fixture'});
  await expect(row).toContainText(snapshot.persons[0].display_name);
  await expect(row.getByRole('cell',{name:'غیرفعال',exact:true})).toBeVisible();
  await row.getByRole('button',{name:'فعال کردن',exact:true}).click();
  await expect(row.getByRole('cell',{name:'فعال',exact:true})).toBeVisible();
  await row.getByRole('button',{name:'تنظیم رمز',exact:true}).click();
  const reset = page.getByRole('dialog',{name:'تنظیم رمز حساب'});
  await reset.locator('[name=password]').fill(password);
  await reset.locator('[name=confirm]').fill(password);
  await reset.getByRole('button',{name:'ذخیره',exact:true}).click();
  await expect(reset.getByRole('status')).toHaveText('رمز عبور تغییر کرد.');
  expect(calls).toContain('reset-password');
  await expectNoHorizontalOverflow(page);
});

test('password menu respects provider and handles a rejected current password', async ({page})=>{
  const calls = await lifecycleFixture(page);
  await page.goto('/#/dashboard');
  await page.locator('.profile-menu summary').click();
  await page.getByRole('button',{name:'تغییر رمز عبور',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'تغییر رمز عبور'});
  const password = disposablePassword();
  for (const field of ['current','password','confirm']) await dialog.locator(`[name=${field}]`).fill(password);
  await dialog.getByRole('button',{name:'ذخیره',exact:true}).click();
  await expect(dialog.getByRole('alert')).toHaveText('رمز عبور فعلی درست نیست.');
  expect(calls).toContain('change-password');
});

test('external account has no self-service password action', async ({page})=>{
  const calls = await lifecycleFixture(page,{admin:false,local:false});
  await page.goto('/#/dashboard');
  await expect.poll(()=>calls.filter(action=>action==='provider').length).toBeGreaterThan(0);
  await page.locator('.profile-menu summary').click();
  await expect(page.getByRole('button',{name:'تغییر رمز عبور',exact:true})).toHaveCount(0);
});

test('SMTP password stays masked and test delivery reflects the backend result', async ({page})=>{
  await lifecycleFixture(page);
  await page.goto('/#/settings');
  await page.getByRole('button',{name:'تنظیمات ایمیل و SMTP'}).click();
  const dialog = page.getByRole('region',{name:'تنظیمات ایمیل و SMTP'});
  const password = dialog.locator('[name=smtpPassword]');
  await expect(password).toHaveValue('');
  await expect(password).toHaveAttribute('placeholder','••••••••');
  await dialog.locator('[name=encryption]').selectOption('none');
  await expect(dialog.getByRole('alert')).toContainText('بدون رمزنگاری');
  await expect(dialog.locator('[name=allowPlainAuth]')).not.toBeChecked();
  await dialog.locator('[name=auth]').uncheck();
  await expect(password).toBeDisabled();
  await expect(dialog.locator('[name=username]')).toBeDisabled();
  await dialog.locator('[name=encryption]').selectOption('starttls');
  await dialog.getByLabel('گیرندهٔ آزمایشی').fill('failed@example.org');
  await dialog.getByRole('button',{name:'ارسال ایمیل آزمایشی'}).click();
  await expect(dialog.getByRole('alert')).toHaveText('تحویل SMTP انجام نشد.');
  await dialog.getByLabel('گیرندهٔ آزمایشی').fill('accepted@example.org');
  await dialog.getByRole('button',{name:'ارسال ایمیل آزمایشی'}).click();
  await expect(dialog.getByRole('status')).toHaveText('سرور ایمیل پیام آزمایشی را پذیرفت.');
});

test('recovery reports unconfigured SMTP instead of claiming email delivery', async ({page})=>{
  await lifecycleFixture(page,{signedIn:false});
  await page.goto('/');
  await page.getByRole('button',{name:'فراموشی رمز عبور'}).click();
  await page.getByLabel('نام کاربری یا ایمیل').fill('lifecycle-fixture');
  await page.getByRole('button',{name:'ارسال پیوند بازیابی'}).click();
  await expect(page.getByRole('status')).toHaveText('بازیابی ایمیلی در دسترس نیست. با مدیر سامانه تماس بگیرید.');
});

test('recovery success returns to login and a reused link reports an error', async ({page})=>{
  const recovery = crypto.randomUUID();
  await lifecycleFixture(page,{signedIn:false,recovery});
  const submit = async () => {
    await page.goto('/#nama-recovery='+recovery);
    await expect(page.getByRole('button',{name:'ثبت رمز جدید'})).toBeVisible();
    const password = disposablePassword();
    await page.locator('[name=password]').fill(password);
    await page.locator('[name=confirm]').fill(password);
    await page.getByRole('button',{name:'ثبت رمز جدید'}).click();
  };
  await submit();
  await expect(page.getByRole('status')).toHaveText('رمز عبور تغییر کرد. دوباره وارد شوید.');
  await expect(page.getByRole('button',{name:'ورود',exact:true})).toBeVisible();
  await page.reload();
  await submit();
  await expect(page.getByRole('status')).toHaveText('پیوند بازیابی نامعتبر، منقضی یا استفاده‌شده است.');
});

test('chart bounds include portraits in both orientations and chart modes', async ({page})=>{
  await mountDemo(page);
  await page.setViewportSize({width:1368,height:743});
  await page.goto('/#/organization/chart');
  for(const mode of ['سمت‌های سازمانی','دپارتمان‌ها']){
    await page.getByRole('radio',{name:mode,exact:true}).click();
    for(const direction of ['افقی','عمودی']){
      await page.getByRole('radio',{name:direction,exact:true}).click();
      await expect(page.locator(mode==='دپارتمان‌ها'?'.department-position-title small':'.chart-person-names').first()).toBeVisible();
      if(direction==='افقی'){
        await expect.poll(()=>page.locator('.react-flow__edge').evaluateAll(edges=>{
          if(!edges.length)return false;
          return edges.every(edge=>{
            const [source,target]=edge.dataset.id.split('->');
            const path=edge.querySelector('.react-flow__edge-path');
            const point=(length)=>path.getPointAtLength(length).matrixTransform(path.getScreenCTM());
            return [[source,point(0),'left'],[target,point(path.getTotalLength()),'right']].every(([id,p,side])=>{
              const rect=document.querySelector('.react-flow__node[data-id="'+id+'"] .flow-org-node').getBoundingClientRect();
              return Math.abs(rect[side]-p.x)<2 && Math.abs((rect.top+rect.bottom)/2-p.y)<2;
            });
          });
        })).toBe(true);
      }
      for(const zoom of ['بزرگ‌نمایی چارت','کوچک‌نمایی چارت']){
        await page.getByRole('button',{name:zoom,exact:true}).click();
        await expect.poll(()=>page.locator('.flow-org-node').evaluateAll(nodes=>{
          if(nodes.length<2)return ['missing cards'];
          const boxes=nodes.map(node=>{
            const parts=[node,...node.querySelectorAll('.person-avatar,.node-toggle')].map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height);
            return {left:Math.min(...parts.map(r=>r.left)),top:Math.min(...parts.map(r=>r.top)),right:Math.max(...parts.map(r=>r.right)),bottom:Math.max(...parts.map(r=>r.bottom))};
          });
          return boxes.flatMap((a,i)=>boxes.slice(i+1).filter(b=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom));
        })).toEqual([]);
      }
    }
  }
});

test('Namayar resolves multiple authenticated positions and rejects an inactive session',async({page})=>{
  await mountDemo(page);
  await page.goto('/#/dashboard');
  await page.getByRole('button',{name:'باز کردن نمایار',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'گفتگو با نمایار'});
  const positions=snapshot.positions.slice(0,2);
  let active=true;
  await page.route('**/rpc/nama_demo_session_access',route=>route.fulfill({json:{active,admin:false}}));
  await page.route('**/rpc/nama_demo_my_positions',route=>route.fulfill({json:positions.map(p=>p.id)}));
  await page.route('**/rpc/nama_demo_claim_account',route=>route.fulfill({json:snapshot.persons[0].id}));
  const ask=async question=>{
    await panel.locator('textarea').fill(question);
    await panel.getByRole('button',{name:'ارسال سؤال'}).click();
  };
  await ask('من چه سمتی دارم؟');
  for(const p of positions)await expect(panel).toContainText(p.title);
  const kpi=snapshot.kpis.find(k=>!['KPI-03','KPI-04'].includes(k.code));
  await page.route('**/rpc/nama_demo_authenticated_snapshot',route=>route.fulfill({json:{...snapshot,
    access:{all_kpis:true},kpis:[{...kpi,code:'FIXTURE',name:'شاخص سمت خودم',target_value:null},{...snapshot.kpis[1],name:'شاخص سمت دیگر'}],
    kpiOrgLinks:[{position_id:positions[1].id,kpi_id:kpi.id,org_unit_id:null}]}}));
  await ask('شاخص‌های مرتبط با سمت من کدام‌اند؟');
  await expect(panel).toContainText('شاخص سمت خودم');
  await expect(panel).toContainText('هدف: ثبت نشده');
  await expect(panel).not.toContainText('شاخص سمت دیگر');
  const goal={...portfolio.objectives[0],title:'هدف دورهٔ جاری واحد',ownerUnitId:positions[0].org_unit_id,level:'DEPARTMENT'};
  await page.route('**/rpc/nama_demo_my_goals',route=>route.fulfill({json:{...portfolio,wholeOrg:false,
    objectives:[goal],keyResults:[{...portfolio.keyResults[0],objectiveId:goal.id,title:'نتیجهٔ ثبت‌شده'}]}}));
  await ask('اهداف دپارتمان من چیست؟');
  await expect(panel).toContainText(goal.title);
  await expect(panel).toContainText('نتیجهٔ ثبت‌شده');
  await ask('اهداف کل سازمان چیست؟');
  await expect(panel).toContainText('اهداف کل سازمان خارج از سطح دسترسی فعلی شماست');
  active=false;
  await ask('دپارتمان من کدام است؟');
  await expect(panel).toContainText('نشست یا دسترسی حساب تغییر کرده است');
});

test('desktop version, account actions and opaque frozen table headers',async({page})=>{
  await lifecycleFixture(page);
  await page.setViewportSize({width:1368,height:743});
  await page.goto('/#/admin/users');
  const version=page.locator('.side .nama-version');
  await expect(version).toBeHidden();
  await page.locator('.layout-menu-toggle:visible').click();
  await expect(version).toBeVisible();
  await page.locator('.profile-menu summary').click();
  await expect(page.locator('.profile-dropdown button')).toHaveText(['تغییر رمز عبور','خروج از حساب']);
  await page.locator('.profile-menu summary').click();
  for(const [path,table] of [['users','account-list-table'],['access','access-list-table']]){
    await page.goto('/#/admin/'+path);
    const header=page.locator('.'+table+' thead th').first();
    await expect(header).toHaveCSS('position','sticky');
    expect(await header.evaluate(el=>getComputedStyle(el).backgroundColor)).toMatch(/^rgb\(/);
  }
});

test('general Namayar request sends no record context or personal conversation',async({page})=>{
  await mountDemo(page);
  const bodies=[];
  await page.route('**/functions/v1/namayar-gemini',route=>{
    if(route.request().method()==='GET')return route.fulfill({json:{remaining_percent:99}});
    bodies.push(route.request().postDataJSON());
    return route.fulfill({json:{paragraphs:['پاسخ آزمایشی مدل'],links:[],sources:[]}});
  });
  await page.route('**/rpc/nama_demo_session_access',route=>route.fulfill({json:{active:true,admin:true}}));
  await page.goto('/#/kpis/'+snapshot.kpis[0].id);
  await page.getByRole('button',{name:'باز کردن نمایار',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'گفتگو با نمایار'});
  const ask=async question=>{
    await panel.locator('textarea').fill(question);
    await panel.getByRole('button',{name:'ارسال سؤال'}).click();
  };
  await ask('من چه سمتی دارم؟');
  await expect(panel).toContainText('شخص سازمانی به این حساب متصل نیست');
  await ask('تفاوت اثربخشی و کارایی چیست؟');
  await expect(panel).toContainText('پاسخ آزمایشی مدل');
  expect(bodies).toHaveLength(1);
  expect(bodies[0].context).toEqual({pageType:'kpi'});
  expect(bodies[0].history).toEqual([]);
  await page.evaluate(()=>{
    const key='nama-demo-admin-session-v2';
    const session=JSON.parse(localStorage.getItem(key));
    session.user={...session.user,id:crypto.randomUUID(),email:'viewer@nama-demo.example',app_metadata:{}};
    localStorage.setItem(key,JSON.stringify(session));
    const channel=new BroadcastChannel(key);
    channel.postMessage({event:'SIGNED_IN',session});channel.close();
  });
  await expect(page.getByText('پاسخ آزمایشی مدل',{exact:true})).toHaveCount(0);
});

for(const admin of [true,false]){
  test('page tours advance for chart role '+(admin?'admin':'viewer on mobile'),async({page})=>{
    await mountDemo(page,admin);
    await page.setViewportSize({width:admin?1368:390,height:743});
    await page.goto('/#/organization/chart');
    await expect(page.locator('[data-tour="chart-focus"]').first()).toBeVisible();
    if(admin)await page.getByRole('button',{name:'راهنمای این صفحه',exact:true}).click();
    else{
      await page.getByRole('button',{name:'باز کردن نمایار',exact:true}).click();
      await page.locator('.namayar-panel').getByRole('button',{name:/تور|راهنمای.*صفحه/}).first().click();
    }
    const tour=page.locator('[data-tour-dialog]');
    await expect(tour).toBeVisible();
    const seen=[];
    while(await tour.count()){
      expect(seen.length).toBeLessThan(20);
      seen.push(await tour.locator('h2').innerText());
      const rect=await tour.locator('.tour-popover').boundingBox();
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x+rect.width).toBeLessThanOrEqual((await page.viewportSize()).width);
      await tour.getByRole('button',{name:/بعدی|پایان راهنما/}).click();
    }
    expect(seen.includes('مدیریت ساختار')).toBe(admin);
  });
}

test('header uses the linked person photo on desktop and mobile',async({page})=>{
  await mountDemo(page,false);
  const person=snapshot.persons[0];
  const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=';
  await page.route('**/rpc/nama_demo_claim_account',route=>route.fulfill({json:person.id}));
  await page.route('**/rpc/nama_demo_authenticated_snapshot',route=>route.fulfill({json:{...snapshot,
    persons:[{...person,avatar_data_url:photo}],access:{all_kpis:false,all_processes:false,view_reports:false,view_okr:false}}}));
  await page.goto('/#/dashboard');
  for(const [width,selector] of [[1368,'.profile-menu summary'],[390,'.mobile-menu-button']]){
    await page.setViewportSize({width,height:743});
    const image=page.locator(selector+' img');
    await expect(image).toBeVisible();
    expect(await image.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  }
});

test('manual KPI profile saves supported fields independently of the wizard',async({page})=>{
  await mountDemo(page);
  await page.goto('/#/kpis?tab=profiles');
  await expect(page.getByRole('button',{name:'ثبت مقادیر',exact:true})).toHaveClass(/primary/);
  const indicator=snapshot.kpis[0];
  await page.goto('/#/kpis/'+indicator.id);
  await page.getByRole('button',{name:'ویرایش شاخص'}).click();
  const dialog=page.getByRole('dialog',{name:'ویرایش شاخص'});
  const name=dialog.getByLabel('نام شاخص',{exact:true});
  await name.fill('شاخص ویرایش دستی');
  for(const label of ['تعریف شاخص','فرمول محاسبه','واحد سنجش','تناوب']){
    const field=dialog.getByLabel(label,{exact:true});
    if(!(await field.inputValue()))await field.fill('مقدار آزمایشی');
  }
  await dialog.getByLabel('دپارتمان مرتبط').selectOption({index:1});
  await dialog.getByLabel('سمت مرتبط').selectOption('');
  await dialog.getByRole('button',{name:'ذخیره',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading',{name:'شاخص ویرایش دستی',exact:true})).toBeVisible();
});
for(const admin of [true,false]){
 test('chart review captures '+(admin?'admin':'personal'),async({page},info)=>{
  await mountDemo(page,admin);
  const position=snapshot.positions[0],personId=snapshot.assignments.find(a=>a.position_id===position.id).person_id;
  if(!admin){
   const image=readFileSync(new URL('../data/avatars/sample-10.webp',import.meta.url)).toString('base64');
   await page.route('**/rpc/nama_demo_claim_account',r=>r.fulfill({json:personId}));
   await page.route('**/rpc/nama_demo_authenticated_snapshot',r=>r.fulfill({json:{...snapshot,access:{},persons:snapshot.persons.map(p=>p.id===personId?{...p,avatar_data_url:'data:image/webp;base64,'+image}:p)}}));
  }
  for(const width of [1368,360,390,430]){
   await page.setViewportSize({width,height:width===1368?743:844});
   await page.goto('/#/organization/chart');
   const direction=page.getByRole('radio',{name:'افقی',exact:true});
   const diagram=page.getByRole('radio',{name:'نمودار',exact:true});
   if(await diagram.isVisible())await diagram.click();
   await expect(direction).toBeVisible();
   await direction.click();
   await expect(page.locator('.flow-org-node').first()).toBeVisible();
   await page.evaluate(id=>window.dispatchEvent(new CustomEvent('nama:chart-center',{detail:{id}})),position.id);
   await expect(page.locator('.chart-person-names').first()).toBeVisible();
   if(width<761){
    await expect(page.locator('.topbar .namayar-launcher')).toBeVisible();
    await expect(page.locator('.namayar-launcher')).toHaveCount(1);
    await expect(page.locator('.topbar .tour-launcher')).toHaveCount(0);
    for(const icon of await page.locator('.chart-header [role=radio] svg').all())await expect(icon).toBeVisible();
    await expect(page.locator(admin?'.mobile-menu-button svg':'.mobile-menu-button img')).toBeVisible();
   }else{
    await expect(page.locator('.namayar-root .namayar-launcher')).toBeVisible();
    await expect(page.locator('.tour-launcher')).toBeVisible();
   }
   await page.waitForTimeout(350);
   await page.screenshot({path:(globalThis.process.env.NAMA_VISUAL_DIR??info.outputDir)+'/'+(admin?'admin':'personal')+'-'+width+'.png',animations:'disabled'});
   if(width===390||width===1368){
    for(const mode of ['دپارتمان‌ها','سمت‌های سازمانی']){
     await page.getByRole('radio',{name:mode,exact:true}).click();
     await page.getByRole('radio',{name:'عمودی',exact:true}).click();
     const card=page.locator(mode==='دپارتمان‌ها'?'.flow-department-node:has(.department-position-title small)':'.flow-org-node:has(.chart-person-names)').first();
     const id=await card.locator('..').getAttribute('data-id');
     await page.evaluate(id=>window.dispatchEvent(new CustomEvent('nama:chart-center',{detail:{id}})),id);
     await page.waitForTimeout(350);
     await page.screenshot({path:(globalThis.process.env.NAMA_VISUAL_DIR??info.outputDir)+'/'+(admin?'admin':'personal')+'-'+width+(mode==='دپارتمان‌ها'?'-departments':'-positions')+'-vertical.png',animations:'disabled'});
    }
   }
  }
 });
}

for(const local of [true,false]){
 test('Documents and account row alignment for '+(local?'local':'external')+' provider',async({page},info)=>{
  await lifecycleFixture(page,{local});
  await page.goto('/#/dashboard');
  for(const width of [1368,390]){
   await page.setViewportSize({width,height:width===390?844:743});
   const mobile=width===390;
   await page.locator(mobile?'.mobile-menu-button':'.profile-menu summary').click();
   const group=page.locator((mobile?'.mobile-menu-sheet':'.profile-dropdown')+' .account-menu-actions');
   const rows=group.locator('.text-button');
   await expect(rows).toHaveText(local?['مستندات','تغییر رمز عبور','خروج از حساب']:['مستندات','خروج از حساب']);
   await expect(page.locator('.side a[href="#/documents"], .mobile-menu-sheet nav a[href="#/documents"]')).toHaveCount(0);
   const boxes=await rows.evaluateAll(nodes=>nodes.map(node=>{
     const r=node.getBoundingClientRect(),icon=node.querySelector('svg').getBoundingClientRect();
     return [r.height,icon.x,icon.width,icon.height,getComputedStyle(node).gap,getComputedStyle(node).padding];
   }));
   for(const box of boxes)expect(box).toEqual(boxes[0]);
   await page.screenshot({path:info.outputPath('account-menu-'+width+'.png'),animations:'disabled'});
   await group.getByRole('link',{name:'مستندات'}).click();
   await expect(page).toHaveURL(/#\/documents$/);
   await expect(group).toBeHidden();
   await page.goto('/#/dashboard');
  }
 });
}

test('shared KPI list starts just under its filters on desktop and mobile', async ({page}) => {
  await mountDemo(page,true,true);
  for (const [width,height] of [[1500,1000],[1366,768],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.goto('/#/kpis?tab=profiles');
    const filters = page.getByRole('textbox',{name:'جست‌وجو در شاخص‌ها'});
    const grid = page.locator('.kpi-workspace .layout-table');
    await expect(grid).toBeVisible();
    const [bar,table]=await Promise.all([page.locator('.kpi-workspace .module-toolbar').boundingBox(),grid.boundingBox()]);
    const row=await filters.boundingBox();
    console.log(`KPI list ${width}×${height}: toolbar-to-filters=${Math.round(row.y-bar.y-bar.height)}px`);
    expect(row.y-bar.y-bar.height).toBeLessThan(32);
    expect(table.y).toBeLessThan(height-100);
    await expect(page.getByRole('link',{name:'دیدن داشبورد و سوابق قبلی'})).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  }
  await page.getByRole('button',{name:'داشبورد شاخص‌ها',exact:true}).click();
  await expect(page.locator('.commercial-kpi-dashboard')).toBeVisible();
  await expect(page.getByText('مقادیر اولیه نمونه‌اند.',{exact:false})).toHaveCount(0);
});

import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
const reviewSizes = [
  [1366, 768],
  [1920, 1080],
  [1280, 720],
  [1024, 768],
  [390, 844],
  [360, 800],
];
async function reviewScreen(page, info, name) {
  for (const [width, height] of reviewSizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: info.outputPath(name + width + '.png'), animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}
test('position groups, level editing and persistence', async ({ page }, info) => {
  test.setTimeout(120000);
  await mountDemo(page);
  await page.goto('/#/organization/chart');
  const group = page.locator('.position-cluster button:enabled').first();
  await expect(group).toBeVisible();
  const cards = page.locator('.org-position-node');
  const count = await cards.count();
  await group.click();
  await expect.poll(() => cards.count()).toBeLessThan(count);
  await page.locator('.position-cluster button[aria-expanded=false]').click();
  await expect(cards).toHaveCount(count);
  await page.getByRole('button', { name: 'ویرایش چارت', exact: true }).click();
  await page.getByText('سطوح سازمانی', { exact: true }).click();
  const levels = page.locator('.chart-levels');
  for (const title of ['ریشه', 'کارشناسی', 'مدیریت']) {
    await levels.getByText('افزودن سطح').click();
    await levels.locator('input').last().fill(title);
  }
  await levels.getByLabel('بالا بردن مدیریت').click();
  await expect(levels.locator('input').nth(1)).toHaveValue('مدیریت');
  await expect(levels.locator('select, table, [data-tour="level-mapping"]')).toHaveCount(0);
  await expect(levels).not.toContainText('تخصیص سطح به سمت‌ها');
  const save = levels.getByText('ذخیره و اعمال در چارت');
  await save.click();
  await expect(save).toBeDisabled();
  const stored = () => page.evaluate(org => JSON.parse(localStorage.getItem('nama-chart-levels:' + org)),
    snapshot.organization.id);
  const initial = await stored();
  expect(initial.bindings).toEqual({});
  await page.locator('[data-tour="tab-positions"]').click();
  const first = page.locator('.chart-management tbody tr').first();
  await first.getByRole('button', {name:'ویرایش', exact:true}).click();
  const form = page.locator('dialog.entity-dialog');
  await form.locator('[name=chartLevel]').selectOption({ label: 'ریشه' });
  await form.getByRole('button', {name:'ذخیره', exact:true}).click();
  await expect(form).toHaveCount(0);
  const assigned = await stored();
  expect(Object.values(assigned.bindings)).toEqual([initial.levels[0].id]);
  await page.locator('[data-tour="tab-levels"]').click();
  await expect(levels.getByLabel('حذف ریشه')).toBeDisabled();
  await expect(levels.getByLabel('حذف ریشه')).toHaveAttribute('title', /سمت‌ها/);
  await levels.locator('input').first().fill('مدیریت ارشد');
  await levels.getByLabel('پایین بردن مدیریت ارشد').click();
  await levels.getByLabel('حذف کارشناسی').click();
  await save.click();
  await expect(save).toBeDisabled();
  await expect.poll(async () => (await stored()).revision).toBe(assigned.revision + 1);
  expect((await stored()).bindings).toEqual(assigned.bindings);
  await expect
    .poll(() =>
      page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('nama-chart-levels:'))),
    )
    .toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'ویرایش چارت', exact: true }).click();
  await page.getByText('سطوح سازمانی', { exact: true }).click();
  await expect(levels.locator('input').first()).toHaveValue('مدیریت');
  await expect(levels.locator('input').nth(1)).toHaveValue('مدیریت ارشد');
  await expect(levels.locator('input')).toHaveCount(2);
  await expect(levels.getByLabel('حذف مدیریت ارشد')).toBeDisabled();
  expect((await stored()).bindings).toEqual(assigned.bindings);
  await reviewScreen(page, info, 'levels');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'نمایش کل چارت', exact: true }).click();
  await reviewScreen(page, info, 'chart');
  await page.getByRole('radio', { name: 'افقی', exact: true }).click();
  await reviewScreen(page, info, 'horizontal');
  const search = page.getByLabel('یافتن واحد، سمت یا شخص در چارت');
  await search.fill(snapshot.positions[0].title);
  await page.locator('.chart-search-results button').first().click();
  await expect(page.locator('.chart-insight-popover')).toBeVisible();
});

test('XLSX download, validation, revision and reload', async ({ page }, info) => {
  test.setTimeout(150000);
  await mountDemo(page, true, false, true);
  await page.route('**/rpc/nama_demo_authenticated_snapshot', (route) =>
    route.fulfill({
      json: {
        ...snapshot,
        organization: { ...snapshot.organization, primary_color: '#2f4f86' },
        kpis: snapshot.kpis.map((k, i) => ({ ...k, frequency: i % 2 ? 'ماهانه' : 'هفتگی' })),
      },
    }),
  );
  const button = (name) => page.getByRole('button', { name, exact: true });
  const wizard = page.locator('.kpi-import');
  const open = async () => {
    await button('ثبت مقادیر').click();
    await expect(page.locator('.commercial-kpi-entry-v3 form')).toBeVisible();
    await button('ورود گروهی از اکسل').click();
  };
  await page.goto('/#/kpis?tab=profiles');
  await open();
  const accent = 'rgb(47, 79, 134)';
  await expect(wizard.locator('h1')).toHaveCSS('color', accent);
  await expect(wizard.locator('nav .active b')).toHaveCSS('background-color', accent);
  await expect(wizard.locator('footer .primary')).toHaveCSS('background-color', accent);
  await expect(wizard.locator('.item input').first()).toHaveCSS('accent-color', accent);
  for (const f of ['هفتگی', 'ماهانه']) {
    await button(f).click();
    await wizard.locator('.item input').first().check();
    await button('پاک کردن فیلترها').click();
  }
  await expect(wizard.locator('.marked')).toHaveCount(2);
  await reviewScreen(page, info, 'step1');
  await button('انتخاب بازه').click();
  await button('این هفته').click();
  await expect(wizard.locator('.line')).toHaveCount(2);
  await reviewScreen(page, info, 'step2');
  const download = page.waitForEvent('download');
  await button('دانلود قالب').click();
  const book = unzipSync(readFileSync(await (await download).path()));
  const sheet = 'xl/worksheets/sheet1.xml';
  const xml = strFromU8(book[sheet]);
  expect(xml).toContain('rightToLeft="1"');
  expect(xml).toContain('frozen');
  expect(strFromU8(book['xl/styles.xml'])).toContain('FFF0BE');
  expect(strFromU8(book['xl/styles.xml'])).toContain('2F4F86');
  const fill = (bad = false) => {
    const rows = xml.replace(/<row\b[^>]*>[\s\S]*?<\/row>/g, (row) => {
      const i = Number(row.match(/r="(\d+)"/)?.[1]);
      if (i === 1) return row;
      return row
        .replace(/<c r="F\d+"[^>]*(?:\/>|>[\s\S]*?<\/c>)/, '')
        .replace(
          '</row>',
          '<c r="F' +
            i +
            '" t="inlineStr"><is><t>' +
            (i === 2 ? '۱۲٫۵' : bad ? 'abc' : '0') +
            '</t></is></c></row>',
        );
    });
    return {
      name: 'values.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(zipSync({ ...book, [sheet]: strToU8(rows) })),
    };
  };
  await wizard.locator('footer .primary').click();
  await reviewScreen(page, info, 'step3');
  const input = wizard.locator('input[type=file]');
  for (const invalid of [
    Buffer.from('bad'),
    Buffer.alloc(2000001),
    Buffer.from(zipSync({ ...book, [sheet]: strToU8(xml.replace('</c>', '<f>1</f></c>')) })),
  ]) {
    await input.setInputFiles({
      name: 'invalid.xlsx',
      mimeType: 'application/octet-stream',
      buffer: invalid,
    });
    await expect(wizard.getByRole('alert')).toBeVisible();
    await expect(wizard).toHaveAttribute('aria-busy', 'false');
  }
  await input.setInputFiles(fill(true));
  await expect(wizard.getByRole('alert')).toContainText('اصلاح');
  const report = page.waitForEvent('download');
  await button('گزارش خطاها').click();
  const errors = unzipSync(readFileSync(await (await report).path()));
  expect(errors[sheet]).toBeTruthy();
  expect(strFromU8(errors['xl/styles.xml'])).toContain('2F4F86');
  await button('بارگذاری مجدد').click();
  await input.setInputFiles(fill());
  await expect(wizard.locator('.line').first()).toContainText('۱۲٫۵');
  await reviewScreen(page, info, 'step4');
  await button('بازگشت').click();
  await button('بررسی فایل').click();
  await button('تأیید ثبت گروهی').click();
  await expect(wizard.locator('.done')).toBeVisible();
  await page.reload();
  await open();
  await wizard.locator('.tools input').first().check();
  await button('انتخاب بازه').click();
  await button('این هفته').click();
  await wizard.locator('footer .primary').click();
  await input.setInputFiles(fill());
  await expect(wizard).toContainText('قبلی');
  await expect(button('تأیید ثبت گروهی')).toBeDisabled();
  await wizard.locator('input[type=checkbox]').check();
  await button('تأیید ثبت گروهی').click();
  await expect(wizard.locator('.done')).toBeVisible();
});

for (const [width, question, title] of [
  [1366, 'چجوری اکسل شاخص‌هامو وارد کنم؟', 'انتخاب شاخص'],
  [1024, 'چطور سطح سمت رو عوض کنم؟', 'تعیین سطح سمت'],
  [390, 'چطور سطح سازمانی تعریف کنم؟', 'سطوح سازمانی'],
  [360, 'تغییر گذرواژه', 'حساب من'],
]) {
  test('Namayar focused task ' + width, async ({ page }, info) => {
    await mountDemo(page, true, false, true);
    await page.route('**/rpc/nama_demo_session_access', (route) =>
      route.fulfill({ json: { active: true, admin: true } }),
    );
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#/dashboard');
    await page.getByRole('button', { name: 'باز کردن نمایار', exact: true }).click();
    const panel = page.locator('.namayar-panel');
    await panel.locator('textarea').fill(question);
    await panel.getByRole('button', { name: 'ارسال سؤال' }).click();
    await expect(panel).toContainText(title);
    await panel.getByText('شروع راهنمای تصویری', { exact: true }).click();
    const tour = page.locator('[data-tour-dialog]');
    await expect(tour.locator('h2')).toHaveText(title, { timeout: 10000 });
    await expect(tour.locator('.tour-spotlight')).toBeVisible();
    await page.screenshot({ path: info.outputPath('tour' + width + '.png') });
    await tour.getByText('بعدی', { exact: true }).click();
    await tour.getByText('قبلی', { exact: true }).click();
    await expect(tour.locator('h2')).toHaveText(title);
    await page.keyboard.press('Escape');
    await expect(tour).toHaveCount(0);
    await expect(page.locator(width === 1024 ? '[data-tour=position-search]' : width === 390 ? '.chart-levels' : width === 360 ? '.mobile-menu-button' : '.kpi-import')).toBeVisible();
  });
}
test('Namayar viewer cannot launch management or Excel and falls back on outage', async ({ page }) => {
  await mountDemo(page, false, false, true);
  await page.route('**/rpc/nama_demo_session_access', (route) =>
    route.fulfill({ json: { active: true, admin: false } }),
  );
  await page.goto('/#/dashboard');
  await page.getByRole('button', { name: 'باز کردن نمایار', exact: true }).click();
  const panel = page.locator('.namayar-panel');
  for (const [question, answer] of [
    ['از کجا قالب اکسل بگیرم؟', 'تخصیص مجاز'],
    ['چطور سطح سازمانی تعریف کنم؟', 'دسترسی فعلی'],
    ['تفاوت اثربخشی و کارایی چیست؟', 'کارایی'],
  ]) {
    await panel.locator('textarea').fill(question);
    await panel.getByRole('button', { name: 'ارسال سؤال' }).click();
    await expect(panel.locator('.namayar-message.assistant').last()).toContainText(answer);
    await expect(panel.locator('[role=log]')).toHaveAttribute('aria-busy', 'false');
    await expect(panel.locator('.namayar-task-actions')).toHaveCount(0);
  }
});

test('single entry and corrections still show the authoritative history', async ({ page }) => {
  await mountDemo(page, true, false, true);
  await page.goto('/#/kpis?tab=profiles');
  await page.getByRole('button', { name: 'ثبت مقادیر', exact: true }).click();
  const form = page.locator('.commercial-kpi-entry-v3 form');
  await form.getByLabel('شاخص', { exact: true }).selectOption({ index: 1 });
  await form.locator('summary').click();
  await form.locator('.jalali-calendar-days button').first().click();
  const value = form.locator('input[inputmode=decimal]');
  await value.fill('۱۲٫۵');
  await form.getByText('ثبت مقدار', { exact: true }).click();
  await expect(form.getByText('ثبت اصلاح')).toBeVisible();
  await value.fill('0');
  await form.getByText('ثبت اصلاح').click();
  const history = page.locator('.commercial-kpi-entry-v3 .kpi-chart-values').first();
  await expect(history.locator('summary')).toContainText('· 0');
  await history.locator('summary').click();
  await expect(history.locator('li')).toContainText('12.5');
});

test('centered position stems, shared stroke and opaque portrait and header layers', async ({
  page,
}, info) => {
  test.setTimeout(75000);
  await mountDemo(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/#/organization/chart');
  const chart = page.locator('.position-flow');
  const node = (title) =>
    chart
      .locator('.react-flow__node')
      .filter({ has: page.locator('.position-node-text strong').filter({ hasText: title }) })
      .first();
  const paths = chart.locator('.react-flow__edge-path');
  const focused = (title) => node(title).locator('.org-position-node.on-reporting-path');
  const fit = async () => {
    await page.getByRole('button', { name: 'نمایش کل چارت', exact: true }).click();
    await page.mouse.move(1, 1);
  };
  async function checkGeometry(vertical) {
    await expect
      .poll(() =>
        paths.evaluateAll((paths, vertical) => {
          const rects = new Map(
            Array.from(document.querySelectorAll('.position-flow .react-flow__node'), (n) => [
              n.dataset.id,
              n.querySelector('.flow-org-node').getBoundingClientRect(),
            ]),
          );
          if (paths.length !== rects.size - 1 || !paths.length) return ['incomplete'];
          return paths.flatMap((path) => {
            const [from, to] = path.closest('.react-flow__edge').dataset.id.split('->');
            const start = rects.get(from),
              end = rects.get(to);
            if (!start || !end) return [to];
            const point = (l) => path.getPointAtLength(l).matrixTransform(path.getScreenCTM());
            const a = point(0),
              b = point(path.getTotalLength());
            const anchor = (r, source) =>
              vertical
                ? [(r.left + r.right) / 2, source ? r.bottom : r.top]
                : [source ? r.left : r.right, (r.top + r.bottom) / 2];
            const [x, y] = anchor(start, true),
              [u, v] = anchor(end, false);
            if (Math.max(Math.abs(x - a.x), Math.abs(y - a.y), Math.abs(u - b.x), Math.abs(v - b.y)) > 0.6)
              return ['off center ' + to];
            const commands = path.getAttribute('d').split(' L');
            const aligned = Math.abs(vertical ? x - u : y - v) < 0.1;
            if (commands.length !== (aligned ? 2 : 4)) return ['unnecessary bend ' + to];
            return [];
          });
        }, vertical),
      )
      .toEqual([]);
  }
  await expect(node('اپراتور مونتاژ')).toBeVisible();
  await page.getByRole('radio', { name: 'عمودی', exact: true }).click();
  await fit();
  await checkGeometry(true);
  await node('اپراتور مونتاژ').locator('.node-select').hover();
  await expect(focused('مدیر عامل')).toHaveCount(1);
  await expect(focused('مسئول تولید')).toHaveCount(1);
  await expect(focused('مدیر فروش')).toHaveCount(0);
  const direct = chart.locator('.react-flow__edge[data-id*="مدیر عامل->"] .react-flow__edge-path');
  await expect
    .poll(() =>
      direct.evaluateAll((paths) =>
        paths
          .filter((p) => getComputedStyle(p).strokeDasharray === 'none')
          .map((p) => [
            p.closest('.react-flow__edge').dataset.id.split('|').at(-1),
            getComputedStyle(p).stroke,
          ]),
      ),
    )
    .toEqual([['مسئول تولید', 'rgb(0, 129, 115)']]);
  const header = chart
    .locator('.position-cluster button')
    .filter({ has: page.getByText('تولید', { exact: true }) });
  // With the stem directly behind the header and avatar, hiding the SVG layer
  // must not change any pixels in their opaque centers, even on the active path.
  for (const target of [header, node('مسئول تولید').locator('.person-avatar-button').first()]) {
    const rect = await target.boundingBox();
    const clip = {
      x: Math.floor(rect.x + rect.width * 0.36),
      y: Math.floor(rect.y + rect.height * 0.22),
      width: Math.floor(rect.width * 0.28),
      height: Math.floor(rect.height * 0.54),
    };
    const visible = await page.screenshot({ clip, animations: 'disabled' });
    const hidden = await page.screenshot({
      clip,
      animations: 'disabled',
      style: '.position-flow .react-flow__edges{visibility:hidden!important}',
    });
    expect(visible.equals(hidden)).toBe(true);
  }
  await page.screenshot({ path: info.outputPath('highlighted-stems.png'), animations: 'disabled' });
  await header.click();
  await expect(node('اپراتور مونتاژ')).toHaveCount(0);
  await checkGeometry(true);
  await header.click();
  await expect(node('اپراتور مونتاژ')).toBeVisible();
  await checkGeometry(true);
  await node('مدیر فروش').locator('.node-toggle').click();
  await expect(node('سرپرست فروش')).toHaveCount(0);
  await checkGeometry(true);
  await node('مدیر فروش').locator('.node-toggle').click();
  await expect(node('سرپرست فروش')).toBeVisible();
  await page.getByRole('radio', { name: 'افقی', exact: true }).click();
  await fit();
  await checkGeometry(false);
  await page.getByRole('button', { name: 'بزرگ‌نمایی چارت', exact: true }).click();
  await checkGeometry(false);
  await page.getByRole('radio', { name: 'عمودی', exact: true }).click();
  await fit();
  await node('مدیر فروش').locator('.node-select').click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'تمرکز روی شاخهٔ انتخاب‌شده', exact: true }).click();
  await expect(paths).toHaveCount(2);
  await checkGeometry(true);
});

test('shared level definitions retain published and local bindings, including multi-seat roles', async ({page}) => {
  await mountDemo(page);
  await page.route('http://127.0.0.1:4173/', async route => {
    const response = await route.fetch();
    await route.fulfill({response, body:(await response.text()).replace('"demoManagement":true',
      '"demoManagement":true,"demoChartShared":true')});
  });
  const [role, hidden] = snapshot.positions;
  const peer = {...role, id:'extra-local-seat'};
  // Local demo edits may omit a published position without removing it from the server.
  const positions = [role, peer, ...snapshot.positions.slice(2)];
  const organization = snapshot.organization.id;
  const levels = [{id:'a',title:'اول'}, {id:'b',title:'دوم'}];
  let shared = {organization, levels, revision:4, bindings:{[role.id]:'a', [hidden.id]:'b'}};
  const writes = [];
  await page.route('**/rpc/nama_demo_chart_settings', route => {
    const change = route.request().postDataJSON()?.p_change;
    if (change) {
      writes.push(change);
      shared = {...change, revision:change.revision + 1};
    }
    return route.fulfill({json:shared});
  });
  await page.addInitScript(({positions, organization, peer}) => {
    localStorage.setItem('nama-demo-edits-v1', JSON.stringify({positions}));
    localStorage.setItem('nama-chart-levels:' + organization, JSON.stringify({bindings:{[peer.id]:'a', 'removed-local-seat':'a'}}));
  }, {positions, organization, peer});
  await page.goto('/#/organization/chart');
  await page.getByRole('button', {name:'ویرایش چارت',exact:true}).click();
  await page.locator('[data-tour="tab-levels"]').click();
  const editor = page.locator('.chart-levels');
  await expect(editor.getByLabel('حذف دوم')).toBeDisabled();
  await editor.locator('input').first().fill('سطح اول');
  await editor.getByText('ذخیره و اعمال در چارت').click();
  await expect(editor.locator('input').first()).toBeEnabled();
  expect(writes).toEqual([{organization, revision:4, levels:[{id:'a',title:'سطح اول'},levels[1]],
    bindings:{[role.id]:'a', [hidden.id]:'b'}}]);
  const local = () => page.evaluate(org => JSON.parse(localStorage.getItem('nama-chart-levels:' + org)).bindings, organization);
  expect(await local()).toEqual({[peer.id]:'a'});
  await page.locator('[data-tour="tab-positions"]').click();
  await page.locator('.chart-management tbody tr').first().getByText('ویرایش').click();
  const form = page.locator('dialog.entity-dialog');
  await expect(form.locator('[name=chartLevel]')).toHaveValue('a');
  await form.locator('[name=chartLevel]').selectOption('b');
  await form.getByRole('button', {name:'ذخیره',exact:true}).click();
  await expect(form).toHaveCount(0);
  expect(writes[1].bindings).toEqual({[role.id]:'b', [hidden.id]:'b'});
  expect(await local()).toEqual({[peer.id]:'b'});
});

// Use hit-tested cells instead of assuming row heights or scrolling locators into view.
// A new wheel gesture must start on the inner element even after a boundary is reached.
async function wheelOver(page, targets, dy, dx = 0) {
  const point = await targets.evaluateAll(nodes => {
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      if (node.contains(document.elementFromPoint(x, y))) return {x, y};
    }
  });
  expect(point, 'a visible row cell should receive the wheel').toBeTruthy();
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(dx, dy);
}

const offset = locator => locator.evaluate(el => el.scrollTop);
const remaining = locator => locator.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);

for (const [width, height] of [[1366, 650], [1024, 768], [390, 844]]) {
  test('chart management wheel over rows in all four tabs ' + width, async ({page}) => {
    await page.setViewportSize({width, height});
    await mountDemo(page);
    await page.addInitScript(organization => localStorage.setItem('nama-chart-levels:' + organization,
      JSON.stringify({organization, revision:0, bindings:{},
        levels:Array.from({length:24}, (_,i) => ({id:String(i), title:'سطح ' + i}))})), snapshot.organization.id);
    await page.goto('/#/organization/chart');
    await page.getByRole('button', {name:'ویرایش چارت',exact:true}).click();
    const modal = page.locator('dialog.chart-management');
    const main = page.locator('#main');
    // Give the background real scroll range even at desktop sizes where the chart fits.
    await page.addStyleTag({content:'#main::after { content:""; display:block; min-height:110vh; flex:none }'});
    expect(await remaining(main)).toBeGreaterThan(100);
    const background = await offset(main);
    for (const tab of ['units','positions','people','levels']) {
      const button = modal.locator('[data-tour=tab-' + tab + ']');
      await button.click();
      await expect(button).toHaveClass(/active/);
      const rows = modal.locator(tab === 'levels' ? '.level-row input' : 'tbody td');
      await expect(rows.first()).toBeVisible();
      if (tab !== 'levels') expect(await remaining(modal.locator('.layout-table').first())).toBeLessThanOrEqual(1);
      const start = await offset(modal);
      await wheelOver(page, rows, 260);
      await expect.poll(() => offset(modal)).toBeGreaterThan(start);
      await wheelOver(page, rows, -600);
      await expect.poll(() => offset(modal)).toBe(0);
      expect(await offset(main)).toBe(background);
    }
    const rows = modal.locator('.level-row input');
    await wheelOver(page, rows, 4000);
    await expect.poll(() => remaining(modal)).toBeLessThanOrEqual(1);
    await wheelOver(page, rows, 400);
    await page.mouse.move(2, height / 2);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(250);
    expect(await offset(main)).toBe(background);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

test('table wheel scrolls inside first, chains both ways and preserves sticky headings and RTL', async ({page}) => {
  await mountDemo(page);
  await page.setViewportSize({width:1024,height:600});
  await page.goto('/#/processes');
  const main = page.locator('#main');
  const table = page.locator('.layout-table');
  const cells = table.locator('tbody td');
  await expect(cells.first()).toBeVisible();
  // Exercise a wide catalog with additional content below the list. Keep the actual
  // overflow rules, scroll owners and sticky positioning from the production CSS.
  await page.addStyleTag({content:`
    .layout-list .layout-table table { min-inline-size: 1300px; }
    #main::after { content:""; display:block; min-block-size:200px; flex:none; }
  `});
  expect(await remaining(main)).toBeGreaterThan(50);
  expect(await remaining(table)).toBeGreaterThan(300);
  const heading = table.locator('th').first();
  const top = (await heading.boundingBox()).y;
  await wheelOver(page, cells, 160);
  await expect.poll(() => offset(table)).toBeGreaterThan(0);
  expect(await offset(main)).toBe(0);
  expect(Math.abs((await heading.boundingBox()).y - top)).toBeLessThan(2);
  await wheelOver(page, cells, 0, -150);
  await expect.poll(() => table.evaluate(el => el.scrollLeft)).toBeLessThan(0);
  await wheelOver(page, cells, 10000);
  await expect.poll(() => remaining(table)).toBeLessThanOrEqual(1);
  expect(await offset(main)).toBe(0);
  await wheelOver(page, cells, 60);
  await expect.poll(() => offset(main)).toBeGreaterThan(0);
  await wheelOver(page, cells, -10000);
  await expect.poll(() => offset(table)).toBe(0);
  expect(await offset(main)).toBeGreaterThan(0);
  await wheelOver(page, cells, -160);
  await expect.poll(() => offset(main)).toBe(0);
  await table.focus();
  await page.keyboard.press('PageDown');
  await expect.poll(() => offset(table)).toBeGreaterThan(0);
});

test('chart retains wheel zoom and drag pan after closing management', async ({page}) => {
  await mountDemo(page);
  await page.goto('/#/organization/chart');
  await page.getByRole('button', {name:'ویرایش چارت',exact:true}).click();
  await page.locator('.chart-management').getByText('بستن',{exact:true}).click();
  const pane = page.locator('.position-flow .react-flow__pane');
  const transform = () => page.locator('.position-flow .react-flow__viewport').evaluate(el => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return {zoom:m.a, x:m.e, y:m.f};
  });
  await expect(pane).toBeVisible();
  const box = await pane.boundingBox();
  const x = box.x + 32, y = box.y + 42;
  await page.mouse.move(x, y);
  const before = await transform();
  const main = page.locator('#main'), initial = await offset(main);
  await page.mouse.wheel(0, -120);
  await expect.poll(async () => (await transform()).zoom).toBeGreaterThan(before.zoom);
  const zoomed = await transform();
  await page.mouse.down();
  await page.mouse.move(x + 75, y + 30, {steps:6});
  await page.mouse.up();
  await expect.poll(async () => (await transform()).x - zoomed.x).toBeGreaterThan(50);
  expect((await transform()).zoom).toBe(zoomed.zoom);
  expect(await offset(main)).toBe(initial);
});

test('people table chains wheel and touch into the chart management dialog', async ({page}) => {
  await mountDemo(page);
  await page.setViewportSize({width:1024,height:650});
  const person = snapshot.persons[0];
  const assignments = snapshot.positions.map(p => ({id:p.id,position_id:p.id,person_id:person.id}));
  await page.addInitScript(edits => localStorage.setItem('nama-demo-edits-v1', JSON.stringify(edits)),
    {persons:Array.from({length:16},(_,i)=>({...person,id:i?person.id+'-'+i:person.id,display_name:person.display_name+' '+i})),assignments});
  await page.goto('/#/organization/chart');
  await page.getByRole('button', {name:'ویرایش چارت',exact:true}).click();
  const dialog = page.locator('.chart-management');
  await dialog.locator('[data-tour=tab-people]').click();
  const list = dialog.locator('.layout-table').first();
  const cells = list.locator('tbody td');
  await expect(list.locator('tbody tr')).toHaveCount(16);
  await wheelOver(page, cells, 120);
  await expect.poll(() => offset(dialog)).toBeGreaterThan(0);
  await wheelOver(page, cells, -400);
  await expect.poll(() => offset(dialog)).toBe(0);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:true});
  const box = await cells.first().boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
  for (const distance of [25,50,80,120]) {
    await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x,y:y-distance}]});
  }
  await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await expect.poll(() => offset(dialog)).toBeGreaterThan(0);
  expect(await offset(list)).toBe(0);
  await cdp.detach();
});

test('widget families share preset dimensions and RTL resizing commits only on release',async({page},info)=>{
  await mountDemo(page,true,false,true);
  await page.addInitScript(snapshot=>{
    const links=snapshot.kpiOrgLinks.filter(l=>l.org_unit_id);
    const subjects=links.slice(0,2).map(l=>l.org_unit_id+'::'+l.kpi_id);
    const key='nama-demo-kpi-v110:'+snapshot.organization.id+'/demo-admin';
    if(localStorage.getItem(key))return;
    const widgets=['card','bar','line','combo','gauge'].map((family,i)=>({id:'review-'+i,family,a:subjects[0],...(family==='combo'?{b:subjects[1]}:{}),width:'normal',height:'normal',target:family==='combo'?'none':'manual',manual:35,theme:'forest'}));
    const periods=subjects.flatMap((subject_id,j)=>['2025-11-22','2025-12-22','2026-01-21'].map((start,i)=>({subject_id,kpi_id:links[j].kpi_id,start,end:start,kind:'ACTUAL',revision:1,revisions:[{revision:1,value:20+i*10+j*5}]})));
    localStorage.setItem(key,JSON.stringify({widgets,periods,revision:1}));
  },snapshot);

  await page.setViewportSize({width:1600,height:1000});
  await page.goto('/#/kpis');
  const cards=page.locator('.commercial-kpi-dashboard .review-resizable-card');
  await expect(cards).toHaveCount(5);
  const bounds=()=>cards.evaluateAll(nodes=>nodes.map(node=>[node.offsetWidth,node.offsetHeight]));
  const original=await bounds();expect(new Set(original.map(String)).size).toBe(1);
  const first=cards.first(), handle=first.locator('.review-resize-grip');
  await first.hover();
  const grip=await handle.boundingBox(),x=grip.x+9,y=grip.y+9;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-original[0][0]*.85,y+85);
  await expect(first).toHaveAttribute('data-resize-preview',/active|aligned/);
  const preview=await first.boundingBox();expect(preview.width).toBeGreaterThan(original[0][0]);
  await capture(page,info,'live-resize');
  await page.keyboard.press('Escape');await page.mouse.up();
  expect(await bounds()).toEqual(original);
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-original[0][0]*.85,y+85);await page.mouse.up();
  await expect(first).toHaveAttribute('data-height','tall');
  await page.reload();await expect(first).toHaveAttribute('data-width','wide');
  const final=await first.boundingBox();expect(final.width).toBe(preview.width);expect(final.height).toBe(preview.height);
  await expect(cards.nth(3).locator('h2 .kp-series-title > span')).toHaveCount(2);
  await expect(cards.nth(3).locator('svg circle title').first()).toContainText(snapshot.kpis[1].unit);
  await capture(page,info,'aligned-dashboard');
  await expect(cards.locator('figcaption,.kp-figure > small')).toHaveCount(0);
  for(const width of [820,390]){await page.setViewportSize({width,height:900});await expectNoHorizontalOverflow(page);await capture(page,info,'dashboard-'+width);}
});
test('person editor saves selected positions together and preserves surviving assignment IDs',async({page},info)=>{
  await mountDemo(page);await page.goto('/#/organization/chart');await page.locator('[data-tour=edit-chart]').click();
  await page.locator('[data-tour=tab-people]').click();await page.locator('[data-tour=add-person]').click();
  const form=page.locator('dialog.entity-dialog');await form.locator('[name=display_name]').fill('همکار آزمایشی');
  const save=form.getByRole('button',{name:'ذخیره',exact:true});await expect(save).toBeDisabled();
  const options=form.locator('.position-choices input');
  await options.nth(0).check();await expect(options.nth(0)).toBeDisabled();await options.nth(1).check();
  await capture(page,info,'multi-position-person');await save.click();await expect(form).toHaveCount(0);
  const read=()=>page.evaluate(()=>{const data=JSON.parse(localStorage.getItem('nama-demo-edits-v1'));const person=data.persons.find(p=>p.display_name==='همکار آزمایشی');return data.assignments.filter(a=>a.person_id===person.id)});
  const before=await read();expect(before.length).toBe(2);
  await page.reload();await page.locator('[data-tour=edit-chart]').click();await page.locator('[data-tour=tab-people]').click();
  await page.getByRole('row').filter({hasText:'همکار آزمایشی'}).getByRole('button',{name:'ویرایش'}).click();
  await expect(form.locator('.position-chips button')).toHaveCount(2);await options.nth(0).uncheck();await save.click();
  await expect(form).toHaveCount(0);expect(await read()).toEqual(before.slice(1));
});
