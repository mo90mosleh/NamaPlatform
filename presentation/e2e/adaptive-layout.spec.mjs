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

async function mountDemo(page) {
  // Exercise the real demo UI with repository data. Keep requests local to the test.
  const user = {
    id: '32ed39ec-a99c-49df-a5d4-c804354d0378', email: 'admin@nama-demo.example',
    aud: 'authenticated', app_metadata: {nama_demo_admin: true}, user_metadata: {},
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
    await expect(goal.locator('..')).toHaveAttribute('open', '');
    await goal.click();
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
