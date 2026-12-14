import { useContext } from 'react';
import { PeriodTargets, assignmentTarget } from './targets';
import {
  applicable,
  eligibleKrs,
  period,
  previous,
  series,
  type Definition,
  type Measure,
  type Widget,
} from './model';
import { useLayoutEffect, useRef, useState } from 'react';
import { Chart as MonitoringPlot } from '../KpiMonitoring';
import { isoToJalaliInput } from '../persian-dates';
const fmt = (v: number) => v.toLocaleString('fa-IR', { maximumFractionDigits: 1 });
type Props = {
  w: Widget;
  defs: Definition[];
  rows: Measure[];
  role: string;
  okr: boolean;
  maximized?: boolean;
  from?: string;
  to?: string;
};
export function Chart({ w, defs, rows, role, okr, from, to, maximized }: Props) {
  const targets = useContext(PeriodTargets);
  const plot = useRef<SVGSVGElement>(null);
  const [height, setHeight] = useState(151);
  useLayoutEffect(() => {
    const svg = plot.current;
    if (!svg || !maximized) return;
    const observer = new ResizeObserver(([{ contentRect: r }]) => {
      if (r.width) setHeight(Math.max(125, Math.round((425 * r.height) / r.width)));
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [maximized, w.family, from, to]);
  const bottom = (maximized ? height : 151) - 26,
    span = bottom - 27;

  const [ink, bar] =
    w.theme === 'forest'
      ? ['#267452', '#63994c']
      : w.theme === 'sunset'
        ? ['#af492e', '#b87b29']
        : ['#2669a7', '#1a8391'];
  const d = defs.find((v) => v.id === w.a.split('/')[0])!,
    other = defs.find((v) => v.id === w.b.split('/')[0]);
  if (w.family === 'combo' && other?.frequency !== d.frequency)
    return <p className="kp-empty">برای ادامه، در ویرایش نمودار دو شاخص با تناوب یکسان انتخاب کنید.</p>;
  const a = series(w.a, rows, from, to).filter((r) => period(r.period, d.frequency) === r.period),
    b =
      w.family === 'combo'
        ? series(w.b, rows, from, to).filter((r) => period(r.period, d.frequency) === r.period)
        : [],
    last = a.at(-1);
  const overlay =
    w.target === 'manual'
      ? w.manual
      : w.target === 'kr'
        ? eligibleKrs(okr, role, d.id).find((k) => k.id === w.kr)?.value
        : undefined;
  if (!last && !b.length)
    return <p className="kp-empty">برای این تخصیص در بازه انتخابی مقداری ثبت نشده است.</p>;
  if (w.family === 'card' || w.family === 'gauge') {
    if (!last) return null;
    const periodic = assignmentTarget(targets, w.a, last.period);
    const direction =
      periodic && overlay === undefined
        ? periodic.direction === 'HIGHER'
          ? 'higher'
          : 'lower'
        : d.direction;
    const target = overlay ?? periodic?.value ?? applicable(w.a, last.period),
      prior = series(w.a, rows).find((r) => r.period === previous(last.period, d.frequency));
    const achievement =
      target !== undefined && target > 0 && last.value >= 0 && direction !== 'unknown'
        ? direction === 'higher'
          ? last.value / target
          : last.value > 0
            ? target / last.value
            : undefined
        : undefined;
    return (
      <div className="kp-metric">
        <small>
          {isoToJalaliInput(last.period)} · {d.frequency}
        </small>
        <strong>
          {fmt(last.value)} <small>{d.unit}</small>
        </strong>
        {w.family === 'gauge' &&
          (achievement === undefined ? (
            <p>مبنای معتبر برای درجه‌سنج موجود نیست.</p>
          ) : (
            <div className="kp-gauge" aria-label="درصد تحقق نسبت به هدف">
              <i style={{ width: Math.min(100, (achievement * 100) / 1.5) + '%' }} />
              <b title="هدف ۱۰۰٪" />
            </div>
          ))}
        <dl>
          <div>
            <dt>هدف</dt>
            <dd>{target === undefined ? 'تعیین نشده' : fmt(target)}</dd>
          </div>
          <div>
            <dt>تحقق</dt>
            <dd>{achievement === undefined ? '—' : fmt(100 * achievement) + '٪'}</dd>
          </div>
        </dl>
        <span
          className={
            'badge ' +
            (achievement === undefined ? 'neutral' : achievement >= 1 ? 'status-ready' : 'status-gap')
          }
        >
          {achievement === undefined ? 'وضعیت نامشخص' : achievement >= 1 ? 'محقق شده' : 'زیر هدف'}
        </span>
        {w.family === 'card' && (
          <small>
            تغییر نسبت به دوره قبل: {prior ? fmt(last.value - prior.value) + ' ' + d.unit : 'داده موجود نیست'}
          </small>
        )}
      </div>
    );
  }
  if (
    !maximized &&
    (w.family === 'line' || w.family === 'bar') &&
    overlay === undefined &&
    (w.family === 'bar' || a.every((r, i) => !i || previous(r.period, d.frequency) === a[i - 1].period))
  ) {
    return (
      <MonitoringPlot
        kpi={{
          ...d,
          formula_text: d.formula,
          target_value: null,
          readiness_status: d.readiness,
          data_source: d.source,
        }}
        card={{ id: w.id, kpiId: d.id, kind: w.family, theme: w.theme, labels: w.labels }}
        targets={[]}
        krReferences={[]}
        rows={a.map((r) => ({
          kpiId: d.id,
          date: r.period,
          revisions: [{ value: r.value, note: '', actor: '', savedAt: r.period }],
        }))}
      />
    );
  }
  const dates = [...new Set([...a, ...b].map((r) => r.period))].sort();
  const timeline = [dates.at(-1)!];
  while (timeline[0] > dates[0]) timeline.unshift(previous(timeline[0], d.frequency));
  const combo = w.family === 'combo',
    dual = combo && d.unit !== other?.unit;
  const scale = (values: number[]) => {
    const lo = Math.min(0, ...values),
      hi = Math.max(0, ...values);
    return { lo, hi: hi === lo ? lo + 1 : hi };
  };
  const axis = scale([
    ...a.map((r) => r.value),
    ...(combo && !dual ? b.map((r) => r.value) : []),
    ...(!combo && overlay !== undefined ? [overlay] : []),
  ]);
  const second = dual ? scale(b.map((r) => r.value)) : axis;
  const x = (i: number) => 46 + ((i + 0.5) * 325) / timeline.length,
    y = (v: number, s = axis) => bottom - (span * (v - s.lo)) / (s.hi - s.lo);
  function lines(values: Measure[], s: typeof axis) {
    const map = new Map(values.map((r) => [r.period, r.value]));
    let connected = false;
    const commands = timeline.map((date, i) => {
      const v = map.get(date);
      if (v === undefined) {
        connected = false;
        return '';
      }
      const cmd = (connected ? 'L' : 'M') + x(i) + ' ' + y(v, s);
      connected = true;
      return cmd;
    });
    return (
      <>
        <path d={commands.join(' ')} fill="none" stroke={ink} strokeWidth="2.5" />
        {values.map((r) => (
          <circle key={r.period} cx={x(timeline.indexOf(r.period))} cy={y(r.value, s)} r="3.3" fill={ink}>
            <title>
              {isoToJalaliInput(r.period)} · {fmt(r.value)}
            </title>
          </circle>
        ))}
      </>
    );
  }
  return (
    <figure className="kp-figure">
      {combo && (
        <figcaption>
          {d.name} · {d.unit}
          {combo && other && (
            <span>
              {' '}
              ━ {other.name} · {other.unit}
            </span>
          )}
        </figcaption>
      )}
      <svg
        ref={plot}
        viewBox={`0 0 425 ${bottom + 26}`}
        role="img"
        aria-label={d.name + ' · ' + d.frequency}
        direction="ltr"
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <path d={'M45 ' + (bottom - f * span) + 'h327'} stroke="#dce4e7" />
            <text x="40" y={bottom + 3 - f * span} textAnchor="end">
              {fmt(axis.lo + f * (axis.hi - axis.lo))}
            </text>
            {dual && (
              <text x="377" y={bottom + 3 - f * span}>
                {fmt(second.lo + f * (second.hi - second.lo))}
              </text>
            )}
          </g>
        ))}
        {w.family === 'line'
          ? lines(a, axis)
          : a.map((r) => {
              const width = Math.min(24, 240 / timeline.length);
              return (
                <rect
                  key={r.period}
                  x={x(timeline.indexOf(r.period)) - width / 2}
                  y={Math.min(y(0), y(r.value))}
                  width={width}
                  height={Math.abs(y(r.value) - y(0))}
                  fill={bar}
                >
                  <title>
                    {isoToJalaliInput(r.period)} · {fmt(r.value)}
                  </title>
                </rect>
              );
            })}
        {combo && lines(b, second)}
        {!combo && overlay !== undefined && (
          <path d={'M45 ' + y(overlay) + 'h327'} stroke="#b65c39" strokeDasharray="5 3" />
        )}
        {w.labels !== false &&
          timeline.length <= 8 &&
          a.map((r) => (
            <text
              key={r.period}
              textAnchor="middle"
              x={x(timeline.indexOf(r.period))}
              y={y(r.value, axis) - 7}
            >
              {fmt(r.value)}
            </text>
          ))}
        {timeline.map(
          (date, i) =>
            (i === 0 ||
              i === timeline.length - 1 ||
              (timeline.length > 4 && i === Math.floor(timeline.length / 2))) && (
              <text key={date} x={x(i)} y={bottom + 21} textAnchor="middle">
                {isoToJalaliInput(date)}
              </text>
            ),
        )}
      </svg>
      <small>
        {d.frequency}
        {!combo && overlay !== undefined ? ' · خط هدف ' + fmt(overlay) : ''}
      </small>
    </figure>
  );
}
