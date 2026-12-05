import nodemailer from 'nodemailer';
import ipaddr from 'ipaddr.js';
import {validEmail} from './policy.ts';

export type MailSettings = {
  enabled: boolean; host: string; port: number; encryption: 'starttls'|'tls'|'none';
  allowPlainAuth?: boolean; auth: boolean; username: string; sender: string; senderName: string;
};

function ipFor(settings: MailSettings) {
  const endpoints = JSON.parse(Deno.env.get('NAMA_SMTP_ENDPOINTS') ?? '{}') as Record<string, string>;
  const key = settings.host + ':' + settings.port;
  const ip = Object.hasOwn(endpoints, key) ? endpoints[key] : '';
  if (!ipaddr.isValid(ip)) throw new Error('SMTP_ENDPOINT');
  const range = ipaddr.process(ip).range();
  const internal = Deno.env.get('NAMA_SMTP_DEPLOYMENT') === 'on-premises' &&
    (range === 'private' || range === 'uniqueLocal');
  if (range !== 'unicast' && !internal) throw new Error('SMTP_ENDPOINT');
  return ip;
}

export function validateMail(settings: MailSettings) {
  const plainAuth = settings.auth && settings.encryption === 'none';
  if (plainAuth && (settings.allowPlainAuth !== true || Deno.env.get('NAMA_SMTP_ALLOW_PLAIN_AUTH') !== 'true')) {
    throw new Error('SMTP_CONFIG');
  }
  if (typeof settings.enabled !== 'boolean' || typeof settings.auth !== 'boolean' ||
      typeof settings.host !== 'string' || settings.host.length > 253 ||
      !(ipaddr.isValid(settings.host) || settings.host.split('.').every(label =>
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) ||
      !Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535 || !['starttls','tls','none'].includes(settings.encryption) ||
      !validEmail(settings.sender) || typeof settings.senderName !== 'string' || settings.senderName.length > 100 ||
      /[\r\n]/.test(settings.senderName) || typeof settings.username !== 'string' ||
      settings.username.length > 254 || (settings.auth && !settings.username)) {
    throw new Error('SMTP_CONFIG');
  }
  ipFor(settings);
}

async function cipher() {
  const key = Uint8Array.from(atob(Deno.env.get('NAMA_SMTP_KEY') ?? ''), character => character.charCodeAt(0));
  if (key.length !== 32) throw new Error('SMTP_KEY');
  return await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt','decrypt']);
}
export async function seal(password: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt({name:'AES-GCM',iv}, await cipher(), new TextEncoder().encode(password));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(result)));
}
async function unseal(value: string) {
  const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  return new TextDecoder().decode(await crypto.subtle.decrypt(
    {name:'AES-GCM',iv:bytes.slice(0,12)}, await cipher(), bytes.slice(12)));
}

export async function smtp(settings: MailSettings, ciphertext: string|null, recipient?: string, recovery?: URL) {
  if (!settings.enabled) throw new Error('SMTP_DISABLED');
  validateMail(settings);
  const transport = nodemailer.createTransport({
    host:ipFor(settings), port:settings.port, secure:settings.encryption === 'tls',
    requireTLS:settings.encryption === 'starttls', ignoreTLS:settings.encryption === 'none',
    connectionTimeout:7000, greetingTimeout:7000, socketTimeout:10000,
    tls:{servername:settings.host, minVersion:'TLSv1.2'},
    auth:settings.auth && ciphertext ? {user:settings.username, pass:await unseal(ciphertext)} : undefined,
    disableFileAccess:true, disableUrlAccess:true,
  });
  try {
    if (settings.auth && !ciphertext) throw new Error('SMTP_PASSWORD');
    if (!recipient) { await transport.verify(); return; }
    const link = recovery?.href.replaceAll('&','&amp;').replaceAll('"','&quot;');
    const logo = recovery ? new URL('favicon.svg', recovery).href : '';
    const html = '<main dir="rtl" lang="fa" style="font:16px Tahoma,sans-serif;color:#243447;background:#f4f7f7;padding:24px">' +
      (link ? '<img width="40" height="40" alt="نما" src="' + logo + '"><h1>بازیابی رمز عبور نما</h1><p>برای انتخاب رمز تازه، پیوند یک‌بارمصرف زیر را باز کنید.</p><p><a style="color:#116a65" href="' + link + '">تغییر رمز عبور</a></p><p>اگر این درخواست از شما نبوده است، این پیام را نادیده بگیرید.</p>'
        : '<h1>پیام آزمایشی نما</h1><p>این پیام برای بررسی ارسال ایمیل از سامانهٔ نماست.</p>') + '</main>';
    const result = await transport.sendMail({from:{name:settings.senderName,address:settings.sender},to:{name:'',address:recipient},
      subject: recovery ? 'بازیابی رمز عبور نما' : 'ایمیل آزمایشی نما', html,
      text: recovery ? 'بازیابی رمز عبور نما\n' + recovery.href : 'ایمیل آزمایشی نما'});
    if (!result.accepted.length || result.rejected.length) throw new Error('SMTP_REJECTED');
  } finally { transport.close(); }
}
