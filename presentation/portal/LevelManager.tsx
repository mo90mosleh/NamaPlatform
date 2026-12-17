import { useState, type ComponentProps } from 'react';
import { ArrowUp, ArrowDown, GripVertical, Trash2, Plus } from 'lucide-react';
import { number, errorMessage } from './ui';
import { rankError, type ChartConfig } from './chart-levels';
import { saveLevels } from './chart-level-store';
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
  const [levels, setLevels] = useState(config.levels),
    [busy, pending] = useState(false),
    [error, fail] = useState('');
  const draft = { ...config, levels };
  const problem = rankError(data.positions, draft);
  const counts = new Map<string, number>();
  for (const id of Object.values(config.bindings)) counts.set(id, (counts.get(id) ?? 0) + 1);
  function move(i: number, j: number) {
    if (i < 0 || j < 0 || j >= levels.length || i === j) return;
    const next = levels.slice();
    next.splice(j, 0, ...next.splice(i, 1));
    setLevels(next);
  }
  if (config.unavailable) return <p role="alert">دریافت سطوح سازمانی ممکن نشد. صفحه را تازه‌سازی کنید.</p>;
  return (
    <fieldset className="chart-levels" disabled={busy}>
      {levels.map(({ id, title }, i) => {
        const count = counts.get(id) ?? 0;
        const reason = count ? 'برای حذف، ابتدا سطح این سمت‌ها را در زبانهٔ «سمت‌ها» تغییر دهید.' : undefined;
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
                setLevels(levels.map((l) => (l.id === id ? { id, title: e.target.value } : l)))
              }
            />
            <span title={reason}>{number.format(count)} سمت</span>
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
              title={reason}
              aria-description={reason}
              onClick={() => setLevels(levels.filter((l) => l.id !== id))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        );
      })}
      <button
        data-tour="level-list"
        className="secondary"
        onClick={() => setLevels([...levels, { id: crypto.randomUUID(), title: '' }])}
      >
        <Plus size={16} />
        افزودن سطح
      </button>
      <div data-tour="level-save" className="level-actions">
        {(problem || error) && <p role="alert">{problem || error}</p>}
        <button
          className="primary"
          disabled={!!problem || busy || levels === config.levels}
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
            setLevels(config.levels);
            fail('');
          }}
        >
          انصراف
        </button>
      </div>
    </fieldset>
  );
}
