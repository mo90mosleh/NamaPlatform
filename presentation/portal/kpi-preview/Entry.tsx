import { useState } from 'react';
import { Download, Upload, Save } from 'lucide-react';
import { readSheet } from 'read-excel-file/browser';
import write from 'write-excel-file/universal-single-thread';
import { JalaliDatePicker } from '../JalaliDatePicker';
import { isoToJalaliInput, jalaliInputToIso, normalizePersianDigits } from '../persian-dates';
import { templateRows, period, today, type Assignment, type Definition, type Measure } from './model';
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
  async function template() {
    const keys = new Set(selected);
    const output = [
      headers,
      ...templateRows(
        defs,
        allowed.filter((a) => keys.has(a.key)),
        from,
        to,
      ),
    ];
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
            a = allowed.find((a) => a.key === key),
            def = defs.find((d) => d.id === a?.kpi);
          const date = jalaliInputToIso(String(cells[4] ?? '')) ?? '',
            raw = normalizePersianDigits(String(cells[5] ?? '')).trim(),
            value = Number(raw),
            id = key + '|' + date;
          const message =
            !def ||
            !a ||
            cells[1] !== def.name ||
            cells[2] !== (a.label.split(' · ')[1] || a.label) ||
            String(cells[3] ?? '') !== (a.employee ? a.label.split(' · ')[0] : '')
              ? 'تخصیص نامعتبر یا غیرمجاز'
              : !date || date > today() || period(date, def.frequency) !== date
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
    <section className="review-entry">
      <div className="process-workspace-tabs">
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
          <div className="review-excel">
            <section className="panel padded">
              <h2>دریافت قالب اکسل</h2>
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
                      allowed.map((a) => [a.position || a.dept, a.label.split(' · ')[1] || a.label]),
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
                          .map((a) => [a.employee, a.label.split(' · ')[0]]),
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
                        {v.name} ({items.filter((a) => selected.includes(a.key)).length}/{items.length})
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
                  disabled={!selected.length || !rangeOK || busy}
                  onClick={() =>
                    void template().catch((e) => N(e instanceof Error ? e.message : 'ساخت قالب ممکن نشد.'))
                  }
                >
                  <Download size={16} />
                  دریافت قالب اکسل
                </button>
              </div>
              {!rangeOK && <p>بازه را حداکثر یک سال و تا امروز انتخاب کنید.</p>}
            </section>
            <section className="panel padded">
              <h2>بارگذاری فایل اکسل</h2>
              <p>
                فایل تکمیل‌شدهٔ قبلی را هم می‌توانید مستقیماً بررسی کنید. ثبت فقط در پیش‌نمایش انجام می‌شود.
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
            </section>
          </div>
          {review.length > 0 && (
            <>
              <h3>نتیجه اعتبارسنجی</h3>
              <p>
                مقادیر جدید {review.filter((r) => r.status === 'جدید').length} · مقادیر ثبت‌شده قبلی{' '}
                {review.filter((r) => r.status === 'قبلی').length} · ردیف‌های دارای خطا{' '}
                {review.filter((r) => r.status === 'خطا').length} · مجموع ردیف‌ها {review.length}
              </p>
              <div className="panel table-wrap">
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
        <>
          <form
            className="panel kpi-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!d || !key || !when || when > today() || !value.trim() || !Number.isFinite(Number(value)))
                return;
              const date = period(when, d.frequency);
              save([
                {
                  key,
                  period: date,
                  value: Number(value),
                  note: memo,
                  history: existing
                    ? [...(existing.history ?? []), { value: existing.value, note: existing.note }]
                    : [],
                },
              ]);
              M('');
              N('مقدار در پیش‌نمایش ثبت شد.');
              V('');
            }}
          >
            <label>
              شاخص
              <select
                required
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
              <input type="number" step="any" value={value} required onChange={(e) => V(e.target.value)} />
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
            <button className="primary" disabled={!key || !when || when > today()}>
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
      <p role="status">{note}</p>
    </section>
  );
}
