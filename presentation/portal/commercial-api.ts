import {authClient} from './auth';
import {MODULE_REGISTRY} from '../modular-core/registry';
import {portfolioIsValid} from './okr/model';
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
  if (!snapshot?.organization?.id || !snapshot?.user || typeof snapshot.policyGeneration !== 'string' || !/^\d+$/.test(snapshot.policyGeneration) ||
      !snapshot.moduleAvailability || typeof snapshot.moduleAvailability !== 'object' ||
      Array.isArray(snapshot.moduleAvailability) ||
      Object.entries(snapshot.moduleAvailability).some(([id,value]) =>
        typeof value !== 'boolean' || !MODULE_REGISTRY.some(entry => entry.id === id))) {
    throw Error('اطلاعات سازمان قابل دریافت نیست.');
  }
  const okr = snapshot.okr;
  return {...snapshot,okr:portfolioIsValid(okr?.portfolio)
    ? {portfolio:okr.portfolio,initial:portfolioIsValid(okr.initial)?okr.initial:okr.portfolio}
    : undefined};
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

async function publicProjection(name:'nama_commercial_public_modules'|'nama_commercial_login_options',signal:AbortSignal):Promise<unknown> {
  const {url,publishableKey} = window.__PORTAL_CONFIG__;
  if (!url || !publishableKey) return null;
  const endpoint = new URL(url);
  endpoint.pathname = endpoint.pathname.replace(/\/$/,'')+'/rest/v1/rpc/'+name;
  const response = await fetch(endpoint,{headers:{apikey:publishableKey},cache:'no-store',signal});
  return response.ok?response.json():null;
}

// An anonymous, deployment-scoped projection for the public login only.
export async function commercialPublicModules(signal: AbortSignal): Promise<string[]> {
  const value=await publicProjection('nama_commercial_public_modules',signal);
  return Array.isArray(value)?value.filter(id=>id==='org_chart'||id==='kpi'):[];
}

export type CommercialAccount={personId:string;username:string;active:boolean;modules:string[]};
export async function listCommercialAccounts():Promise<CommercialAccount[]> {
  return rpc('nama_commercial_accounts');
}
export async function setCommercialAccount(personId:string,active:boolean,modules:string[]) {
  return rpc('nama_commercial_account_status',{p_person:personId,p_active:active,p_modules:modules});
}
export async function accountAction(body:Record<string,string>) {
  if(!authClient)throw Error('اتصال به سامانه پیکربندی نشده است.');
  const {data,error}=await authClient.functions.invoke('nama-commercial-accounts',{body});
  if(error)throw Error('عملیات حساب انجام نشد. اطلاعات و دسترسی را بررسی کنید.');
  return data;
}
export async function commercialLoginOptions():Promise<{provider:boolean;recovery:boolean}> {
  const value=await publicProjection('nama_commercial_login_options',AbortSignal.timeout(4000)).catch(()=>null);
  if(!value||typeof value!=='object')return {provider:false,recovery:false};
  const provider='provider' in value&&value.provider===true;
  return {provider,recovery:provider&&'recovery' in value&&value.recovery===true};
}

export function commercialAssistant(domain:'chart'|'kpi'|'personal'|'help') {
  return rpc('nama_commercial_assistant',{p_domain:domain});
}

export function commercialNamasaz(action:string,values:Record<string,string>,generation:string,id?:string,expected?:unknown) {
  return rpc('nama_commercial_namasaz',{p_action:action,p_values:values,p_generation:generation,p_id:id??null,p_expected:expected??null});
}
export function saveCommercialOrganization(name:string,displayName:string,color:string) {
  return rpc('nama_commercial_save_organization',{p_name:name,p_display_name:displayName,p_color:color});
}
