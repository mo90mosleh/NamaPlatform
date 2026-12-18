import { measurementPeriodBounds as bounds, isMeasurementDate } from './kpi-periods';
import {
  isoToJalaliInput as jal,
  jalaliInputToIso as iso,
  normalizePersianDigits as norm,
} from './persian-dates';
export const freq = ['روزانه', 'هفتگی', 'ماهانه', 'فصلی', 'سالانه'];
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const clean = (s: string) =>
  norm(s).normalize('NFKC').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\s‌]/g, '');
const head = ['شناسه تخصیص', 'شاخص', 'سمت یا دپارتمان', 'شخص', 'دوره شمسی', 'مقدار واقعی'];
export type Choice = {
  id: string;
  name: string;
  code: string;
  unit: string;
  department?: string;
  scope: string;
  person: string;
  f: string;
};
export type Measure = {
  key: string;
  period: string;
  value: number;
  expected?: number;
  note?: string;
  history?: { value: number; note: string }[];
};
export type Review = Measure & { line: number; cells: string[]; error: string; previous?: number };
type Matrix = (number | string)[][];
export function parseValue(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return NaN;
  const raw = norm(String(value)).replace('٫', '.').trim();
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) && Math.abs(+raw) <= 1e100 ? +raw : NaN;
}
export function plan(items: Choice[], from: string, to: string) {
  const rows: Matrix = [],
    groups: (Choice & { days: string[] })[] = [],
    cache = new Map<string, string[]>();
  const result = (error = '') => ({ error, groups, rows });
  if (
    !isMeasurementDate(from) ||
    !isMeasurementDate(to) ||
    from > to ||
    to > today() ||
    Date.parse(to) - Date.parse(from) > 366 * 86400000
  )
    return result('بازه را به ترتیب، حداکثر یک سال و تا امروز انتخاب کنید.');
  for (const n of items) {
    if (!freq.includes(n.f)) return result('تناوب «' + n.name + '» را در شناسنامه بررسی کنید.');
    let days = cache.get(n.f);
    if (!days) {
      days = [];
      for (let day = from; day <= to;) {
        const { start, end } = bounds(day, n.f);
        days.push(jal(start));
        day = new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10);
      }
      cache.set(n.f, days);
    }
    if (rows.length + days.length > 5000)
      return result('قالب بیش از ۵۰۰۰ ردیف دارد. بازه را کوتاه‌تر یا شاخص‌های کمتری انتخاب کنید.');
    groups.push({ ...n, days });
    for (const date of days) rows.push([n.id, n.name, n.unit, n.person, date, '']);
  }
  return result();
}
export function review(lines: unknown[][], template: Matrix, actuals: Measure[]) {
  const expected = new Map(template.map((r) => [JSON.stringify([r[0], r[4]]), r]));
  const previous = new Map(actuals.map((r) => [JSON.stringify([r.key, r.period]), r]));
  const seen = new Set<string>(),
    out: Review[] = [],
    dates = new Map<string, string>();
  lines.forEach((row, index) => {
    const cells = head.map((_, j) => String(row[j] ?? '').trim());
    if (!cells.some(Boolean)) return;
    const [key, , , , date] = cells;
    if (!dates.has(date)) dates.set(date, iso(date) ?? '');
    const period = dates.get(date)!;
    const id = JSON.stringify([key, period]),
      match = expected.get(JSON.stringify([key, jal(period)]));
    const value = parseValue(row[5]),
      prior = match ? previous.get(id) : undefined;
    const error = !period
      ? 'تاریخ شمسی نامعتبر است'
      : !match
        ? 'تخصیص یا دوره خارج از انتخاب است'
        : cells.slice(1, 4).some((c, i) => match[i + 1] !== c)
          ? 'مشخصات با قالب مطابقت ندارد'
          : seen.has(id)
            ? 'ردیف تکراری است'
            : !cells[5]
              ? 'مقدار را وارد یا ردیف را حذف کنید'
              : !Number.isFinite(value)
                ? 'عدد معتبر وارد کنید'
                : '';
    seen.add(id);
    out.push({
      key,
      period,
      value,
      expected: prior?.expected ?? 0,
      previous: prior?.value,
      line: index + 2,
      cells,
      error,
    });
  });
  if (!out.length) throw Error('هیچ ردیف داده‌ای پیدا نشد.');
  return out;
}
export async function make(rows: Matrix, report = false, brand = '') {
  const header = /^#[0-9a-f]{6}$/i.test(brand) ? brand.toUpperCase() : '#334155';
  const [red, green, blue] = [1, 3, 5].map((i) => {
    const value = parseInt(header.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const ink = 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? '#000000' : '#FFFFFF';
  const { default: write } = await import('write-excel-file/universal-single-thread');
  const titles = report ? [...head, 'ردیف فایل', 'علت خطا'] : head;
  const data = [titles, ...rows].map((r, i) =>
    r.map((value, j) => ({
      value: String(value),
      align: 'center' as const,
      verticalAlign: 'center' as const,
      fontFamily: 'Tahoma',
      fontSize: 11,
      fontWeight: i ? undefined : ('bold' as const),
      color: i ? '#263445' : ink,
      backgroundColor: !i ? header : j === 5 ? '#FFF0BE' : i % 2 ? '#FFFFFF' : '#F4F6F8',
    })),
  );
  return write(data, {
    rightToLeft: true,
    stickyRowsCount: 1,
    sheet: 'مقادیر',
    columns: [40, 40, 30, 22, 21, 21, 16, 48].slice(0, titles.length).map((width) => ({ width })),
  }).toBlob();
}
export async function readWorkbook(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 2e6) throw Error('یک فایل xlsx تا ۲ مگابایت انتخاب کنید.');
  const [{ readSheet }, { unzipSync, strFromU8 }] = await Promise.all([
    import('read-excel-file/browser'),
    import('fflate'),
  ]);
  const invalid = () => {
    throw Error('ستون‌ها یا تعداد ردیف‌ها با قالب سازگار نیست. قالب مرحله قبل را دوباره بگیرید.');
  };
  let size = 0,
    count = 0;
  const names = new Set<string>();
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      size += entry.originalSize;
      if (
        ++count > 200 ||
        size > 24 * 1024 * 1024 ||
        names.has(entry.name) ||
        /vbaProject|externalLinks/i.test(entry.name)
      )
        invalid();
      names.add(entry.name);
      return true;
    },
  });
  const sheets = Object.keys(files).filter((name) => /^xl\/worksheets\/[^/]+\.xml$/i.test(name));
  if (sheets.length !== 1 || !files['xl/workbook.xml']) invalid();
  const xml = strFromU8(files[sheets[0]]);
  for (const [path, bytes] of Object.entries(files))
    if (/\.(xml|rels)$/i.test(path) && /<!DOCTYPE/i.test(strFromU8(bytes))) invalid();
  const sheet = new DOMParser().parseFromString(xml, 'application/xml');
  if (sheet.querySelector('parsererror,mergeCell')) invalid();
  if (sheet.getElementsByTagNameNS('*', 'f').length)
    throw Error('فرمول مجاز نیست. مقدار عددی را جایگزین کنید.');
  const addresses = new Set<string>();
  for (const cell of sheet.querySelectorAll('c,dimension,row')) {
    if (cell.localName === 'row') {
      const row = Number(cell.getAttribute('r'));
      if (!Number.isInteger(row) || row < 1 || row > 5001) invalid();
      continue;
    }
    const ref = cell.getAttribute('r') ?? cell.getAttribute('ref') ?? '';
    if (cell.localName === 'c') {
      if (addresses.has(ref) || ref.slice(1) !== cell.parentElement?.getAttribute('r')) invalid();
      addresses.add(ref);
    }
    for (const coordinate of ref.split(':'))
      if (!/^[A-F][1-9]\d{0,3}$/.test(coordinate) || +coordinate.slice(1) > 5001) invalid();
  }
  const [titles, ...lines] = await readSheet(file);
  if (titles?.length !== 6 || head.some((h, i) => titles[i] !== h) || lines.length > 5000) invalid();
  return lines;
}
