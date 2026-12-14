import {kpiProvider} from './kpi-workspace-provider';
import { useEffect, useMemo, useState } from 'react';
import './commercial-kpi-entry-v3.css';
import { Download, Upload, Save } from 'lucide-react';
import { JalaliDatePicker } from './JalaliDatePicker';
import { isoToJalaliInput, jalaliInputToIso, normalizePersianDigits } from './persian-dates';
import { measurementPeriodBounds } from './kpi-periods';
import { errorMessage } from './ui';
import type { Data, KPI } from './types';

type Catalog = Awaited<ReturnType<ReturnType<typeof kpiProvider>["entry"]>>;
type Definition = KPI & { kind: 'position' | 'department' };
type Assignment = {
  key: string; kpi: string; position?: string; dept?: string; employee?: string;
  scopeName: string; personName: string; label: string;
};
type Measure = { key: string; period: string; value: number; expected?: number; note?: string; history?: {value: number; note: string}[] };
const period = (date: string, frequency: string | null) => measurementPeriodBounds(date, frequency).start;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const priorDate = (date: string) => new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
const maxRows = 5000;
function parseValue(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') return NaN;
  const raw = normalizePersianDigits(String(value)).replace('٫','.').trim();
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) && Number.isFinite(Number(raw)) ? Number(raw) : NaN;
}
function templateRows(defs: Definition[], assignments: Assignment[], from: string, to: string) {
  const output: (string|number)[][] = [], calendars = new Map<string|null, string[]>();
  const byId = new Map(defs.map(def => [def.id, def]));
  for (const assignment of assignments) {
    const def = byId.get(assignment.kpi);
    if (!def) continue;
    if (!calendars.has(def.frequency)) {
      const first = period(from, def.frequency), dates: string[] = [];
      for (let date = period(to, def.frequency); date >= first; date = period(priorDate(date), def.frequency))
        dates.push(isoToJalaliInput(date));
      calendars.set(def.frequency, dates.reverse());
    }
    for (const date of calendars.get(def.frequency)!) {
      if (output.length >= maxRows) throw Error('حداکثر ۵۰۰۰ ردیف در هر قالب مجاز است.');
      output.push([assignment.key, def.name, assignment.scopeName, assignment.personName, date, '']);
    }
  }
  return output;
}
export function CommercialKpiEntryV3({data, onSaved}: {data: Data; onSaved?: () => Promise<void>}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [notice, setNotice] = useState('');
  const [refreshNotice, setRefreshNotice] = useState('');
  const [request, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setCatalog(null); setNotice('');
    void kpiProvider(data).entry().then(value => {
      if (active) setCatalog(value);
    }, error => {
      if (active) setNotice(errorMessage(error));
    });
    return () => {active = false;};
  }, [data.organization.id, data.user.personId, data.user.email, request]);
  const {defs, allowed, rows} = useMemo(() => {
    const allowed = (catalog?.subjects ?? []).filter(a => a.active && a.may_record_actual && data.kpis.some(k => k.id === a.kpi_id && !k.archived_at)).map((a): Assignment => {
      const position = a.level === 'POSITION' ? data.positions.find(x => x.id === a.subject_org_id) : undefined;
      const dept = a.level === 'DEPARTMENT' ? a.subject_org_id : undefined;
      const scopeName = position?.title ?? data.units.find(x => x.id === dept)?.name ?? 'تخصیص سازمانی';
      const personName = a.person_id ? data.persons.find(x => x.id === a.person_id)?.display_name ?? 'شخص مجاز' : '';
      return {key:a.subject_id,kpi:a.kpi_id,position:position?.id ?? (a.level === 'POSITION' ? a.subject_org_id : undefined),dept,
        employee:a.person_id ?? undefined, scopeName, personName, label:personName ? personName + ' · ' + scopeName : scopeName};
    });
    const bySubject = new Map(allowed.map(a => [a.key, a]));
    const defs: Definition[] = data.kpis.filter(k => allowed.some(a => a.kpi === k.id)).map(k => ({...k,
      kind:allowed.some(a => a.kpi === k.id && a.position) ? 'position' : 'department',
    }));
    const rows: Measure[] = [];
    for (const row of catalog?.actuals ?? []) {
      if (bySubject.get(row.subject_id)?.kpi !== row.kpi_id || row.kind !== 'ACTUAL') continue;
      const latest = row.revisions.find(rev => rev.revision === row.revision);
      if (latest) rows.push({key:row.subject_id,period:row.start,value:latest.value,expected:row.revision,note:latest.note ?? '',
        history:row.revisions.filter(rev => rev.revision !== row.revision).sort((a,b) => b.revision-a.revision).map(rev => ({value:rev.value,note:rev.note ?? ''}))});
    }
    return {defs, allowed, rows};
  }, [catalog, data]);
  if (!catalog) return notice ? <div role="alert">{notice} <button type="button" className="secondary" onClick={() => retry(v => v + 1)}>تلاش دوباره</button></div> : <p role="status">در حال دریافت تخصیص‌های مجاز…</p>;
  const refreshAfterCommit = async () => {
    const [next, parent] = await Promise.allSettled([kpiProvider(data).entry(), Promise.resolve().then(onSaved)]);
    if (next.status === 'fulfilled') {
      setCatalog(next.value);
      setRefreshNotice(parent.status === 'rejected' ? 'ثبت انجام شد، ولی تازه‌سازی داشبورد ممکن نشد.' : '');
      return '';
    }
    setCatalog(null); setNotice('ثبت انجام شد، ولی تازه‌سازی سوابق ممکن نشد. برای دریافت دوباره تلاش کنید.');
    return 'ثبت انجام شد ولی تازه‌سازی سوابق ممکن نشد.';
  };
  return <>{refreshNotice && <p role="status">{refreshNotice}</p>}<Entry defs={defs} allowed={allowed} rows={rows}
    save={async (batch, mode) => {
      const bySubject = new Map(allowed.map(a => [a.key, a]));
      const ops = batch.map(row => {
        const assignment = bySubject.get(row.key);
        if (!assignment) throw Error('تخصیص انتخاب‌شده دیگر مجاز نیست.');
        return {kpi_id:assignment.kpi,subject_id:row.key,date:row.period,value:row.value,note:row.note};
      });
      if (mode === 'bulk') await kpiProvider(data).importActuals(ops);
      else {
        const op = ops[0];
        await kpiProvider(data).actual({p_kpi:op.kpi_id,p_subject:op.subject_id,p_date:op.date,p_value:op.value,p_note:op.note,p_expected:batch[0].expected ?? 0});
      }
      return refreshAfterCommit();
    }}/></>;
}

