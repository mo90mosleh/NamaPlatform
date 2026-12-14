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
import { isoToJalaliInput } from '../persian-dates';
const fmt = (v: number) => v.toLocaleString('fa-IR', { maximumFractionDigits: 1 });
type Props = {
  w: Widget;
  defs: Definition[];
  rows: Measure[];
  role: string;
  okr: boolean;
  from?: string;
  to?: string;
};
export function Chart({ w, defs, rows, role, okr, from, to }: Props) {
  const d = defs.find((v) => v.id === w.a.split('/')[0])!,
    other = defs.find((v) => v.id === w.b.split('/')[0]);
  if (w.family === 'combo' && other?.frequency !== d.frequency)
    return <p className="kp-empty">برای ادامه، در ویرایش ابزارک دو شاخص با تناوب یکسان انتخاب کنید.</p>;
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
    const target = overlay ?? applicable(w.a, last.period),
      prior = series(w.a, rows).find((r) => r.period === previous(last.period, d.frequency));
    const achievement =
      target !== undefined && target > 0 && last.value >= 0 && d.direction !== 'unknown'
        ? d.direction === 'higher'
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
        <div>
          هدف {target === undefined ? 'تعیین نشده' : fmt(target)} ·{' '}
          {achievement === undefined
            ? 'وضعیت نامشخص'
            : fmt(100 * achievement) + '٪ تحقق · ' + (achievement >= 1 ? 'محقق شده' : 'زیر هدف')}
        </div>
        {w.family === 'card' && (
          <small>
            تغییر نسبت به دوره قبل: {prior ? fmt(last.value - prior.value) + ' ' + d.unit : 'داده موجود نیست'}
          </small>
        )}
      </div>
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
    y = (v: number, s = axis) => 125 - (98 * (v - s.lo)) / (s.hi - s.lo);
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
        <path d={commands.join(' ')} fill="none" stroke="#226b73" strokeWidth="2.5" />
        {values.map((r) => (
          <circle key={r.period} cx={x(timeline.indexOf(r.period))} cy={y(r.value, s)} r="3.3" fill="#226b73">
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
      <figcaption>
        {d.name} · {d.unit}
        {combo && other && (
          <span>
            {' '}
            ━ {other.name} · {other.unit}
          </span>
        )}
      </figcaption>
      <svg viewBox="0 0 425 151" role="img" aria-label={d.name + ' · ' + d.frequency} direction="ltr">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <path d={'M45 ' + (125 - f * 98) + 'h327'} stroke="#dce4e7" />
            <text x="40" y={128 - f * 98} textAnchor="end">
              {fmt(axis.lo + f * (axis.hi - axis.lo))}
            </text>
            {dual && (
              <text x="377" y={128 - f * 98}>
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
                  fill="#8397b3"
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
        {timeline.map(
          (date, i) =>
            (i === 0 ||
              i === timeline.length - 1 ||
              (timeline.length > 4 && i === Math.floor(timeline.length / 2))) && (
              <text key={date} x={x(i)} y="147" textAnchor="middle">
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
