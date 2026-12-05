import nodemailer from 'nodemailer';
import {mock} from 'node:test';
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
  assert.throws(()=>validateMail({...settings,port:80}),/SMTP_ENDPOINT/);
  validateMail({...settings,encryption:'starttls'});
  validateMail({...settings,encryption:'none',auth:false});
  const plain = {...settings,encryption:'none' as const,allowPlainAuth:true};
  assert.throws(()=>validateMail(plain),/SMTP_CONFIG/);
  Deno.env.set('NAMA_SMTP_ALLOW_PLAIN_AUTH','true');
  try {
    validateMail(plain);
    assert.throws(()=>validateMail({...plain,allowPlainAuth:false}),/SMTP_CONFIG/);
  } finally { Deno.env.delete('NAMA_SMTP_ALLOW_PLAIN_AUTH'); }
  await assert.rejects(smtp({...settings,enabled:false},null),/SMTP_DISABLED/);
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

Deno.test('internal relays require a deployment pin and on-premises mode', () => {
  const internal = {...settings,host:'10.0.4.2',port:65535};
  Deno.env.set('NAMA_SMTP_ENDPOINTS',JSON.stringify({'10.0.4.2:65535':'10.0.4.2'}));
  assert.throws(()=>validateMail(internal),/SMTP_ENDPOINT/);
  Deno.env.set('NAMA_SMTP_DEPLOYMENT','on-premises');
  try {
    validateMail(internal);
    for (const port of [0,65536,1.5]) assert.throws(()=>validateMail({...internal,port}),/SMTP_CONFIG/);
    for (const ip of ['127.0.0.1','169.254.169.254','::1']) {
      Deno.env.set('NAMA_SMTP_ENDPOINTS',JSON.stringify({'10.0.4.2:65535':ip}));
      assert.throws(()=>validateMail(internal),/SMTP_ENDPOINT/);
    }
  } finally { Deno.env.delete('NAMA_SMTP_DEPLOYMENT'); }
});

Deno.test('transport pins the socket and enforces the selected TLS mode on a custom port', async () => {
  const password = crypto.randomUUID();
  Deno.env.set('NAMA_SMTP_ENDPOINTS','{"relay:2465":"10.12.0.4"}');
  Deno.env.set('NAMA_SMTP_DEPLOYMENT','on-premises');
  Deno.env.set('NAMA_SMTP_ALLOW_PLAIN_AUTH','true');
  Deno.env.set('NAMA_SMTP_KEY',btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))));
  let connections = 0;
  let mode: MailSettings['encryption'] = 'tls';
  const transport = mock.method(nodemailer,'createTransport',(options: {
    host:string; port:number; secure:boolean; requireTLS:boolean; ignoreTLS:boolean;
    auth:{pass:string}; tls:{servername:string};
  }) => {
    assert.equal(options.host,'10.12.0.4');
    assert.equal(options.port,2465);
    assert.equal(options.tls.servername,'relay');
    assert.equal(options.secure,mode==='tls');
    assert.equal(options.requireTLS,mode==='starttls');
    assert.equal(options.ignoreTLS,mode==='none');
    assert.equal(options.auth.pass,password);
    return {verify:()=>{connections++;},close:()=>{}};
  });
  try {
    const ciphertext = await seal(password);
    for (mode of ['tls','starttls','none'] as const) {
      await smtp({...settings,host:'relay',port:2465,encryption:mode,allowPlainAuth:true},ciphertext);
    }
    assert.equal(connections,3);
  } finally {
    transport.mock.restore();
    for (const key of ['NAMA_SMTP_ENDPOINTS','NAMA_SMTP_DEPLOYMENT','NAMA_SMTP_ALLOW_PLAIN_AUTH','NAMA_SMTP_KEY']) Deno.env.delete(key);
  }
});