const headers = ['شناسه تخصیص', 'شاخص', 'سمت یا دپارتمان', 'شخص', 'دوره شمسی', 'مقدار واقعی'];
type Review = Measure & { line: number; status: 'جدید' | 'قبلی' | 'خطا'; message: string };
async function download(name: string, data: (string | number)[][]) {
  const {default:write}=await import('write-excel-file/universal-single-thread');
  const url = URL.createObjectURL(await write(data).toBlob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function Entry({
  defs,
  allowed,
  rows,
  save,
}: {
  defs: Definition[];
  allowed: Assignment[];
  rows: Measure[];
  save: (batch: Measure[], mode: 'manual' | 'bulk') => Promise<string>;
}) {
  const [bulk, B] = useState(false),
    [selected, S] = useState([allowed[0]?.key ?? '']),
    [kid, K] = useState(''),
    [key, A] = useState(''),
    [from, F] = useState(period(today(), 'ماهانه')),
    [to, T] = useState(today()),
    [value, V] = useState(''),
    [review, R] = useState<Review[]>([]),
    [note, N] = useState(''),
    [busy, Y] = useState(false);
  const [when, setWhen] = useState('');
  const [file, setFile] = useState<File>(),
    [q, Q] = useState(''),
    [org, U] = useState(''),
    [employee, J] = useState(''),
    [memo, M] = useState('');
  const visible = defs.filter((d) => allowed.some((a) => a.kpi === d.id)),
    d = visible.find((v) => v.id === kid),
    group = allowed.filter((a) => a.kpi === kid);
  const matching = allowed.filter(
    (a) =>
      (!org || org === (a.position || a.dept)) &&
      (!employee || employee === a.employee) &&
      visible.some((v) => v.id === a.kpi && (v.name + v.code).includes(q.trim())),
  );
  const existing =
    d && when ? rows.find((r) => r.key === key && r.period === period(when, d.frequency)) : undefined;
  function clear() {
    R([]);
    N('');
  }
  const rangeOK =
    from && to && from <= to && to <= today() && Date.parse(to) - Date.parse(from) <= 366 * 86400000;
  const templatePlan = useMemo(() => {
    if (!rangeOK || !bulk || !selected.length) return {rows: [], error: ''};
    const keys = new Set(selected);
    try {
      return {rows: templateRows(defs, allowed.filter(a => keys.has(a.key)), from, to), error: ''};
    } catch (error) {
      return {rows: [], error: error instanceof Error ? error.message : 'ساخت قالب ممکن نشد.'};
    }
  }, [rangeOK, bulk, selected, defs, allowed, from, to]);
  async function template() {
    if (templatePlan.rows.length) await download('nama-template.xlsx', [headers, ...templatePlan.rows]);
  }
  async function upload(file: File) {
    clear();
    Y(true);
    try {
      if (!/\.xlsx$/i.test(file.name)) throw Error('فقط فایل xlsx پذیرفته می‌شود.');
      if (file.size > 2e6) throw Error('حداکثر حجم فایل ۲ مگابایت است.');
      const {readSheet}=await import('read-excel-file/browser');
      const [head, ...lines] = await readSheet(file);
      if (head?.join('|') !== headers.join('|') || lines.length > maxRows)
        throw Error('ساختار فایل یا تعداد ردیف‌ها معتبر نیست.');
      const seen = new Set<string>();
      R(
        lines.map((cells, index) => {
          const key = String(cells[0] ?? ''),
            a = allowed.find((a) => a.key === key),
            def = defs.find((d) => d.id === a?.kpi);
          const date = jalaliInputToIso(String(cells[4] ?? '')) ?? '',
            value = parseValue(cells[5]),
            id = key + '|' + date;
          const message =
            !def ||
            !a ||
            cells[1] !== def.name ||
            cells[2] !== a.scopeName ||
            String(cells[3] ?? '') !== a.personName
              ? 'تخصیص نامعتبر یا غیرمجاز'
              : !date || date > today() || period(date, def.frequency) !== date
                ? 'دوره نامعتبر'
                : !Number.isFinite(value)
                  ? 'عدد معتبر وارد کنید'
                  : seen.has(id)
                    ? 'ردیف تکراری در فایل'
                    : '';
          if (!message) seen.add(id);
          const existing = rows.find((r) => r.key === key && r.period === date);
          return {
            key,
            period: date,
            value,
            line: index + 2,
            status: message ? 'خطا' : existing ? 'قبلی' : 'جدید',
            message: message || (existing ? 'مقدار قبلی حفظ می‌شود ' + existing.value : 'آماده ثبت'),
          };
        }),
      );
      if (!lines.length) N('فایل بدون ردیف داده است.');
    } catch (e) {
      N(e instanceof Error ? e.message : 'خواندن فایل ممکن نشد.');
    } finally {
      Y(false);
    }
  }
  if (!allowed.length)
    return <p className="kp-empty">شما مجوز مشاهده دارید. ثبت عملکرد این تخصیص‌ها بر عهده مدیر مجاز است.</p>;
  return (
    <section className="review-entry commercial-kpi-entry-v3">
      <div className="process-workspace-tabs">
        {['ثبت تکی', 'ورود گروهی از اکسل'].map((t, i) => (
          <button
            className={bulk === !!i ? 'active' : ''}
            key={t}
            disabled={busy}
            onClick={() => {
              B(!!i);
              clear();
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {bulk ? (
        <>
          <div className="review-excel">
            <section className="panel padded">
              <h2>دریافت قالب اکسل</h2>
              <div className="review-excel-dates" role="group" aria-label="بازهٔ قالب اکسل">
                <JalaliDatePicker
                  label="از تاریخ"
                  shortLabel="از"
                  value={from}
                  onChange={(v) => {
                    F(v);
                    clear();
                  }}
                />
                <JalaliDatePicker
                  label="تا تاریخ"
                  shortLabel="تا"
                  value={to}
                  onChange={(v) => {
                    T(v);
                    clear();
                  }}
                />
              </div>

              <div className="review-select">
                <select
                  aria-label="سمت یا دپارتمان"
                  value={org}
                  onChange={(e) => {
                    U(e.target.value);
                    J('');
                    S([]);
                  }}
                >
                  <option value="">همه سمت‌ها و دپارتمان‌ها</option>
                  {[
                    ...new Map(
                      allowed.map((a) => [a.position || a.dept, a.scopeName]),
                    ).entries(),
                  ].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                {allowed.some((a) => a.employee && (!org || a.position === org)) && (
                  <select
                    aria-label="کارمند"
                    value={employee}
                    onChange={(e) => {
                      J(e.target.value);
                      S([]);
                    }}
                  >
                    <option value="">همه افراد مجاز</option>
                    {[
                      ...new Map(
                        allowed
                          .filter((a) => a.employee && (!org || a.position === org))
                          .map((a) => [a.employee, a.personName]),
                      ).entries(),
                    ].map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <input
                className="search"
                value={q}
                placeholder="جست‌وجوی شاخص یا کد"
                onChange={(e) => Q(e.target.value)}
              />
              <div className="kpi-actions">
                <button
                  className="secondary"
                  onClick={() => S([...new Set([...selected, ...matching.map((a) => a.key)])])}
                >
                  انتخاب همه
                </button>
                <button className="secondary" onClick={() => S([])}>
                  پاک کردن انتخاب
                </button>
                <small>{selected.length} تخصیص</small>
              </div>
              <div className="review-choices">
                {visible.map((v) => {
                  const items = matching.filter((a) => a.kpi === v.id);
                  return items.length ? (
                    <details key={v.id}>
                      <summary>
                        {v.name} <small className="review-excel-frequency">{v.frequency}</small> ({items.filter((a) => selected.includes(a.key)).length}/{items.length})
                      </summary>
                      {items.map((a) => (
                        <label key={a.key}>
                          <input
                            type="checkbox"
                            checked={selected.includes(a.key)}
                            onChange={(e) =>
                              S(e.target.checked ? [...selected, a.key] : selected.filter((k) => k !== a.key))
                            }
                          />
                          {a.label}
                        </label>
                      ))}
                    </details>
                  ) : null;
                })}
              </div>
              <div className="kp-inline">
                <button
                  className="secondary"
                  disabled={!templatePlan.rows.length || busy}
                  onClick={() =>
                    void template().catch((e) => N(e instanceof Error ? e.message : 'ساخت قالب ممکن نشد.'))
                  }
                >
                  <Download size={16} />
                  دریافت قالب اکسل
                </button>
              </div>
              {templatePlan.error ? <p role="alert">{templatePlan.error}</p> :
                templatePlan.rows.length > 0 && <p className="review-excel-template-count">
                  <strong>{templatePlan.rows.length.toLocaleString('fa-IR')} ردیف در قالب</strong>
                  <span>برای هر تخصیص، یک ردیف به‌ازای هر دوره‌ای که در این بازه قرار می‌گیرد؛ تاریخ ردیف، شروع همان دوره است.</span>
                </p>}
              {!rangeOK && <p>بازه را حداکثر یک سال و تا امروز انتخاب کنید.</p>}
            </section>
            <section className="panel padded review-excel-upload" aria-labelledby="review-excel-upload-title">
              <h2 id="review-excel-upload-title">بارگذاری فایل اکسل</h2>
              <p>
                فایل تکمیل‌شدهٔ قبلی را هم می‌توانید مستقیماً بررسی کنید. ردیف‌های جدید پس از تأیید ثبت می‌شوند؛ مقادیر قبلی دست‌نخورده می‌مانند.
              </p>
              <label className="review-file">
                <Upload size={24} />
                {file
                  ? file.name + ' · ' + Math.ceil(file.size / 1024) + ' KB'
                  : 'انتخاب فایل xlsx تا ۲ مگابایت'}
                <input
                  type="file"
                  aria-label="فایل تکمیل‌شده"
                  accept=".xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    setFile(e.target.files?.[0]);
                    clear();
                    e.target.value = '';
                  }}
                />
              </label>
              <div className="kpi-actions">
                <button className="primary" disabled={!file || busy} onClick={() => file && upload(file)}>
                  {busy ? 'در حال بررسی' : 'اعتبارسنجی فایل'}
                </button>
                {file && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      setFile(undefined);
                      clear();
                    }}
                  >
                    حذف فایل
                  </button>
                )}
              </div>
              {review.length > 0 && (
                <section className="review-excel-results" aria-labelledby="review-excel-results-title">
                  <h3 id="review-excel-results-title">نتیجه اعتبارسنجی</h3>
                  <ul className="review-excel-result-counts">
                    {(['جدید', 'قبلی', 'خطا'] as const).map((state) => (
                      <li key={state} data-state={state}>
                        <span>{state === 'جدید' ? 'جدید' : state === 'قبلی' ? 'ثبت‌شدهٔ قبلی' : 'دارای خطا'}</span>
                        <strong>{review.filter(row => row.status === state).length.toLocaleString('fa-IR')}</strong>
                      </li>
                    ))}
                  </ul>
                  <div className="table-wrap review-excel-results-scroll" tabIndex={0} role="region" aria-label="جدول نتیجه اعتبارسنجی">
                    <table aria-label="ردیف‌های بررسی‌شده">
                      <thead>
                        <tr>
                          {['ردیف', 'تخصیص', 'دوره', 'مقدار', 'نتیجه'].map((t) => (
                            <th key={t} scope="col">{t}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {review.map((r) => (
                          <tr key={r.line}>
                            <td data-label="ردیف">{r.line}</td>
                            <td data-label="تخصیص">{allowed.find((a) => a.key === r.key)?.label ?? 'نامعتبر'}</td>
                            <td data-label="دوره">{isoToJalaliInput(r.period)}</td>
                            <td data-label="مقدار">{Number.isFinite(r.value) ? r.value : '—'}</td>
                            <td data-label="نتیجه">{r.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="kp-inline">
                    <button
                      className="secondary"
                      disabled={!review.some((r) => r.status === 'خطا')}
                      onClick={() =>
                        void download('nama-errors.xlsx', [
                          ['ردیف', 'خطا'],
                          ...review.filter((r) => r.status === 'خطا').map((r) => [r.line, r.message]),
                        ])
                      }
                    >
                      دریافت گزارش خطا
                    </button>
                    <button
                      className="primary"
                      disabled={
                        busy || !review.some((r) => r.status === 'جدید') || review.some((r) => r.status === 'خطا')
                      }
                      onClick={async () => {
                        if (busy) return;
                        Y(true); N('');
                        try {
                          const message = await save(review.filter(r => r.status === 'جدید'), 'bulk');
                          R([]); setFile(undefined);
                          N(message || 'ردیف‌های جدید ثبت شدند.');
                        } catch (error) {N('ثبت انجام نشد: ' + errorMessage(error));}
                        finally {Y(false);}
                      }}
                    >
                      تأیید ثبت گروهی
                    </button>
                  </div>
                </section>
              )}
              {note && <p role="status">{note}</p>}
            </section>
          </div>
        </>
      ) : (
        <>
          <form
            className="panel kpi-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const amount = parseValue(value);
              if (busy || !d || !key || !when || when > today()) return;
              if (!Number.isFinite(amount)) {N('عدد معتبر وارد کنید.'); return;}
              Y(true); N('');
              try {
                const message = await save([{key,period:period(when,d.frequency),value:amount,note:memo,expected:existing?.expected}], 'manual');
                M(''); V(''); N(message || 'مقدار ثبت شد.');
              } catch (error) {N('ثبت انجام نشد: ' + errorMessage(error));}
              finally {Y(false);}
            }}
          >
            <label>
              شاخص
              <select
                required
                aria-label="شاخص"
                value={kid}
                onChange={(e) => {
                  V('');
                  M('');
                  K(e.target.value);
                  A(allowed.find((a) => a.kpi === e.target.value)!.key);
                  clear();
                }}
              >
                <option value="" disabled>
                  انتخاب کنید
                </option>
                {visible.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            {d && (group.length > 1 || d.kind === 'position') && (
              <label>
                {d?.kind === 'position' ? 'شخص و سمت' : 'تخصیص سازمانی'}
                <select
                  value={key}
                  aria-label={d.kind === "position" ? "شخص و سمت" : "تخصیص سازمانی"}
                  onChange={(e) => {
                    V('');
                    M('');
                    A(e.target.value);
                    clear();
                  }}
                >
                  {group.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <JalaliDatePicker
              label="تاریخ اندازه‌گیری"
              value={when}
              onChange={(date) => {
                setWhen(date);
                clear();
              }}
            />
            <label>
              مقدار واقعی ({d?.unit})
              <input inputMode="decimal" value={value} required onChange={(e) => V(e.target.value)} />
            </label>
            <label>
              توضیح اختیاری
              <input maxLength={300} value={memo} onChange={(e) => M(e.target.value)} />
            </label>
            {d && (
              <small className="kpi-form-note">
                {existing && 'مقدار فعلی ' + existing.value + ' · '}
                دوره {d?.frequency} · {d && when ? isoToJalaliInput(period(when, d.frequency)) : '—'}
              </small>
            )}
            <button className="primary" disabled={busy || !key || !when || when > today()}>
              <Save size={16} />
              {existing ? 'ثبت اصلاح' : 'ثبت مقدار'}
            </button>
          </form>
          {d && (
            <section className="panel kpi-monitor-card">
              <h2>سابقهٔ مقادیر</h2>
              {rows
                .filter((r) => r.key === key)
                .sort((a, b) => b.period.localeCompare(a.period))
                .map((r) => (
                  <details key={r.period} className="kpi-chart-values">
                    <summary>
                      {isoToJalaliInput(r.period)} · {r.value} {d?.unit}
                    </summary>
                    {r.note}
                    <ul>
                      {r.history?.map((rev, i) => (
                        <li key={i}>
                          {rev.value} · {rev.note}
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
            </section>
          )}
        </>
      )}
      {!bulk && <p role="status">{note}</p>}
    </section>
  );
}
