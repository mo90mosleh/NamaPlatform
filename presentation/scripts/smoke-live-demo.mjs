import assert from 'node:assert/strict';
import {mkdir, readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium, expect} from '@playwright/test';

const url = new URL(process.env.NAMA_DEMO_URL);
const {version} = JSON.parse(await readFile('package.json', 'utf8'));
const stylesheet = process.env.NAMA_EXPECTED_STYLESHEET;
assert.match(stylesheet, /^assets\/main-[\w-]+\.css$/);

async function assertDeployedBuild() {
  const page = await fetch(url, {cache:'no-store', signal: AbortSignal.timeout(10_000)});
  assert(page.ok, `Live demo returned HTTP ${page.status}`);
  assert((await page.text()).includes(stylesheet), 'Live demo HTML has not picked up the expected build.');
  const css = await fetch(new URL(stylesheet, url), {signal: AbortSignal.timeout(10_000)});
  assert(css.ok, `Deployed stylesheet returned HTTP ${css.status}`);
  assert((await css.text()).includes('--layout-viewport'), 'Adaptive layout tokens are missing.');
}

for (let remaining = 8; ; remaining--) {
  try {
    await assertDeployedBuild();
    break;
  } catch (error) {
    if (!remaining) throw error;
    await delay(5000);
  }
}

const browser = await chromium.launch({executablePath: process.env.NAMA_CHROMIUM_PATH});
const page = await browser.newPage();
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({width, height});
    const deepLink = new URL(url);
    deepLink.searchParams.set('smoke', String(width));
    deepLink.hash = '/organization/chart';
    const response = await page.goto(deepLink.href);
    assert(response?.ok(), 'Live chart deep link failed to load.');
    assert.equal(await page.evaluate(()=>window.__PORTAL_CONFIG__.accountLifecycle), true);
    await expect(page.locator('.demo-login-page .nama-version')).toHaveText('v'+version);
    await expect(page.locator('.demo-login-page .dashboard-tour')).toBeVisible();
    await expect(page.getByRole('button', {name:'ورود', exact:true})).toBeVisible();
    await page.getByRole('button', {name:'فراموشی رمز عبور', exact:true}).click();
    await expect(page.getByRole('button', {name:'ارسال پیوند بازیابی', exact:true})).toBeVisible();
  }
} catch (error) {
  await mkdir('test-results', {recursive:true});
  await page.screenshot({path:'test-results/live-demo-failure.png'}).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
const report = message => console.log((process.env.GITHUB_ACTIONS ? '::notice::' : '') + message);
report(`Live demo passed desktop and mobile smoke checks with ${stylesheet}: ${url.href}`);

async function probe(label, endpoint, headers) {
  try {
    const response = await fetch(endpoint, {headers, signal: AbortSignal.timeout(15_000)});
    report(`${label}: HTTP ${response.status} (${response.ok ? 'reachable' : 'service access unverified'})`);
    await response.body?.cancel();
  } catch (error) {
    report(`${label}: reachability unverified (${error.name})`);
  }
}

// These are public client endpoints. A successful response verifies reachability only.
const auth = await readFile('portal/demo-auth.ts', 'utf8');
const supabase = /createClient\('([^']+)','(sb_publishable_[^']+)'/.exec(auth);
const kpi = await readFile('portal/KpiMonitoring.tsx', 'utf8');
const powerBi = /embed: '(https:\/\/app\.powerbi\.com\/view\?[^']+)'/.exec(kpi);
await Promise.all([
  supabase && probe('Supabase Auth health', new URL('/auth/v1/health', supabase[1]), {apikey:supabase[2]}),
  powerBi && probe('Power BI public embed endpoint', powerBi[1]),
]);
