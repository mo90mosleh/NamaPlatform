import {useEffect, useState, type FormEvent} from 'react';
import {demoAuth} from './demo-auth';
import {errorMessage, go, Heading} from './ui';
import type {Data} from './types';

const table = 'nama_demo_accounts';
const ssoProvider = window.__PORTAL_CONFIG__.demoSsoProviderId;
type Account = {person_id: string; email: string; active: boolean; user_id: string | null; sso_provider: string | null};

export async function loadDemoPerson(data: Data): Promise<Data> {
  const {data: {session}} = await demoAuth.auth.getSession();
  if (!session || data.user.role === 'ADMIN') return data;
  const {data: personId, error} = await demoAuth.rpc('nama_demo_claim_account');
  const person = !error && data.persons.find(item => item.id === personId);
  return person ? {...data, user: {name: person.display_name, email: session.user.email ?? '', role: 'VIEWER', personId: person.id}} : data;
}

export function DemoAccountLogin({data, refresh}: {data: Data; refresh: () => Promise<Data>}) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const redirectTo = new URL('./#/account', location.href).href;
  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim().toLowerCase();
    setPending(true);
    try {
      const {error} = await demoAuth.auth.signInWithOtp({email, options: {emailRedirectTo: redirectTo}});
      if (error) throw error;
      setMessage('پیوند ورود ارسال شد. آن را در همین مرورگر باز کنید.');
    } catch { setMessage('ارسال پیوند انجام نشد. ایمیل و اتصال را بررسی کنید.'); }
    finally { setPending(false); }
  }
  async function startSso() {
    if (!ssoProvider) return;
    setPending(true);
    const {data, error} = await demoAuth.auth.signInWithSSO({providerId: ssoProvider, options: {redirectTo}});
    if (!error && data?.url) location.assign(data.url);
    else { setMessage('ورود سازمانی آغاز نشد. تنظیمات ارائه‌دهنده را بررسی کنید.'); setPending(false); }
  }
  async function finish() {
    try {
      if ((await refresh()).user.personId) go('/dashboard');
      else setMessage('حساب شما باید برای یکی از افراد چارت فعال شده باشد.');
    } catch { setMessage('بررسی حساب انجام نشد. دوباره تلاش کنید.'); }
  }
  useEffect(() => {
    let active = true;
    void demoAuth.auth.getSession().then(({data: {session}}) => {
      if (active && session) void finish();
    });
    return () => { active = false; };
  }, []);
  return <><Heading title="ورود به حساب شخصی" description="مدیر دمو ابتدا حساب شما را به یکی از افراد چارت متصل می‌کند."/>
    <section className="panel settings-panel">
      {data.user.personId ? <button className="primary" onClick={()=>go('/dashboard')}>باز کردن داشبورد</button> :
        <form onSubmit={sendLink}>
          <label>ایمیل<input type="email" name="email" autoComplete="email" dir="ltr" required/></label>
          <div className="form-actions"><button className="primary" disabled={pending}>ارسال پیوند ورود</button>
            {ssoProvider && <button className="secondary" type="button" disabled={pending} onClick={()=>void startSso()}>ورود با حساب سازمانی</button>}</div>
        </form>}
      <button className="text-button" type="button" onClick={()=>go('/dashboard')}>ادامه به‌عنوان مشاهده‌گر</button>
      {message && <p role="status">{message}</p>}
    </section></>;
}

