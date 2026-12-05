import {useEffect,useState,type FormEvent} from 'react';
import {accountRequest} from './account-lifecycle';
import {errorMessage} from './ui';
import {Modal} from './Modal';

const defaults = {enabled:false,host:'',port:465,encryption:'tls',auth:true,allowPlainAuth:false,username:'',sender:'',senderName:'نما'};
type MailState = {settings?:typeof defaults;passwordConfigured:boolean;lastDelivery?:string};
export function MailSettings({onClose}: {onClose:()=>void}) {
  const [state,setState] = useState<MailState>();
  const [busy,setBusy] = useState(true);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [recipient,setRecipient] = useState('');
  const [enabled,setEnabled] = useState(false);
  const [auth,setAuth] = useState(true);
  const [mode,setMode] = useState('tls');
  async function load() {
    const saved = await accountRequest<MailState>('mail-read');
    setState(saved);
    const values = saved.settings ?? defaults;
    setEnabled(values.enabled); setAuth(values.auth); setMode(values.encryption);
  }
  useEffect(()=>{void load().catch(error=>setError(errorMessage(error))).finally(()=>setBusy(false));},[]);
  async function run(action:string,values:Record<string,unknown>,message:string) {
    if (busy) return;
    setBusy(true);setError('');setNotice('');
    try {
      await accountRequest(action,values);
      if(action==='mail-save')await load();
      setNotice(message);
    } catch (error) {setError(errorMessage(error));}
    finally {setBusy(false);}
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const settings = {enabled:data.has('enabled'),host:String(data.get('host')).trim().toLowerCase(),port:Number(data.get('port')),
      encryption:data.get('encryption'),auth:data.has('auth'),allowPlainAuth:data.has('allowPlainAuth'),username:String(data.get('username') ?? '').trim(),
      sender:String(data.get('sender')).trim(),senderName:String(data.get('senderName')).trim()};
    const password = form.elements.namedItem('smtpPassword') as HTMLInputElement;
    const smtpPassword = auth && enabled ? password.value : '';
    password.value = '';
    await run('mail-save',{settings,smtpPassword},'تنظیمات ذخیره شد.');
  }
  const settings = state?.settings ?? defaults;
  return <Modal label="تنظیمات ایمیل و SMTP" className="panel account-dialog account-dialog-wide"
    onClose={()=>{if(!busy)onClose();}}>
    <h2>تنظیمات ایمیل و SMTP</h2>
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {state&&<>
      <p>{!state.settings?'SMTP پیکربندی نشده است.':settings.enabled?'SMTP فعال است.':'SMTP غیرفعال است.'}</p>
      <form noValidate={!enabled} className="account-form account-form-grid" onSubmit={save}>
        <label><span><input type="checkbox" name="enabled" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> فعال‌سازی SMTP</span></label>
        <label><span><input type="checkbox" name="auth" checked={auth} onChange={e=>setAuth(e.target.checked)}/> احراز هویت SMTP</span></label>
        <label>سرور<input name="host" dir="ltr" defaultValue={settings.host} required/></label>
        <label>پورت<input name="port" type="number" defaultValue={settings.port} min={1} max={65535} required/></label>
        <label>رمزنگاری<select name="encryption" value={mode} onChange={e=>setMode(e.target.value)}><option value="tls">SSL/TLS (پیشنهادی)</option>
          <option value="starttls">STARTTLS</option><option value="none">بدون رمزنگاری</option></select></label>
        {mode==='none'&&<p role="alert">محتوای ایمیل و اطلاعات ورود ممکن است بدون رمزنگاری منتقل شوند.</p>}
        {mode==='none'&&auth&&<label><span><input type="checkbox" name="allowPlainAuth" required={enabled}
          defaultChecked={settings.allowPlainAuth}/> ارسال اطلاعات ورود بدون رمزنگاری را می‌پذیرم.</span></label>}
        <label>نام کاربری SMTP<input name="username" disabled={!auth} required={enabled&&auth} dir="ltr" defaultValue={settings.username}/></label>
        <label>رمز SMTP<input name="smtpPassword" disabled={!auth} dir="ltr" type="password" autoComplete="new-password"
          placeholder={state.passwordConfigured?'••••••••':''}/></label>
        <label>ایمیل فرستنده<input name="sender" dir="ltr" type="email" defaultValue={settings.sender} required/></label>
        <label>نام نمایشی فرستنده<input name="senderName" maxLength={100} defaultValue={settings.senderName}/></label>
        <div className="form-actions"><button className="primary" disabled={busy}>ذخیره تنظیمات</button></div>
      </form>
      <form className="account-form" onSubmit={event=>{event.preventDefault();void run('mail-test',{recipient},'سرور ایمیل پیام آزمایشی را پذیرفت.');}}>
        <label>گیرندهٔ آزمایشی<input type="email" dir="ltr" value={recipient} onChange={event=>setRecipient(event.target.value)} required/></label>
        <div className="form-actions"><button type="button" className="secondary" disabled={busy}
          onClick={()=>void run('mail-check',{},'اتصال به سرور ایمیل برقرار شد.')}>بررسی اتصال</button>
          <button className="secondary" disabled={busy}>ارسال ایمیل آزمایشی</button></div>
      </form>
      {state.lastDelivery&&<p>آخرین درخواست بازیابی: {state.lastDelivery==='accepted'?'پذیرفته‌شده':'تحویل به سرور ایمیل انجام نشد'}</p>}
    </>}
    <button className="secondary" disabled={busy} onClick={onClose}>بستن</button>
  </Modal>;
}
