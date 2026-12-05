import {expect, test} from '@playwright/test';
import {readFileSync} from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'));
const snapshot = read('nama-demo.json');
const portfolio = read('nama-okr.json');
const sizes = [
  [1024, 600], [1280, 720], [1366, 768], [1440, 900], [1536, 864],
  [1920, 1080], [2560, 1440], [3840, 2160], [1500, 1000], [2560, 1080],
  [1536, 960], [820, 1180], [390, 844], [320, 568],
];

async function mountDemo(page, admin = true) {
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
      '/rest/v1/rpc/nama_demo_authenticated_snapshot': snapshot,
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
  await mountDemo(page);
  await page.goto('/#/dashboard');
  await expect(page.locator('#main-sidebar .nama-version')).toHaveText('v1.0.1');
  const goal = page.locator('.dashboard-goal summary').first();
  await expect(goal).toBeVisible();
  for (const [width, height] of sizes) {
    await page.setViewportSize({width, height});
    await expectNoHorizontalOverflow(page);
    const main = page.locator('#main');
    expect(await main.evaluate(el => getComputedStyle(el).direction)).toBe('rtl');
    if (width >= 1024) {
      expect(await main.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
      await expect(page.getByRole('navigation', {name:'منوی اصلی'})).toBeVisible();
    } else if (width <= 760) {
      await expect(page.locator('.mobile-bottom-nav').first()).toBeVisible();
    }
    const overlaps = await page.locator('.dashboard-widgets > *, .quick-link-grid > li').evaluateAll(elements => {
      const pairs = elements.flatMap((first, index) => elements.slice(index + 1)
        .filter(second => first.parentElement === second.parentElement)
        .map(second => [first.getBoundingClientRect(), second.getBoundingClientRect()]));
      return pairs.some(([a, b]) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1);
    });
    expect(overlaps).toBe(false);
    await goal.click();
    await expect(goal.locator('..')).not.toHaveAttribute('open', '');
    await goal.click();
    await expect(goal.locator('..')).toHaveAttribute('open', '');
    if ([1024, 1920, 3840, 390].includes(width)) await capture(page, info, 'dashboard-' + width);
  }
});

const process = snapshot.nodes.find(node => node.kind === 'PROCESS');
const routeCases = [
  ['/account', '.dashboard-page'],
  ['/architecture', '.architecture-page'],
  ['/process-map', '.process-map'],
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
  await expect(page.locator('.demo-login-page .nama-version')).toHaveText('v1.0.1');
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

test('process relationship canvas fits initially and responds to a larger viewport', async ({page}, info) => {
  // The standard viewer renders the graph; the authenticated demo renders the value chains.
  await mountStandardViewer(page);
  await page.setViewportSize({width: 1024, height: 600});
  await page.goto('/#/process-map');
  const network = page.locator('.process-map-network');
  await expect(network.locator('.react-flow__node').first()).toBeVisible();
  const arrows = network.locator('.react-flow__edge-path[marker-end]');
  await expect(arrows.first()).toBeAttached();
  const marker = await arrows.first().getAttribute('marker-end');
  expect(await network.evaluate((root, id) => root.querySelectorAll('marker').length > 0 &&
    Boolean(document.getElementById(id)), /^url\(['"]?#([^'")]+)['"]?\)$/.exec(marker)?.[1])).toBe(true);
  const short = await network.boundingBox();
  await page.setViewportSize({width: 1536, height: 960});
  await expect.poll(async () => (await network.boundingBox()).height).toBeGreaterThan(short.height + 160);
  await network.getByRole('button', {name:'نمایش کل نقشه'}).click();
  await expectNoHorizontalOverflow(page);
  await capture(page, info, 'process-relationship-map');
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
    const groups = page.locator('.dashboard-goal-block');
    await expect(groups.first().locator('h3')).toBeVisible();
    await expect(groups.first().locator('.dashboard-goal[open] summary progress').first()).toBeVisible();
    expect(await groups.evaluateAll(nodes => nodes.every(node =>
      node.firstElementChild.tagName === 'H3' && [...node.querySelectorAll('.dashboard-goal')].every(goal =>
        goal.firstElementChild.tagName === 'SUMMARY' && goal.open)))).toBe(true);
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
    ['/process-map', 'ویرایش ارتباطات', 'ویرایش ارتباطات'],
    ['/kpis/' + snapshot.kpis[0].id, 'ویرایش شاخص', 'ویرایش شاخص'],
    ['/okr', 'تنظیمات OKR', 'تنظیمات OKR'],
  ];
  for (const [url, label, title] of editors) {
    await page.goto('/#' + url);
    const action = page.getByRole('button', {name:label,exact:true});
    await expect(action).toBeVisible();
    const position = await action.boundingBox();
    expect(position.x + position.width / 2).toBeLessThan(1368 / 2);
    if (label === 'ویرایش چارت') await capture(page,info,'chart-edit-1368');
    await action.click();
    const dialog = page.getByRole('dialog',{name:title,exact:true});
    await expect(dialog).toBeVisible();
    if (label === 'ویرایش چارت') {
      await dialog.getByRole('button',{name:'افراد و تخصیص‌ها'}).click();
      await expect(dialog.getByRole('button',{name:'افزودن شخص'})).toBeVisible();
    }
    if (label === 'ویرایش شاخص') await expect(dialog.getByLabel('نام شاخص',{exact:true})).toHaveValue(snapshot.kpis[0].name);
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
  await add.click();
  await expect(page.getByLabel('نام داشبورد')).toBeVisible();
  await add.click();
  await expect(page.getByLabel('نام داشبورد')).toHaveCount(0);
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
    ['/process-governance/apqc','ویرایش APQC'], ['/process-map','ویرایش ارتباطات'],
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
  const dialog = page.getByRole('dialog',{name:'تنظیمات ایمیل و SMTP'});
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
