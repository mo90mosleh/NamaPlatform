import {createClient} from '@supabase/supabase-js';
import {normalizeIdentifier, validEmail, validUsername, validPassword, passwordError, neutralRecovery} from './policy.ts';
import {seal, smtp, validateMail, type MailSettings} from './mail.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const app = new URL(Deno.env.get('NAMA_APP_URL')!);
if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash) throw new Error('Invalid application URL');
const options = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service = createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);
const authClient = () => createClient(url,anon,options);
const table = 'nama_demo_accounts';
const columns = 'person_id,email,username,active,user_id,sso_provider';
type Account = {person_id:string;email:string;username:string|null;active:boolean;user_id:string|null;sso_provider:string|null};
class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const bad = (message: string) => new RequestError(400,message);
const forbidden = () => new RequestError(403,'اجازهٔ انجام این عملیات را ندارید.');
function result<R extends {data:unknown;error:unknown}>(response:R): R['data'] {
  if (response.error) throw new Error('Operation failed');
  return response.data;
}
async function limited(bucket: string, count: number) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bucket)));
  const digest = Array.from(hash, byte=>byte.toString(16).padStart(2,'0')).join('');
  return result(await service.rpc('nama_demo_consume_limit',{p_bucket:digest,p_limit:count})) === true;
}
async function accountBy(field: 'username'|'email'|'person_id'|'user_id', value: string) {
  return result(await service.from(table).select(columns).eq(field,value).maybeSingle()) as Account|null;
}
async function identity(token: string) {
  const client = createClient(url,anon,{...options,global:{headers:{Authorization:'Bearer '+token}}});
  const {data:{user}, error} = await client.auth.getUser(token);
  if (!user || error) throw forbidden();
  const access = result(await client.rpc('nama_demo_session_access')) as {active:boolean;admin:boolean};
  if (!access?.active) throw forbidden();
  return {user, admin:access.admin};
}
async function local(userId: string, allowInactive = false) {
  const account = await accountBy('user_id',userId);
  const {user} = result(await service.auth.admin.getUserById(userId));
  if (!user?.email || user.app_metadata.provider !== 'email' || user.identities?.some(item=>item.provider.startsWith('sso:')) ||
      account?.sso_provider || (account && (!allowInactive && !account.active))) throw forbidden();
  return {account,email:user.email};
}
async function reset(userId: string, password: string, keep: string|null = null) {
  result(await service.auth.admin.updateUserById(userId,{password}));
  result(await service.rpc('nama_demo_revoke_sessions',{p_user:userId,p_keep:keep}));
}
function passwordOf(body: Record<string,unknown>) {
  if (!validPassword(body.password)) throw bad(passwordError);
  if (body.password !== body.confirm) throw bad('تکرار رمز عبور با رمز جدید یکسان نیست.');
  return body.password;
}
async function mailSettings() {
  return result(await service.from('nama_demo_mail_settings').select('settings,password_ciphertext,last_delivery').eq('id',1).maybeSingle());
}
const mailError = () => bad('اتصال یا تحویل SMTP انجام نشد. تنظیمات، پورت و دسترسی سرور ایمیل را بررسی کنید.');
const unavailable = 'بازیابی ایمیلی در دسترس نیست. با مدیر سامانه تماس بگیرید.';
const strings = (value: unknown) => typeof value === 'string' ? value : '';
const uuid = (value: unknown) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) throw bad('شناسهٔ شخص معتبر نیست.');
  return value;
};
declare const EdgeRuntime: {waitUntil(task: Promise<void>): void};

async function deliverRecovery(identifier: string, mail: NonNullable<Awaited<ReturnType<typeof mailSettings>>>) {
  try {
    const account = await accountBy(identifier.includes('@')?'email':'username',identifier);
    if (!account?.active || !account.user_id || account.sso_provider || !validEmail(account.email) ||
        /\.(?:example|invalid|test|localhost)$/.test(account.email)) return;
    const {email} = await local(account.user_id);
    if (email !== account.email) return;
    const {properties} = result(await service.auth.admin.generateLink({type:'recovery',email,options:{redirectTo:app.href}}));
    if (!properties?.hashed_token) throw new Error('Recovery token unavailable');
    const link = new URL(app.href);
    link.hash = new URLSearchParams({'nama-recovery':properties.hashed_token}).toString();
    await service.from('nama_demo_mail_settings').update({last_delivery:'failed'}).eq('id',1);
    await smtp(mail.settings,mail.password_ciphertext,email,link);
    await service.from('nama_demo_mail_settings').update({last_delivery:'accepted'}).eq('id',1);
  } catch {
    await service.from('nama_demo_mail_settings').update({last_delivery:'failed'}).eq('id',1);
  }
}

