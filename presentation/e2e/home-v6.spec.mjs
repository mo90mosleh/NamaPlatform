import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
const snapshot = JSON.parse(readFileSync('data/nama-demo.json', 'utf8'));
const portfolio = JSON.parse(readFileSync('data/nama-okr.json', 'utf8'));
const btn = (page, name) => page.getByRole('button', { name, exact: true });
async function mount(page, options = {}) {
  let saved = options.layout ?? null,
    saves = 0,
    fail = false;
  const user = {
    id: '32ed39ec-a99c-49df-a5d4-c804354d0378',
    email: options.person ? 'person@example.invalid' : 'admin@nama-demo.example',
    aud: 'authenticated',
    app_metadata: { nama_demo_admin: !options.person },
    user_metadata: {},
  };
  await page.addInitScript(
    (user) =>
      localStorage.setItem(
        'nama-demo-admin-session-v2',
        JSON.stringify({
          access_token: 'fixture-only',
          refresh_token: 'fixture-only',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user,
        }),
      ),
    user,
  );
  await page.route('https://fntidoyddwhwncplocno.supabase.co/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/nama_home_save')) {
      saves++;
      if (fail) return route.fulfill({ status: 500, json: { message: 'failure' } });
      const body = route.request().postDataJSON();
      if (body.p_expected !== (saved?.revision ?? 0))
        return route.fulfill({ status: 409, json: { code: '40001', message: 'conflict' } });
      saved = { version: 1, revision: (saved?.revision ?? 0) + 1, widgets: body.p_widgets };
      return route.fulfill({ json: saved });
    }
    const replies = {
      '/auth/v1/user': user,
      '/rest/v1/rpc/nama_demo_claim_account': options.person ?? null,
      '/rest/v1/rpc/nama_demo_my_goals': {
        ...portfolio,
        wholeOrg: false,
        unitIds: snapshot.units.map((u) => u.id),
      },
      '/rest/v1/rpc/nama_demo_my_positions': snapshot.assignments
        .filter((a) => a.person_id === options.person)
        .map((a) => a.position_id),
      '/rest/v1/nama_demo_position_access': [],
      '/rest/v1/nama_demo_preferences': null,
      '/rest/v1/rpc/nama_demo_authenticated_snapshot': options.snapshot ?? snapshot,
      '/rest/v1/rpc/nama_demo_kpi_catalog_v110': { kpis: snapshot.kpis, kpiOrgLinks: snapshot.kpiOrgLinks },
      '/rest/v1/rpc/nama_home_read': saved,
      '/rest/v1/nama_demo_okr': { portfolio, initial_portfolio: portfolio },
    };
    return route.fulfill({ json: Object.hasOwn(replies, path) ? replies[path] : [] });
  });
  await page.route('https://**/*', (r) =>
    new URL(r.request().url()).hostname.endsWith('.supabase.co') ? r.fallback() : r.abort(),
  );
  return {
    saves: () => saves,
    layout: () => saved,
    change: (v) => {
      saved = v;
    },
    fail: () => {
      fail = true;
    },
    recover: () => {
      fail = false;
    },
  };
}
test('Home has a single Persian name and search distinguishes the KPI dashboard', async ({page}) => {
  await mount(page);
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/dashboard');
  await expect(page).toHaveTitle(/\| خانه$/);
  for (const width of [1440,390]) {
    await page.setViewportSize({width, height: 820});
    await expect(page.getByRole('link',{name:'خانه',exact:true}).first()).toBeVisible();
    const search=page.getByRole('searchbox',{name:'جست‌وجو در نما'});
    for (const alias of ['خانه','Home','داشبورد اصلی']) {
      await search.fill(alias);
      await expect(page.locator('.dashboard-search-results a[href$="/dashboard"]')).toContainText('خانه');
    }
    await search.fill('داشبورد شاخص');
    await expect(page.locator('.dashboard-search-results a[href$="/kpis"]')).toContainText('داشبورد شاخص‌ها');
    await expect(page.locator('.dashboard-search-results a[href$="/dashboard"]')).toHaveCount(0);
    await search.press('Escape');
  }
});
const sizes = [
  [320, 800],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];
