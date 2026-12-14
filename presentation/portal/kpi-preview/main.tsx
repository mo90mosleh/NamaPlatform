import { PeriodTargets } from './targets';
import { KpiTargetEditor } from '../KpiTargetEditor';
import { appendKpiTargetRevision, type KpiTarget } from '../kpi-targets';
import { positionCalendars } from './calendar';
import { createPortal } from 'react-dom';
import { useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown,
  ArrowUp,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Settings2,
  Eraser,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { Shell } from '../Shell';
import { AvailabilityContext } from '../AvailabilityContext';
import { createAvailability } from '../availability';
import { Feedback } from '../../feedback/Feedback';
import { KPIList } from '../KPIList';
import { ManualKpiForm } from '../ManualKpiForm';
import { go, currentPath } from '../ui';
import { frequencies } from './model';
import '../process-workspace.css';
import { JalaliDatePicker } from '../JalaliDatePicker';
import type { Data } from '../types';
import {
  definitions,
  roles,
  scope,
  units,
  positions,
  assignments,
  seed,
  period,
  today,
  recommend,
  series,
  type Definition,
  type Measure,
  type Widget,
  type Frequency,
} from './model';
import { Chart } from './Chart';
import { Configure } from './Configure';
import { Profile } from './Profile';
import { Entry } from './Entry';
import '../style.css';
import '../mobile.css';
import '../assistance-layout.css';
import '../design-system.css';
import '../chart-shell.css';
import '../workspace-frame.css';
import '../mobile-workspaces.css';
import '../adaptive-layout.css';
import '../account-lifecycle.css';
import './style.css';
const base: Data = {
  organization: {
    id: 'preview',
    name: 'محیط طراحی نما',
    display_name: 'نما',
    primary_color: '#176a67',
    logo_data_url: null,
  },
  nodes: [],
  profiles: [],
  documents: [],
  links: [],
  persons: [],
  positions: [],
  units: [],
  assignments: [],
  kpis: [],
  user: { name: '', email: '', role: 'VIEWER' },
};
const ranges: Record<string, Frequency | null> = {
  'همین هفته': 'هفتگی',
  'همین ماه': 'ماهانه',
  'همین فصل': 'فصلی',
  'همین سال': 'سالانه',
  'بازه دلخواه': null,
};
function stored<T>(key: string, initial: () => T): T {
  try {
    const s = localStorage.getItem('nama-kpi-review:' + key);
    if (s) return JSON.parse(s);
  } catch {}
  return initial();
}
function useSaved<T>(key: string, initial: () => T) {
  const [v, set] = useState<T>(() => stored(key, initial));
  useEffect(() => {
    localStorage.setItem('nama-kpi-review:' + key, JSON.stringify(v));
  }, [key, v]);
  return [v, set] as const;
}
declare const __REFERENCE__: boolean;
const original = __REFERENCE__;
if (!location.hash.startsWith('#/kpis')) history.replaceState({ namaDepth: 0 }, '', '#/kpis');
if (!original) document.documentElement.classList.add('kpi-review');
if (!original) {
  positionCalendars();
  document.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (!target.closest('.review-settings') && !target.closest('.feedback-panel'))
      document.querySelector('.review-settings')?.removeAttribute('open');
  });
}
function Preview() {
  const [role, R] = useState('admin'),
    [okr, O] = useState(true),
    [bi, B] = useState(true);
  const [defs, D] = useSaved<Definition[]>('definitions', () => definitions);
  const [rows, M] = useSaved<Measure[]>('records', () => seed(definitions));
  const [path, P] = useState(currentPath);
  useEffect(() => {
    const sync = () => {
      P(currentPath());
      document.getElementById('main')?.scrollTo(0, 0);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);
  const visible = defs.filter((d) => assignments([d]).some((a) => scope(role, a).visible));
  const data: Data = {
    ...base,
    user: { ...base.user, role: role === 'admin' ? 'ADMIN' : 'VIEWER', name: roles[role] },
    units: Object.entries(units).map(([id, name]) => ({
      id,
      name,
      code: id,
      parent_id: null,
      sort_order: 0,
    })),
    positions: positions.map((p) => ({
      id: p.id,
      title: p.title,
      org_unit_id: p.dept,
      reports_to_position_id: p.parent || null,
    })),
    kpis: visible.map((d) => ({
      ...d,
      target_value: null,
      formula_text: d.formula,
      data_source: d.source,
      readiness_status:
        d.readiness === 'آماده پایش' ? 'READY' : d.readiness === 'در انتظار داده' ? 'GAP' : d.readiness,
    })),
    kpiOrgLinks: visible.flatMap((d) =>
      d.links.map((id) => ({
        kpi_id: d.id,
        position_id: d.kind === 'position' ? id : null,
        org_unit_id: d.kind === 'department' ? id : null,
      })),
    ),
  };
  const av = createAvailability(window.__PORTAL_CONFIG__, data, { okr, reports: bi });
  return (
    <AvailabilityContext.Provider value={{ availability: av, data }}>
      <Shell data={data} path={path}>
        <Workspace key={role} {...{ role, okr, data, defs, rows, path }} saveDefs={D} saveRows={M} />
      </Shell>
      {!original && (
        <>
          <details className="review-settings">
            <summary aria-label="تنظیمات بازبینی">
              <Settings2 size={17} />
            </summary>
            <section className="panel padded">
              <strong>بازبینی · داده‌های آزمایشی</strong>
              <label>
                نقش آزمایشی
                <select
                  value={role}
                  onChange={(e) => {
                    R(e.target.value);
                    go('/kpis');
                  }}
                >
                  {Object.entries(roles).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input type="checkbox" checked={okr} onChange={(e) => O(e.target.checked)} /> OKR
              </label>
              <label>
                <input type="checkbox" checked={bi} onChange={(e) => B(e.target.checked)} /> PowerBI
              </label>
            </section>
          </details>
          <ReviewFeedback />
        </>
      )}
    </AvailabilityContext.Provider>
  );
}
type Props = {
  role: string;
  okr: boolean;
  data: Data;
  path: string;
  defs: Definition[];
  rows: Measure[];
  saveDefs: (d: Definition[]) => void;
  saveRows: (r: Measure[]) => void;
};
function Workspace({ role, okr, data, path, defs, rows, saveDefs, saveRows }: Props) {
  const [sc, S] = useState('visible');
  const [expanded, expand] = useState(false);
  const [max, Z] = useState(''),
    [menu, H] = useState('');
  useEffect(() => {
    const leave = () => {
      Z('');
      H('');
    };
    window.addEventListener('popstate', leave);
    return () => window.removeEventListener('popstate', leave);
  }, []);
  const [range, G] = useState('بازه دلخواه'),
    [from, L] = useState(''),
    [to, E] = useState('');
  const [config, C] = useState<Widget | null>(null),
    [suggested, Y] = useState(false);
  const allowed = assignments(defs).filter((a) => scope(role, a).visible),
    allowedIds = new Set(allowed.map((a) => a.key));
  function widget(key: string): Widget {
    const d = defs.find((d) => d.id === key.split('/')[0])!;
    return {
      id: crypto.randomUUID(),
      family: recommend(d, series(key, rows).length),
      a: key,
      b: '',
      target: 'none',
      manual: 100,
      kr: '',
    };
  }
  const [widgets, W] = useSaved<Widget[]>('widgets:' + role, () =>
    allowed
      .filter((a, i, all) => all.findIndex((v) => v.kpi === a.kpi) === i)
      .slice(0, 4)
      .map((a, i) => ({ ...widget(a.key), family: i === 0 ? 'line' : i === 3 ? 'line' : 'bar' })),
  );
  const widgetsVisible = widgets.filter(
    (w) => allowedIds.has(w.a) && (w.family !== 'combo' || allowedIds.has(w.b)),
  );
  const perms = allowed.map((a) => scope(role, a)),
    scopes = (
      [
        ['visible', 'دامنه مجاز سازمانی'],
        ['own', 'شاخص‌های من'],
        ['direct', 'زیرمجموعه مستقیم'],
        ['below', 'همه زیرمجموعه‌ها'],
        ['department', 'دپارتمان من'],
      ] as const
    ).filter(([id]) => perms.some((p) => p[id]));
  function open(key: string, s = false) {
    Y(s);
    C(widget(key));
  }
  function move(id: string, delta: number) {
    const list = [...widgets],
      i = list.findIndex((w) => w.id === id),
      j = list.findIndex(
        (w) => w.id === widgetsVisible[widgetsVisible.findIndex((w) => w.id === id) + delta]?.id,
      );
    if (j >= 0) {
      [list[i], list[j]] = [list[j], list[i]];
      W(list);
    }
  }
  const id = path.split('/')[2],
    d = defs.find((v) => v.id === id);
  const scroll = useRef<{ el: Element; y: number }[]>([]);
  function maximize(key: string) {
    if (key)
      scroll.current = [...document.querySelectorAll('#main,.review-grid')]
        .filter((e) => e.scrollTop)
        .map((el) => ({ el, y: el.scrollTop }));
    Z(key);
    H('');
    requestAnimationFrame(() => scroll.current.forEach(({ el, y }) => (el.scrollTop = key ? 0 : y)));
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && max && !config) maximize('');
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [max, config]);
  const dates = (
    <div className="kpi-date-filters review-dates">
      <select
        aria-label="بازه زمانی"
        value={range}
        onChange={(e) => {
          const v = e.target.value;
          G(v);
          if (ranges[v]) {
            L(period(today(), ranges[v]!));
            E(today());
          }
        }}
      >
        {Object.keys(ranges).map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <JalaliDatePicker
        disabled={!!ranges[range]}
        label="از تاریخ"
        shortLabel="از"
        value={from}
        onChange={L}
      />
      <JalaliDatePicker disabled={!!ranges[range]} label="تا تاریخ" shortLabel="تا" value={to} onChange={E} />
      <button
        className="secondary kpi-clear-dates"
        aria-label="پاک کردن تاریخ"
        disabled={!from && !to}
        onClick={() => {
          L('');
          E('');
          G('بازه دلخواه');
        }}
      >
        <Eraser size={18} />
      </button>
    </div>
  );
  const dashboard = (
    <>
      {from && to && from > to && (
        <p role="alert" className="alert error">
          تاریخ پایان باید برابر یا بعد از تاریخ شروع باشد.
        </p>
      )}
      <div
        className={
          'kpi-card-grid layout-card-grid layout-grow review-grid' +
          (max ? ' review-max' : widgetsVisible.length <= 4 ? ' kpi-card-grid-compact' : '')
        }
      >
        {widgetsVisible.map((w, i) => {
          const a = allowed.find((a) => a.key === w.a)!,
            def = defs.find((v) => v.id === a.kpi)!;
          if (max && max !== w.id) return null;
          return (
            <section className="panel kpi-monitor-card" key={w.id}>
              <header>
                <div>
                  <h2>{def.name}</h2>
                  <small>
                    {a.label} · {def.unit}
                  </small>
                </div>
                <div className="kpi-actions">
                  <button
                    className="icon-button"
                    aria-label={max ? 'بازگرداندن نمودار' : 'بزرگ‌نمایی نمودار'}
                    onClick={() => maximize(max ? '' : w.id)}
                  >
                    {max ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  </button>
                  <button
                    className="icon-button"
                    aria-label="ویرایش نمودار"
                    onClick={() => {
                      Y(false);
                      C(w);
                    }}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="گزینه‌های نمودار"
                    aria-expanded={menu === w.id}
                    onClick={() => H(menu === w.id ? '' : w.id)}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {menu === w.id && (
                    <div className="panel review-actions">
                      <button
                        className="secondary"
                        disabled={!i || !!max}
                        onClick={() => {
                          move(w.id, -1);
                          H('');
                        }}
                      >
                        <ArrowUp size={16} />
                        قبلی
                      </button>
                      <button
                        className="secondary"
                        disabled={i === widgetsVisible.length - 1 || !!max}
                        onClick={() => {
                          move(w.id, 1);
                          H('');
                        }}
                      >
                        <ArrowDown size={16} />
                        بعدی
                      </button>
                      <button
                        className="secondary"
                        onClick={() => {
                          W(widgets.filter((v) => v.id !== w.id));
                          maximize('');
                        }}
                      >
                        <Trash2 size={16} />
                        حذف نمودار
                      </button>
                    </div>
                  )}
                </div>
              </header>
              <Chart
                maximized={!!max}
                {...{ w, defs, rows, role, okr }}
                from={from || undefined}
                to={to || undefined}
              />
            </section>
          );
        })}
      </div>
      {!max && (
        <div className="kpi-actions kpi-add-card">
          <button className="primary" disabled={!allowed.length} onClick={() => open(allowed[0].key)}>
            <Plus size={16} />
            افزودن نمودار
          </button>
        </div>
      )}
    </>
  );
  const [targets, saveTargets] = useSaved<KpiTarget[]>('targets', () => []);
  const extension = {
    targetEditor: (
      <KpiTargetEditor
        kpis={allowed.map((a) => {
          const k = data.kpis.find((k) => k.id === a.kpi)!;
          return {
            ...k,
            id: a.key,
            name: k.name + ' · ' + a.label,
            preferred_direction: defs.find((d) => d.id === a.kpi)?.direction === 'lower' ? 'LOWER' : 'HIGHER',
          };
        })}
        targets={targets}
        admin={role === 'admin'}
        initialKpi=""
        onSave={async (p, value, direction, n) => {
          if (role !== 'admin' || !allowedIds.has(p.kpiId)) throw Error('دسترسی ندارید.');
          saveTargets(
            appendKpiTargetRevision(
              targets,
              p,
              { value, direction, savedAt: new Date().toISOString(), actor: roles[role] },
              n,
            ),
          );
        }}
      />
    ),

    dates,
    dashboard,
    count: max ? 1 : widgetsVisible.length,
    entry: (
      <Entry
        defs={defs}
        allowed={allowed.filter((a) => scope(role, a).enter)}
        rows={rows}
        save={(batch) =>
          saveRows([
            ...rows.filter((r) => !batch.some((b) => r.key === b.key && r.period === b.period)),
            ...batch,
          ])
        }
      />
    ),
    scope: (
      <>
        <button
          className="secondary review-filter"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          فیلترها
        </button>
        <select aria-label="دامنه سازمانی" value={sc} onChange={(e) => S(e.target.value)}>
          {scopes.map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </>
    ),
    includes: (id: string) => allowed.some((a) => a.kpi === id && scope(role, a)[sc as 'visible']),
    latest: new Map(
      allowed.flatMap((a) => {
        const last = series(a.key, rows).at(-1);
        return last ? [[a.kpi, last.value] as const] : [];
      }),
    ),
    detail: d && (
      <Profile
        key={id}
        d={d}
        allowed={allowed.filter((a) => a.kpi === id)}
        rows={rows}
        suggest={(key) => open(key, true)}
      />
    ),
    editor: (close: () => void) => (
      <ManualKpiForm
        data={data}
        id={id}
        close={close}
        refresh={async () => {}}
        custom={{
          frequencies,
          positions: d?.kind === 'position' ? d.links : [],
          save: (v, links) => {
            if (defs.some((x) => x.id !== id && x.code === v.code)) throw Error('کد شاخص تکراری است.');
            if (v.org_unit_id && links.length) throw Error('دپارتمان یا سمت را انتخاب کنید.');
            const next: Definition = {
              id: d?.id ?? crypto.randomUUID(),
              code: v.code,
              name: v.name,
              description: v.description,
              formula: v.formula_text,
              unit: v.unit,
              frequency: v.frequency as Frequency,
              source: v.data_source,
              readiness: v.readiness_status,
              direction: d?.direction ?? 'unknown',
              kind: links.length ? 'position' : v.org_unit_id ? 'department' : 'organization',
              links: links.length ? links : [v.org_unit_id || 'org'],
            };
            saveDefs(d ? defs.map((x) => (x.id === id ? next : x)) : [...defs, next]);
          },
        }}
      />
    ),
  };
  return (
    <PeriodTargets.Provider value={targets}>
      <KPIList {...{ data, id }} extension={original ? undefined : extension} refresh={async () => {}} />
      {config && (
        <Configure
          editing={widgets.some((v) => v.id === config.id)}
          initial={config}
          {...{ defs, allowed, rows, role, okr, suggested }}
          close={() => C(null)}
          save={(w) => {
            W(
              widgets.some((x) => x.id === w.id)
                ? widgets.map((x) => (x.id === w.id ? w : x))
                : [...widgets, w],
            );
            C(null);
            go('/kpis');
          }}
        />
      )}
    </PeriodTargets.Provider>
  );
}
createRoot(document.getElementById('app')!).render(<Preview />);
// A native modal makes the rest of the shell inert. Keep annotation controls inside it.
function ReviewFeedback() {
  const [host, setHost] = useState<Element>(document.body);
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setHost(document.querySelector('dialog[open]') ?? document.body);
    });
    observer.observe(document.body, {
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);
  return createPortal(<Feedback previewKey="nama-kpi-review:feedback" />, host);
}
