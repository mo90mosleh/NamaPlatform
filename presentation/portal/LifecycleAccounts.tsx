import {useEffect, useState, type FormEvent} from 'react';
import {demoAuth} from './demo-auth';
import {Heading, errorMessage, Link} from './ui';
import {Modal} from './Modal';
import {Avatar} from './PersonContacts';
import {accountRequest} from './account-lifecycle';
import {PasswordDialog, PasswordField, passwordValues} from './AccountSecurity';
import type {Data} from './types';

type Account = {person_id:string;username:string|null;email:string;active:boolean;user_id:string|null;sso_provider:string|null};

export function LifecycleAccounts({data}: {data:Data}) {
  const [accounts,setAccounts] = useState<Account[]>([]);
  const [personId,setPersonId] = useState('');
  const [dialog,setDialog] = useState<'create'|'profile'|'password'>();
  const [query,setQuery] = useState('');
  const [busy,setBusy] = useState(true);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const byPerson = new Map(accounts.map(account=>[account.person_id,account]));
  const account = byPerson.get(personId);
  const person = data.persons.find(item=>item.id===personId);
  const eligible = data.persons.filter(item=>!byPerson.has(item.id)&&item.display_name.includes(query.trim()));

  async function load() {
    const {data,error} = await demoAuth.from('nama_demo_accounts')
      .select('person_id,username,email,active,user_id,sso_provider');
    if (error) throw Error('خواندن حساب‌ها انجام نشد.');
    setAccounts(data);
  }
  useEffect(()=>{void load().catch(error=>setError(errorMessage(error))).finally(()=>setBusy(false));},[]);

  async function change(action:string, values:Record<string,unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await accountRequest(action,values);
      await load();
      setDialog(undefined);
      setNotice(action==='create'?'حساب غیرفعال ایجاد شد.':'تغییرات حساب ذخیره شد.');
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      void change(dialog==='create'?'create':'profile',{
        personId,username:form.get('username'),email:form.get('email'),
        ...(dialog==='create'?passwordValues(form):{}),
      });
    } catch (error) { setError(errorMessage(error)); }
  }
  function open(mode:typeof dialog,id='') {
    setError('');
    setPersonId(id);
    setQuery('');
    setDialog(mode);
  }
  return <div className="layout-page layout-fill layout-list">
    <Heading title="مدیریت کاربران" description="حساب‌های شخصی و دسترسی سازمانی"
      action={<button className="primary" disabled={busy} onClick={()=>open('create')}>ایجاد حساب</button>}/>
    <div className="layout-toolbar account-tools"><Link to="/admin/access" className="secondary">دسترسی سمت‌ها</Link></div>
    {error&&!dialog&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <div data-tour="accounts" className="panel layout-table layout-scroll account-list-table" tabIndex={0}><table>
      <thead><tr><th>شخص</th><th>سمت‌ها</th><th>حساب</th><th>وضعیت</th><th>عملیات</th></tr></thead>
      <tbody>{data.persons.map(person=>{
        const linked = byPerson.get(person.id);
        const roles = data.assignments.filter(row=>row.person_id===person.id)
          .flatMap(row=>data.positions.filter(position=>position.id===row.position_id).map(position=>position.title));
        return <tr key={person.id}>
          <th scope="row"><span className="account-person"><Avatar person={person}/><span className="account-person-name" title={person.display_name}>{person.display_name}</span></span></th>
          <td>{roles.join('، ')||'—'}</td>
          <td>{linked?<><bdi>{linked.username||linked.email}</bdi><small>{linked.sso_provider?'سازمانی':'محلی'}</small></>:'—'}</td>
          <td>{linked?(linked.active?'فعال':'غیرفعال'):'بدون حساب'}</td>
          <td><div className="form-actions">{linked?<><button className="secondary" disabled={busy}
            onClick={()=>void change('status',{personId:person.id,active:!linked.active})}>{linked.active?'غیرفعال کردن':'فعال کردن'}</button>
            {!linked.sso_provider&&<><button className="secondary" disabled={busy} onClick={()=>open('profile',person.id)}>ویرایش حساب</button>
              {linked.user_id&&<button className="secondary" disabled={busy} onClick={()=>open('password',person.id)}>تنظیم رمز</button>}</>}</>:
            <button className="secondary" disabled={busy} onClick={()=>open('create',person.id)}>ایجاد حساب</button>}</div></td>
        </tr>;
      })}</tbody>
    </table></div>
    {dialog==='password'&&<PasswordDialog personId={personId} onClose={()=>setDialog(undefined)}/>}
    {(dialog==='create'||dialog==='profile')&&<Modal label={dialog==='create'?'ایجاد حساب':'ویرایش حساب'}
      className="panel account-dialog" onClose={()=>{if(!busy)setDialog(undefined);}}>
      <h2>{dialog==='create'?'ایجاد حساب':'ویرایش حساب'}</h2>
      <form className="account-form" onSubmit={submit}>
        {dialog==='create'&&<><label>جست‌وجوی شخص<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
          <label>شخص<select value={personId} onChange={event=>setPersonId(event.target.value)} required>
            <option value="">انتخاب شخص</option>
            {person&&!eligible.includes(person)&&<option value={person.id}>{person.display_name}</option>}
            {eligible.map(item=><option key={item.id} value={item.id}>{item.display_name}</option>)}
          </select></label></>}
        <label>نام کاربری<input name="username" dir="ltr" defaultValue={account?.username??''} required minLength={3} maxLength={64}/></label>
        <label>ایمیل ورود<input key={personId} type="email" name="email" dir="ltr" defaultValue={account?.email??person?.email??''} required/></label>
        {dialog==='create'&&<><PasswordField name="password" label="رمز اولیه"/><PasswordField name="confirm" label="تکرار رمز اولیه"/></>}
        {error&&<p role="alert">{error}</p>}
        <div className="form-actions"><button className="primary" disabled={busy}>ذخیره</button>
          <button type="button" className="secondary" disabled={busy} onClick={()=>setDialog(undefined)}>انصراف</button></div>
      </form>
    </Modal>}
  </div>;
}