for (const [width, height] of sizes)
  test('Home V6 geometry and draft ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const remote = await mount(page);
    await page.goto('/#/dashboard');
    await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
    const cards = page.locator('.home-card');
    expect(await cards.count()).toBe(8);
    const bounds = await page.locator('.home-top').evaluate((e) =>
      [...e.children].map((c) => {
        const r = c.getBoundingClientRect();
        return { y: r.y, top: r.top, bottom: r.bottom };
      }),
    );
    expect(Math.max(...bounds.map((r) => r.y)) - Math.min(...bounds.map((r) => r.y))).toBeLessThan(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      1,
    );
    const dateAndTime = await page.locator('.home-top .dashboard-date').evaluate(el => {
      const [date,clock]=[...el.querySelectorAll('time')].map(e=>e.getBoundingClientRect());
      return {delta:Math.abs(date.y+date.height/2-clock.y-clock.height/2),overflow:el.scrollWidth-el.clientWidth};
    });
    expect(dateAndTime.delta).toBeLessThan(4);
    expect(dateAndTime.overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('normal.png') });
    await btn(page, 'شخصی‌سازی').click();
    await page.screenshot({ path: info.outputPath('editing.png') });
    await btn(page, 'افزودن ویجت').click();
    await expect(page.locator('.home-picker button')).toHaveCount(8);
    await page.screenshot({ path: info.outputPath('picker.png') });
    await btn(page, 'لینک‌های سریع').click();
    await page.getByLabel('عنوان ویجت').fill('میان‌بر شخصی');
    await page.screenshot({ path: info.outputPath('settings.png') });
    await btn(page, 'افزودن لینک').click();
    await btn(page, 'URL').click();
    await page.getByLabel('نشانی URL').fill('https://example.org/review');
    await page.getByLabel('عنوان لینک', { exact: true }).fill('بازبینی');
    await btn(page, 'تأیید لینک').click();
    await btn(page, 'اعمال تنظیمات').click();
    await expect(cards).toHaveCount(9);
    expect(remote.saves()).toBe(0);
    await btn(page, 'لغو تغییرات').click();
    await expect(cards).toHaveCount(8);
    await btn(page, 'شخصی‌سازی').click();
    const first = cards.first();
    const grip = first.getByRole('button', { name: /تغییر اندازه/ });
    await grip.focus();
    await page.keyboard.press('ArrowDown');
    await expect(first).toHaveAttribute('data-height', '4');
    await btn(page, 'ذخیره چیدمان').click();
    await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
    expect(remote.saves()).toBe(1);
    await page.reload();
    await expect(cards.first()).toHaveAttribute('data-height', '4');
    await btn(page, 'شخصی‌سازی').click();
    remote.fail();
    await btn(page, 'ذخیره چیدمان').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(btn(page, 'لغو تغییرات')).toBeVisible();
    remote.recover();
    await btn(page, 'تلاش مجدد').click();
    await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
  });

for (const width of [1024, 1440])
  test(
    'Home resize preview matches final bounds and Escape cancels a pointer gesture ' + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });
      const remote = await mount(page);
      await page.goto('/#/dashboard');
      await btn(page, 'شخصی‌سازی').click();
      const card = page.locator('.home-card').first(),
        grip = card.locator('.home-resize');
      let r = await grip.boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
      await page.mouse.move(Math.max(0, r.x - 600), r.y + 95, { steps: 10 });
      await expect(card).toHaveClass(/home-preview/);
      await expect(card).toHaveAttribute('data-width', '4');
      const preview = await card.boundingBox();
      await page.screenshot({ path: info.outputPath('resize-preview.png') });
      await page.mouse.up();
      const final = await card.boundingBox();
      for (const key of ['x', 'y', 'width', 'height'])
        expect(Math.abs(final[key] - preview[key])).toBeLessThanOrEqual(1);
      expect(remote.saves()).toBe(0);
      const old = await card.getAttribute('data-height');
      r = await grip.boundingBox();
      await page.mouse.move(r.x + 5, r.y + 5);
      await page.mouse.down();
      await page.mouse.move(r.x + 5, r.y - 120, { steps: 6 });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(card).toHaveAttribute('data-height', old);
      await btn(page, 'لغو تغییرات').click();
      await expect(card).toHaveAttribute('data-height', '3');
    },
  );

