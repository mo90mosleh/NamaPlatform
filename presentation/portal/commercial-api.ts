import {authClient} from './auth';
import type {Data} from './types';

async function rpc(name: string, args?: Record<string, unknown>) {
  if (!authClient) throw Error('اتصال به سامانه پیکربندی نشده است.');
  const {data, error} = await authClient.rpc(name, args);
  if (!error) return data;
  if (error.code === 'PT409' || error.code === '40001' || error.code === '23P01' || error.code === '23505') {
    throw Error('تغییر با دادهٔ موجود تداخل دارد. اطلاعات را تازه کنید و دوباره تلاش کنید.');
  }
  if (error.code === '42501' || error.code === 'PGRST301') throw Error('دسترسی لازم برای این عملیات وجود ندارد.');
  throw Error('عملیات انجام نشد. اطلاعات و اتصال را بررسی کنید.');
}

export async function commercialSnapshot(): Promise<Data> {
  const snapshot = await rpc('nama_commercial_snapshot');
  if (!snapshot?.organization?.id || !snapshot?.user || typeof snapshot.policyGeneration !== 'string' ||
      !snapshot.moduleAvailability || typeof snapshot.moduleAvailability !== 'object') {
    throw Error('اطلاعات سازمان قابل دریافت نیست.');
  }
  return snapshot;
}

export async function recordCommercialKpi(args: {
  p_kpi: string; p_kind: 'actual' | 'target'; p_start: string; p_end: string; p_value: number;
  p_expected: number; p_direction?: 'HIGHER' | 'LOWER'; p_note?: string;
}) {
  await rpc('nama_commercial_record_kpi', args);
}

export async function saveCommercialKpi(profile: Record<string, string>, id?: string, expected?: string) {
  await rpc('nama_commercial_save_kpi', {p_profile:profile, p_id:id ?? null, p_expected:expected ?? null});
}
