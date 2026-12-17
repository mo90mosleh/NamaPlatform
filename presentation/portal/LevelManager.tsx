import { useState, type ComponentProps } from 'react';
import { ArrowUp, ArrowDown, GripVertical, Trash2, Plus } from 'lucide-react';
import { number, errorMessage } from './ui';
import { assignLevel, rankError, type ChartConfig } from './chart-levels';
import { saveLevels } from './chart-level-store';
import { groupPositions } from './position-groups';
import type { Data } from './types';
import './chart-levels.css';

export function LevelSelect({ config, ...props }: ComponentProps<'select'> & { config: ChartConfig }) {
  return (
    <select {...props}>
      <option value="">براساس گزارش‌دهی</option>
      {config.levels.map((l) => (
        <option key={l.id} value={l.id}>
          {l.title}
        </option>
      ))}
    </select>
  );
}
export function LevelManager({
  data,
  config,
  refresh,
}: {
  data: Data;
  config: ChartConfig;
  refresh: () => Promise<void>;
}) {
  const [draft, set] = useState(config),
    [busy, pending] = useState(false),
    [error, fail] = useState('');
  const { levels, bindings } = draft;
  const problem = rankError(data.positions, draft);
  const groups = groupPositions(data.positions);
  function move(i: number, j: number) {
    if (i < 0 || j < 0 || j >= levels.length || i === j) return;
    const next = levels.slice();
    next.splice(j, 0, ...next.splice(i, 1));
    set({ ...draft, levels: next });
  }
  if (config.unavailable) return <p role="alert">دریافت سطوح سازمانی ممکن نشد. صفحه را تازه‌سازی کنید.</p>;
  return (
    <fieldset className="chart-levels" disabled={busy}>
      <p>
        سطح بالاتر در ابتدای فهرست قرار می‌گیرد. ردیف را بکشید یا از پیکان‌ها استفاده کنید. برای حذف سطح،
        ابتدا سمت‌های آن را در پایین همین فرم جابه‌جا کنید.
      </p>
      {levels.map(({ id, title }, i) => {
        const count = data.positions.filter((p) => bindings[p.id] === id).length;
        return (
          <div
            key={id}
            className="level-row"
            draggable
            onDragStart={(e) => e.dataTransfer.setData('text/level', id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              move(
                levels.findIndex((l) => l.id === e.dataTransfer.getData('text/level')),
                i,
              );
            }}
          >
            <GripVertical size={16} />
            {number.format(i + 1)}
            <input
              aria-label={'عنوان سطح ' + number.format(i + 1)}
              maxLength={80}
              value={title}
              onChange={(e) =>
                set({
                  ...draft,
                  levels: levels.map((l) => (l.id === id ? { id, title: e.target.value } : l)),
                })
              }
            />
            <span>{number.format(count)} سمت</span>
            <button aria-label={'بالا بردن ' + title} disabled={!i} onClick={() => move(i, i - 1)}>
              <ArrowUp size={16} />
            </button>
            <button
              aria-label={'پایین بردن ' + title}
              disabled={i === levels.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown size={16} />
            </button>
            <button
              aria-label={'حذف ' + title}
              disabled={!!count}
              onClick={() => set({ ...draft, levels: levels.filter((l) => l.id !== id) })}
            >
              <Trash2 size={16} />
            </button>
          </div>
        );
      })}
      <button
        data-tour="level-list"
        className="secondary"
        onClick={() => set({ ...draft, levels: [...levels, { id: crypto.randomUUID(), title: '' }] })}
      >
        <Plus size={16} />
        افزودن سطح
      </button>
      <h3 data-tour="level-mapping">تخصیص سطح به سمت‌ها</h3>
      <p>
        سطح فقط محل نمایش سمت را تعیین می‌کند. سمت‌های دارای چند جایگاه با هم تنظیم می‌شوند. تغییرات سمت‌های
        محلی فقط در این مرورگر ذخیره می‌شود.
      </p>
      {data.units.map((unit) => {
        const unitRoles = groups.filter((g) => g.org_unit_id === unit.id);
        return (
          unitRoles.length > 0 && (
            <section key={unit.id}>
              <h4>{unit.name}</h4>
              {unitRoles.map((g) => (
                <label key={g.id}>
                  {g.title}
                  <small>
                    {g.parent_id
                      ? 'گزارش به ' + groups.find((p) => p.id === g.parent_id)?.title
                      : 'ریشه چارت'}
                    {g.members.some((m) => !draft.published?.includes(m.id)) ? ' · محلی' : ''}
                  </small>
                  <LevelSelect
                    aria-label={'سطح ' + g.title + ' در ' + unit.name}
                    config={draft}
                    value={bindings[g.members[0].id] ?? ''}
                    onChange={(e) => set(assignLevel(draft, g.members, e.target.value))}
                  />
                </label>
              ))}
            </section>
          )
        );
      })}
      <div data-tour="level-save" className="level-actions">
        {(problem || error) && <p role="alert">{problem || error}</p>}
        <button
          className="primary"
          disabled={!!problem || busy || draft === config}
          onClick={async () => {
            pending(true);
            fail('');
            try {
              await saveLevels(data, draft);
              await refresh();
            } catch (e) {
              fail(errorMessage(e));
            } finally {
              pending(false);
            }
          }}
        >
          {busy ? 'در حال ذخیره…' : 'ذخیره و اعمال در چارت'}
        </button>
        <button
          className="secondary"
          onClick={() => {
            set(config);
            fail('');
          }}
        >
          انصراف
        </button>
      </div>
    </fieldset>
  );
}
