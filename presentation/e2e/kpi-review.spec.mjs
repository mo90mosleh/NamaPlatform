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
      await expect(page.locator('.kp-head h1')).toHaveText('مدیریت شاخص‌های عملکرد');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(1);
      const surface = page.locator('dialog[open]');
      if (await surface.count())
        expect(await surface.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(2);
      if (width === 390 || width === 1368) {
        const dir = process.env.KPI_REVIEW_SHOTS ?? info.outputDir;
        await mkdir(dir, { recursive: true });
        await page.screenshot({ path: dir + '/' + width + '-' + stage + '.png', animations: 'disabled' });
      }
    }
    await check('inventory');
    await page.getByRole('button', { name: /درصد تحقق برنامه.*KPI/ }).click();
    await check('profile');
    await button(page, 'ویرایش شاخص').click();
    await expect(page.getByLabel('تناوب گزارش').locator('option')).toHaveCount(5);
    await check('editor');
    await button(page, 'انصراف').click();
    await button(page, 'نمودار پیشنهادی').click();
    await check('suggestion');
    await page.getByLabel('نوع نمودار').selectOption('combo');
    await expect(page.getByLabel('شاخص خطی')).toBeVisible();
    await check('combo');
    await button(page, 'افزودن به داشبورد من').click();
    await check('dashboard');
    await button(page, 'افزودن ابزارک').click();
    await check('widget');
    await button(page, 'انصراف').click();
    await button(page, 'ثبت عملکرد').click();
    await check('entry');
    await button(page, 'ورود گروهی از اکسل').click();
    await check('excel');
    await page.getByLabel('نقش آزمایشی').selectOption('one');
    await expect(page.getByText('شما مجوز مشاهده دارید.', { exact: false })).toBeVisible();
    expect(errors).toEqual([]);
  });
test('Excel template round-trip rejects duplicates and confirms eligible records', async ({ page }, info) => {
  await page.goto(preview);
  await button(page, 'ثبت عملکرد').click();
  await button(page, 'ورود گروهی از اکسل').click();
  const download = page.waitForEvent('download');
  await button(page, 'دریافت قالب اکسل').click();
  const template = await readSheet(await (await download).path());
  expect(template.length).toBeGreaterThan(1);
  const row = template[1];
  row[5] = 12;
  const send = async (rows) => {
    const bytes = Buffer.from(await write(rows).toArrayBuffer());
    await page
      .getByLabel('فایل تکمیل‌شده')
      .setInputFiles({
        name: 'review.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: bytes,
      });
  };
  await send([template[0], row, row]);
  await expect(page.getByText('ردیف تکراری در فایل', { exact: true })).toBeVisible();
  await expect(button(page, 'تأیید ورود آزمایشی')).toBeDisabled();
  const err = page.waitForEvent('download');
  await button(page, 'دریافت گزارش خطا').click();
  expect((await err).suggestedFilename()).toBe('nama-errors.xlsx');
  await page.getByText('رضایت از خدمات', { exact: true }).click();
  const pick = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'رضایت از خدمات' }) });
  await pick.getByLabel('همه تخصیص‌های مجاز').check();
  const empty = [...row];
  empty[0] = 'k4/manager/manager';
  empty[4] = isoToJalaliInput(period(today(), 'ماهانه'));
  await send([template[0], row, empty]);
  await expect(page.getByText('آماده ثبت', { exact: true })).toBeVisible();
  await button(page, 'تأیید ورود آزمایشی').click();
  await expect(page.getByRole('status')).toContainText('ردیف‌های جدید');
});

test('offline review supports element feedback and JSON export', async ({ page }) => {
  await page.goto(preview);
  await page.locator('.feedback-launcher').click();
  await page.locator('.kp-head h1').click();
  await page.locator('.feedback-panel textarea').fill('بازبینی عنوان شاخص');
  await button(page, 'ذخیره یادداشت').click();
  if (!(await page.getByText(/دریافت بازخوردهای/).isVisible()))
    await page.locator('.feedback-history').click();
  const file = page.waitForEvent('download');
  await page.getByText(/دریافت بازخوردهای/).click();
  expect((await file).suggestedFilename()).toMatch(/\.json$/);
});
