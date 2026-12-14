import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown,
  ArrowUp,
  ChartNoAxesCombined,
  ClipboardList,
  FileInput,
  Maximize2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { Shell } from '../Shell';
import { AvailabilityContext } from '../AvailabilityContext';
import { createAvailability } from '../availability';
import { Feedback } from '../../feedback/Feedback';
import { PowerBiReports } from '../PowerBiReports';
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
import '../design-system.css';
import '../workspace-frame.css';
import '../mobile-workspaces.css';
import '../adaptive-layout.css';
import './style.css';
const tabs = { inventory: 'فهرست شاخص‌ها', dashboard: 'داشبورد من', entry: 'ثبت عملکرد', bi: 'Power BI' };
type Tab = keyof typeof tabs;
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
const getTab = () => {
  const t = location.hash.split('/').at(-1) ?? '';
  return Object.hasOwn(tabs, t) ? (t as Tab) : 'inventory';
};
function Preview() {
  const [role, R] = useState('admin'),
    [okr, O] = useState(true),
    [bi, B] = useState(true);
  const [defs, D] = useSaved<Definition[]>('definitions', () => definitions),
    [rows, M] = useSaved<Measure[]>('records', () => seed(definitions));
  const data = { ...base, user: { ...base.user, name: roles[role] } };
  const av = createAvailability(window.__PORTAL_CONFIG__, data, { okr, reports: bi });
  return (
    <AvailabilityContext.Provider value={{ availability: av, data }}>
      <Shell data={data} path="/kpis">
        <div className="kp-review">
          <header className="kp-head">
            <div>
              <small>پیش‌نمایش طراحی · داده‌های آزمایشی</small>
              <h1>مدیریت شاخص‌های عملکرد</h1>
            </div>
            <div className="kp-inline">
              <label>
                نقش آزمایشی{' '}
                <select value={role} onChange={(e) => R(e.target.value)}>
                  {Object.entries(roles).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <details className="kp-modules">
                <summary>ماژول‌ها</summary>
                <div>
                  <label>
                    <input type="checkbox" checked={okr} onChange={(e) => O(e.target.checked)} />
                    OKR
                  </label>
                  <label>
                    <input type="checkbox" checked={bi} onChange={(e) => B(e.target.checked)} />
                    Power BI
                  </label>
                </div>
              </details>
            </div>
          </header>
          <Workspace key={role} {...{ role, okr, bi, defs, rows }} saveDefs={D} saveRows={M} />
        </div>
      </Shell>
      <ReviewFeedback />
    </AvailabilityContext.Provider>
  );
}
type Props = {
  role: string;
  okr: boolean;
  bi: boolean;
  defs: Definition[];
  rows: Measure[];
  saveDefs: (d: Definition[]) => void;
  saveRows: (r: Measure[]) => void;
};
function Workspace({ role, okr, bi, defs, rows, saveDefs, saveRows }: Props) {
  const [tab, T] = useState<Tab>(getTab),
    [detail, P] = useState(''),
    [search, Q] = useState(''),
    [sc, S] = useState('visible'),
    [freq, F] = useState(''),
    [ready, H] = useState(''),
    [position, setPosition] = useState(''),
    [kind, setKind] = useState(''),
    [department, U] = useState('');
  const [range, G] = useState('همین سال'),
    [from, L] = useState(period(today(), 'سالانه')),
    [to, E] = useState(today());
  const [config, C] = useState<Widget | null>(null),
    [suggested, Y] = useState(false),
    [message, N] = useState('');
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
      wide: false,
    };
  }
  const [widgets, W] = useSaved<Widget[]>('widgets:' + role, () =>
    allowed
      .filter((a, i, all) => all.findIndex((v) => v.kpi === a.kpi) === i)
      .slice(0, 2)
      .map((a, i) => ({ ...widget(a.key), family: i ? 'bar' : 'card' })),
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
  const candidates = allowed.filter(
    (a) => (!position || a.position === position) && (!department || a.dept === department) && scope(role, a)[sc as 'visible'],
  );
  const inventory = defs.filter(
    (d) =>
      candidates.some((a) => a.kpi === d.id) &&
      (!kind || d.kind === kind) &&
      (!freq || d.frequency === freq) &&
      (!ready || d.readiness === ready) &&
      (d.code + ' ' + d.name).includes(search.trim()),
  );
  const d = defs.find((v) => v.id === detail);
  function nav(t: Tab) {
    P('');
    T(t);
    location.hash = '/kpis/review/' + t;
  }
  useEffect(() => {
    const h = () => {
      T(getTab());
      P('');
    };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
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
  const active = tab === 'bi' && !bi ? 'inventory' : tab;
  return (
    <>
      <nav className="kp-tabs" aria-label="فضای شاخص‌ها">
        {Object.entries(tabs)
          .filter(([t]) => t !== 'bi' || bi)
          .map(([t, name], i) => {
            const Icon = [ClipboardList, ChartNoAxesCombined, FileInput, ChartNoAxesCombined][i];
            return (
              <button key={t} aria-current={active === t ? 'page' : undefined} onClick={() => nav(t as Tab)}>
                <Icon size={16} />
                {name}
              </button>
            );
          })}
      </nav>
      {active === 'inventory' &&
        (d ? (
          <Profile
            d={d}
            allowed={allowed.filter((a) => a.kpi === d.id)}
            rows={rows}
            edit={role === 'admin'}
            back={() => P('')}
            suggest={(key) => open(key, true)}
            save={(next) => saveDefs(defs.map((v) => (v.id === next.id ? next : v)))}
          />
        ) : (
          <section className="kp-section">
            <header>
              <h2>فهرست شاخص‌ها</h2>
              <small>{inventory.length.toLocaleString('fa-IR')} تعریف شاخص</small>
            </header>
            <div className="kp-tools">
              <input
                aria-label="جست‌وجو"
                placeholder="جست‌وجوی عنوان یا کد…"
                value={search}
                onChange={(e) => Q(e.target.value)}
              />
              <select aria-label="دامنه سازمانی" value={sc} onChange={(e) => S(e.target.value)}>
                {scopes.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <select aria-label="دپارتمان" value={department} onChange={(e) => U(e.target.value)}>
                <option value="">همه دپارتمان‌ها</option>
                {Object.entries(units)
                  .filter(([id]) => allowed.some((a) => a.dept === id))
                  .map(([id, n]) => (
                    <option key={id} value={id}>
                      {n}
                    </option>
                  ))}
              </select>
              <select aria-label="سمت" value={position} onChange={(e) => setPosition(e.target.value)}>
                <option value="">همه سمت‌ها</option>
                {positions.filter(p => allowed.some(a => a.position === p.id)).map(p =>
                  <option key={p.id} value={p.id}>{p.title}</option>
                )}
              </select>
              <select aria-label="سطح شاخص" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">همه سطوح</option>
                <option value="position">سمتی</option>
                <option value="department">دپارتمانی</option>
                <option value="organization">سازمانی</option>
              </select>
              <select aria-label="تناوب" value={freq} onChange={(e) => F(e.target.value)}>
                <option value="">همه تناوب‌ها</option>
                {[...new Set(defs.map((v) => v.frequency))].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <select aria-label="آمادگی" value={ready} onChange={(e) => H(e.target.value)}>
                <option value="">همه وضعیت‌ها</option>
                {['آماده پایش', 'در انتظار داده'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="kp-table">
              <table>
                <thead>
                  <tr>
                    {['شاخص عملکرد', 'تناوب', 'تخصیص مجاز', 'آمادگی'].map((n) => (
                      <th key={n}>{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {inventory.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <button className="kp-record" onClick={() => P(v.id)}>
                          {v.name}
                          <small>{v.code}</small>
                        </button>
                      </td>
                      <td>{v.frequency}</td>
                      <td>
                        {v.kind === 'position' ? 'سمت' : v.kind === 'department' ? 'دپارتمان' : 'سازمان'} ·{' '}
                        {allowed.filter((a) => a.kpi === v.id).length.toLocaleString('fa-IR')}
                      </td>
                      <td>{v.readiness}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!inventory.length && <p>شاخصی با این فیلترها پیدا نشد.</p>}
            </div>
          </section>
        ))}
      {active === 'dashboard' && (
        <section className="kp-section">
          <header>
            <h2>داشبورد من</h2>
            <button className="primary" disabled={!allowed.length} onClick={() => open(allowed[0].key)}>
              <Plus size={16} />
              افزودن ابزارک
            </button>
          </header>
          <div className="kp-tools">
            <select
              aria-label="بازه سریع"
              value={range}
              onChange={(e) => {
                G(e.target.value);
                const f = ranges[e.target.value];
                if (f) {
                  L(period(today(), f));
                  E(today());
                }
              }}
            >
              {Object.keys(ranges).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <JalaliDatePicker
              label="از تاریخ"
              value={from}
              onChange={(v) => {
                G('بازه دلخواه');
                L(v);
              }}
            />
            <JalaliDatePicker
              label="تا تاریخ"
              value={to}
              onChange={(v) => {
                G('بازه دلخواه');
                E(v);
              }}
            />
          </div>
          {from > to && to ? (
            <p role="alert">پایان بازه قبل از آغاز آن است.</p>
          ) : (
            <div className="kp-widgets">
              {widgetsVisible.map((w, i) => {
                const a = allowed.find((a) => a.key === w.a)!,
                  definition = defs.find((v) => v.id === a.kpi)!;
                return (
                  <article className={w.wide ? 'wide' : ''} key={w.id}>
                    <header>
                      <div>
                        <h3>{definition.name}</h3>
                        <small>{a.label}</small>
                      </div>
                      <div className="kp-actions">
                        {[
                          [
                            Pencil,
                            'ویرایش',
                            () => {
                              Y(false);
                              C(w);
                            },
                            false,
                          ],
                          [ArrowUp, 'انتقال به قبل', () => move(w.id, -1), i === 0],
                          [ArrowDown, 'انتقال به بعد', () => move(w.id, 1), i === widgetsVisible.length - 1],
                          [
                            Maximize2,
                            'تغییر اندازه',
                            () => W(widgets.map((v) => (v.id === w.id ? { ...v, wide: !v.wide } : v))),
                            false,
                          ],
                          [Trash2, 'حذف', () => W(widgets.filter((v) => v.id !== w.id)), false],
                        ].map((item) => {
                          const [Icon, label, action, disabled] = item as [
                            typeof Pencil,
                            string,
                            () => void,
                            boolean,
                          ];
                          return (
                            <button
                              key={label}
                              aria-label={label}
                              title={label}
                              disabled={disabled}
                              onClick={action}
                            >
                              <Icon size={15} />
                            </button>
                          );
                        })}
                      </div>
                    </header>
                    <Chart w={w} {...{ defs, rows, role, okr, from, to: to || undefined }} />
                  </article>
                );
              })}
            </div>
          )}
          {!widgetsVisible.length && <p className="kp-empty">برای شروع یک ابزارک اضافه کنید.</p>}
        </section>
      )}
      {active === 'entry' && (
        <Entry
          defs={defs}
          allowed={allowed.filter((a) => scope(role, a).enter)}
          rows={rows}
          save={(batch) => saveRows([...rows, ...batch])}
        />
      )}
      {active === 'bi' && (
        <section className="kp-section">
          <h2>داشبوردهای Power BI</h2>
          <PowerBiReports
            reports={[]}
            commercial
            canManage={false}
            controls={null}
            onAdd={async () => false}
            onDelete={async () => false}
          />
        </section>
      )}
      {message && (
        <p role="status">
          {message}
          <button className="text-button" onClick={() => N('')}>
            بستن
          </button>
        </p>
      )}
      {config && (
        <Configure
          initial={config}
          {...{ defs, allowed, rows, role, okr, suggested }}
          close={() => C(null)}
          save={(w) => {
            W(
              widgets.some((v) => v.id === w.id)
                ? widgets.map((v) => (v.id === w.id ? w : v))
                : [...widgets, w],
            );
            C(null);
            nav('dashboard');
            N('ابزارک در داشبورد شما ذخیره شد.');
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('app')!).render(<Preview />);

// A native modal makes the rest of the shell inert. Keep annotation controls inside it.
function ReviewFeedback() {
  const [host, setHost] = useState<Element>(document.body);
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setHost(document.querySelector('dialog.kp-dialog[open]') ?? document.body);
    });
    observer.observe(document.body, { childList: true, attributes: true, attributeFilter: ['open'], subtree: true });
    return () => observer.disconnect();
  }, []);
  return createPortal(<Feedback previewKey="nama-kpi-review:feedback" />, host);
}