export function DemoAccounts({data}: {data: Data}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [personId, setPersonId] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);
  const person = data.persons.find(item => item.id === personId);
  const accountsByPerson = new Map(accounts.map(account => [account.person_id, account]));
  const positions = new Map(data.positions.map(position => [position.id, position]));
  const departments = new Map(data.units.map(unit => [unit.id, unit.name]));
  async function load() {
    const {data, error} = await demoAuth.from(table).select('person_id,email,active,user_id,sso_provider').order('email');
    if (error) throw error;
    setAccounts(data);
  }
  useEffect(() => {void load().catch(e=>setMessage(errorMessage(e))).finally(()=>setBusy(false));}, []);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person || busy || accountsByPerson.has(person.id)) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const {error} = await demoAuth.from(table).insert({
        person_id: person.id,
        email: String(form.get('email')).trim().toLowerCase(),
        sso_provider: form.get('source') === 'sso' ? ssoProvider : null,
      });
      if (error) throw error;
      setPersonId('');
      await load();
      setMessage('روش ورود ثبت شد. فرد می‌تواند از صفحهٔ ورود حساب شخصی وارد شود.');
    } catch (e) {setMessage(errorMessage(e));}
    finally {setBusy(false);}
  }
  async function toggle(account: Account) {
    setBusy(true);
    try {
      const {error} = await demoAuth.from(table).update({active: !account.active}).eq('person_id', account.person_id).select('person_id').single();
      if (error) throw error;
      await load();
      setMessage('وضعیت حساب به‌روز شد.');
    } catch (e) {setMessage(errorMessage(e));}
    finally {setBusy(false);}
  }
  return <div className="layout-page layout-fill layout-list"><Heading title="مدیریت کاربران" description="اشخاص چارت، کاربران نما هستند. دسترسی ورود هر شخص را از همین فهرست تنظیم کنید."/>
    {message && <p className="alert" role="status">{message}</p>}
    <section className="panel padded layout-column layout-grow">
      {!data.persons.length && <p>هنوز شخصی در چارت ثبت نشده است.</p>}
      <div className="table-scroll layout-table" tabIndex={0}><table>
        <thead><tr><th>شخص</th><th>سمت و دپارتمان</th><th>وضعیت ورود</th><th>روش ورود</th><th>عملیات</th></tr></thead>
        <tbody>{data.persons.map(item => {
          const account = accountsByPerson.get(item.id);
          const assignments = data.assignments.filter(assignment => assignment.person_id === item.id)
            .flatMap(assignment => {
              const position = positions.get(assignment.position_id);
              return position ? [position.title + (departments.has(position.org_unit_id)
                ? ' · ' + departments.get(position.org_unit_id) : '')] : [];
            });
          const status = busy && !account ? 'در حال بررسی' : !account ? 'ورود تنظیم نشده' :
            !account.active ? 'غیرفعال' : account.user_id ? 'فعال' : 'در انتظار نخستین ورود';
          return <tr key={item.id}>
            <th scope="row">{item.display_name}</th>
            <td>{assignments.join('، ') || 'بدون تخصیص'}</td>
            <td>{status}</td>
            <td>{account ? <>{account.sso_provider ? 'سازمانی' : 'ایمیل'}<br/><bdi>{account.email}</bdi></> : '—'}</td>
            <td>{account ?
              <button className="secondary" disabled={busy} onClick={()=>void toggle(account)}>{account.active?'غیرفعال کردن':'فعال کردن'}</button> :
              <button className="secondary" disabled={busy} onClick={()=>setPersonId(item.id)}>تنظیم ورود</button>}
            </td>
          </tr>;
        })}</tbody>
      </table></div>
    </section>
    {person && <section className="panel settings-panel"><h2>تنظیم ورود {person.display_name}</h2>
      <form onSubmit={add}>
        <label>ایمیل ورود<input key={personId} type="email" name="email" dir="ltr" defaultValue={person.email ?? ''} maxLength={254} required/></label>
        <label>روش ورود<select name="source"><option value="email">مستقل با ایمیل</option>{ssoProvider && <option value="sso">حساب سازمانی</option>}</select></label>
        <div className="form-actions"><button className="primary" disabled={busy}>ذخیرهٔ روش ورود</button>
          <button type="button" className="secondary" disabled={busy} onClick={()=>setPersonId('')}>انصراف</button></div>
      </form>
    </section>}
  </div>;
}
