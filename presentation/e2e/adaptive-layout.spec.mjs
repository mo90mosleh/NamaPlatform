import {expect, test} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {moduleAvailable, projectModuleAvailability, resolveEntitlements} from '../modular-core/entitlements.ts';
import {e4uProfile} from '../tests/fixtures/entitlement-profiles.ts';
import {isoToJalaliInput, normalizePersianDigits} from '../portal/persian-dates.ts';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'));
const snapshot = read('nama-demo.json');
const portfolio = read('nama-okr.json');
const sizes = [
  [1024, 600], [1280, 720], [1366, 768], [1440, 900], [1536, 864],
  [1920, 1080], [2560, 1440], [3840, 2160], [1500, 1000], [2560, 1080],
  [1536, 960], [820, 1180], [390, 844], [320, 568],
];

async function mountDemo(page, admin = true, {availability, okrPortfolio = portfolio} = {}) {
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
      '/rest/v1/nama_demo_okr': {portfolio: okrPortfolio, initial_portfolio: okrPortfolio},
    };
    return route.fulfill({json: Object.hasOwn(responses, path) ? responses[path] : []});
  });
  await page.route('https://**/*', route =>
    new URL(route.request().url()).hostname.endsWith('.supabase.co') ? route.fallback() : route.abort());
  if (availability) {
    await page.route(url => url.origin === 'http://127.0.0.1:4173' && url.pathname === '/', async route => {
      const response = await route.fetch();
      const html = await response.text();
      await route.fulfill({response, body: html.replace(
        '"demoManagement":true',
        '"demoManagement":true,"moduleAvailability":' + JSON.stringify(availability),
      )});
    });
  }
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
    if(label!=='تنظیمات OKR')await expect(action).toHaveClass(/primary/);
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

