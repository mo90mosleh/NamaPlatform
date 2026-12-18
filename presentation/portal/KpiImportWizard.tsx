import { useState, useRef, useMemo } from 'react';
import {
  Check,
  Download,
  UploadCloud,
  Search,
  ArrowLeft,
  ArrowRight,
  FileSpreadsheet,
  CheckCircle2,
} from 'lucide-react';
import {
  type Choice,
  type Measure,
  type Review,
  clean,
  plan,
  review,
  make,
  readWorkbook,
  today,
  freq,
} from './kpi-workbook';
import { measurementPeriodBounds as bounds } from './kpi-periods';
import { isoToJalaliInput as jal } from './persian-dates';
import { JalaliDatePicker } from './JalaliDatePicker';
import './kpi-import.css';
const fa = (n: number) => n.toLocaleString('fa-IR', { maximumSignificantDigits: 17 });
const steps = ['انتخاب شاخص', 'دریافت قالب', 'بارگذاری فایل', 'بررسی و ثبت'];
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
export function KpiImportWizard({
  items,
  actuals,
  busy,
  pending,
  save,
}: {
  items: Choice[];
  actuals: Measure[];
  busy: boolean;
  pending: (v: boolean) => void;
  save: (batch: Measure[]) => Promise<string>;
}) {
  const [step, setStep] = useState(0),
    [q, search] = useState(''),
    [filters, filter] = useState<string[]>([]),
    [unit, scope] = useState(''),
    [selected, select] = useState<string[]>([]),
    [only, limit] = useState(false);
  const [from, start] = useState(() => bounds(today(), 'ماهانه').start),
    [to, end] = useState(today);
  const [data, preview] = useState<Review[]>([]),
    [file, filename] = useState(''),
    [error, fail] = useState(''),
    [errOnly, errors] = useState(false),
    [page, paginate] = useState(0),
    [downloaded, mark] = useState(false),
    [confirmed, confirm] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    lock = useRef(false);
  const shown = items.filter(
    (n) =>
      (!only || selected.includes(n.id)) &&
      (!unit || unit === n.scope) &&
      (!filters.length || filters.includes(n.f)) &&
      clean([n.name, n.unit, n.code, n.id, n.person, n.department].join(' ')).includes(clean(q)),
  );
  const p = useMemo(
    () =>
      plan(
        items.filter((n) => selected.includes(n.id)),
        from,
        to,
      ),
    [items, selected, from, to],
  );
  const bad = data.filter((r) => r.error),
    list = errOnly ? bad : data,
    corrections = data.filter((r) => !r.error && r.previous !== undefined).length;
  function reset() {
    preview([]);
    filename('');
    mark(false);
    fail('');
    paginate(0);
    errors(false);
    confirm(false);
  }
  function go(i: number) {
    setStep(i);
    fail('');
    requestAnimationFrame(() => {
      root.current?.scrollIntoView({ block: 'start' });
      root.current?.focus({ preventScroll: true });
    });
  }
  function range(a: string, b: string) {
    if (a !== from || b !== to) {
      reset();
      start(a);
      end(b);
    }
  }
  async function run(task: () => Promise<void>, fallback: string) {
    if (lock.current) return;
    lock.current = true;
    pending(true);
    fail('');
    try {
      await task();
    } catch (e) {
      fail(e instanceof Error && /[آ-ی]/.test(e.message) ? e.message : fallback);
    } finally {
      lock.current = false;
      pending(false);
    }
  }
  function load(f?: File) {
    if (!f) return;
    void run(async () => {
      preview([]);
      filename('');
      confirm(false);
      const result = review(await readWorkbook(f), p.rows, actuals);
      preview(result);
      filename(f.name);
      errors(result.some((r) => r.error));
      paginate(0);
      go(3);
    }, 'فایل خوانده نشد. آن را در اکسل با فرمت xlsx ذخیره کنید.');
  }
  function download(report = false) {
    void run(async () => {
      const brand = getComputedStyle(root.current ?? document.documentElement).getPropertyValue('--brand');
      const blob = await make(
        report ? bad.map((r) => [...r.cells, r.line, r.error]) : p.rows,
        report,
        brand.trim(),
      );
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = report ? 'nama-errors.xlsx' : 'nama-template.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      if (!report) mark(true);
    }, 'ساخت فایل ممکن نشد.');
  }
  function next() {
    if (step < 3) return go(step + 1);
    if (bad.length) return go(2);
    if (!data.length || (corrections && !confirmed)) return;
    void run(async () => {
      const message = await save(data);
      go(4);
      fail(message);
    }, 'پاسخ ثبت دریافت نشد. پیش از تلاش دوباره سوابق را بررسی کنید.');
  }
  return (
    <div
      ref={root}
      tabIndex={-1}
      className="kpi-import layout-page"
      data-tour="excel"
      data-step={step}
      aria-busy={busy}
    >
      <h1>
        <FileSpreadsheet /> ورود گروهی از اکسل
      </h1>
      {step === 4 ? (
        <article className="done" role="status">
          <CheckCircle2 size={54} />
          <h2>{fa(data.length)} ردیف ثبت شد</h2>
          {error}
          <button
            className="primary"
            onClick={() => {
              reset();
              select([]);
              limit(false);
              go(0);
            }}
          >
            ورود گروهی جدید
          </button>
        </article>
      ) : (
        <>
          <nav aria-label="مراحل ورود گروهی">
            {steps.map((s, i) => (
              <button
                data-tour={['excel-select', 'excel-template', 'excel-upload', 'excel-review'][i]}
                key={i}
                className={i <= step ? 'active' : ''}
                aria-current={i === step ? 'step' : undefined}
                disabled={i >= step || busy}
                onClick={() => go(i)}
              >
                <b>{i < step ? <Check size={17} /> : fa(i + 1)}</b>
                {s}
              </button>
            ))}
          </nav>
          <article data-tour={'excel-' + step}>
            {step === 0 ? (
              <>
                <h2>مقدار کدام شاخص‌ها را وارد می‌کنید؟</h2>
                <p>یک یا چند شاخص را انتخاب کنید. با تغییر فیلترها، انتخاب‌هایتان حفظ می‌شوند.</p>
                <div className="row">
                  <label className="search">
                    <Search size={18} />
                    <input
                      aria-label="جست‌وجوی شاخص"
                      placeholder="جست‌وجوی شاخص، شناسه یا حوزه"
                      value={q}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <select aria-label="حوزه" value={unit} onChange={(e) => scope(e.target.value)}>
                    <option value="">همه حوزه‌ها</option>
                    {[
                      ...new Map(
                        items.map((n) => [n.scope, [n.unit, n.department].filter(Boolean).join(' · ')]),
                      ),
                    ].map(([id, title]) => (
                      <option key={id} value={id}>
                        {title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="row pills">
                  {freq.map((f) => (
                    <button
                      key={f}
                      aria-pressed={filters.includes(f)}
                      onClick={() => filter(toggle(filters, f))}
                    >
                      {filters.includes(f) && '✓ '}
                      {f}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      search('');
                      filter([]);
                      scope('');
                      limit(false);
                    }}
                  >
                    پاک کردن فیلترها
                  </button>
                </div>
                <div className="row tools">
                  <label>
                    <input
                      type="checkbox"
                      disabled={!shown.length}
                      checked={!!shown.length && shown.every((n) => selected.includes(n.id))}
                      onChange={(e) => {
                        reset();
                        const ids = shown.map((n) => n.id);
                        select(
                          e.target.checked
                            ? [...new Set([...selected, ...ids])]
                            : selected.filter((id) => !ids.includes(id)),
                        );
                      }}
                    />{' '}
                    همه نتایج ({fa(shown.length)})
                  </label>
                  <label>
                    <input type="checkbox" checked={only} onChange={() => limit(!only)} /> فقط انتخاب‌شده‌ها (
                    {fa(selected.length)})
                  </label>
                </div>
                <section>
                  {shown.map((n) => (
                    <label key={n.id} className={'item ' + (selected.includes(n.id) ? 'marked' : '')}>
                      <input
                        type="checkbox"
                        checked={selected.includes(n.id)}
                        onChange={() => {
                          reset();
                          select(toggle(selected, n.id));
                        }}
                      />
                      <strong>
                        {n.name}
                        <small>{n.code}</small>
                      </strong>
                      <span>
                        {n.unit}
                        <small>{[n.department, n.person].filter(Boolean).join(' · ')}</small>
                      </span>
                      <em>{n.f}</em>
                    </label>
                  ))}
                  {!shown.length && <p>موردی پیدا نشد. فیلترها را پاک کنید.</p>}
                </section>
              </>
            ) : step === 1 ? (
              <>
                <h2>برای چه بازه‌ای قالب می‌خواهید؟</h2>
                <p>
                  برای هر دوره‌ای که بخشی از آن در بازه قرار دارد، یک ردیف با تاریخ شروع همان دوره ساخته
                  می‌شود.
                </p>
                <div className="row dates">
                  <JalaliDatePicker label="از تاریخ" value={from} onChange={(v) => range(v, to)} />
                  <JalaliDatePicker label="تا تاریخ" value={to} onChange={(v) => range(from, v)} />
                </div>
                <div className="row pills">
                  {freq.slice(1).map((f, i) => (
                    <button key={f} onClick={() => range(bounds(today(), f).start, today())}>
                      {['این هفته', 'این ماه', 'این فصل', 'امسال'][i]}
                    </button>
                  ))}
                </div>
                {p.error ? (
                  <p role="alert">{p.error}</p>
                ) : (
                  <>
                    <section tabIndex={0}>
                      {p.groups.map((n) => (
                        <div className="line" key={n.id}>
                          <strong>
                            {n.name}
                            <small>{[n.unit, n.person, n.f].filter(Boolean).join(' · ')}</small>
                          </strong>
                          <span>
                            {n.days[0]} {n.days.length > 1 && ' تا ' + n.days.at(-1)}
                          </span>
                          <b>{fa(n.days.length)} ردیف</b>
                        </div>
                      ))}
                    </section>
                    <div className="notice">
                      <div>
                        قالب اکسل با {fa(p.rows.length)} ردیف
                        <small>
                          فقط ستون زرد «مقدار واقعی» را پر کنید. برای دوره‌های بدون داده، ردیف را حذف کنید.
                        </small>
                      </div>
                      <button className="primary" disabled={busy} onClick={() => download()}>
                        <Download />
                        {downloaded ? 'دانلود دوباره' : 'دانلود قالب'}
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : step === 2 ? (
              <>
                <h2>فایل تکمیل‌شده را بارگذاری کنید</h2>
                <p>
                  {fa(selected.length)} شاخص از {jal(from)} تا {jal(to)} انتخاب شده‌اند. بعد از انتخاب فایل،
                  بررسی به‌صورت خودکار شروع می‌شود.
                </p>
                <label
                  className="drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    load(e.dataTransfer.files[0]);
                  }}
                >
                  <UploadCloud size={42} />
                  <strong>{file || 'فایل اکسل را اینجا رها کنید'}</strong>
                  <small>xlsx · حداکثر ۲ مگابایت و ۵۰۰۰ ردیف</small>
                  <span className="primary">{file ? 'جایگزینی فایل' : 'انتخاب فایل'}</span>
                  <input
                    aria-label="فایل تکمیل‌شده"
                    disabled={busy}
                    type="file"
                    accept=".xlsx"
                    onChange={(e) => {
                      load(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button onClick={() => download()} disabled={busy}>
                  <Download /> دریافت مجدد قالب همین بازه
                </button>
              </>
            ) : (
              <>
                <h2>{bad.length ? 'این ردیف‌ها به اصلاح نیاز دارند' : 'مقادیر را قبل از ثبت بررسی کنید'}</h2>
                <p>
                  {file} · {fa(data.length - bad.length)} ردیف معتبر ·{' '}
                  {fa(data.length - bad.length - corrections)} جدید · {fa(corrections)} اصلاحی ·{' '}
                  {fa(bad.length)} خطا
                </p>
                {bad.length > 0 && (
                  <>
                    <p role="alert">در فایل اصلی، ردیف‌های زیر را اصلاح و فایل را دوباره بارگذاری کنید.</p>
                    <div className="tools row">
                      <label>
                        <input
                          type="checkbox"
                          checked={errOnly}
                          onChange={() => {
                            errors(!errOnly);
                            paginate(0);
                          }}
                        />{' '}
                        فقط خطاها
                      </label>
                      <button onClick={() => download(true)} disabled={busy}>
                        <Download />
                        گزارش خطاها
                      </button>
                    </div>
                  </>
                )}
                <section tabIndex={0} key={page}>
                  {list.slice(page * 40, page * 40 + 40).map((r) => (
                    <div key={r.line} className="line">
                      <strong>
                        ردیف {fa(r.line)} · {r.cells[1]}
                        <small>{r.cells.slice(2, 5).filter(Boolean).join(' · ')}</small>
                      </strong>
                      <span>
                        {r.previous !== undefined && <small>قبلی {fa(r.previous)}</small>}
                        <bdi>{r.cells[5] || 'خالی'}</bdi>
                      </span>
                      <b className={r.error ? 'red' : ''}>
                        {r.error || (r.previous === undefined ? 'جدید' : 'اصلاحی')}
                      </b>
                    </div>
                  ))}
                </section>
                {list.length > 40 && (
                  <div className="row">
                    <button disabled={!page} onClick={() => paginate(page - 1)}>
                      قبلی
                    </button>
                    {fa(page + 1)} از {fa(Math.ceil(list.length / 40))}
                    <button disabled={(page + 1) * 40 >= list.length} onClick={() => paginate(page + 1)}>
                      بعدی
                    </button>
                  </div>
                )}
                {!bad.length && corrections > 0 && (
                  <label>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={busy}
                      onChange={(e) => confirm(e.target.checked)}
                    />
                    اصلاح {fa(corrections)} مقدار قبلی را با حفظ سابقه تأیید می‌کنم
                  </label>
                )}
              </>
            )}
            {busy && <p role="status">در حال پردازش…</p>}
            {error && <p role="alert">{error}</p>}
          </article>
          <footer>
            {step > 0 && (
              <button disabled={busy} onClick={() => go(step - 1)}>
                <ArrowRight />
                بازگشت
              </button>
            )}
            <span>{fa(selected.length)} شاخص انتخاب شده</span>
            <button
              className="primary"
              disabled={
                busy ||
                !selected.length ||
                (step === 1 && !!p.error) ||
                (step === 2 && !data.length) ||
                (step === 3 && !bad.length && corrections > 0 && !confirmed)
              }
              onClick={next}
            >
              {
                [
                  'انتخاب بازه',
                  'بارگذاری فایل',
                  'بررسی فایل',
                  bad.length ? 'بارگذاری مجدد' : 'تأیید ثبت گروهی',
                ][step]
              }
              <ArrowLeft />
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
