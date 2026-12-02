import {createClient} from '@supabase/supabase-js';

export const VIEWER_EMAIL='viewer@nama-demo.example';
const loginEmail='admin@nama-demo.example';
export const demoAuth=createClient('https://fntidoyddwhwncplocno.supabase.co','sb_publishable_MBreIn70GkKhVux0ntnkhA_nxRv6eLI',{
 auth:{storageKey:'nama-demo-admin-session-v2',flowType:'pkce',detectSessionInUrl:true,autoRefreshToken:true},
});
let expiresAt=0;
let trustedToken='';
const isDemoAdmin=(user:{email?:string;app_metadata:Record<string,unknown>}|null)=>
 user?.email===loginEmail&&user.app_metadata.nama_demo_admin===true;

export function demoAdminActive(){return expiresAt>Date.now();}

export async function refreshDemoAdmin(){
 try{
  const {data:{session}}=await demoAuth.auth.getSession();
  if(session&&session.access_token===trustedToken&&demoAdminActive())return;
  if(session){
   const {data:{user}}=await demoAuth.auth.getUser(session.access_token);
   if(isDemoAdmin(user)){
    trustedToken=session.access_token;
    expiresAt=(session.expires_at??0)*1000;
    return;
   }
  }
 }catch{/* The public demo remains available when sign-in is unavailable. */}
 expiresAt=0;
 trustedToken='';
}

// Authenticate each demo management write against the current server identity.
export async function requireDemoAdmin() {
 const {data:{user}, error}=await demoAuth.auth.getUser();
 if(error || !isDemoAdmin(user)) throw Error('برای ثبت تغییر، نشست معتبر مدیر دمو لازم است.');
}

export async function signInDemoAdmin(username:string,password:string){
 if(username.trim().toLowerCase()!=='admin')throw Error('نام کاربری یا رمز عبور درست نیست.');
 const {data,error}=await demoAuth.auth.signInWithPassword({email:loginEmail,password});
 if(error||!data.session||!isDemoAdmin(data.user))throw Error('ورود انجام نشد. نام کاربری و رمز عبور را بررسی کنید.');
 trustedToken=data.session.access_token;
 expiresAt=(data.session.expires_at??0)*1000;
}

export async function signOutDemoAdmin(){
 expiresAt=0;
 trustedToken='';
 const {error}=await demoAuth.auth.signOut({scope:'local'});
 if(error)throw Error('پایان نشست انجام نشد. دوباره تلاش کنید.');
}
