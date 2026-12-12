import {createClient} from '@supabase/supabase-js';
import {normalizeIdentifier,validEmail,validUsername,validPassword} from '../nama-accounts/policy.ts';

const url=Deno.env.get('SUPABASE_URL')!;
const anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const app=new URL(Deno.env.get('NAMA_APP_URL')!);
if(app.protocol!=='https:'||app.username||app.password||app.search||app.hash) throw Error('Invalid application URL');
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const client=()=>createClient(url,anon,options);
const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);

type Scope={p_actor?:string;p_session?:string;p_person?:string;p_user?:string;p_value?:string};
async function account(action:string,scope:Scope={}) {
  const {data,error}=await service.rpc('nama_commercial_account_provider',{p_action:action,...scope});
  if(error)throw Error('Account operation rejected');
  return data;
}
async function scope(token:string):Promise<Scope> {
  const {data:{user},error}=await client().auth.getUser(token);
  if(error||!user)throw Error('Session required');
  // The token is verified by Auth above. PostgreSQL also checks the session row.
  const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
  const session:unknown=JSON.parse(atob(part)).session_id;
  if(typeof session!=='string')throw Error('Session required');
  return {p_actor:user.id,p_session:session};
}
async function limit(key:string) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(!await account('limit',{p_value:hash}))throw Error('Rate limited');
}
const str=(value:unknown)=>typeof value==='string'?value:'';
function password(body:Record<string,unknown>) {
  if(!validPassword(body.password)||body.password!==body.confirm)throw Error('Invalid password');
  return body.password;
}
async function run(body:Record<string,unknown>,token:string) {
  if(body.action==='login') {
    const identifier=normalizeIdentifier(body.identifier);
    if(!validEmail(identifier)&&!validUsername(identifier))throw Error('Invalid credentials');
    await limit('login:'+identifier);
    const email=validEmail(identifier)?identifier:(await account('lookup',{p_value:identifier}))?.email;
    if(!email)throw Error('Invalid credentials');
    const auth=client();
    const {data,error}=await auth.auth.signInWithPassword({email,password:str(body.password)});
    if(error||!data.session||!data.user)throw Error('Invalid credentials');
    try {
      await account('self',await scope(data.session.access_token));
    } catch (error) {
      await auth.auth.signOut({scope:'local'});
      throw error;
    }
    return {access_token:data.session.access_token,refresh_token:data.session.refresh_token};
  }
  if(body.action==='finish-recovery') {
    const next=password(body);
    const recoveryToken=str(body.recoveryToken);
    if(!recoveryToken||recoveryToken.length>256||!await account('recovery-ready'))throw Error('Recovery unavailable');
    await limit('recovery:'+recoveryToken);
    const auth=client();
    const proof=await auth.auth.verifyOtp({type:'recovery',token_hash:recoveryToken});
    if(proof.error||!proof.data.session||proof.data.user?.app_metadata.provider!=='email')throw Error('Invalid recovery proof');
    try {
      const session=proof.data.session.access_token;
      const actor=await scope(session);
      const self=await account('self',actor);
      await account('revoke',actor);
      const changed=await service.auth.admin.updateUserById(self.user,{password:next});
      if(changed.error)throw Error('Password update failed');
      await service.auth.admin.signOut(session,'global');
    } finally {await auth.auth.signOut({scope:'local'});}
    return {};
  }
  const actor=await scope(token);
  await limit('account:'+actor.p_actor);
  if(body.action==='change-password') {
    const next=password(body);
    const self=await account('self',actor);
    const auth=client();
    const proof=await auth.auth.signInWithPassword({email:self.email,password:str(body.current)});
    if(proof.error||proof.data.user?.id!==actor.p_actor||proof.data.user.app_metadata.provider!=='email')throw Error('Invalid credentials');
    try {
      await account('revoke',actor);
      const changed=await service.auth.admin.updateUserById(self.user,{password:next});
      if(changed.error)throw Error('Password update failed');
      // Revoke the original session too. The UI also clears its local session.
      await service.auth.admin.signOut(token,'global');
    } finally { await auth.auth.signOut({scope:'local'}); }
    return {};
  }
  const person=str(body.personId);
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(person))throw Error('Invalid person');
  const target={...actor,p_person:person};
  if(body.action==='create') {
    const email=normalizeIdentifier(body.email), username=normalizeIdentifier(body.username), next=password(body);
    if(!validEmail(email)||!validUsername(username))throw Error('Invalid account');
    await account('prepare',{...target,p_value:username});
    const {data,error}=await service.auth.admin.createUser({email,password:next,email_confirm:true});
    if(error||!data.user)throw Error('Account creation failed');
    try { await account('link',{...target,p_value:username,p_user:data.user.id}); }
    catch (error) { await service.auth.admin.deleteUser(data.user.id); throw error; }
    return {};
  }
  if(body.action==='reset-password') {
    const next=password(body);
    const {user}=await account('reset-target',target);
    const current=await service.auth.admin.getUserById(user);
    if(current.error||current.data.user?.app_metadata.provider!=='email')throw Error('Unsupported provider');
    await account('reset-revoke',target);
    const changed=await service.auth.admin.updateUserById(user,{password:next});
    if(changed.error)throw Error('Password update failed');
    await account('reset-revoke',target);
    return {};
  }
  throw Error('Unsupported account action');
}

export async function accountHandler(request:Request) {
  const origin=request.headers.get('origin');
  const headers={'Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Origin':app.origin,
    'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info'};
  if(origin&&origin!==app.origin)return new Response(null,{status:403});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return new Response(null,{status:405,headers});
  try {
    const input=await request.text();
    if(input.length>8192)return new Response(null,{status:413,headers});
    const token=request.headers.get('authorization')?.replace(/^Bearer /i,'')??'';
    return Response.json(await run(JSON.parse(input),token),{headers});
  } catch {
    return Response.json({message:'عملیات حساب انجام نشد. اطلاعات و دسترسی را بررسی کنید.'},{status:403,headers});
  }
}

if(import.meta.main)Deno.serve(accountHandler);
