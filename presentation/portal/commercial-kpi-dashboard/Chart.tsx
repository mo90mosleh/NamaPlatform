import { chartPalettes, normalizedChartPalette } from './palettes';
import { useContext } from 'react';
import { PeriodTargets, assignmentTarget } from './targets';
import { evaluateKpiAchievement } from '../kpi-targets';
import {
  eligibleKrs,

  previous,
  series,
  type Definition,
  type Measure,
  type Widget,
} from './model';
import { useLayoutEffect, useRef, useState } from 'react';
import { measurementPeriod } from '../kpi-periods';
import type { OkrPortfolio } from '../okr/model';
import { isoToJalaliInput } from '../persian-dates';
const monthOnly = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {month:'long', timeZone:'UTC'});
const isMonthly = (frequency: string) => /ماهانه|monthly/i.test(frequency);
const fullPeriodLabel = (iso: string, frequency: string) =>
  /روزانه|daily/i.test(frequency) ? isoToJalaliInput(iso) : measurementPeriod(iso, frequency).label;
const fmt = (v: number) => v.toLocaleString('fa-IR', { maximumFractionDigits: 1 });
type Props = {
  w: Widget;
  defs: Definition[];
  rows: Measure[];
  okr?: OkrPortfolio;
  maximized?: boolean;
  from?: string;
  to?: string;
};
export function SeriesTitle({primary, secondary, theme}: {primary:Definition; secondary?:Definition; theme?:string}) {
  if (!secondary) return <>{primary.name}{primary.unit && ' (' + primary.unit + ')'}</>;
  const palette = chartPalettes[normalizedChartPalette(theme)];
  return <span className="kp-series-title">{[primary,secondary].map((k,i)=>
    <span key={i} title={k.name + ' ' + k.unit}><i aria-hidden="true" style={{background:i?palette.line:palette.bar}}/>{k.name}{k.unit&&' ('+k.unit+')'}</span>
  )}</span>;
}
export function Chart({ w, defs, rows, okr, from, to, maximized }: Props) {
  const targets = useContext(PeriodTargets);
  const plot = useRef<SVGSVGElement>(null);
  const [frame,setFrame]=useState({width:425,height:151});
  useLayoutEffect(() => {
    const svg = plot.current;
    if (!svg) return;
    const observer = new ResizeObserver(([{ contentRect: r }]) => {
      if (r.width && r.height) {
        const width=Math.max(180,Math.min(600,Math.round(r.width)));
        const height=Math.max(100,Math.round(width*r.height/r.width));
        setFrame(old=>old.width===width&&old.height===height?old:{width,height});
      }
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [maximized, w.family, from, to, rows, w.a, w.b]);
  const plotWidth=frame.width-100;
  const bottom = frame.height - 26,
    span = bottom - 27;

  const theme = normalizedChartPalette(w.theme);
  const palette = chartPalettes[theme];
  const { line: ink, bar, goal } = palette;
  const newTheme = theme === 'graphite';
  const d = defs.find((v) => v.id === w.a.split('/')[0])!,
    other = defs.find((v) => v.id === w.b.split('/')[0]);
  if (w.family === 'combo' && other?.frequency !== d.frequency)
    return <p className="kp-empty">برای ادامه، در ویرایش نمودار دو شاخص با تناوب یکسان انتخاب کنید.</p>;
  const a = series(w.a, rows, from, to),
    b =
      w.family === 'combo'
        ? series(w.b, rows, from, to)
        : [],
    last = a.at(-1);
  const overlay =
    w.target === 'manual'
      ? w.manual
      : w.target === 'kr'
        ? eligibleKrs(okr, d.id).find((k) => k.id === w.kr)?.value
        : undefined;
  if (!last && !b.length)
    return <p className="kp-empty">برای این تخصیص در بازه انتخابی مقداری ثبت نشده است.</p>;
  if (w.family === 'card' || w.family === 'gauge') {
    if (!last) return null;
    const periodic = w.target === 'period' ? assignmentTarget(targets, w.a, last.period) : undefined;
    const target = overlay ?? periodic?.value;
    const direction = periodic?.direction ?? (d.direction === 'higher' ? 'HIGHER' : d.direction === 'lower' ? 'LOWER' : undefined);
    const prior = series(w.a, rows).find((r) => r.period === previous(last.period, d.frequency));
    const result = target === undefined || !direction ? null : evaluateKpiAchievement(last.value, {value: target, direction, source: 'period'});
    // Comparison works at zero and with signed results. Don't imply a meaningful ratio on a nonpositive denominator.
    const percent = target !== undefined && target > 0 && last.value >= 0 ? result?.percent ?? null : null;
    const difference = prior ? last.value - prior.value : 0;
    const comparisonUnit = d.unit === 'درصد' ? 'واحد درصد' : d.unit;
    const comparison = !prior ? 'برای دورهٔ قبل داده‌ای ثبت نشده است.'
      : !difference ? 'نسبت به دورهٔ قبل تغییری نکرده است.'
      : Math.abs(difference).toLocaleString('fa-IR', { maximumSignificantDigits: 6 }) +
        (comparisonUnit ? ' ' + comparisonUnit : '') +
        (difference > 0 ? ' بیشتر' : ' کمتر') + ' از دورهٔ قبل';
    return (
      <div className="kp-metric">
        <small className="kp-metric-period">
          {fullPeriodLabel(last.period, d.frequency)} · {d.frequency}
        </small>
        <strong style={newTheme ? { color: ink } : undefined}>
          {fmt(last.value)} <small>{d.unit}</small>
        </strong>
        {w.family === 'gauge' &&
          (percent === null ? (
            <p>مبنای معتبر برای درجه‌سنج موجود نیست.</p>
          ) : (
            <div className="kp-gauge" aria-label="درصد تحقق نسبت به هدف">
              <i style={{ width: Math.min(100, percent / 1.5) + '%', background: newTheme ? bar : undefined }} />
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
            <dd>{percent === null ? '—' : fmt(percent) + '٪'}</dd>
          </div>
        </dl>
        <span
          className={
            'badge ' +
            (!result ? 'neutral' : result.achieved ? 'status-ready' : 'status-gap')
          }
        >
          {!result ? (target === undefined ? 'بدون هدف' : 'جهت مطلوب نامشخص') : result.achieved ? 'محقق شده' : 'محقق نشده'}
        </span>
        {w.family === 'card' && (
          <small className="kp-metric-change">
            {comparison}
          </small>
        )}
      </div>
    );
  }
  const timeline = [...new Set([...a, ...b].map((r) => r.period))].sort();
  const periodIndex = new Map(timeline.map(date => [date, measurementPeriod(date, d.frequency).index]));
  const firstIndex = periodIndex.get(timeline[0])!, lastIndex = periodIndex.get(timeline.at(-1)!)!;
  const positions = new Map(timeline.map((date,i)=>[date,i]));
  const combo = w.family === 'combo',
    dual = combo && d.unit.trim() !== other?.unit.trim();
  const periodGoals = !combo && w.target === 'period'
    ? timeline.flatMap((date, index) => {
        const match = assignmentTarget(targets, w.a, date);
        return match ? [{date, index, value: match.value}] : [];
      }) : [];
  const scale = (values: number[]) => {
    const lo = Math.min(0, ...values),
      hi = Math.max(0, ...values);
    return { lo, hi: hi === lo ? lo + 1 : hi };
  };
  const axis = scale([
    ...a.map((r) => r.value),
    ...(combo && !dual ? b.map((r) => r.value) : []),
    ...(!combo && overlay !== undefined ? [overlay] : []),
    ...periodGoals.map(entry => entry.value),
  ]);
  const second = dual ? scale(b.map((r) => r.value)) : axis;
  const x = (i: number) => 46 + ((periodIndex.get(timeline[i])! - firstIndex + 0.5) * plotWidth) / (lastIndex-firstIndex+1),
    y = (v: number, s = axis) => bottom - (span * (v - s.lo)) / (s.hi - s.lo);
  const periodLabels = timeline.map(date => fullPeriodLabel(date, d.frequency));
  const monthLabels = isMonthly(d.frequency) && new Set(timeline.map(date => isoToJalaliInput(date).split('/')[0])).size === 1
    ? timeline.map(date => monthOnly.format(new Date(date + 'T00:00:00Z'))) : null;
  const minGap = timeline.reduce((gap, _, i) => i ? Math.min(gap, x(i) - x(i - 1)) : gap, Infinity);
  // Fit longer period labels first. Compact same-year months if a full YYYY label would overlap.
  const labelWidth = (text: string) => 6 * [...text].length + 4;
  const labels = monthLabels && periodLabels.some(label => labelWidth(label) > minGap) ? monthLabels : periodLabels;
  const axisLabels = new Set<number>();
  let rightEdge = -Infinity;
  for (const [i, label] of labels.entries()) {
    const half = labelWidth(label) / 2;
    const lastLeft = x(labels.length - 1) - labelWidth(labels.at(-1)!) / 2;
    if (i === labels.length - 1 || (x(i) - half >= rightEdge && x(i) + half <= lastLeft)) {
      axisLabels.add(i);
      rightEdge = x(i) + half;
    }
  }
  function lines(values: Measure[], s: typeof axis, definition: Definition) {
    const map = new Map(values.map((r) => [r.period, r.value]));
    let connected = false;
    const commands = timeline.map((date, i) => {
      const v = map.get(date);
      if (v === undefined) {
        connected = false;
        return '';
      }
      const adjacent = i > 0 && periodIndex.get(date)! - periodIndex.get(timeline[i-1])! === 1;
      const cmd = (connected && adjacent ? 'L' : 'M') + x(i) + ' ' + y(v, s);
      connected = true;
      return cmd;
    });
    return (
      <>
        <path d={commands.join(' ')} fill="none" stroke={ink} strokeWidth="2.5" />
        {values.map((r) => (
          <circle key={r.period} cx={x(positions.get(r.period)!)} cy={y(r.value, s)} r="3.3" fill={ink}>
            <title>
              {definition.name} · {fullPeriodLabel(r.period, d.frequency)} · {fmt(r.value)} {definition.unit}
            </title>
          </circle>
        ))}
      </>
    );
  }
  return (
    <figure className="kp-figure">

      <svg
        ref={plot}
        viewBox={`0 0 ${frame.width} ${bottom + 26}`}
        role="img"
        aria-label={(combo && other ? [d,other].map(k=>k.name+' '+k.unit).join(' · ') : d.name) + ' · ' + d.frequency}
        direction="ltr"
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <path d={'M45 ' + (bottom - f * span) + 'h' + plotWidth} stroke="#dce4e7" />
            <text x="40" y={bottom + 3 - f * span} textAnchor="end">
              {fmt(axis.lo + f * (axis.hi - axis.lo))}
            </text>
            {dual && (
              <text x={frame.width-48} y={bottom + 3 - f * span}>
                {fmt(second.lo + f * (second.hi - second.lo))}
              </text>
            )}
          </g>
        ))}
        {w.family === 'line'
          ? lines(a, axis, d)
          : a.map((r) => {
              const width = Math.min(24, plotWidth * .74 / (lastIndex-firstIndex+1));
              return (
                <rect
                  key={r.period}
                  x={x(positions.get(r.period)!) - width / 2}
                  y={Math.min(y(0), y(r.value))}
                  width={width}
                  height={Math.abs(y(r.value) - y(0))}
                  fill={bar}
                >
                  <title>
                    {d.name} · {fullPeriodLabel(r.period, d.frequency)} · {fmt(r.value)} {d.unit}
                  </title>
                </rect>
              );
            })}
        {combo && lines(b, second, other!)}
        {!combo && overlay !== undefined && (
          <path d={'M45 ' + y(overlay) + 'h' + plotWidth} stroke={goal} strokeWidth="1.5" strokeDasharray="5 3"><title>هدف {fmt(overlay)} {d.unit}</title></path>
        )}
        {periodGoals.map(({date, index, value}) => {
          const half = plotWidth / (2*(lastIndex-firstIndex+1));
          return <path key={date} data-period-target={date}
            d={'M' + (x(index) - half) + ' ' + y(value) + 'h' + (2 * half)}
            stroke={goal} strokeWidth="1.5" strokeDasharray="5 3">
            <title>{fullPeriodLabel(date, d.frequency)} · هدف {fmt(value)}</title>
          </path>;
        })}
        {w.labels !== false &&
          timeline.length <= 8 &&
          a.filter(r=>labelWidth(fmt(r.value)) < minGap).map((r) => (
            <text
              key={r.period}
              className="kp-value-label"
              textAnchor="middle"
              x={x(positions.get(r.period)!)}
              y={y(r.value, axis) - 8}
            >
              {fmt(r.value)}
            </text>
          ))}
        {timeline.map((date, i) => axisLabels.has(i) && (
          <text key={date} data-period-label={date} x={x(i)} y={bottom + 21} textAnchor="middle">
            {labels[i]}<title>{periodLabels[i]}</title>
          </text>
        ))}
      </svg>

    </figure>
  );
}
