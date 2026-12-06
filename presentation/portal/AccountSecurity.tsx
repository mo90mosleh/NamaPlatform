import {KeyRound} from 'lucide-react';
import {Eye, EyeOff} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {config} from './api';
import {demoAuth} from './demo-auth';
import {accountRequest,passwordError,validPassword} from './account-lifecycle';
import {Modal} from './Modal';
import {errorMessage} from './ui';

export function PasswordField({name,label,current=false}: {name:string;label:string;current?:boolean}) {
  const [visible,setVisible] = useState(false);
  return <label>{label}<span className="demo-password-field">
    <input required name={name} type={visible?'text':'password'} dir="ltr"
      maxLength={current?1024:72} autoComplete={current?'current-password':'new-password'}/>
    <button className="icon-button" type="button" aria-label={(visible?'پنهان کردن ':'نمایش ')+label}
      onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button>
  </span></label>;
}

export function passwordValues(form: FormData) {
  const password = form.get('password');
  const confirm = form.get('confirm');
  if (!validPassword(password)) throw new Error(passwordError);
  if (password !== confirm) throw new Error('تکرار رمز عبور با رمز جدید یکسان نیست.');
  return {password,confirm};
}

export function PasswordDialog({personId,onClose}: {personId?:string;onClose:()=>void}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [saved,setSaved] = useState(false);
  const title = personId?'تنظیم رمز حساب':'تغییر رمز عبور';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const session = await accountRequest<{access_token:string;refresh_token:string}>(personId?'reset-password':'change-password',{
        ...passwordValues(values),...(personId?{personId}:{current:values.get('current')}),
      });
      form.reset();
      if (!personId) {
        const {error} = await demoAuth.auth.setSession(session);
        if (error) throw Error('رمز تغییر کرد. با رمز تازه دوباره وارد شوید.');
      }
      setSaved(true);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <Modal label={title} className="panel account-dialog" onClose={()=>{if(!busy)onClose();}}>
    <h2>{title}</h2>
    {saved?<><p role="status">رمز عبور تغییر کرد.</p><button className="secondary" onClick={onClose}>بستن</button></>:
      <form className="account-form" onSubmit={submit}>
        {!personId&&<PasswordField name="current" label="رمز عبور فعلی" current/>}
        <PasswordField name="password" label="رمز عبور جدید"/>
        <PasswordField name="confirm" label="تکرار رمز عبور جدید"/>
        {error&&<p role="alert">{error}</p>}
        <div className="form-actions"><button className="primary" disabled={busy}>ذخیره</button>
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>انصراف</button></div>
      </form>}
  </Modal>;
}

export function AccountPasswordAction() {
  const [local,setLocal] = useState(false);
  const [open,setOpen] = useState(false);
  useEffect(()=>{
    if (!config.accountLifecycle) return;
    let active = true;
    void accountRequest<{local:boolean}>('provider').then(result=>{if(active)setLocal(result.local);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  return local?<><button type="button" className="text-button" onClick={()=>setOpen(true)}><KeyRound size={17}/>تغییر رمز عبور</button>
    {open&&<PasswordDialog onClose={()=>setOpen(false)}/>}</>:null;
}
