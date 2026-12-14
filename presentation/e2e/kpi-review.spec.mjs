import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { readSheet } from 'read-excel-file/node';
import write from 'write-excel-file/universal-single-thread';
import { today, period } from '../portal/kpi-preview/model.ts';
import { isoToJalaliInput } from '../portal/persian-dates.ts';
const preview = 'http://127.0.0.1:4174';
const widths = [
  [360, 800],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1366, 768],
  [1368, 743],
  [1368, 912],
  [1920, 1080],
];
const button = (page, name) => page.getByRole('button', { name, exact: true });
for (const [width, height] of widths)
  test('KPI design review ' + width + 'x' + height, async ({ page }, info) => {
    test.setTimeout(80000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height });
    await page.goto(preview);
    async function check(stage) {
      await expect(page.locator('.topbar')).toBeVisible();
      expect(
        await page.locator('#main').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
      const surface = page.locator('dialog[open]');
      if (await surface.count())
        expect(await surface.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(2);
      if (width === 390 || width === 1368) {
        const dir = process.env.KPI_REVIEW_SHOTS ?? info.outputDir;
        await mkdir(dir, { recursive: true });
        await page.screenshot({
          path: dir + '/' + width + 'x' + height + '-' + stage + '.png',
          animations: 'disabled',
        });
      }
    }

    await check('dashboard');
    const dates = page.locator('.review-dates summary');
    const range = page.getByLabel('بازه زمانی');
    await range.selectOption({ label: 'همین ماه' });
    await expect(dates.first()).toHaveAttribute('aria-disabled', 'true');
    const value = await dates.first().innerText();
    await dates.first().click();
    await expect(page.locator('details.kpi-date-picker[open]')).toHaveCount(0);
    await range.selectOption({ label: 'بازه دلخواه' });
    expect(await dates.first().innerText()).toBe(value);
    await button(page, 'پاک کردن تاریخ').click();
    const grid = page.locator('.review-grid');
    const count = await grid.locator('section').count();
    if (width >= 768) await expect(button(page, 'افزودن نمودار')).toBeInViewport({ ratio: 0.99 });
    await button(page, 'بزرگ‌نمایی نمودار').first().click();
    await expect(grid.locator('section')).toHaveCount(1);
    await check('max');
    const g = await grid.boundingBox(),
      c = await grid.locator('section').boundingBox();
    expect(c.width).toBeGreaterThanOrEqual(g.width - 2);
    expect(c.height).toBeGreaterThanOrEqual(g.height - 2);
    if (width > 760) await page.keyboard.press('Escape');
    else await button(page, 'بازگرداندن نمودار').click();
    await expect(grid.locator('section')).toHaveCount(count);
    await button(page, 'افزودن نمودار').click();
    await expect(page.getByLabel('نوع نمودار').locator('option')).toHaveCount(5);
    await check('dialog');
    await button(page, 'انصراف').click();
    await button(page, 'شناسنامه شاخص‌ها').click();
    await check('inventory');
    await button(page, 'ثبت مقادیر').click();
    await check('entry');
    await page.locator('.review-entry summary').first().click();
    const calendar = page.locator('.kpi-date-picker[open] .jalali-calendar');
    await expect(calendar).toBeVisible();
    await check('calendar');
    const rect = await calendar.boundingBox();
    const main = await page.locator('#main').boundingBox();
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(main.y + main.height);
    await page.keyboard.press('Escape');
    await button(page, 'ورود گروهی از اکسل').click();
    await check('excel');
    await button(page, 'ثبت مقادیر').click();
    await page.getByText('درصد تحقق برنامه', { exact: true }).first().click();
    await check('profile');
    if (width >= 1366) await expect(button(page, 'نمودار پیشنهادی')).toBeInViewport({ ratio: 1 });
    await button(page, 'ویرایش شاخص').click();
    await expect(page.locator('select[name=frequency] option')).toHaveCount(5);
    await check('editor');
    await button(page, 'انصراف').click();
    await button(page, 'نمودار پیشنهادی').click();
    await check('suggestion');
    await page.getByLabel('نوع نمودار').selectOption('combo');
    await expect(page.getByLabel('شاخص خطی')).toBeVisible();
    await expect(page.getByText('نمایش هدف', { exact: true })).toHaveCount(0);
    await check('combo');
    await button(page, 'افزودن به داشبورد من').click();
    await expect(grid.locator('section')).toHaveCount(count + 1);
    await page.locator('.review-settings summary').click();
    await page.getByLabel('نقش آزمایشی').selectOption('one');
    await button(page, 'شناسنامه شاخص‌ها').click();
    await button(page, 'ثبت مقادیر').click();
    await expect(page.getByText('شما مجوز مشاهده دارید.', { exact: false })).toBeVisible();
    expect(errors).toEqual([]);
  });
test('Excel template round-trip rejects duplicates and confirms eligible records', async ({ page }, info) => {
  await page.goto(preview);
  await button(page, 'شناسنامه شاخص‌ها').click();
  await button(page, 'ثبت مقادیر').click();
  await button(page, 'ورود گروهی از اکسل').click();
  const download = page.waitForEvent('download');
  await button(page, 'دریافت قالب اکسل').click();
  const template = await readSheet(await (await download).path());
  expect(template.length).toBeGreaterThan(1);
  const row = template[1];
  row[5] = 12;
  const send = async (rows) => {
    const bytes = Buffer.from(await write(rows).toArrayBuffer());
    await page.getByLabel('فایل تکمیل‌شده').setInputFiles({
      name: 'review.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: bytes,
    });
    await button(page, 'اعتبارسنجی فایل').click();
  };
  await send([template[0], row, row]);
  await expect(page.getByText('ردیف تکراری در فایل', { exact: true })).toBeVisible();
  await expect(button(page, 'تأیید ورود آزمایشی')).toBeDisabled();
  const err = page.waitForEvent('download');
  await button(page, 'دریافت گزارش خطا').click();
  expect((await err).suggestedFilename()).toBe('nama-errors.xlsx');
  await button(page, 'پاک کردن انتخاب').click();
  const empty = [...row];
  empty[0] = 'k4/manager/manager';
  empty[1] = 'رضایت از خدمات';
  empty[2] = 'مدیر عملیات';
  empty[3] = 'مدیر نمونه';
  empty[4] = isoToJalaliInput(period(today(), 'ماهانه'));
  await send([template[0], row, empty]);
  await expect(page.getByText('آماده ثبت', { exact: true })).toBeVisible();
  await button(page, 'تأیید ورود آزمایشی').click();
  await expect(page.getByRole('status')).toContainText('ردیف‌های جدید');
});

test('offline review supports element feedback and JSON export', async ({ page }) => {
  await page.goto(preview);
  await page.locator('.review-settings summary').click();
  await page.locator('.feedback-launcher').click();
  await page.locator('.review-grid h2').first().click();
  await page.locator('.feedback-panel textarea').fill('بازبینی عنوان شاخص');
  await button(page, 'ذخیره یادداشت').click();
  if (!(await page.getByText(/دریافت بازخوردهای/).isVisible())) {
    await page.locator('.review-settings summary').click();
    await page.locator('.feedback-history').click();
  }
  const file = page.waitForEvent('download');
  await page.getByText(/دریافت بازخوردهای/).click();
  expect((await file).suggestedFilename()).toMatch(/\.json$/);
});

test('manual revisions stay with the selected employee, department records have no person selector', async ({
  page,
}) => {
  await page.goto(preview);
  await button(page, 'شناسنامه شاخص‌ها').click();
  await button(page, 'ثبت مقادیر').click();
  const form = page.locator('.review-entry form');
  await form.locator('select').first().selectOption('k0');
  const person = form.getByLabel('شخص و سمت');
  await person.selectOption('k0/staff/two');
  await form.locator('summary').click();
  await page.locator('.jalali-calendar-days button').first().click();
  await form.getByRole('spinbutton').fill('99');
  await button(page, 'ثبت اصلاح').click();
  await expect(page.locator('.review-entry .kpi-chart-values').first()).toContainText('99');
  await person.selectOption('k0/staff/one');
  await expect(page.locator('.review-entry .kpi-chart-values').first()).not.toContainText('99');
  await form.locator('select').first().selectOption('k3');
  await expect(person).toHaveCount(0);
});

test('native card settings, target options, restore scroll and independent dashboard state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(preview);
  await button(page, 'ویرایش نمودار').first().click();
  await page.getByLabel('نوع نمودار').selectOption('card');
  await page.locator('.review-options summary').first().click();
  await page.getByLabel('نمایش هدف').selectOption('manual');
  await page.getByRole('spinbutton', { name: 'هدف دستی' }).fill('100');
  await button(page, 'ذخیره نمودار').click();
  await expect(page.locator('.kp-metric')).toContainText('۱۰۰');
  await page.locator('#main').evaluate((el) => (el.scrollTop = el.scrollHeight));
  const y = await page.locator('#main').evaluate((el) => el.scrollTop);
  await button(page, 'بزرگ‌نمایی نمودار').last().click();
  await button(page, 'بازگرداندن نمودار').click();
  await expect.poll(() => page.locator('#main').evaluate((el) => el.scrollTop)).toBe(y);
  await page.reload();
  await expect(page.locator('.review-max')).toHaveCount(0);
  await expect(page.locator('.kp-metric')).toContainText('تحقق');
});
