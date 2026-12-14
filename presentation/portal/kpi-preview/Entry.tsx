import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { readSheet } from 'read-excel-file/browser';
import write from 'write-excel-file/universal-single-thread';
import { JalaliDatePicker } from '../JalaliDatePicker';
import { isoToJalaliInput, jalaliInputToIso, normalizePersianDigits } from '../persian-dates';
import { offset, period, today, type Assignment, type Definition, type Measure } from './model';
const headers = ['شناسه تخصیص', 'شاخص', 'سمت یا دپارتمان', 'شخص', 'دوره شمسی', 'مقدار واقعی'];
type Review = Measure & { line: number; status: 'جدید' | 'قبلی' | 'خطا'; message: string };
async function download(name: string, data: (string | number)[][]) {
  const url = URL.createObjectURL(await write(data).toBlob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function Entry({
  defs,
  allowed,
  rows,
  save,
}: {
  defs: Definition[];
  allowed: Assignment[];
  rows: Measure[];
  save: (batch: Measure[]) => void;
}) {
  const [bulk, B] = useState(false),
    [selected, S] = useState([allowed[0]?.key ?? '']),
    [kid, K] = useState(allowed[0]?.kpi ?? ''),
    [key, A] = useState(allowed[0]?.key ?? ''),
    [from, F] = useState(period(today(), 'ماهانه')),
    [to, T] = useState(today()),
    [value, V] = useState(''),
    [review, R] = useState<Review[]>([]),
    [note, N] = useState(''),
    [busy, Y] = useState(false);
  const visible = defs.filter((d) => allowed.some((a) => a.kpi === d.id)),
    d = visible.find((v) => v.id === kid),
    group = allowed.filter((a) => a.kpi === kid);
  function clear() {
    R([]);
    N('');
  }
  const rangeOK =
    from && to && from <= to && to <= today() && Date.parse(to) - Date.parse(from) <= 366 * 86400000;
  async function template() {
    const output: (string | number)[][] = [headers];
    for (const a of allowed.filter((a) => selected.includes(a.key))) {
      const def = defs.find((v) => v.id === a.kpi)!;
      for (let date = from; date <= to; date = offset(date, 1))
        if (period(date, def.frequency) === date)
          output.push([
            a.key,
            def.name,
            a.label.split(' · ')[1] || a.label,
            a.employee ? a.label.split(' · ')[0] : '',
            isoToJalaliInput(date),
            '',
          ]);
    }
    if (output.length === 1) {
      N('در این بازه دوره‌ای برای تخصیص انتخابی آغاز نمی‌شود.');
      return;
    }
    await download('nama-template.xlsx', output);
  }
  async function upload(file: File) {
    clear();
    Y(true);
    try {
      if (file.size > 2e6) throw Error('حداکثر حجم فایل ۲ مگابایت است.');
      const [head, ...lines] = await readSheet(file);
      if (head?.join('|') !== headers.join('|') || lines.length > 5000)
        throw Error('ساختار فایل یا تعداد ردیف‌ها معتبر نیست.');
      const seen = new Set<string>();
      R(
        lines.map((cells, index) => {
          const key = String(cells[0] ?? ''),
            a = allowed.find((a) => a.key === key && selected.includes(key)),
            def = defs.find((d) => d.id === a?.kpi);
          const date = jalaliInputToIso(String(cells[4] ?? '')) ?? '',
            raw = normalizePersianDigits(String(cells[5] ?? '')).trim(),
            value = Number(raw),
            id = key + '|' + date;
          const message = !def
            ? 'تخصیص خارج از انتخاب یا مجوز'
            : !date || date < from || date > to || period(date, def.frequency) !== date
              ? 'دوره نامعتبر'
              : !raw || !Number.isFinite(value)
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
    <section className="kp-section">
      <div className="tabs">
        {['ثبت تکی', 'ورود گروهی از اکسل'].map((t, i) => (
          <button
            className={bulk === !!i ? 'active' : ''}
            key={t}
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
          <h3>قالب ورود عملکرد</h3>
          <div className="kp-inline">
            <JalaliDatePicker
              label="از تاریخ"
              value={from}
              onChange={(v) => {
                F(v);
                clear();
              }}
            />
            <JalaliDatePicker
              label="تا تاریخ"
              value={to}
              onChange={(v) => {
                T(v);
                clear();
              }}
            />
          </div>
          <div className="kp-choices">
            {visible.map((def) => (
              <details key={def.id} open={def.id === kid}>
                <summary>{def.name}</summary>
                <label>
                  <input
                    type="checkbox"
                    checked={allowed.filter((a) => a.kpi === def.id).every((a) => selected.includes(a.key))}
                    onChange={(e) => {
                      S([
                        ...selected.filter((k) => !k.startsWith(def.id + '/')),
                        ...(e.target.checked
                          ? allowed.filter((a) => a.kpi === def.id).map((a) => a.key)
                          : []),
                      ]);
                      clear();
                    }}
                  />
                  همه تخصیص‌های مجاز
                </label>
                {allowed
                  .filter((a) => a.kpi === def.id)
                  .map((a) => (
                    <label key={a.key}>
                      <input
                        type="checkbox"
                        checked={selected.includes(a.key)}
                        onChange={(e) => {
                          S(e.target.checked ? [...selected, a.key] : selected.filter((k) => k !== a.key));
                          clear();
                        }}
                      />
                      {a.label}
                    </label>
                  ))}
              </details>
            ))}
          </div>
          <div className="kp-inline">
            <button
              className="secondary"
              disabled={!selected.length || !rangeOK || busy}
              onClick={() => void template().catch(() => N('ساخت قالب ممکن نشد.'))}
            >
              <Download size={16} />
              دریافت قالب اکسل
            </button>
            <label className="secondary">
              <Upload size={16} />
              بارگذاری فایل تکمیل‌شده
              <input
                aria-label="فایل تکمیل‌شده"
                type="file"
                accept=".xlsx"
                disabled={!selected.length || !rangeOK || busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {!rangeOK && <p>بازه را حداکثر یک سال و تا امروز انتخاب کنید.</p>}
          {review.length > 0 && (
            <>
              <h3>نتیجه اعتبارسنجی</h3>
              <p>
                مقادیر جدید {review.filter((r) => r.status === 'جدید').length} · مقادیر ثبت‌شده قبلی{' '}
                {review.filter((r) => r.status === 'قبلی').length} · ردیف‌های دارای خطا{' '}
                {review.filter((r) => r.status === 'خطا').length} · مجموع ردیف‌ها {review.length}
              </p>
              <div className="kp-table">
                <table>
                  <thead>
                    <tr>
                      {['ردیف', 'تخصیص', 'دوره', 'مقدار', 'نتیجه'].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {review.map((r) => (
                      <tr key={r.line}>
                        <td>{r.line}</td>
                        <td>{r.key}</td>
                        <td>{isoToJalaliInput(r.period)}</td>
                        <td>{Number.isFinite(r.value) ? r.value : '—'}</td>
                        <td>{r.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="kp-inline">
                <button
                  className="secondary"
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
                    !review.some((r) => r.status === 'جدید') || review.some((r) => r.status === 'خطا')
                  }
                  onClick={() => {
                    save(review.filter((r) => r.status === 'جدید'));
                    R([]);
                    N('ردیف‌های جدید در پیش‌نمایش ثبت شدند.');
                  }}
                >
                  تأیید ورود آزمایشی
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <form
          className="kp-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!d || !key || !to || to > today()) return;
            const date = period(to, d.frequency);
            if (rows.some((r) => r.key === key && r.period === date)) {
              N('این دوره قبلاً ثبت شده است.');
              return;
            }
            save([{ key, period: date, value: Number(value) }]);
            N('مقدار در پیش‌نمایش ثبت شد.');
            V('');
          }}
        >
          <label>
            شاخص
            <select
              value={kid}
              onChange={(e) => {
                K(e.target.value);
                A(allowed.find((a) => a.kpi === e.target.value)!.key);
                clear();
              }}
            >
              {visible.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {d?.kind === 'position' ? 'شخص و سمت' : 'تخصیص سازمانی'}
            <select
              value={key}
              onChange={(e) => {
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
          <JalaliDatePicker label="تاریخ دوره" value={to} onChange={T} />
          <label>
            مقدار واقعی ({d?.unit})
            <input type="number" step="any" value={value} required onChange={(e) => V(e.target.value)} />
          </label>
          <small>
            دوره {d?.frequency} · {d && to ? isoToJalaliInput(period(to, d.frequency)) : '—'}
          </small>
          <button className="primary" disabled={!to || to > today()}>
            ثبت مقدار آزمایشی
          </button>
        </form>
      )}
      <p role="status">{note}</p>
    </section>
  );
}
