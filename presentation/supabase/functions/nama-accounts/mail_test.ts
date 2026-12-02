import assert from 'node:assert/strict';
import {seal, smtp, validateMail, type MailSettings} from './mail.ts';

const settings: MailSettings = {enabled:true,host:'smtp.example.org',port:465,encryption:'tls',
  auth:true,username:'mailer',sender:'sender@example.org',senderName:'نما'};

Deno.test('SMTP only accepts configured literal public destinations and secure authentication', async () => {
  Deno.env.set('NAMA_SMTP_ENDPOINTS',JSON.stringify({'smtp.example.org:465':'127.0.0.1'}));
  assert.throws(()=>validateMail(settings),/SMTP_ENDPOINT/);
  Deno.env.set('NAMA_SMTP_ENDPOINTS',JSON.stringify({'smtp.example.org:465':'8.8.8.8'}));
  validateMail(settings);
  assert.throws(()=>validateMail({...settings,host:'unlisted.example.org'}),/SMTP_ENDPOINT/);
  assert.throws(()=>validateMail({...settings,encryption:'none'}),/SMTP_CONFIG/);
  assert.throws(()=>validateMail({...settings,port:80}),/SMTP_CONFIG/);
  await assert.rejects(smtp(settings,null),/SMTP_PASSWORD/);
});

Deno.test('SMTP password encryption uses a fresh nonce and requires an external key', async () => {
  Deno.env.delete('NAMA_SMTP_KEY');
  const disposable = crypto.randomUUID();
  await assert.rejects(seal(disposable),/SMTP_KEY/);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  Deno.env.set('NAMA_SMTP_KEY',btoa(String.fromCharCode(...bytes)));
  const encrypted = await seal(disposable);
  assert.notEqual(encrypted,await seal(disposable));
  assert(!encrypted.includes(disposable));
  Deno.env.delete('NAMA_SMTP_KEY');
});
