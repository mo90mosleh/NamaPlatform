import {version} from '../package.json';
import {accountRequest} from './account-lifecycle';
import {PasswordField,passwordValues} from './AccountSecurity';
import {useEffect, useState, type FormEvent} from 'react';
import {Eye, EyeOff} from 'lucide-react';
import {demoAuth, signInDemoAdmin, VIEWER_EMAIL} from './demo-auth';
import {DashboardSlideshow} from './DashboardWidgets';
import {config} from './api';
import nama from './assets/nama-wordmark.png';
import company from './assets/pars-tajhiz-arya.png';
import type {Data} from './types';
import './demo-login.css';

const adminEmail = 'admin@nama-demo.example';
const accountEmail = (login: string) => login === 'admin' ? adminEmail : login === 'demo' ? VIEWER_EMAIL : login;

export function DemoLoginPage({onSignedIn,recoveryToken='',onRecoveryClosed}: {onSignedIn: () => Promise<boolean>; recoveryToken?:string; onRecoveryClosed?:()=>void}) {
  const [identifier,setIdentifier] = useState('');
  const ssoDomain = config.demoSsoDomain?.toLowerCase();
  const useSso = Boolean(config.demoSsoProviderId && ssoDomain && identifier.trim().toLowerCase().split('@')[1] === ssoDomain);
  const [mode,setMode] = useState<'login'|'reset'|'password'>('login');
  const [show,setShow] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  useEffect(()=>{
    const {data: {subscription}} = demoAuth.auth.onAuthStateChange(event=>{
      if (event === 'PASSWORD_RECOVERY' && Boolean(recoveryToken)) setMode('password');
    });
    return ()=>subscription.unsubscribe();
  },[]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const login = String(fields.get('username') ?? '').trim().toLowerCase();
    const password = String(fields.get('password') ?? '');
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'reset') {
        if (!config.accountLifecycle) {
          setMessage('بازیابی ایمیلی در دسترس نیست. با مدیر سامانه تماس بگیرید.');
        } else {
          const result = await accountRequest<{message:string}>('recover',{identifier:login});
          setMessage(result.message);
        }
      } else {
        if (mode === 'login' && useSso && config.demoSsoProviderId) {
          const {data,error} = await demoAuth.auth.signInWithSSO({providerId:config.demoSsoProviderId,options:{redirectTo:new URL('./',location.href).href}});
          if (error || !data?.url) throw Error('ورود سازمانی آغاز نشد.');
          location.assign(data.url);
          return;
        }
        if (mode === 'password') {
          if (!config.accountLifecycle || !recoveryToken) throw Error('پیوند بازیابی نامعتبر یا منقضی است.');
          const result = await accountRequest<{message:string}>('finish-recovery',{recoveryToken,...passwordValues(fields)});
          await demoAuth.auth.signOut({scope:'local'});
          onRecoveryClosed?.();
          setMode('login');
          setMessage(result.message);
          return;
        } else if (config.accountLifecycle) {
          const tokens = await accountRequest<{access_token:string;refresh_token:string}>('login',{identifier:login,password});
          const {error} = await demoAuth.auth.setSession(tokens);
          if(error) throw error;
        } else if (login === 'admin') {
          await signInDemoAdmin(login,password);
        } else {
          const {error} = await demoAuth.auth.signInWithPassword({email:accountEmail(login),password});
          if (error) throw error;
        }
        if (!await onSignedIn()) setMessage('این حساب اجازهٔ ورود به دمو را ندارد.');
      }
    } catch (error) {
      setMessage(mode!=='login'&&error instanceof Error?error.message:'ورود انجام نشد. نام کاربری و رمز عبور را بررسی کنید.');
    } finally {setBusy(false);}
  }
  useEffect(()=>{
    if (recoveryToken) {
      setMode('password');
      setMessage('');
      history.replaceState(null,'',location.pathname+location.search);
    }
  },[recoveryToken]);
  return <main className="demo-login-page" dir="rtl">
    <section className="demo-login-form" aria-label="ورود">
      <div className="demo-login-logos"><img src={nama} alt="نما"/><img src={config.demoCompanyLogo || company} alt="لوگوی سازمان"/></div>
      <form onSubmit={submit}>
        {mode !== 'password' && <label>نام کاربری یا ایمیل<input name="username" value={identifier} onChange={event=>setIdentifier(event.target.value)} autoComplete="username" dir="ltr" required/></label>}
        {mode==='password'&&<><PasswordField name="password" label="رمز عبور جدید"/>
          <PasswordField name="confirm" label="تکرار رمز عبور جدید"/></>}
        {mode === 'login' && !useSso && <label>رمز عبور
          <span className="demo-password-field"><input name="password" dir="ltr" type={show?'text':'password'} required
            autoComplete="current-password"/>
            <button type="button" className="icon-button" aria-label={show?'پنهان کردن رمز':'نمایش رمز'} onClick={()=>setShow(!show)}>{show?<EyeOff size={19}/>:<Eye size={19}/>}</button>
          </span>
        </label>}
        {message && <p role="status">{message}</p>}
        <button className="primary" disabled={busy}>{mode==='reset'?'ارسال پیوند بازیابی':mode==='password'?'ثبت رمز جدید':'ورود'}</button>
      </form>
      {mode==='password'&&<button className="text-button" onClick={()=>{onRecoveryClosed?.();setMode('login');setMessage('');}}>بازگشت به ورود</button>}
      {mode!=='password' && <button className="text-button" type="button" disabled={busy} onClick={()=>{setMode(mode==='reset'?'login':'reset');setMessage('');}}>{mode==='reset'?'بازگشت به ورود':'فراموشی رمز عبور'}</button>}
      <small dir="ltr" className="nama-version">v{version}</small>
    </section>
    <DashboardSlideshow data={{user:{role:'VIEWER'}} as Data} linkToModules={false}/>
  </main>;
}
