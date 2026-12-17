import { demoAuth } from '../demo-auth';
import { config } from '../api';
import type { Data } from '../types';
import { defaults, parse, storageKey, type Layout } from './model';
const shared = (d: Data) => Boolean(config.demoManagement && (config.accountLifecycle || d.user.personId));
function readLegacy(d: Data) {
  const key =
    'nama-quick-links-v1:' +
    JSON.stringify([
      d.organization.id,
      (d.user.personId || d.user.email).trim().toLowerCase() || 'demo-browser',
    ]);
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : [];
}
export async function load(d: Data): Promise<Layout> {
  if (shared(d)) {
    const { data, error } = await demoAuth.rpc('nama_home_read');
    if (error) throw Error('دریافت چیدمان مشترک انجام نشد. پیش‌نیاز Home باید روی سرور نصب باشد.');
    if (data) return parse(data);
    const legacy = d.user.personId
      ? await demoAuth
          .from('nama_demo_preferences')
          .select('value')
          .eq('person_id', d.user.personId)
          .eq('section', 'quick-links')
          .maybeSingle()
      : { data: null, error: null };
    if (legacy.error) throw Error('دریافت لینک‌های قبلی انجام نشد.');
    const browser = readLegacy(d);
    return defaults(d, legacy.data?.value ?? browser);
  }
  const raw = localStorage.getItem(storageKey(d));
  if (raw !== null) return parse(JSON.parse(raw));
  const legacy = localStorage.getItem(
    'nama-quick-links-v1:' +
      JSON.stringify([
        d.organization.id,
        (d.user.personId || d.user.email).trim().toLowerCase() || 'demo-browser',
      ]),
  );
  return defaults(d, legacy ? JSON.parse(legacy) : []);
}
export async function save(d: Data, expected: number, widgets: Layout['widgets']): Promise<Layout> {
  const next = parse({ version: 1, revision: expected + 1, widgets });
  if (shared(d)) {
    const { data, error } = await demoAuth.rpc('nama_home_save', {
      p_expected: expected,
      p_widgets: next.widgets,
    });
    if (error)
      throw Error(
        error.code === '40001'
          ? 'چیدمان در جای دیگری تغییر کرده است. ابتدا نسخهٔ جدید را بررسی کنید.'
          : 'ذخیرهٔ چیدمان انجام نشد. دوباره تلاش کنید.',
      );
    return parse(data);
  }
  const raw = localStorage.getItem(storageKey(d));
  if (raw && parse(JSON.parse(raw)).revision !== expected)
    throw Error('چیدمان در زبانهٔ دیگری تغییر کرده است.');
  localStorage.setItem(storageKey(d), JSON.stringify(next));
  return next;
}