test('Home can save an intentionally empty layout and blocks stale overwrites without losing the draft', async ({
  page,
}) => {
  const w = { id: 'only', kind: 'links', title: 'تنها ویجت', width: 2, height: 3, links: [], selected: [] };
  const remote = await mount(page, { layout: { version: 1, revision: 1, widgets: [w] } });
  await page.goto('/#/dashboard');
  await btn(page, 'شخصی‌سازی').click();
  await btn(page, 'منوی تنها ویجت').click();
  await btn(page, 'حذف ویجت').click();
  await btn(page, 'انصراف').click();
  await expect(page.locator('.home-card')).toHaveCount(1);
  await btn(page, 'منوی تنها ویجت').click();
  await btn(page, 'حذف ویجت').click();
  await btn(page, 'تأیید').click();
  remote.change({ ...remote.layout(), revision: 2 });
  await btn(page, 'ذخیره چیدمان').click();
  await expect(page.getByRole('alert')).toContainText('جای دیگری');
  await expect(page.locator('.home-card')).toHaveCount(0);
  await btn(page, 'لغو تغییرات').click();
  await expect(page.locator('.home-card')).toHaveCount(1);
  await btn(page, 'شخصی‌سازی').click();
  await btn(page, 'منوی تنها ویجت').click();
  await btn(page, 'حذف ویجت').click();
  await btn(page, 'تأیید').click();
  await btn(page, 'ذخیره چیدمان').click();
  await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
  await page.reload();
  await expect(page.locator('.home-card')).toHaveCount(0);
  expect(remote.layout().widgets).toEqual([]);
});

