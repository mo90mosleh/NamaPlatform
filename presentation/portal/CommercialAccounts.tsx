import {useEffect,useState,type FormEvent} from 'react';
import {PasswordField} from './AccountSecurity';
import {accountAction,listCommercialAccounts,setCommercialAccount,type CommercialAccount} from './commercial-api';
import {authClient} from './auth';
import {Modal} from './Modal';
import {errorMessage,Heading} from './ui';
import {useAvailability} from './AvailabilityContext';
import type {Data} from './types';

const grants={
  org_chart:'چارت سازمانی',
  kpi:'شاخص‌های عملکرد',
  'kpi.power_bi':'گزارش‌های Power BI',
};
const field=(form:FormData,name:string)=>String(form.get(name)??'');
const passwords=(form:FormData)=>({password:field(form,'password'),confirm:field(form,'confirm')});

export function CommercialPasswordAction({enabled}:{enabled:boolean}) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      await accountAction({action:'change-password',current:field(form,'current'),...passwords(form)});
      await authClient?.auth.signOut({scope:'local'});
      location.reload();
    } catch(issue){setError(errorMessage(issue));}
    finally{setBusy(false);}
  }
  if(!enabled)return null;
  return <><button type="button" className="text-button" onClick={()=>{setOpen(true);setError('');}}>تغییر رمز عبور</button>
    {open&&<Modal className="panel settings-panel" label="تغییر رمز عبور" onClose={()=>setOpen(false)}>
      <h2>تغییر رمز عبور</h2><form onSubmit={submit}>
      <PasswordField name="current" label="رمز فعلی" current/>
      <PasswordField name="password" label="رمز جدید"/><PasswordField name="confirm" label="تکرار رمز جدید"/>
      {error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy}>ذخیرهٔ رمز</button></form>
    </Modal>}
  </>;
}

export function CommercialAccounts({data}:{data:Data}) {
  const availability=useAvailability();
  const [rows,setRows]=useState<CommercialAccount[]|null>(null);
  const [editing,setEditing]=useState<CommercialAccount|false|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const refresh=async()=>setRows(await listCommercialAccounts());
  useEffect(()=>{void refresh().catch(issue=>setError(errorMessage(issue)));},[]);
  const eligible=Object.entries(grants).filter(([id])=>availability.entitled(id as keyof typeof grants));
  const people=data.persons.filter(person=>!rows?.some(row=>row.personId===person.id));
  const title=editing?'مدیریت حساب':'ایجاد حساب';
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const action=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    setBusy(true);setError('');
    try {
      if(!editing)await accountAction({action:'create',personId:field(form,'personId'),username:field(form,'username'),
        email:field(form,'email'),...passwords(form)});
      else if(action==='reset')await accountAction({action:'reset-password',personId:editing.personId,...passwords(form)});
      else await setCommercialAccount(editing.personId,form.has('active'),form.getAll('modules').map(String));
      await refresh();setEditing(null);
    } catch(issue){setError(errorMessage(issue));}
    finally{setBusy(false);}
  }
  return <section className="layout-page">
    <Heading title="مدیریت کاربران" action={data.accountProvider&&!!rows&&people.length>0&&
      <button className="primary" onClick={()=>{setError('');setEditing(false);}}>ایجاد حساب</button>}/>
    {editing===null&&error&&<p role="alert">{error}</p>}
    {rows&&<section className="panel table-wrap layout-table"><table><thead><tr>
      <th>شخص</th><th>نام کاربری</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.personId}><td data-label="شخص">{data.persons.find(p=>p.id===row.personId)?.display_name}</td>
        <td data-label="نام کاربری"><bdi>{row.username}</bdi></td><td data-label="وضعیت">{row.active?'فعال':'غیرفعال'}</td>
        <td><button className="text-button" onClick={()=>{setError('');setEditing(row);}}>مدیریت حساب</button></td></tr>)}
      </tbody></table>{!rows.length&&<p className="empty-inline">حساب مدیریت‌شده‌ای ثبت نشده است.</p>}</section>}
    {editing!==null&&<Modal className="panel settings-panel" label={title} onClose={()=>setEditing(null)}>
      <h2>{title}</h2><form onSubmit={submit}>
      {!editing?<><label>شخص<select name="personId" required>{people.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
        <label>نام کاربری<input name="username" required maxLength={64} dir="ltr"/></label>
        <label>ایمیل ورود<input name="email" type="email" required maxLength={254} dir="ltr"/></label>
        <PasswordField name="password" label="رمز عبور"/><PasswordField name="confirm" label="تکرار رمز عبور"/></>:
        <><label><input type="checkbox" name="active" defaultChecked={editing.active}/>حساب فعال</label>
        <fieldset><legend>مجوز مشاهده</legend>{eligible.map(([id,label])=><label key={id}>
          <input name="modules" type="checkbox" value={id} defaultChecked={editing.modules.includes(id)}/>{label}</label>)}</fieldset></>}
      {error&&<p role="alert">{error}</p>}<button type="submit" className="primary" disabled={busy}>ذخیره</button></form>
      {editing&&data.accountProvider&&<form onSubmit={submit}><h3>تغییر رمز حساب</h3>
        <PasswordField name="password" label="رمز جدید"/><PasswordField name="confirm" label="تکرار رمز جدید"/>
        <button type="submit" value="reset" className="secondary" disabled={busy}>تغییر رمز</button></form>}
    </Modal>}
  </section>;
}
