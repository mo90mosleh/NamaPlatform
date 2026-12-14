import { useState } from 'react';
import { ChartNoAxesCombined, Sparkles, Pencil } from 'lucide-react';
import { Modal } from '../Modal';
import {
  frequencies,
  units,
  positions,
  series,
  applicable,
  type Definition,
  type Measure,
  type Assignment,
} from './model';
import { isoToJalaliInput } from '../persian-dates';
export function Profile({
  d,
  allowed,
  rows,
  edit,
  save,
  suggest,
  back,
}: {
  d: Definition;
  allowed: Assignment[];
  rows: Measure[];
  edit: boolean;
  save: (d: Definition) => void;
  suggest: (key: string) => void;
  back: () => void;
}) {
  const [draft, D] = useState<Definition | null>(null),
    [selection, S] = useState('');
  const key = allowed.find((a) => a.key === selection)?.key ?? allowed[0]?.key ?? '';
  return (
    <section className="kp-section">
      <header>
        <div>
          <button className="text-button" onClick={back}>
            بازگشت به فهرست
          </button>
          <h2>{d.name}</h2>
          <small dir="ltr">{d.code}</small>
        </div>
        {edit && (
          <button className="primary" onClick={() => D({ ...d })}>
            <Pencil size={16} />
            ویرایش شاخص
          </button>
        )}
      </header>
      <dl>
        {Object.entries({
          'تعریف شاخص': d.description,
          'فرمول محاسبه': d.formula,
          'تناوب گزارش': d.frequency,
          'واحد سنجش': d.unit,
          'منبع داده': d.source,
          'آمادگی داده': d.readiness,
        }).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <h3>تخصیص‌ها و سوابق عملکرد</h3>
      <select aria-label="تخصیص برای مشاهده" value={key} onChange={(e) => S(e.target.value)}>
        {allowed.map((a) => (
          <option key={a.key} value={a.key}>
            {a.label}
          </option>
        ))}
      </select>
      <div className="kp-table">
        <table>
          <thead>
            <tr>
              <th>دوره گزارش</th>
              <th>مقدار واقعی</th>
              <th>هدف همان دوره</th>
            </tr>
          </thead>
          <tbody>
            {series(key, rows)
              .reverse()
              .map((r) => (
                <tr key={r.period}>
                  <td>{isoToJalaliInput(r.period)}</td>
                  <td>
                    {r.value} {d.unit}
                  </td>
                  <td>{applicable(key, r.period) ?? '—'}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {!series(key, rows).length && <p>برای این تخصیص اندازه‌گیری ثبت نشده است.</p>}
      </div>
      <footer>
        <button className="primary kp-suggest" disabled={!key} onClick={() => suggest(key)}>
          <ChartNoAxesCombined size={19} />
          <Sparkles size={12} />
          نمودار پیشنهادی
        </button>
      </footer>
      {draft && (
        <Modal label="ویرایش شاخص" className="panel kp-dialog" onClose={() => D(null)}>
          <h2>ویرایش شاخص</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.links.length) {
                save(draft);
                D(null);
              }
            }}
          >
            <div className="kp-form">
              {(
                [
                  ['name', 'نام شاخص'],
                  ['code', 'کد شاخص'],
                  ['description', 'تعریف شاخص'],
                  ['formula', 'فرمول محاسبه'],
                  ['unit', 'واحد سنجش'],
                  ['source', 'منبع داده'],
                ] as const
              ).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input required value={draft[k]} onChange={(e) => D({ ...draft, [k]: e.target.value })} />
                </label>
              ))}
              <label>
                تناوب گزارش
                <select
                  required
                  value={draft.frequency}
                  onChange={(e) => D({ ...draft, frequency: e.target.value as Definition['frequency'] })}
                >
                  {frequencies.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                آمادگی داده
                <select value={draft.readiness} onChange={(e) => D({ ...draft, readiness: e.target.value })}>
                  {['آماده پایش', 'در انتظار داده'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                سطح تخصیص
                <select
                  value={draft.kind}
                  onChange={(e) =>
                    D({
                      ...draft,
                      kind: e.target.value as Definition['kind'],
                      links: e.target.value === 'organization' ? ['org'] : [],
                    })
                  }
                >
                  <option value="position">سمت سازمانی</option>
                  <option value="department">دپارتمان</option>
                  <option value="organization">کل سازمان</option>
                </select>
              </label>
            </div>
            <fieldset>
              <legend>تخصیص‌های شاخص</legend>
              {(draft.kind === 'position'
                ? positions.map((p) => [p.id, p.title])
                : draft.kind === 'department'
                  ? Object.entries(units)
                  : [['org', 'کل سازمان']]
              ).map(([id, label]) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={draft.links.includes(id)}
                    onChange={(e) =>
                      D({
                        ...draft,
                        links: e.target.checked ? [...draft.links, id] : draft.links.filter((l) => l !== id),
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <footer>
              <button className="primary" disabled={!draft.links.length}>
                ذخیره تغییرات
              </button>
              <button type="button" className="secondary" onClick={() => D(null)}>
                انصراف
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </section>
  );
}