test('Home colleagues use the signed-in person and source chart selection opens the existing renderer', async ({
  page,
}, info) => {
  const person = snapshot.persons.find((p) => snapshot.assignments.some((a) => a.person_id === p.id));
  await mount(page, { person: person.id });
  await page.goto('/#/dashboard');
  await expect(page.locator('[data-widget=team]')).toContainText(person.display_name);
  await page.locator('[data-widget=team]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('hierarchy.png') });
  await btn(page, 'شخصی‌سازی').click();
  await btn(page, 'منوی نمودار منتخب').click();
  await btn(page, 'تنظیمات ویجت').click();
  // No chart is selected implicitly, including when the source dashboard has defaults.
  await expect(page.getByLabel('نمودار داشبورد شاخص‌ها')).toHaveValue('');
  await expect(page.getByRole('dialog')).toContainText('انتخاب نشده');
  await btn(page, 'لغو').click();
  await btn(page, 'لغو تغییرات').click();
});

test('Home imports legacy aliases once, links use all five authorized kinds, revoked references disappear', async ({
  page,
}, info) => {
  await mount(page);
  const org = snapshot.organization.id,
    email = 'demo-browser';
  await page.addInitScript(
    ({ org, email }) => {
      const report = { id: 'review-bi', name: 'گزارش آزمایشی', url: 'https://app.powerbi.com/view?r=review' };
      localStorage.setItem(
        'nama-kpi-monitoring-v1:' + org,
        JSON.stringify({ cards: [], measurements: [], reports: [report], samplesInitialized: true }),
      );
      localStorage.setItem(
        'nama-quick-links-v1:' + JSON.stringify([org, email]),
        JSON.stringify([{ kind: 'url', id: 'https://example.org/legacy', title: 'نام قبلی' }]),
      );
    },
    { org, email },
  );
  await page.goto('/#/dashboard');
  await expect(page.locator('[data-widget=links]')).toContainText('نام قبلی');
  await btn(page, 'شخصی‌سازی').click();
  await btn(page, 'منوی لینک‌های سریع').click();
  await btn(page, 'تنظیمات ویجت').click();
  for (const kind of ['فرآیند', 'هدف', 'شاخص', 'داشبورد Power BI']) {
    await btn(page, 'افزودن لینک').click();
    await btn(page, kind).click();
    const select = page.getByLabel('مقصد لینک');
    const options = select.locator('option:not([disabled])');
    const value = await options.first().getAttribute('value');
    await select.selectOption(value);
    await btn(page, 'تأیید لینک').click();
  }
  await page.screenshot({ path: info.outputPath('links-five-kinds.png') });
  await btn(page, 'اعمال تنظیمات').click();
  await btn(page, 'ذخیره چیدمان').click();
  await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
  await page.reload();
  await expect(page.locator('[data-widget=links] li')).toHaveCount(5);
  const goal = page.locator('[data-tour=home-goal]').first();
  await goal.scrollIntoViewIfNeeded();
  await goal.click();
  await page.screenshot({ path: info.outputPath('objective.png') });
  await expect(page.locator('dialog .home-kr')).not.toHaveCount(0);
  await btn(page, 'بستن').click();
});

test('Home selected chart follows source edits and removal without writing source measurements', async ({
  page,
}, info) => {
  await mount(page);
  await page.goto('/#/dashboard');
  await btn(page, 'شخصی‌سازی').click();
  await btn(page, 'منوی نمودار منتخب').click();
  await btn(page, 'تنظیمات ویجت').click();
  const select = page.getByLabel('نمودار داشبورد شاخص‌ها');
  await expect(select.locator('option')).not.toHaveCount(1);
  const id = await select.locator('option').nth(1).getAttribute('value');
  await select.selectOption(id);
  await expect(page.locator('dialog .kpi-plot')).toBeVisible();
  await page.screenshot({ path: info.outputPath('chart-selection.png') });
  const before = await page.evaluate(
    (org) => localStorage.getItem('nama-kpi-monitoring-v1:' + org),
    snapshot.organization.id,
  );
  await btn(page, 'اعمال تنظیمات').click();
  await btn(page, 'ذخیره چیدمان').click();
  await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
  expect(
    await page.evaluate(
      (org) => localStorage.getItem('nama-kpi-monitoring-v1:' + org),
      snapshot.organization.id,
    ),
  ).toBe(before);
  await page.reload();
  await expect(page.locator('[data-widget=chart] .kpi-plot')).toBeVisible();
  await page.locator('[data-widget=chart]').scrollIntoViewIfNeeded();
  await btn(page, 'بزرگ‌نمایی نمودار منتخب').click();
  await expect(page.locator('.home-chart-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(
    (org) =>
      localStorage.setItem(
        'nama-kpi-monitoring-v1:' + org,
        JSON.stringify({
          cards: [],
          measurements: [],
          reports: [],
          samplesInitialized: true,
          sampleVersion: 6,
        }),
      ),
    snapshot.organization.id,
  );
  await page.reload();
  await expect(page.locator('[data-widget=chart]')).toContainText('دیگر در دسترس نیست');
});

test('Home removes revoked destinations and clears personal preferences after switching accounts', async ({
  page,
}) => {
  const process = snapshot.nodes.find((n) => n.kind === 'PROCESS');
  const w = {
    id: 'private',
    kind: 'links',
    title: 'لینک‌های سریع',
    width: 2,
    height: 3,
    links: [{ kind: 'process', id: process.id, title: 'عنوان خصوصی قبلی' }],
    selected: [],
  };
  const options = { layout: { version: 1, revision: 1, widgets: [w] }, snapshot: structuredClone(snapshot) };
  await mount(page, options);
  await page.goto('/#/dashboard');
  await expect(page.locator('.home-card')).toContainText('عنوان خصوصی قبلی');
  options.snapshot.nodes = options.snapshot.nodes.filter((n) => n.id !== process.id);
  await page.reload();
  await expect(page.locator('.home-card')).not.toContainText('عنوان خصوصی قبلی');
  const person = snapshot.persons.find((p) => snapshot.assignments.some((a) => a.person_id === p.id));
  await mount(page, { person: person.id, layout: { version: 1, revision: 1, widgets: [] } });
  await page.reload();
  await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
  await expect(page.locator('.home-card')).toHaveCount(0);
  await expect(page.locator('#main')).not.toContainText('عنوان خصوصی قبلی');
});

test('browser-backed Home preserves local legacy order and detects another-tab changes', async ({ page }) => {
  await mount(page);
  await page.route(
    (url) => url.origin === 'http://127.0.0.1:4173' && url.pathname === '/',
    async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace('"accountLifecycle":true', '"accountLifecycle":false');
      await route.fulfill({ response, body: html });
    },
  );
  await page.addInitScript((org) => {
    localStorage.setItem(
      'nama-quick-links-v1:' + JSON.stringify([org, 'demo-browser']),
      JSON.stringify([
        { kind: 'url', id: 'https://example.org/one', title: 'اول' },
        { kind: 'url', id: 'https://example.org/two', title: 'دوم' },
      ]),
    );
  }, snapshot.organization.id);
  await page.goto('/#/dashboard');
  const links = page.locator('[data-widget=links] li');
  await expect(links).toHaveText(['اول', 'دوم']);
  await btn(page, 'شخصی‌سازی').click();
  await btn(page, 'ذخیره چیدمان').click();
  await expect(btn(page, 'شخصی‌سازی')).toBeEnabled();
  const key = 'nama-home-v1:' + JSON.stringify([snapshot.organization.id, 'مدیر دمو']);
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  expect(saved.revision).toBe(1);
  await btn(page, 'شخصی‌سازی').click();
  await page.evaluate((key) => {
    const v = JSON.parse(localStorage.getItem(key));
    v.revision++;
    localStorage.setItem(key, JSON.stringify(v));
  }, key);
  await btn(page, 'ذخیره چیدمان').click();
  await expect(page.getByRole('alert')).toContainText('زبانهٔ دیگری');
  await btn(page, 'لغو تغییرات').click();
  await expect(links).toHaveText(['اول', 'دوم']);
});

test('Home header reorders with touch and Cancel restores the original order', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const remote = await mount(page);
  await page.goto('/#/dashboard');
  await btn(page, 'شخصی‌سازی').click();
  const cards = page.locator('.home-card'),
    first = await cards.nth(0).locator('header').boundingBox(),
    second = await cards.nth(1).locator('header').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const x = first.x + first.width / 2,
    y = first.y + first.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: second.y + 10 }] });
  await expect(page.locator('[data-drop=true]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('touch-reorder.png') });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(cards.first()).toHaveAttribute('data-widget', 'team');
  expect(remote.saves()).toBe(0);
  await btn(page, 'لغو تغییرات').click();
  await expect(cards.first()).toHaveAttribute('data-widget', 'links');
});

