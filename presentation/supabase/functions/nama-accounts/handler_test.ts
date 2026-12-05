import nodemailer from 'nodemailer';
import {mock} from 'node:test';
import assert from 'node:assert/strict';

Deno.test('account endpoint denies unauthorized, inactive and externally managed account operations', async () => {
  const priorFetch = globalThis.fetch;
  const calls: string[] = [];
  const userId = crypto.randomUUID();
  const prior = new Map<string,string|undefined>();
  for (const [name,value] of Object.entries({
    SUPABASE_URL:'https://auth.example.org',NAMA_APP_URL:'https://pages.example.org/NamaPlatform/',
    SUPABASE_ANON_KEY:crypto.randomUUID(),SUPABASE_SERVICE_ROLE_KEY:crypto.randomUUID(),
  })) {
    prior.set(name,Deno.env.get(name));
    Deno.env.set(name,value);
  }
  let access = {active:true,admin:false};
  let provider = 'sso';
  let delivery: Promise<void> | undefined;
  let accepted = false;
  const transport = mock.method(nodemailer,'createTransport',()=>({
    sendMail:() => ({accepted:['person@example.org'],rejected:[]}), close:()=>{},
  }));
  Object.defineProperty(globalThis,'EdgeRuntime',{configurable:true,value:{waitUntil:(work:Promise<void>)=>{delivery=work;}}});
  let relayEnabled = false;
  let otpUsed = false;
  const user = () => ({id:userId,email:'person@example.org',app_metadata:{provider},identities:[],user_metadata:{}});
  globalThis.fetch = async (input,init) => {
    const endpoint = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? 'GET';
    calls.push(method+' '+endpoint.pathname);
    if(endpoint.pathname==='/auth/v1/user' || (endpoint.pathname.startsWith('/auth/v1/admin/users/') && method==='GET')) {
      return Response.json(user());
    }
    if(endpoint.pathname==='/rest/v1/rpc/nama_demo_session_access') return Response.json(access);
    if(endpoint.pathname==='/rest/v1/rpc/nama_demo_consume_limit') return Response.json(true);
    if(endpoint.pathname==='/auth/v1/admin/generate_link') return Response.json({...user(),hashed_token:userId});
    if(endpoint.pathname==='/rest/v1/nama_demo_mail_settings' && method==='PATCH') {
      accepted = JSON.parse(String(init?.body)).last_delivery === 'accepted';
      return Response.json(null);
    }
    if(endpoint.pathname==='/rest/v1/nama_demo_mail_settings') return Response.json(relayEnabled ? {
      settings:{enabled:true,host:'relay',port:2500,encryption:'none',auth:false,username:'',sender:'nama@example.org',senderName:'نما'}
    } : null);
    if(endpoint.pathname==='/rest/v1/nama_demo_accounts') return Response.json({user_id:userId,
      person_id:userId,email:'person@example.org',username:'person-local',active:access.active,sso_provider:null});
    if(endpoint.pathname.startsWith('/auth/v1/admin/users/') && method==='PUT') return Response.json(user());
    if(endpoint.pathname==='/rest/v1/rpc/nama_demo_revoke_sessions') return Response.json(null);
    if(endpoint.pathname==='/auth/v1/verify') {
      const payload = input instanceof Request ? await input.json() : JSON.parse(String(init?.body));
      if(payload.token_hash!==userId || otpUsed) return Response.json({message:'Invalid token'},{status:403});
      otpUsed=true;
      return Response.json({user:user()});
    }
    throw new Error('Unexpected mocked call: '+endpoint.pathname);
  };
  try {
    const {accountHandler} = await import('./handler.ts');
    const invoke = (action:string, fields:Record<string,unknown> = {}) => accountHandler(new Request(
      'https://auth.example.org/functions/v1/nama-accounts',
      {method:'POST',headers:{Origin:'https://pages.example.org',Authorization:'Bearer '+userId},
        body:JSON.stringify({action,...fields})}));
    const disposable = 'N'+crypto.randomUUID()+'7';
    const credentials = {password:disposable,confirm:disposable};
    assert.equal((await invoke('mail-read')).status,403);
    assert.equal((await invoke('create',{personId:userId})).status,403);
    assert.equal((await invoke('provider')).status,200);
    assert.deepEqual(await (await invoke('provider')).json(),{local:false});
    assert.equal((await invoke('change-password',credentials)).status,403);
    access = {active:false,admin:false};
    assert.equal((await invoke('provider')).status,403);
    assert.equal((await invoke('recover',{identifier:'person-local'})).status,503);
    access = {active:true,admin:false};
    provider = 'email';
    relayEnabled=true;
    Deno.env.set('NAMA_SMTP_ENDPOINTS','{"relay:2500":"8.8.8.8"}');
    assert.equal((await invoke('recover',{identifier:'person-local'})).status,200);
    await delivery;
    assert.equal(transport.mock.callCount(),1);
    assert(accepted);
    Deno.env.delete('NAMA_SMTP_ENDPOINTS');
    assert.equal((await invoke('recover',{identifier:'person-local'})).status,503);
    relayEnabled=false;
    access = {active:true,admin:true};
    assert.equal((await invoke('mail-save',{settings:{enabled:false,host:''}})).status,200);
    provider = 'email';
    assert.equal((await invoke('reset-password', {personId:crypto.randomUUID(),...credentials})).status,403);
    // The test caller and mocked account share an ID, which protects the shared admin from this route.
    assert.equal(calls.some(call=>call.startsWith('PUT /auth/v1/admin/users')),false);
    assert.equal((await invoke('finish-recovery',{recoveryToken:crypto.randomUUID(),...credentials})).status,400);
    assert.equal((await invoke('finish-recovery',{recoveryToken:userId,...credentials})).status,200);
    assert.equal((await invoke('finish-recovery',{recoveryToken:userId,...credentials})).status,400);
    assert(calls.includes('POST /rest/v1/rpc/nama_demo_revoke_sessions'));
  } finally {
    transport.mock.restore();
    Reflect.deleteProperty(globalThis,'EdgeRuntime');
    globalThis.fetch=priorFetch;
    for (const [name,value] of prior) {
      if(value===undefined)Deno.env.delete(name);
      else Deno.env.set(name,value);
    }
  }
});
