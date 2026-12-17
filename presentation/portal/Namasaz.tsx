import {useEffect, useState, type FormEvent} from 'react';
import {ClipboardList, Goal, Network, Undo2} from 'lucide-react';
import {TargetArrowIcon} from './TargetArrowIcon';
import {Heading, Link, errorMessage} from './ui';
import {readDemoOkr, saveDemoOkr} from './demo-access';
import {portfolioIsValid} from './okr/model';
import {requireDemoAdmin} from './demo-auth';
import {NamasazIcon} from './namayar/NamayarAvatar';
import {namasazKeys, namasazOperations} from './namasaz-operations';
import type {Data} from './types';
import './namasaz.css';

const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))) : item);

type Preview = {key: string; next: unknown; href: string; title: string; details: {label: string; value: string}[]};
type Receipt = Preview & {before: string | null; after: (string | null)[]};
let lastOperation: {orgId: string; receipt: Receipt} | undefined;
const icons = [ClipboardList, TargetArrowIcon, Network, Goal];

type WizardStart = {category: number; operation: number; record?: string};

export function Namasaz({data, refresh, initial, onCommitted}: {
  data: Data; refresh: () => Promise<void>; initial?: WizardStart; onCommitted?: () => void;
}) {
  const [category, setCategory] = useState<number | undefined>(initial?.category);
  const [operation, setOperation] = useState<number | undefined>(initial?.operation);
  const [draft, setDraft] = useState<Record<string, string>>(() => initial?.record
    ? {...namasazOperations(data)[initial.category].operations[initial.operation].defaults?.(initial.record), record: initial.record}
    : {});
  const [fieldIndex, setFieldIndex] = useState(initial?.record ? 1 : 0);
  const [answer, setAnswer] = useState<string>();
  const [turns, setTurns] = useState<{question: string; answer: string}[]>([]);
  const [preview, setPreview] = useState<Preview>();
  const [receipt, setReceipt] = useState(() => !initial && lastOperation?.orgId === data.organization.id ? lastOperation.receipt : undefined);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const keys = namasazKeys(data);
  const modules = namasazOperations(data);
  const selected = category === undefined ? undefined : modules[category];
  const action = operation === undefined ? undefined : selected?.operations[operation];
  const [baseline, setBaseline] = useState(() => snapshot());

  function snapshot() { return keys.map(key => localStorage.getItem(key)); }
  function matches(expected: (string | null)[]) {
    return snapshot().every((value, index) => value === expected[index]);
  }

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key && !keys.includes(event.key)) return;
      setPreview(undefined);
      setError('داده‌ها در برگهٔ دیگری تغییر کرده‌اند. برای ساخت پیش‌نمایش تازه، صفحه را دوباره باز کنید.');
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [data.organization.id]);

  function choose(index?: number) {
    setOperation(index);
    setDraft({});
    setTurns([]);
    setFieldIndex(0);
    setAnswer(undefined);
    setPreview(undefined);
    setError('');
    setMessage('');
  }

  function review() {
    if (!action) return;
    setError('');
    try {
      if (!matches(baseline)) throw Error('داده‌ها تغییر کرده‌اند. صفحه را دوباره باز کنید.');
      const values = Object.fromEntries(action.fields.map(field => [field.name, (draft[field.name] ?? '').trim()]));
      for (const field of action.fields) {
        const value = values[field.name];
        if ((!field.optional && !value) || (value && field.options && !field.options.some(option => option.value === value))) {
          throw Error('مقدار «' + field.label + '» را مشخص کنید.');
        }
      }
      const next = action.prepare(values);
      setPreview({...next, title: action.title, details: action.fields.map(field => ({
        label: field.label, value: field.options?.find(option => option.value === values[field.name])?.label || values[field.name] || '—',
      }))});
    } catch (err) { setError(errorMessage(err)); }
  }

  async function change(undo: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const apply = async () => {
        await requireDemoAdmin();
        if (undo && receipt) {
          if (!matches(receipt.after)) throw Error('پس از این عملیات داده‌ها تغییر کرده‌اند. واگردانی ممکن است ویرایش‌های بعدی را از بین ببرد.');
          if(receipt.key===keys[2]){
            const current=await readDemoOkr();
            if(canonical(current.portfolio)!==canonical(JSON.parse(receipt.after[2]??'null')))throw Error('اهداف تغییر کرده‌اند؛ واگردانی ممکن نیست.');
            const previous=JSON.parse(receipt.before??'null');
            if(!portfolioIsValid(previous))throw Error('نسخهٔ قبلی معتبر نیست.');
            await saveDemoOkr(previous);
          }
          if (receipt.before === null) localStorage.removeItem(receipt.key);
          else localStorage.setItem(receipt.key, receipt.before);
          lastOperation = undefined;
          setReceipt(undefined);
          setMessage('آخرین عملیات واگردانی شد.');
        } else if (!undo && preview) {
          if (!matches(baseline)) throw Error('داده‌ها بعد از پیش‌نمایش تغییر کرده‌اند. صفحه را دوباره باز کنید.');
          let before = localStorage.getItem(preview.key);
          if(preview.key===keys[2]){
            const current=await readDemoOkr();
            if(canonical(current.portfolio)!==canonical(data.okr?.portfolio))throw Error('اهداف تغییر کرده‌اند؛ صفحه را دوباره باز کنید.');
            if(!portfolioIsValid(preview.next))throw Error('اهداف معتبر نیستند.');
            before=JSON.stringify(current.portfolio);
            await saveDemoOkr(preview.next);
          }
          localStorage.setItem(preview.key, JSON.stringify(preview.next));
          const saved = {...preview, before, after: snapshot()};
          lastOperation = {orgId: data.organization.id, receipt: saved};
          setReceipt(saved);
          choose();
        }
      };
      if (navigator.locks) await navigator.locks.request('nama-demo-edits', apply);
      else await apply();
      try {
        await refresh();
        setBaseline(snapshot());
        if (!undo) onCommitted?.();
      } catch {
        setError('تغییر در مرورگر ذخیره شد. برای بازخوانی اطلاعات صفحه را تازه کنید.');
      }
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  const field = action?.fields[fieldIndex];
  const prompt = field ? '«' + field.label + '» را ' + (field.options ? 'انتخاب کنید.' : 'وارد کنید.') : 'پیش‌نویس آمادهٔ بازبینی است.';
  const labelFor = (item: NonNullable<typeof field>, value: string) =>
    item.options?.find(option => option.value === value)?.label ?? (value || '—');

  function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!field || !action || busy) return;
    const value = (answer ?? draft[field.name] ?? '').trim();
    if (!field.optional && !value) return;
    const next = field.name === 'record'
      ? {...action.defaults?.(value), record: value}
      : {...draft, [field.name]: value};
    setDraft(next);
    setTurns(previous => [...previous, {question: prompt, answer: labelFor(field, value)}]);
    setFieldIndex(index => {
      if (field.name === 'record') return index + 1;
      const remaining = action.fields.findIndex(item => !(item.name in next));
      return remaining === -1 ? action.fields.length : remaining;
    });
    setAnswer(undefined);
    setError('');
  }

  function revise(index: number) {
    setFieldIndex(index);
    setAnswer(undefined);
    setError('');
  }

  function interpret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const command = String(new FormData(event.currentTarget).get('command') ?? '').trim()
      .replace(/[‌ـ]/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    if (!action || !command) return;
    const aliases: Record<string, RegExp> = {
      owner_org_unit_id: /مالک|مسئول/, ownerUnitId: /مالک|مسئول/,
      name: /نامش|اسمش|نام آیتم/, title: /عنوانش|اسمش/,
      code: /کدش|کد آیتم/, summary: /شرحش|توضیحش/,
    };
    const requested = action.fields.findIndex(item =>
      item.name !== 'record' && (command.includes(item.label) || aliases[item.name]?.test(command)));
    if (requested < 0 || !/عوض|تغییر|اصلاح|ویرایش/.test(command)) {
      setError('برای بازبینی، نام فیلد را همراه با «تغییر» بنویسید یا آن را از پاسخ‌های فعلی انتخاب کنید.');
      return;
    }
    setTurns(previous => [...previous, {question: 'درخواست اصلاح', answer: command}]);
    event.currentTarget.reset();
    revise(requested);
  }

  return <div className="namasaz layout-page layout-fill" dir="rtl">
    {!initial && <><Heading title="نماساز" description="ساخت و ویرایش فرآیند، شاخص، ساختار سازمانی و هدف"/>
    <div data-tour="builder" className="namasaz-grid layout-card-grid">{modules.map((module, index) => {
      const Icon = icons[index];
      return <button className="panel namasaz-card" key={module.title} type="button" disabled={busy}
        aria-pressed={category === index} onClick={() => {setCategory(index); choose();}}>
        <Icon size={24}/><strong>{module.title}</strong>
      </button>;
    })}</div></>}
    {selected && <section className="panel padded namasaz-section">
      <div className="namasaz-speaker"><NamasazIcon/><h2>{initial ? action?.title : selected.title}</h2></div>
      {!initial && <div className="namasaz-actions">{selected.operations.map((item, index) => <button className="secondary" key={item.title}
        type="button" disabled={busy} aria-pressed={operation === index} onClick={() => choose(index)}>{item.title}</button>)}</div>}
      {action && <>
        <ol className="namasaz-dialogue" aria-label="گفت‌وگو با نماساز">
          {turns.map((turn, index) => <li key={index}><span>{turn.question}</span><strong>{turn.answer}</strong></li>)}
        </ol>
        {!preview && <>
          <p role="status">{prompt}</p>
          {field && <form onSubmit={accept} className="namasaz-fields" key={field.name}>
            <label>{field.label}
              {field.options ? <select required={!field.optional} value={answer ?? draft[field.name] ?? ''} onChange={event=>setAnswer(event.target.value)}>
                <option value="">{field.optional ? 'بدون مقدار' : 'انتخاب کنید'}</option>
                {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select> : field.type === 'textarea'
                ? <textarea required={!field.optional} value={answer ?? draft[field.name] ?? ''} onChange={event=>setAnswer(event.target.value)}/>
                : <input required={!field.optional} type={field.type ?? 'text'} step={field.type === 'number' ? 'any' : undefined}
                  value={answer ?? draft[field.name] ?? ''} onChange={event=>setAnswer(event.target.value)}/>}
            </label>
            <button type="submit" className="secondary" disabled={busy}>ارسال پاسخ</button>
          </form>}
          {Object.keys(draft).length > 0 && <>
            <form className="namasaz-revision" onSubmit={interpret}>
              <label>درخواست اصلاح<input name="command" required placeholder="مثلاً مالکش رو عوض کن"/></label>
              <button type="submit" className="secondary">اعمال درخواست</button>
            </form>
            <div className="namasaz-actions" aria-label="پاسخ‌های فعلی">
              {action.fields.map((item, index) => item.name in draft && !(initial?.record && item.name === 'record') &&
                <button key={item.name} type="button" className="text-button" onClick={()=>revise(index)}>
                  {item.label} · {labelFor(item, draft[item.name])}
                </button>)}
            </div>
          </>}
          <button className="primary" type="button" onClick={review} disabled={busy || action.fields.some(item => !item.optional && !(item.name in draft))}>پیش‌نمایش تغییر</button>
        </>}
      </>}
    </section>}
    {preview && <section className="panel padded namasaz-section">
      <h2>پیش‌نمایش {preview.title}</h2>
      <Details details={preview.details}/>
      <div className="namasaz-actions">
        <button className="primary" type="button" disabled={busy} onClick={() => void change(false)}>ثبت تغییر</button>
        <button className="secondary" type="button" disabled={busy} onClick={() => setPreview(undefined)}>بازگشت به گفت‌وگو</button>
      </div>
    </section>}
    {receipt && <section className="panel padded namasaz-section">
      <h2>ثبت شد · {receipt.title}</h2>
      <Details details={receipt.details}/>
      <div className="namasaz-actions">
        <Link className="secondary" to={receipt.href}>مشاهدهٔ نتیجه در نما</Link>
        <button className="secondary" type="button" disabled={busy} onClick={() => void change(true)}><Undo2 size={16}/> واگردانی آخرین عملیات</button>
      </div>
    </section>}
    {message && <p role="status" className="alert">{message}</p>}
    {error && <p role="alert" className="alert warning">{error}</p>}
  </div>;
}

function Details({details}: {details: Preview['details']}) {
  return <dl className="namasaz-details">{details.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>;
}