test('Home keeps both series of the active KPI combo after the dashboard upgrade', async ({page}) => {
  const links = snapshot.kpiOrgLinks.filter(l => l.org_unit_id).slice(0,2);
  const subjects = links.map(l => l.org_unit_id+'::'+l.kpi_id);
  const layout = {version:1, revision:1, widgets:[{id:'one',kind:'chart',title:'نمودار منتخب',chart:'combo-review',width:2,height:3,links:[],selected:[]}]};
  await mount(page,{layout});
  await page.route(url => url.origin === 'http://127.0.0.1:4173' && url.pathname === '/', async route => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({response,body:html.replace('"demoManagement":true','"demoManagement":true,"demoKpiV110":true')});
  });
  const widgets=[{id:'combo-review',family:'combo',a:subjects[0],b:subjects[1],target:'none',theme:'forest'}];
  const periods=subjects.flatMap((subject_id,j)=>['2025-11-22','2025-12-22'].map((start,i)=>({subject_id,kpi_id:links[j].kpi_id,start,end:start,kind:'ACTUAL',revision:1,revisions:[{revision:1,value:20+i*10+j*5}]})));
  await page.addInitScript(({key,store})=>localStorage.setItem(key,JSON.stringify(store)),{
    key:'nama-demo-kpi-v110:'+snapshot.organization.id+'/demo-admin',store:{widgets,periods,revision:1}
  });
  await page.goto('/#/dashboard');
  const chart=page.locator('[data-widget=chart]');
  const names=links.map(l=>snapshot.kpis.find(k=>k.id===l.kpi_id).name);
  await expect(chart.locator('.kp-series-title > span')).toHaveCount(2);
  for(const name of names) await expect(chart.locator('.kp-series-title')).toContainText(name);
  await expect(chart.locator('.kp-figure svg')).toBeVisible();
  await btn(page,'بزرگ‌نمایی نمودار منتخب').click();
  await expect(page.locator('dialog .kp-series-title > span')).toHaveCount(2);
  await expect(page.locator('dialog .kp-figure svg')).toBeVisible();
});