for (const [label, chart, width] of [['E4U', true, 390], ['KPI only', false, 1280]]) {
  test(label + ' manages periodic targets and actuals without requesting OKR data', async ({page}) => {
    const profile = chart ? e4uProfile : {...e4uProfile, entitledModules: ['kpi'], enabledModules: ['kpi'],
      enabledCapabilities: ['kpi.power_bi'], enabledIntegrations: ['integration.power_bi']};
    const policy = await resolveEntitlements({...profile, mode:'commercial'}, {load: async () => profile});
    const availability = projectModuleAvailability(policy);
    expect(moduleAvailable(availability, 'org_chart')).toBe(chart);
    expect(moduleAvailable(availability, 'okr')).toBe(false);
    const okrRequests = [];
    page.on('request', request => {
      if (/nama_demo_(okr|my_goals)/.test(request.url())) okrRequests.push(request.url());
    });
    await page.setViewportSize({width, height:760});
    await page.clock.setFixedTime(new Date('2026-11-15T12:00:00Z'));
    await mountDemo(page, true, {availability});
    const kpi = snapshot.kpis.find(row => row.code === 'K-02');
    await page.goto('/#/kpis?tab=profiles');
    await page.getByRole('button', {name:'تعریف شاخص', exact:true}).click();
    const definition = page.getByRole('dialog', {name:'تعریف شاخص'});
    await definition.getByLabel('نام شاخص').fill('شاخص مستقل سمت');
    await definition.getByLabel('کد شاخص').fill('K-STANDALONE');
    await definition.getByLabel('تعریف شاخص', {exact:true}).fill('تعریف در فضای شاخص‌ها');
    await definition.getByLabel('فرمول محاسبه').fill('تعداد / کل');
    await definition.getByLabel('واحد سنجش').fill('درصد');
    await definition.getByLabel('تناوب').fill('ماهانه');
    await definition.getByLabel('آمادگی داده').selectOption('READY');
    await definition.getByLabel('سمت مرتبط').selectOption(snapshot.positions[0].id);
    await definition.getByRole('button', {name:'ذخیره', exact:true}).click();
    const row = page.getByRole('row').filter({hasText:'K-STANDALONE'});
    await expect(row).toContainText('سمت سازمانی');
    await expect(row).toContainText(snapshot.positions[0].title);
    await expect(page.getByRole('row').filter({hasText:kpi.name}).first()).toContainText('دپارتمان');

    await page.getByRole('button', {name:'هدف‌های شاخص'}).click();
    const target = page.getByRole('dialog', {name:'هدف‌های شاخص'});
    await target.getByRole('combobox', {name:'شاخص', exact:true}).selectOption(kpi.id);
    for (const [date, value] of [['2026-10-15', '75'], ['2026-11-15', '80']]) {
      await target.getByLabel('تاریخ دورهٔ هدف').fill(isoToJalaliInput(date));
      await target.getByLabel('مقدار هدف').fill(value);
      await target.getByRole('button', {name:'ذخیرهٔ هدف'}).click();
      await expect(target.getByRole('status')).toContainText('هدف دوره ذخیره شد');
    }
    const currentPeriod = target.locator('details').first();
    await currentPeriod.locator('summary').click();
    await currentPeriod.getByRole('button', {name:'ویرایش هدف این دوره'}).click();
    await target.getByLabel('مقدار هدف').fill('100');
    await target.getByRole('button', {name:'ذخیرهٔ هدف'}).click();
    await expect(currentPeriod.locator('li')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(target).toBeHidden();

    await page.getByRole('button', {name:'ثبت مقادیر'}).click();
    const actual = page.locator('form.kpi-form');
    await actual.getByRole('combobox', {name:'شاخص', exact:true}).selectOption(kpi.id);
    await actual.locator('.kpi-date-picker summary').click();
    const day = Number(normalizePersianDigits(isoToJalaliInput('2026-11-15')).split('/').at(-1));
    await actual.getByRole('button', {name:new RegExp('^' + new Intl.NumberFormat('fa-IR').format(day) + ' ')}).click();
    await actual.getByLabel(/مقدار واقعی/).fill('110');
    await actual.getByRole('button', {name:/ثبت اصلاح|ثبت مقدار/}).click();
    await expect(page.getByRole('status')).toContainText('مقدار شاخص ذخیره شد');

    await page.reload();
    await page.getByRole('button', {name:'داشبورد شاخص‌ها'}).click();
    const card = page.locator('.kpi-monitor-card').filter({hasText:kpi.name});
    await card.locator('summary').click();
    await expect(card).toContainText('۱۱۰٪');
    await expect(card).toContainText('هدف شاخص: ۷۵');
    await expect(card).toContainText('هدف شاخص: ۱۰۰');
    await expect(card).not.toContainText('هدف KR');
    await expectNoHorizontalOverflow(page);

    await page.getByRole('button', {name:'PowerBI'}).click();
    await expect(page.locator('.power-bi-grid')).toBeVisible();
    expect(okrRequests).toEqual([]);
  });
}

test('legacy monitoring preserves KR references and browser history when adding KPI target support', async ({page}) => {
  const kpi = snapshot.kpis.find(row => row.code === 'K-02');
  const date = '2026-11-15';
  const dateRange = {start:'2026-10-23', end:'2026-11-21'};
  const key = 'nama-kpi-monitoring-v1:' + snapshot.organization.id;
  const old = {
    samplesInitialized:true, sampleVersion:1, reports:[],
    cards:[{id:'legacy', kind:'line', kpiId:kpi.id}],
    measurements:[{kpiId:kpi.id,date,revisions:[{value:77,note:'legacy actual',actor:'fixture',savedAt:date+'T12:00:00Z'}]}],
    targets:[{kpiId:kpi.id,...dateRange,revisions:[{value:70,direction:'HIGHER',actor:'fixture',savedAt:date+'T12:00:00Z'}]}],
  };
  await page.addInitScript(({key, old}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(old));
  }, {key, old});
  const sample = structuredClone(portfolio);
  const cycle = {id:'phase2', title:'مقایسه مستقل', status:'ACTIVE', startDate:'2026-10-01', endDate:'2026-12-01'};
  sample.cycles.push(cycle);
  sample.objectives.push({id:'goal-phase2',title:'هدف نمونه',cycleId:cycle.id});
  for (const value of [90, 99]) sample.keyResults.push({
    id:'kr-' + value, objectiveId:'goal-phase2', kpiId:kpi.id, unit:kpi.unit,
    baseline:50, current:70, target:value,
  });
  await page.clock.setFixedTime(new Date(date + 'T12:00:00Z'));
  await mountDemo(page, true, {okrPortfolio:sample});
  await page.goto('/#/kpis');
  const card = page.locator('.kpi-monitor-card').filter({hasText:kpi.name});
  await expect(card).toContainText('هدف KR ۹۰');
  await expect(card).toContainText('هدف KR ۹۹');
  await card.locator('summary').click();
  await expect(card).toContainText('هدف شاخص: ۷۰');
  await expect(card).toContainText('۱۱۰٪');
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  expect(stored.targets).toEqual(old.targets);
  expect(stored.measurements.find(item => item.kpiId === kpi.id && item.date === date)).toEqual(old.measurements[0]);
  expect(stored.sampleVersion).not.toBe(old.sampleVersion);
});

