import { useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  Link2,
  Target,
  ChartNoAxesCombined,
  ClipboardList,
  Pencil,
  FileText,
} from 'lucide-react';
import type { Data } from '../types';
import { HomeModal as Modal } from './Modal';
import { choices, departments, search, url, reorder, resolve, type Widget, type Ref } from './model';
import { SourceChart } from './Widgets';
import type { useCharts } from './source';
const linkTypes = {
  process: { name: 'فرآیند', Icon: ClipboardList },
  objective: { name: 'هدف', Icon: Target },
  kpi: { name: 'شاخص', Icon: ChartNoAxesCombined },
  powerBi: { name: 'داشبورد Power BI', Icon: ChartNoAxesCombined },
  url: { name: 'URL', Icon: Link2 },
};
export function Settings({
  initial,
  data,
  source,
  close,
  apply,
}: {
  initial: Widget;
  data: Data;
  source: ReturnType<typeof useCharts>;
  close: () => void;
  apply: (w: Widget) => void;
}) {
  const [w, W] = useState(() => structuredClone(initial)),
    [q, Q] = useState(''),
    [adding, A] = useState(false),
    [kind, K] = useState<Ref['kind'] | null>(null),
    [id, I] = useState(''),
    [title, T] = useState(''),
    [error, E] = useState(''),
    [edit, F] = useState(-1);
  const destinations = choices(data);
  const records =
    w.kind === 'processes'
      ? destinations.process
      : data.documents
          .filter(
            (d) =>
              (!d.process_id || data.nodes.some((n) => n.id === d.process_id)) && url(d.external_url ?? ''),
          )
          .map((d) => ({ id: d.id, name: d.title }));
  function patch(p: Partial<Widget>) {
    W({ ...w, ...p });
  }
  function start(index = -1) {
    F(index);
    A(true);
    const old = w.links[index];
    K(old?.kind ?? null);
    I(old?.id ?? '');
    T(old?.title ?? '');
    Q('');
    E('');
  }
  function add() {
    if (!kind) return;
    const value = kind === 'url' ? url(id) : destinations[kind].find((d) => d.id === id)?.id;
    if (!value) {
      E('مقصد معتبر انتخاب کنید.');
      return;
    }
    if (w.links.some((r, i) => i !== edit && r.kind === kind && r.id === value)) {
      E('این مقصد در همین ویجت وجود دارد.');
      return;
    }
    const next = { kind, id: value, ...(title.trim() ? { title: title.trim() } : {}) };
    patch({ links: edit < 0 ? [...w.links, next] : w.links.map((r, i) => (i === edit ? next : r)) });
    A(false);
    K(null);
  }
  return (
    <Modal label="تنظیمات ویجت" className="panel home-dialog" onClose={close}>
      <h2>تنظیمات ویجت</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(w);
        }}
      >
        <label>
          عنوان ویجت
          <input
            maxLength={100}
            required
            value={w.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <div className="home-fields">
          <label>
            عرض
            <select
              value={w.width}
              onChange={(e) => patch({ width: Number(e.target.value) as Widget['width'] })}
            >
              <option value={1}>یک‌چهارم</option>
              <option value={2}>نصف</option>
              <option value={4}>تمام عرض</option>
            </select>
          </label>
          <label>
            ارتفاع
            <select
              value={w.height}
              onChange={(e) => patch({ height: Number(e.target.value) as Widget['height'] })}
            >
              <option value={2}>کوتاه</option>
              <option value={3}>متوسط</option>
              <option value={4}>بلند</option>
            </select>
          </label>
        </div>
        {w.kind === 'team' && (
          <label>
            دپارتمان
            <select
              value={w.department ?? departments(data)[0]?.id ?? ''}
              onChange={(e) => patch({ department: e.target.value })}
            >
              <option value="">انتخاب کنید</option>
              {departments(data).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {w.kind === 'chart' && (
          <>
            <label>
              نمودار داشبورد شاخص‌ها
              <select
                data-tour="home-chart-select"
                value={w.chart ?? ''}
                onChange={(e) => patch({ chart: e.target.value })}
              >
                <option value="">انتخاب کنید</option>
                {source.charts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <SourceChart source={source} id={w.chart} data={data} />
          </>
        )}
        {w.kind === 'links' && (
          <>
            <button type="button" className="secondary" data-tour="home-add-link" onClick={() => start()}>
              <Plus size={16} />
              افزودن لینک
            </button>
            <ol>
              {w.links.map((r, i) => {
                const label = resolve(data, r)?.name;
                return label ? (
                  <li key={i} className="home-edit-row">
                    <span>{label}</span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="ویرایش لینک"
                      onClick={() => start(i)}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={!i}
                      aria-label="لینک قبلی"
                      onClick={() => patch({ links: reorder(w.links, i, i - 1) })}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={i === w.links.length - 1}
                      aria-label="لینک بعدی"
                      onClick={() => patch({ links: reorder(w.links, i, i + 1) })}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="حذف لینک"
                      onClick={() => patch({ links: w.links.filter((_, n) => n !== i) })}
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                ) : null;
              })}
            </ol>
            {adding && (
              <fieldset>
                <legend>افزودن لینک</legend>
                <div className="home-link-types">
                  {(Object.keys(linkTypes) as Ref['kind'][])
                    .filter((k) => k === 'url' || destinations[k].length)
                    .map((k) => {
                      const { Icon, name } = linkTypes[k];
                      return (
                        <button
                          type="button"
                          key={k}
                          className="secondary"
                          aria-pressed={kind === k}
                          onClick={() => {
                            K(k);
                            I('');
                            Q('');
                          }}
                        >
                          <Icon size={20} />
                          {name}
                        </button>
                      );
                    })}
                </div>
                {kind && (
                  <>
                    <label>
                      {kind === 'url' ? 'نشانی URL' : 'جست‌وجوی مقصد'}
                      <input
                        value={kind === 'url' ? id : q}
                        onChange={(e) => (kind === 'url' ? I(e.target.value) : Q(e.target.value))}
                      />
                    </label>
                    {kind !== 'url' && (
                      <select aria-label="مقصد لینک" size={5} value={id} onChange={(e) => I(e.target.value)}>
                        <option value="" disabled>
                          انتخاب کنید
                        </option>
                        {destinations[kind]
                          .filter((d) => search(d.name, q))
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    )}
                    <label>
                      عنوان لینک
                      <input maxLength={100} value={title} onChange={(e) => T(e.target.value)} />
                    </label>
                    <button type="button" className="primary" onClick={add}>
                      تأیید لینک
                    </button>
                  </>
                )}
                <button type="button" className="secondary" onClick={() => A(false)}>
                  بازگشت
                </button>
              </fieldset>
            )}
          </>
        )}
        {['processes', 'documents'].includes(w.kind) && (
          <>
            <button
              type="button"
              className="secondary"
              data-tour="home-add-process"
              onClick={() => A(!adding)}
            >
              <Plus size={16} />
              {w.kind === 'processes' ? 'افزودن فرآیند' : 'انتخاب سند'}
            </button>
            {adding && (
              <>
                <input
                  aria-label="جست‌وجوی موارد"
                  placeholder="جست‌وجو…"
                  value={q}
                  onChange={(e) => Q(e.target.value)}
                />
                <div className="home-select">
                  {records
                    .filter((r) => search(r.name, q))
                    .map((r) => (
                      <label key={r.id}>
                        <input
                          type="checkbox"
                          checked={w.selected.includes(r.id)}
                          onChange={(e) =>
                            patch({
                              selected: e.target.checked
                                ? [...w.selected, r.id]
                                : w.selected.filter((id) => id !== r.id),
                            })
                          }
                        />
                        {r.name}
                      </label>
                    ))}
                </div>
              </>
            )}
            <ol>
              {w.selected.map((id, i) => {
                const r = records.find((r) => r.id === id);
                return r ? (
                  <li className="home-edit-row" key={id}>
                    <span>{r.name}</span>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={!i}
                      aria-label="انتقال مورد به قبل"
                      onClick={() => patch({ selected: reorder(w.selected, i, i - 1) })}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={i === w.selected.length - 1}
                      aria-label="انتقال مورد به بعد"
                      onClick={() => patch({ selected: reorder(w.selected, i, i + 1) })}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="حذف مورد"
                      onClick={() => patch({ selected: w.selected.filter((x) => x !== id) })}
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                ) : null;
              })}
            </ol>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button className="primary">اعمال تنظیمات</button>
          <button type="button" className="secondary" onClick={close}>
            لغو
          </button>
        </footer>
      </form>
    </Modal>
  );
}
