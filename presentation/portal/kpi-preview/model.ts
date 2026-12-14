import { isoToJalaliInput, jalaliToIso, normalizePersianDigits } from '../persian-dates';
export const frequencies = ['روزانه', 'هفتگی', 'ماهانه', 'فصلی', 'سالانه'] as const;
export type Frequency = (typeof frequencies)[number];
export const families = {
  card: 'کارت شاخص (KPI Card)',
  line: 'نمودار خطی (Line)',
  bar: 'نمودار ستونی (Column)',
  combo: 'نمودار ترکیبی (Combo)',
  gauge: 'نمودار گیج (Gauge)',
};
export type Family = keyof typeof families;
export type Definition = {
  id: string;
  code: string;
  name: string;
  description: string;
  formula: string;
  unit: string;
  frequency: Frequency;
  source: string;
  readiness: string;
  kind: 'position' | 'department' | 'organization';
  links: string[];
  direction: 'higher' | 'lower' | 'unknown';
};
export type Assignment = {
  key: string;
  kpi: string;
  dept: string;
  position: string;
  employee: string;
  label: string;
};
export type Measure = {
  key: string;
  period: string;
  value: number;
  note?: string;
  history?: { value: number; note?: string }[];
};
export type Target = { key: string; from: string; value: number };
export type Widget = {
  id: string;
  family: Family;
  a: string;
  b: string;
  target: 'none' | 'manual' | 'kr';
  manual: number;
  kr: string;
  theme?: 'ocean' | 'forest' | 'sunset';
  labels?: boolean;
};
export const units: Record<string, string> = { ops: 'عملیات', hq: 'ستاد' };
export const positions = [
  { id: 'ceo', title: 'مدیرعامل', dept: 'hq', parent: '' },
  { id: 'manager', title: 'مدیر عملیات', dept: 'ops', parent: 'ceo' },
  { id: 'lead', title: 'سرپرست خدمات', dept: 'ops', parent: 'manager' },
  { id: 'staff', title: 'کارشناس خدمات', dept: 'ops', parent: 'lead' },
];
export const people = [
  { id: 'director', label: 'مدیرعامل نمونه', pos: 'ceo' },
  { id: 'manager', label: 'مدیر نمونه', pos: 'manager' },
  { id: 'lead', label: 'سرپرست نمونه', pos: 'lead' },
  { id: 'one', label: 'کارشناس نمونه ۱', pos: 'staff' },
  { id: 'two', label: 'کارشناس نمونه ۲', pos: 'staff' },
];
export const roles: Record<string, string> = {
  admin: 'مدیر سازمان',
  director: 'مدیرعامل',
  manager: 'مدیر عملیات',
  lead: 'سرپرست خدمات',
  one: 'کارشناس خدمات',
};
const names = [
  'درصد تحقق برنامه',
  'درخواست‌های تکمیل‌شده',
  'زمان پاسخ‌گویی',
  'کیفیت تحویل',
  'رضایت از خدمات',
  'بهره‌وری سازمان',
];
export const definitions: Definition[] = names.map((name, i) => ({
  id: 'k' + i,
  name,
  code: 'K-0' + [1, 2, 3, 7, 5, 6][i],
  description: [
    'سهم فعالیت‌های تکمیل‌شده از برنامه مصوب دوره.',
    'تعداد درخواست‌هایی که در این دوره تکمیل شده‌اند.',
    'مدت زمان پاسخ به درخواست در دوره گزارش.',
    'سهم تحویل‌های پذیرفته‌شده در دوره.',
    'امتیاز رضایت ثبت‌شده برای خدمات.',
    'نسبت خروجی واقعی به برنامه سازمان.',
  ][i],
  formula: [
    'تکمیل‌شده ÷ برنامه × ۱۰۰',
    'شمار درخواست‌های تکمیل‌شده',
    'مجموع زمان ÷ شمار پاسخ',
    'تحویل پذیرفته ÷ کل × ۱۰۰',
    'مجموع امتیاز ÷ تعداد پاسخ',
    'خروجی ÷ برنامه × ۱۰۰',
  ][i],
  unit: ['درصد', 'درخواست', 'ساعت', 'درصد', 'امتیاز', 'درصد'][i],
  frequency: i === 2 ? 'هفتگی' : 'ماهانه',
  source: 'گزارش عملکرد دوره',
  readiness: i === 4 ? 'در انتظار داده' : 'آماده پایش',
  kind: i === 5 ? 'organization' : i === 3 ? 'department' : 'position',
  links: i === 5 ? ['org'] : i === 3 ? ['ops'] : i === 4 ? ['manager'] : ['staff', 'lead', 'ceo'],
  direction: i === 2 ? 'lower' : 'higher',
}));
export function assignments(defs: Definition[]): Assignment[] {
  return defs.flatMap((d) =>
    d.links.flatMap((link) => {
      const base = { kpi: d.id, dept: link, position: '', employee: '' };
      if (d.kind !== 'position')
        return [{ ...base, key: d.id + '/' + link, label: units[link] ?? 'کل سازمان' }];
      const pos = positions.find((p) => p.id === link)!;
      return people
        .filter((p) => p.pos === link)
        .map((p) => ({
          ...base,
          key: d.id + '/' + link + '/' + p.id,
          dept: pos.dept,
          position: link,
          employee: p.id,
          label: p.label + ' · ' + pos.title,
        }));
    }),
  );
}
export function scope(role: string, a: Assignment) {
  const user = people.find((p) => p.id === role),
    pos = positions.find((p) => p.id === user?.pos);
  let parent = positions.find((p) => p.id === a.position)?.parent,
    depth = 0;
  while (parent) {
    depth++;
    if (parent === pos?.id) break;
    parent = positions.find((p) => p.id === parent)?.parent;
  }
  const below = Boolean(parent && parent === pos?.id),
    own = a.employee === role,
    department = a.dept === pos?.dept;
  const deptHead = department && !!pos && !positions.some((p) => p.id === pos.parent && p.dept === pos.dept);
  return {
    own,
    direct: below && depth === 1,
    below,
    department,
    visible: role === 'admin' || role === 'director' || own || below || (!a.employee && department),
    enter:
      role === 'admin' ||
      (a.employee
        ? below || (role === 'director' && own)
        : a.dept === 'org'
          ? role === 'director'
          : deptHead),
  };
}
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tehran' });
export const offset = (iso: string, days: number) =>
  new Date(Date.parse(iso + 'T12:00Z') + days * 86400000).toISOString().slice(0, 10);
