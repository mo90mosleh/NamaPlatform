import {accountAction,commercialLoginOptions} from './commercial-api';
import {config} from './api';
import {PasswordField} from './AccountSecurity';
import{useEffect,useState,type FormEvent}from'react';import{authClient,authCallback}from'./auth';import{Heading,go,errorMessage}from'./ui';
export function Login({refresh}:{refresh:()=>Promise<void>}){const[mode,setMode]=useState<'login'|'signup'|'reset'|'password'|'confirm'>('login'),[pending,setPending]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [recoveryToken,setRecoveryToken]=useState('');
 const [options,setOptions]=useState({provider:false,recovery:false});
 useEffect(()=>{
   if(!config.commercial)return;
   let current=true;
   void commercialLoginOptions().then(value=>{
     if(!current)return;
     setOptions(value);
     const token=new URLSearchParams(location.hash.slice(1)).get('nama-recovery');
     if(!token)return;
     history.replaceState(history.state,'',location.pathname+location.search+'#/login');
     if(value.recovery&&token.length<=256){setRecoveryToken(token);setMode('password');}
   });
   return ()=>{current=false;};
 },[]);

 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!authClient||pending)return;setError('');setMessage('');setPending(true);const f=new FormData(e.currentTarget),email=String(f.get('email')||'').trim(),password=String(f.get('password')||'');try{
 if(mode==='login'){const result=config.commercial&&options.provider
   ? await authClient.auth.setSession(await accountAction({action:'login',identifier:email,password}))
   : await authClient.auth.signInWithPassword({email,password});const {error}=result;if(error)throw Error('ورود انجام نشد. ایمیل، رمز و تأییدشدن ایمیل را بررسی کنید.');await refresh();go(config.commercial?'/dashboard':'/admin');}
 else if(mode==='signup'){const{error}=await authClient.auth.signUp({email,password,options:{emailRedirectTo:authCallback()}});if(error)throw Error('ثبت حساب انجام نشد. اتصال و محدودیت ارسال ایمیل را بررسی کنید.');setMessage('در صورت مجازبودن ایمیل، پیام تأیید ارسال می‌شود. لینک تأیید را باز کنید؛ سپس به همین صفحه برگردید و وارد شوید. دسترسی مدیر فقط برای ایمیل تأییدشدهٔ مالک فعال می‌شود.');}
 else if(mode==='reset'){const{error}=await authClient.auth.resetPasswordForEmail(email,{redirectTo:authCallback()});if(error)throw Error('ارسال ایمیل بازیابی انجام نشد. دوباره تلاش کنید.');setMessage('اگر حسابی با این ایمیل وجود داشته باشد، پیام بازیابی ارسال می‌شود. لینک تازهٔ ایمیل را در بخش «تأیید لینک ایمیل» وارد کنید؛ سپس رمز جدید را ثبت کنید.');}
 else if(mode==='confirm'){const link=new URL(String(f.get('confirmation_url')||''));const type=link.searchParams.get('type');const token=link.searchParams.get('token_hash')||link.searchParams.get('token');if(link.origin!==new URL(window.__PORTAL_CONFIG__.url!).origin||link.pathname!=='/auth/v1/verify'||!token||
   !(config.commercial?options.recovery&&type==='recovery':['signup','email','recovery'].includes(type??'')))throw Error('لینک تأیید معتبر Supabase را از ایمیل کپی کنید.');
 if(config.commercial){setRecoveryToken(token);setMode('password');return;}
 const{error}=await authClient.auth.verifyOtp({token_hash:token,type:type as 'signup'|'email'|'recovery'});if(error)throw Error('لینک تأیید معتبر نیست یا منقضی شده است. دوباره درخواست دهید.');if(type==='recovery'){setMode('password');setMessage('هویت تأیید شد. رمز جدید را ثبت کنید.');}else{await refresh();go(config.commercial?'/dashboard':'/admin');}}
 else if(config.commercial){
   if(!options.recovery||!recoveryToken)throw Error('ابتدا لینک بازیابی معتبر را باز کنید.');
   await accountAction({action:'finish-recovery',recoveryToken,password,confirm:String(f.get('confirm')||'')});
   setRecoveryToken('');setMode('login');setMessage('رمز جدید ثبت شد. دوباره وارد شوید.');
 }
 else{const{data,error}=await authClient.auth.updateUser({password});if(error||!data.user)throw Error('تغییر رمز انجام نشد. ابتدا لینک بازیابی معتبر را باز کنید.');setMessage('رمز جدید ثبت شد.');await refresh();go(config.commercial?'/dashboard':'/admin');}
 }catch(e){setError(errorMessage(e));}finally{setPending(false);}}
 return <><Heading title={mode==='signup'?'ساخت حساب مدیر':mode==='reset'?'بازیابی رمز':mode==='password'?'ثبت رمز جدید':mode==='confirm'?'تأیید لینک ایمیل':config.commercial?'ورود به حساب':'ورود مدیریتی'} description={config.commercial?'با حساب تأییدشدهٔ سازمان وارد شوید.':'با حساب تأییدشده وارد شوید تا تغییرات در پایگاه داده ذخیره شوند.'}/><section className="panel settings-panel"><form onSubmit={submit}>{mode==='confirm'&&<label>لینک تأیید یا بازیابی<input name="confirmation_url" aria-label="لینک تأیید یا بازیابی" type="url" dir="ltr" required maxLength={4096} autoComplete="off"/><small>اگر لینک ایمیل شما را به سامانه برنگرداند، خود لینک را در اینجا وارد کنید.</small></label>}{mode!=='password'&&mode!=='confirm'&&<label>{config.commercial&&options.provider&&mode==='login'?'ایمیل یا نام کاربری':'ایمیل'}<input name="email" type={config.commercial&&options.provider&&mode==='login'?'text':'email'} dir="ltr" required maxLength={254} autoComplete="username" defaultValue={mode==='signup'?'admin@example.com':''}/></label>}{mode!=='reset'&&mode!=='confirm'&&(config.commercial?
 <><PasswordField name="password" label={mode==='password'?'رمز جدید':'رمز عبور'} current={mode==='login'}/>
 {mode==='password'&&<PasswordField name="confirm" label="تکرار رمز جدید"/>}</>:
 <label>رمز عبور<input name="password" aria-label="رمز عبور" type="password" dir="ltr" minLength={mode==='login'?1:12} maxLength={128} required autoComplete={mode==='login'?'current-password':'new-password'}/>{mode!=='login'&&<small>حداقل ۱۲ نویسه؛ از رمز مخصوص این سامانه استفاده کنید.</small>}</label>)}{error&&<p className="alert error" role="alert">{error}</p>}{message&&<p className="alert" role="status">{message}</p>}<button className="primary" disabled={pending||!authClient}>{pending?'در حال انجام…':mode==='login'?'ورود':mode==='signup'?'ثبت حساب و ارسال تأیید':mode==='reset'?'ارسال لینک بازیابی':mode==='confirm'?'تأیید لینک':'ثبت رمز جدید'}</button></form><div className="login-options">{([['login','ورود'],['signup','ساخت حساب مدیر'],['reset','فراموشی رمز'],['password','ثبت رمز جدید'],['confirm','تأیید لینک ایمیل']]as const).filter(([id])=>id!==mode&&(!config.commercial||(id!=='signup'&&id!=='password'&&options.recovery))).map(([id,label])=><button className="text-button" key={id} onClick={()=>{setMode(id);setError('');setMessage('');}}>{label}</button>)}</div></section></>;
}
