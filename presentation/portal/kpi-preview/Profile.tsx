import { useContext } from 'react';
import { PeriodTargets, assignmentTarget } from './targets';
import { useState } from 'react';
import { ChartNoAxesCombined, Sparkles } from 'lucide-react';

import { series, applicable, type Definition, type Measure, type Assignment } from './model';
import { isoToJalaliInput } from '../persian-dates';
export function Profile({
  d,
  allowed,
  rows,
  suggest,
}: {
  d: Definition;
  allowed: Assignment[];
  rows: Measure[];

  suggest: (key: string) => void;
}) {
  const targets = useContext(PeriodTargets);
  const [selection, S] = useState('');
  const key = allowed.find((a) => a.key === selection)?.key ?? allowed[0]?.key ?? '';
  return (
    <section className="panel padded review-history">
      <h2>آخرین مقدار ثبت‌شده</h2>{' '}
      <select aria-label="تخصیص برای مشاهده" value={key} onChange={(e) => S(e.target.value)}>
        {allowed.map((a) => (
          <option key={a.key} value={a.key}>
            {a.label}
          </option>
        ))}
      </select>
      <p>
        {series(key, rows).at(-1)?.value ?? '—'} {d.unit}
      </p>
      <div className="kpi-actions">
        <a href="#/kpis">داشبورد شاخص‌ها</a>{' '}
        <button
          title="برای این تخصیص، نمایش مناسب را ببینید و به داشبورد اضافه کنید"
          className="primary kp-suggest"
          disabled={!key}
          onClick={() => suggest(key)}
        >
          <ChartNoAxesCombined size={19} />
          <Sparkles size={12} />
          نمودار پیشنهادی
        </button>
      </div>{' '}
      <div className="table-wrap">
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
                  <td data-label="دوره گزارش">{isoToJalaliInput(r.period)}</td>
                  <td data-label="مقدار واقعی">
                    {r.value} {d.unit}
                  </td>
                  <td data-label="هدف همان دوره">
                    {assignmentTarget(targets, key, r.period)?.value ?? applicable(key, r.period) ?? '—'}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {!series(key, rows).length && <p>برای این تخصیص اندازه‌گیری ثبت نشده است.</p>}
      </div>
    </section>
  );
}