test('a KPI viewer can inspect target history without a target writer', async ({page}) => {
  await mountDemo(page, false);
  await page.goto('/#/kpis?tab=profiles');
  await page.getByRole('button', {name:'هدف‌های شاخص'}).click();
  const target = page.getByRole('dialog', {name:'هدف‌های شاخص'});
  await expect(target.getByRole('heading', {name:'سابقهٔ هدف‌ها'})).toBeVisible();
  await expect(target.getByRole('button', {name:'ذخیرهٔ هدف'})).toHaveCount(0);
});

test('full-feature Phase 4 visual acceptance', async ({page,context}, info) => {
  const anonymous = await context.newPage();
  await anonymous.route('https://**/*',route=>route.abort());
  await anonymous.setViewportSize({width:1440,height:900});
  await anonymous.goto('/');
  await expect(anonymous.locator('.demo-login-form')).toBeVisible();
  await expect(anonymous.locator('.dashboard-slide-controls button[aria-pressed]')).toHaveCount(4);
  await capture(anonymous,info,'full-login-1440x900');
  await anonymous.close();

  await page.setViewportSize({width:1440,height:900});
  await mountDemo(page);
  await page.goto('/#/dashboard');
  const sidebar = page.getByRole('navigation',{name:'منوی اصلی'});
  await expect(sidebar.getByRole('link')).toHaveCount(5);
  await expect(page.locator('.dashboard-my-goals')).toBeVisible();
  await capture(page,info,'full-dashboard-navigation-1440x900');
  await page.goto('/#/organization/chart');
  await expect(page.locator('.organization-flow-node').first()).toBeVisible();
  await capture(page,info,'full-chart-1440x900');
  await page.goto('/#/kpis');
  await expect(page.locator('.kpi-plot').first()).toBeVisible();
  await capture(page,info,'full-kpi-1440x900');
  await page.goto('/#/admin');
  await expect(page.getByRole('link',{name:/مدیریت کاربران/})).toBeVisible();
  await capture(page,info,'full-administration-1440x900');
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#/dashboard');
  const mobile = page.getByRole('navigation',{name:'ناوبری پایین صفحه'});
  await expect(mobile.getByRole('link')).toHaveCount(5);
  await expectNoHorizontalOverflow(page);
  await capture(page,info,'full-mobile-dashboard-navigation-390x844');
  await page.getByRole('button',{name:'حساب و بخش‌های بیشتر'}).click();
  await expect(page.getByRole('dialog',{name:'حساب و بخش‌های بیشتر'})).toBeVisible();
  await capture(page,info,'full-mobile-menu-390x844');
});
