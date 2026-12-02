import {demoAuth} from './demo-auth';
import {passwordError, validPassword} from '../supabase/functions/nama-accounts/policy';

export {passwordError, validPassword};

export async function accountRequest<T>(action: string, values: Record<string, unknown> = {}): Promise<T> {
  const {data,error} = await demoAuth.functions.invoke<T>('nama-accounts',{body:{action,...values}});
  if (error) {
    const response = 'context' in error ? error.context : undefined;
    const payload = response instanceof Response ? await response.json().catch(()=>null) : null;
    throw new Error(payload?.message || 'سرویس مدیریت حساب در دسترس نیست. با مدیر سامانه تماس بگیرید.');
  }
  return data as T;
}
