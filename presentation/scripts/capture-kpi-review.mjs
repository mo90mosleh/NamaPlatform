import { chromium } from 'playwright';
import fs from 'node:fs';
const dir = process.env.KPI_REVIEW_SHOTS || 'dist/kpi-comparison';
const measurements = {};
fs.mkdirSync(dir + '/screens', { recursive: true });
const b = await chromium.launch({ executablePath: process.env.NAMA_CHROMIUM_PATH });
const sizes = [
  [1368, 743],
  [360, 800],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1366, 768],
  [1368, 912],
  [1920, 1080],
];
async function visit([width, height], old) {
  const page = await b.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(20000);
  const prefix = width + 'x' + height + '-' + (old ? 'before' : 'after');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const bundle = old ? 'dist/kpi-reference' : 'dist/kpi-review';
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!['/', '/review.js', '/review.css'].includes(path)) return route.abort();
    return route.fulfill({ path: bundle + (path === '/' ? '/index.html' : path) });
  });
  measurements[prefix] = {};
  async function shot(name) {
    await page.waitForTimeout(140);
    await page.screenshot({ path: dir + '/screens/' + prefix + '-' + name + '.png', animations: 'disabled' });
    let result = await page.evaluate(() => {
      let out = {};
      for (const sel of [
        'body',
        '#main',
        '.kpi-card-grid',
        '.kpi-add-card',
        '.review-dates',
        '.kpi-date-picker[open] .jalali-calendar',
        '.kp-suggest',
        '.review-entry',
        '.kpi-monitor-card',
        '.kpi-card-settings[open]',
        '.kpi-profile-page',
        '.toolbar',
        '.topbar',
      ]) {
        const e = document.querySelector(sel);
        if (!e) continue;
        const { x, y, width, height } = e.getBoundingClientRect();
        out[sel] = [x, y, width, height, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight].map(
          Math.round,
        );
      }
      return out;
    });
    measurements[prefix][name] = result;
    if (!old && Object.values(result).some((bounds) => bounds[4] > 1))
      throw Error(prefix + ' ' + name + ' horizontal overflow');
    if (errors.length) throw Error(errors.join('\n'));
  }
  const btn = (name) => page.getByRole('button', { name, exact: true });
  try {
    await page.goto('http://127.0.0.1/');
    await page.waitForSelector('.kpi-workspace');
    await page.evaluate(() => document.fonts.ready);
    await shot('dashboard');
    if (!old) {
      await page.locator('.review-dates summary').first().click();
      await shot('dashboard-calendar');
      await page.keyboard.press('Escape');
      await page.getByLabel('بازه زمانی').selectOption({ label: 'همین ماه' });
      await shot('preset');
      await btn('پاک کردن تاریخ').click();
    }
    if (!old) {
      await btn('بزرگ‌نمایی نمودار').first().click();
      await shot('max');
      await btn('بازگرداندن نمودار').click();
      await btn('ویرایش نمودار').first().click();
      await page.getByLabel('نوع نمودار').selectOption('card');
      await btn('ذخیره نمودار').click();
      await shot('card');
      await btn('ویرایش نمودار').first().click();
      await page.getByLabel('نوع نمودار').selectOption('line');
      await btn('ذخیره نمودار').click();
    }
    await btn(old ? 'افزودن کارت' : 'افزودن نمودار').click();
    await shot('dialog');
    await btn('انصراف').click();
    await btn('شناسنامه شاخص‌ها').click();
    await shot('inventory');
    await btn('ثبت مقادیر').click();
    await shot('entry');
    await page.locator('.kpi-form .kpi-date-picker summary').first().click();
    await shot('calendar');
    await page.keyboard.press('Escape');
    if (!old) {
      await page.locator('.review-entry form select').first().selectOption('k0');
      await shot('employee');
      await btn('ورود گروهی از اکسل').click();
      await shot('excel');
      if (width < 760) {
        await page.locator('.review-file').scrollIntoViewIfNeeded();
        await shot('upload');
      }
    }
    await btn('ثبت مقادیر').click();
    await page.getByText('درصد تحقق برنامه', { exact: true }).first().click();
    await shot('profile');
    if (!old) {
      if (width < 760) {
        await btn('نمودار پیشنهادی').scrollIntoViewIfNeeded();
        await shot('cta');
      }
      await btn('نمودار پیشنهادی').click();
      await shot('suggestion');
      await page.getByLabel('نوع نمودار').selectOption('combo');
      await shot('combo');
      await btn('انصراف').click();
    }
    await btn('ویرایش شاخص').click();
    await shot('edit');
  } finally {
    await page.close();
  }
}
try {
  for (const size of sizes.slice(0, Number(process.argv[2] || 8)))
    await Promise.all([visit(size, false), visit(size, true)]);
  fs.writeFileSync(dir + '/measurements.json', JSON.stringify(measurements, null, 2));
} finally {
  await b.close();
}
