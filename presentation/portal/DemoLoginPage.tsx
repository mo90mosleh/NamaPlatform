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

export function DemoLoginPage({onSignedIn}: {onSignedIn: () => Promise<boolean>}) {
  const [identifier,setIdentifier] = useState('');
  const ssoDomain = config.demoSsoDomain?.toLowerCase();
  const useSso = Boolean(config.demoSsoProviderId && ssoDomain && identifier.trim().toLowerCase().split('@')[1] === ssoDomain);
  const [mode,setMode] = useState<'login'|'reset'|'password'>('login');
  const [show,setShow] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  useEffect(()=>{
    const {data: {subscription}} = demoAuth.auth.onAuthStateChange(event=>{
      if (event === 'PASSWORD_RECOVERY') setMode('password');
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
        const redirectTo = new URL('./?recovery=1',location.href).href;
        await demoAuth.auth.resetPasswordForEmail(accountEmail(login),{redirectTo});
        setMessage('اگر برای این حساب ایمیلی ثبت شده باشد، پیوند بازیابی ارسال می‌شود.');
      } else {
        if (mode === 'login' && useSso && config.demoSsoProviderId) {
          const {data,error} = await demoAuth.auth.signInWithSSO({providerId:config.demoSsoProviderId,options:{redirectTo:new URL('./',location.href).href}});
          if (error || !data?.url) throw Error('ورود سازمانی آغاز نشد.');
          location.assign(data.url);
          return;
        }
        if (mode === 'password') {
          const {error} = await demoAuth.auth.updateUser({password});
          if (error) throw error;
          const url = new URL(location.href);
          url.searchParams.delete('recovery');
          history.replaceState(null,'',url);
        } else if (login === 'admin') {
          await signInDemoAdmin(login,password);
        } else {
          const {error} = await demoAuth.auth.signInWithPassword({email:accountEmail(login),password});
          if (error) throw error;
        }
        if (!await onSignedIn()) setMessage('این حساب اجازهٔ ورود به دمو را ندارد.');
      }
    } catch {
      setMessage(mode==='password'?'ثبت رمز انجام نشد. پیوند بازیابی و رمز را بررسی کنید.':'ورود انجام نشد. نام کاربری و رمز عبور را بررسی کنید.');
    } finally {setBusy(false);}
  }
  useEffect(()=>{
    if (new URL(location.href).searchParams.has('recovery')) setMode('password');
  },[]);
  return <main className="demo-login-page" dir="rtl">
    <section className="demo-login-form" aria-label="ورود">
      <div className="demo-login-logos"><img src={nama} alt="نما"/><img src={config.demoCompanyLogo || company} alt="لوگوی سازمان"/></div>
      <form onSubmit={submit}>
        {mode !== 'password' && <label>نام کاربری یا ایمیل<input name="username" value={identifier} onChange={event=>setIdentifier(event.target.value)} autoComplete="username" dir="ltr" required/></label>}
        {mode !== 'reset' && (mode==='password'||!useSso) && <label>{mode === 'password' ? 'رمز عبور جدید' : 'رمز عبور'}
          <span className="demo-password-field"><input name="password" dir="ltr" type={show?'text':'password'} required
            minLength={mode==='password'?6:undefined} autoComplete={mode==='password'?'new-password':'current-password'}/>
            <button type="button" className="icon-button" aria-label={show?'پنهان کردن رمز':'نمایش رمز'} onClick={()=>setShow(!show)}>{show?<EyeOff size={19}/>:<Eye size={19}/>}</button>
          </span>
        </label>}
        {message && <p role="status">{message}</p>}
        <button className="primary" disabled={busy}>{mode==='reset'?'ارسال پیوند بازیابی':mode==='password'?'ثبت رمز جدید':'ورود'}</button>
      </form>
      {mode!=='password' && <button className="text-button" type="button" disabled={busy} onClick={()=>{setMode(mode==='reset'?'login':'reset');setMessage('');}}>{mode==='reset'?'بازگشت به ورود':'فراموشی رمز عبور'}</button>}
    </section>
    <DashboardSlideshow data={{user:{role:'VIEWER'}} as Data} linkToModules={false}/>
  </main>;
}
