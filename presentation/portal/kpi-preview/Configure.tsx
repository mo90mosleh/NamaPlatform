import { useState } from 'react';
import { Modal } from '../Modal';
import { Chart } from './Chart';
import {
  eligibleKrs,
  families,
  recommend,
  series,
  type Assignment,
  type Definition,
  type Family,
  type Measure,
  type Widget,
} from './model';
export function Configure({
  editing,
  initial,
  defs,
  allowed,
  rows,
  role,
  okr,
  suggested,
  close,
  save,
}: {
  editing: boolean;
  initial: Widget;
  defs: Definition[];
  allowed: Assignment[];
  rows: Measure[];
  role: string;
  okr: boolean;
  suggested: boolean;
  close: () => void;
  save: (w: Widget) => void;
}) {
  const [w, W] = useState(initial);
  const patch = (p: Partial<Widget>) => W({ ...w, ...p });
  const first = defs.find((d) => d.id === w.a.split('/')[0])!,
    second = defs.find((d) => d.id === w.b.split('/')[0]);
  const compatible = defs.filter(
    (d) => d.id !== first.id && d.frequency === first.frequency && allowed.some((a) => a.kpi === d.id),
  );
  const ok =
    w.family !== 'combo' ||
    (!!second && compatible.some((d) => d.id === second.id) && allowed.some((a) => a.key === w.b));
  const krs = eligibleKrs(okr, role, first.id),
    recommended = recommend(first, series(w.a, rows).length);
  function selector(side: 'a' | 'b') {
    const def = side === 'a' ? first : second,
      options = side === 'a' ? defs.filter((d) => allowed.some((a) => a.kpi === d.id)) : compatible;
    return (
      <div className="kp-form">
        <label>
          {side === 'b' ? 'شاخص خطی' : w.family === 'combo' ? 'شاخص ستونی' : 'شاخص'}
          <select
            value={def?.id ?? ''}
            onChange={(e) =>
              patch({
                [side]: allowed.find((a) => a.kpi === e.target.value)!.key,
                ...(side === 'a' ? { target: 'none', kr: '', b: '' } : {}),
              })
            }
          >
            <option value="" disabled>
              انتخاب کنید
            </option>
            {options.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          تخصیص {side === 'b' ? 'سری دوم' : 'شاخص'}
          <select value={w[side]} onChange={(e) => patch({ [side]: e.target.value })}>
            {allowed
              .filter((a) => a.kpi === def?.id)
              .map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
          </select>
        </label>
      </div>
    );
  }
  const title = suggested ? 'نمودار پیشنهادی' : editing ? 'ویرایش نمودار' : 'افزودن نمودار';
  return (
    <Modal label={title} className="panel kpi-card-settings review-dialog" onClose={close}>
      {suggested ? (
        <header>
          <div>
            <small>{title}</small>
            <h2>{first.name}</h2>
          </div>
        </header>
      ) : (
        <h2>{title}</h2>
      )}
      <div className="kpi-form">
        {!suggested && selector('a')}
        <label>
          نوع نمودار
          <select
            value={w.family}
            onChange={(e) =>
              patch({
                family: e.target.value as Family,
                ...(e.target.value === 'combo'
                  ? { target: 'none', b: allowed.find((a) => a.kpi === compatible[0]?.id)?.key ?? '' }
                  : {}),
              })
            }
          >
            {Object.entries(families).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {suggested && (
          <p>
            پیشنهاد: {families[recommended]}؛{' '}
            {recommended === 'card'
              ? 'برای نمایش آخرین مقدار در سری کوتاه.'
              : recommended === 'bar'
                ? 'برای مقایسه تعداد درخواست‌های دوره‌ها.'
                : 'برای دنبال‌کردن تغییرات شاخص در دوره‌های متوالی.'}
          </p>
        )}
        {suggested && <small>{allowed.find((a) => a.key === w.a)?.label}</small>}
        {ok && suggested && <Chart w={w} defs={defs} rows={rows} role={role} okr={okr} />}
        {w.family === 'combo' ? (
          <>
            {selector('b')}
            <button className="secondary" disabled={!ok} onClick={() => patch({ a: w.b, b: w.a })}>
              جابه‌جایی ستون و خط
            </button>
            {!ok && <p>شاخص دوم باید متفاوت، مجاز و هم‌تناوب باشد.</p>}
          </>
        ) : (
          <details className="review-options">
            <summary>نمایش هدف</summary>
            <div className="kp-form">
              <label>
                نمایش هدف
                <select
                  value={w.target}
                  onChange={(e) => patch({ target: e.target.value as Widget['target'], kr: '' })}
                >
                  <option value="none">بدون هدف نمودار</option>
                  <option value="manual">هدف دستی این نمودار</option>
                  {krs.length > 0 && <option value="kr">نتیجه کلیدی فعال</option>}
                </select>
              </label>
              {w.target === 'manual' && (
                <label>
                  هدف دستی
                  <input
                    type="number"
                    step="any"
                    value={Number.isFinite(w.manual) ? w.manual : ''}
                    onChange={(e) => patch({ manual: e.target.valueAsNumber })}
                  />
                </label>
              )}
              {w.target === 'kr' && (
                <label>
                  نتیجه کلیدی
                  <select value={w.kr} onChange={(e) => patch({ kr: e.target.value })}>
                    <option value="">انتخاب کنید</option>
                    {krs.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} · {k.value}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </details>
        )}
        {suggested && (
          <details className="review-options">
            <summary>تنظیمات بیشتر</summary>
            {selector('a')}
          </details>
        )}
        <label>
          تم رنگی
          <select
            value={w.theme ?? 'ocean'}
            onChange={(e) => patch({ theme: e.target.value as Widget['theme'] })}
          >
            <option value="ocean">آبی اقیانوسی</option>
            <option value="forest">سبز جنگلی</option>
            <option value="sunset">غروب گرم</option>
          </select>
        </label>
        <label className="kpi-label-option">
          <input
            type="checkbox"
            checked={w.labels ?? true}
            onChange={(e) => patch({ labels: e.target.checked })}
          />
          نمایش برچسب داده
        </label>

        <footer className="kpi-card-dialog-actions">
          <button
            className="primary"
            disabled={
              !ok ||
              (w.target === 'manual' && !Number.isFinite(w.manual)) ||
              (w.target === 'kr' && !krs.some((k) => k.id === w.kr))
            }
            onClick={() => save(w)}
          >
            {suggested ? 'افزودن به داشبورد من' : 'ذخیره نمودار'}
          </button>
          <button className="secondary" onClick={close}>
            انصراف
          </button>
        </footer>
      </div>
    </Modal>
  );
}