export function period(iso: string, f: Frequency) {
  const [y, m] = normalizePersianDigits(isoToJalaliInput(iso)).split('/').map(Number);
  if (f === 'روزانه') return iso;
  if (f === 'هفتگی') return offset(iso, -((new Date(iso + 'T12:00Z').getUTCDay() + 1) % 7));
  return jalaliToIso(y, f === 'سالانه' ? 1 : f === 'فصلی' ? 1 + 3 * Math.floor((m - 1) / 3) : m, 1)!;
}
export function previous(iso: string, f: Frequency) {
  return period(offset(period(iso, f), -1), f);
}
export function seed(defs: Definition[], end = today()): Measure[] {
  return assignments(defs).flatMap((a, i) => {
    const d = defs.find((d) => d.id === a.kpi)!;
    if (d.id === 'k4') return [];
    let date = period(end, d.frequency);
    return Array.from({ length: 8 }, (_, n) => {
      const point = {
        key: a.key,
        period: date,
        value: Math.max(
          1,
          Math.round((d.unit === 'ساعت' ? 15 : 74) + (i % 5) * 2 + Math.cos(n + i) * 8 - n * 2),
        ),
      };
      date = previous(date, d.frequency);
      return point;
    }).filter((_, n) => !(d.id === 'k1' && n === 2));
  });
}
export const targets: Target[] = assignments(definitions)
  .filter((a) => a.kpi !== 'k4')
  .flatMap((a, i) => [
    { key: a.key, from: '2020-01-01', value: 70 + (i % 5) },
    { key: a.key, from: period(today(), 'فصلی'), value: a.kpi === 'k2' ? 10 : 86 + (i % 5) },
  ]);
export function applicable(key: string, date: string) {
  return targets
    .filter((t) => t.key === key && t.from <= date)
    .sort((a, b) => b.from.localeCompare(a.from))[0]?.value;
}
export function series(key: string, rows: Measure[], from = '', to = '9999') {
  return rows
    .filter((r) => r.key === key && r.period >= from && r.period <= to)
    .sort((a, b) => a.period.localeCompare(b.period));
}
export const krFixtures = [
  { id: 'delivery', kpi: 'k0', name: 'تحقق برنامه دوره', value: 92, active: true },
  { id: 'stretch', kpi: 'k0', name: 'هدف توسعه دوره', value: 96, active: true },
  { id: 'old', kpi: 'k0', name: 'دوره قبل', value: 75, active: false },
];
export function eligibleKrs(enabled: boolean, role: string, kpi: string) {
  return enabled && ['admin', 'director', 'manager'].includes(role)
    ? krFixtures.filter((k) => k.kpi === kpi && k.active)
    : [];
}
export function recommend(d: Definition, count: number): Family {
  return count < 2 ? 'card' : d.unit === 'درخواست' ? 'bar' : 'line';
}

// Generate each native reporting calendar once, even for many occupants.
export function templateRows(defs: Definition[], selected: Assignment[], from: string, to: string) {
  const calendars = new Map<Frequency, string[]>();
  const output: string[][] = [];
  for (const a of selected) {
    const def = defs.find((v) => v.id === a.kpi);
    if (!def) continue;
    if (!calendars.has(def.frequency)) {
      const dates: string[] = [];
      for (let date = period(to, def.frequency); date >= from; date = previous(date, def.frequency))
        dates.unshift(isoToJalaliInput(date));
      calendars.set(def.frequency, dates);
    }
    for (const date of calendars.get(def.frequency)!) {
      if (output.length >= 5000)
        throw Error('حداکثر ۵۰۰۰ ردیف در هر قالب مجاز است. بازه یا تعداد تخصیص‌ها را کم کنید.');
      output.push([
        a.key,
        def.name,
        a.label.split(' · ')[1] || a.label,
        a.employee ? a.label.split(' · ')[0] : '',
        date,
        '',
      ]);
    }
  }
  return output;
}