async function handle(action: string, body: Record<string,unknown>, token: string) {
  const identifier = normalizeIdentifier(body.identifier);
  if (action === 'recover') {
    const mail = await mailSettings();
    if (!mail?.settings.enabled || (mail.settings.auth && !mail.password_ciphertext)) throw new RequestError(503,unavailable);
    try { validateMail(mail.settings); } catch { throw new RequestError(503,unavailable); }
    if (!await limited('recovery:global',100) || !await limited('recovery:account:'+identifier,4)) return {message:neutralRecovery};
    EdgeRuntime.waitUntil(deliverRecovery(identifier, mail));
    return {message:neutralRecovery};
  }
  if (action === 'finish-recovery') {
    const password = passwordOf(body);
    if (!await limited('recovery:finish',100)) throw new RequestError(429,'بعداً دوباره تلاش کنید.');
    const {data,error} = await authClient().auth.verifyOtp({type:'recovery',token_hash:strings(body.recoveryToken)});
    if (error || !data.user) throw bad('پیوند بازیابی نامعتبر، منقضی یا استفاده‌شده است.');
    const eligible = await local(data.user.id);
    if (!eligible.account?.active) throw forbidden();
    await reset(data.user.id,password);
    return {message:'رمز عبور تغییر کرد. دوباره وارد شوید.'};
  }
  if (action === 'login') {
    if (!await limited('login:global',300) || !await limited('login:'+identifier,15)) throw new RequestError(429,'بعداً دوباره تلاش کنید.');
    const account = await accountBy(identifier.includes('@')?'email':'username',identifier);
    if (account && (!account.active || account.sso_provider)) throw forbidden();
    const email = identifier === 'admin' ? 'admin@nama-demo.example' : identifier === 'demo' ? 'viewer@nama-demo.example' : account?.email ?? identifier;
    if (!validEmail(email)) throw forbidden();
    const {data,error} = await authClient().auth.signInWithPassword({email,password:strings(body.password)});
    if (error || !data.session) throw forbidden();
    await identity(data.session.access_token);
    return {access_token:data.session.access_token,refresh_token:data.session.refresh_token};
  }
  const {user,admin} = await identity(token);
  if (action === 'provider') {
    try { await local(user.id); return {local:true}; } catch { return {local:false}; }
  }
  if (action === 'change-password') {
    const password = passwordOf(body);
    const {email} = await local(user.id);
    if (!await limited('password:'+user.id,8)) throw new RequestError(429,'بعداً دوباره تلاش کنید.');
    const client = authClient();
    const {data,error} = await client.auth.signInWithPassword({email,password:strings(body.current)});
    if (error || data.user?.id !== user.id) throw bad('رمز عبور فعلی درست نیست.');
    await client.auth.signOut({scope:'local'});
    await reset(user.id,password);
    const fresh = await authClient().auth.signInWithPassword({email,password});
    if (fresh.error || !fresh.data.session) throw bad('رمز تغییر کرد. با رمز تازه دوباره وارد شوید.');
    return {access_token:fresh.data.session.access_token,refresh_token:fresh.data.session.refresh_token};
  }
  if (!admin) throw forbidden();
  if (action === 'mail-read' || action === 'mail-save' || action === 'mail-check' || action === 'mail-test') {
    const existing = await mailSettings();
    if (action === 'mail-read') return {settings:existing?.settings,passwordConfigured:Boolean(existing?.password_ciphertext),lastDelivery:existing?.last_delivery};
    if (action === 'mail-save') {
      const input = (body.settings ?? {}) as MailSettings;
      const {enabled,host,port,encryption,auth,username,sender,senderName} = input;
      const settings = {enabled,host,port,encryption,auth,username,sender,senderName,
        allowPlainAuth:auth && encryption === 'none' && input.allowPlainAuth === true};
      if (enabled === false) {
        if (existing) result(await service.from('nama_demo_mail_settings').update({settings:{...existing.settings,enabled:false}}).eq('id',1));
        return {};
      }
      try { validateMail(settings); } catch { throw bad('تنظیمات SMTP یا مقصد مجاز سرور معتبر نیست.'); }
      const password = strings(body.smtpPassword);
      if (password.length > 512) throw bad('رمز SMTP طولانی است.');
      // Credentials saved for one relay or identity must never be reused at another.
      const sameRelay = existing?.settings.host === host && existing?.settings.port === port &&
        existing?.settings.username === username && existing?.settings.encryption === encryption;
      const encrypted = auth ? (password ? await seal(password) : sameRelay ? existing?.password_ciphertext : null) : null;
      if (auth && !encrypted) throw bad('رمز SMTP را وارد کنید.');
      result(await service.from('nama_demo_mail_settings').upsert({id:1,settings,password_ciphertext:encrypted}));
      return {};
    }
    if (!await limited('smtp:'+user.id,5)) throw new RequestError(429,'بعداً دوباره تلاش کنید.');
    if (!existing?.settings.enabled) throw bad(unavailable);
    const recipient = action === 'mail-test' ? normalizeIdentifier(body.recipient) : undefined;
    if (recipient !== undefined && !validEmail(recipient)) throw bad('ایمیل آزمایشی معتبر نیست.');
    try { await smtp(existing.settings,existing.password_ciphertext,recipient); } catch { throw mailError(); }
    return {};
  }

  const personId = uuid(body.personId);
  const account = await accountBy('person_id',personId);
  if (action === 'protect-person') {
    if (account) throw bad('این شخص به حساب کاربری متصل است.');
    return {};
  }
  if (action === 'create') {
    const password = passwordOf(body);
    const username = normalizeIdentifier(body.username);
    const email = normalizeIdentifier(body.email);
    if (!validUsername(username) || !validEmail(email)) throw bad('نام کاربری یا ایمیل معتبر نیست.');
    if (account || await accountBy('username',username) || await accountBy('email',email)) throw bad('شخص، نام کاربری یا ایمیل قبلاً ثبت شده است.');
    const person = result(await service.from('persons').select('id').eq('id',personId).maybeSingle());
    if (!person) throw bad('شخص در ساختار سازمانی سرور ثبت نشده است.');
    const created = await service.auth.admin.createUser({email,password,email_confirm:true});
    if (created.error || !created.data.user) throw bad('ایجاد حساب ممکن نیست. ایمیل یا ضوابط رمز عبور را بررسی کنید.');
    const id = created.data.user.id;
    try {
      result(await service.auth.admin.updateUserById(id,{ban_duration:'876000h'}));
      result(await service.from(table).insert({person_id:personId,email,username,user_id:id,active:false}));
    } catch (error) {
      await service.auth.admin.deleteUser(id);
      throw error;
    }
    return {};
  }
  if (!account) throw bad('حساب کاربری پیدا نشد.');
  if (account.user_id === user.id || ['admin@nama-demo.example','viewer@nama-demo.example'].includes(account.email)) throw forbidden();
  if (action === 'status') {
    if (typeof body.active !== 'boolean') throw bad('وضعیت حساب معتبر نیست.');
    const active = body.active;
    if (active && account.user_id) result(await service.auth.admin.updateUserById(account.user_id,{ban_duration:'none'}));
    result(await service.from(table).update({active}).eq('person_id',personId));
    if (!active && account.user_id) {
      result(await service.auth.admin.updateUserById(account.user_id,{ban_duration:'876000h'}));
      result(await service.rpc('nama_demo_revoke_sessions',{p_user:account.user_id}));
    }
    return {};
  }
  if (action === 'profile') {
    const username = normalizeIdentifier(body.username);
    const email = normalizeIdentifier(body.email);
    if (account.sso_provider) throw forbidden();
    if (!validUsername(username) || !validEmail(email)) throw bad('نام کاربری یا ایمیل معتبر نیست.');
    const duplicate = await accountBy('username',username) ?? await accountBy('email',email);
    if ((duplicate && duplicate.person_id !== personId) ||
        (email !== account.email && await accountBy('email',email))) throw bad('نام کاربری یا ایمیل قبلاً ثبت شده است.');
    if (account.user_id && email !== account.email) {
      await local(account.user_id,true);
      result(await service.auth.admin.updateUserById(account.user_id,{email,email_confirm:true}));
    }
    try {
      result(await service.from(table).update({email,username}).eq('person_id',personId));
    } catch (error) {
      if (account.user_id && email !== account.email) await service.auth.admin.updateUserById(account.user_id,{email:account.email,email_confirm:true});
      throw error;
    }
    return {};
  }
  if (action === 'reset-password' && account.user_id) {
    await local(account.user_id,true);
    await reset(account.user_id,passwordOf(body));
    return {};
  }
  throw bad('عملیات پشتیبانی نمی‌شود.');
}

export async function accountHandler(request: Request) {
  const origin = request.headers.get('origin');
  const headers = {'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',
    'Access-Control-Allow-Origin':app.origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
  if (origin && origin !== app.origin) return new Response(null,{status:403});
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (request.method !== 'POST') return new Response(null,{status:405,headers});
  try {
    const text = await request.text();
    if (text.length > 8192) throw bad('درخواست بیش از حد بزرگ است.');
    const body = JSON.parse(text);
    const token = request.headers.get('authorization')?.replace(/^Bearer /i,'') ?? '';
    return Response.json(await handle(strings(body.action),body,token),{headers});
  } catch (error) {
    const status = error instanceof RequestError ? error.status : 500;
    const message = error instanceof RequestError ? error.message : 'انجام عملیات ممکن نیست. با مدیر سامانه تماس بگیرید.';
    return Response.json({message},{status,headers});
  }
}
