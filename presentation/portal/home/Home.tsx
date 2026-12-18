import { useEffect, useRef, useState } from 'react';
import {
  Settings2,
  Save,
  Plus,
  RotateCcw,
  X,
  MoreHorizontal,
  ArrowUp,
  ArrowDown,
  Trash2,
  Link2,
  Users,
  Target,
  ChartNoAxesCombined,
  FileText,
  History,
  ClipboardList,
  Check,
} from 'lucide-react';
import { Link } from '../ui';
import { mayViewOkr } from '../demo-access';
import type { Data } from '../types';
import { DashboardDate, DashboardSearch } from '../DashboardWidgets';
import { HomeModal as Modal } from './Modal';
import {
  create,
  kinds,
  titles,
  owner,
  defaults,
  reorder,
  resolve,
  type Widget,
  type Kind,
  type Layout,
} from './model';
import { load, save } from './persistence';
import { Settings } from './Settings';
import { WidgetBody } from './Widgets';
import { useCharts } from './source';
import { Resize } from './Resize';
import '../quick-links.css';
import './home.css';
const icons = {
  links: Link2,
  team: Users,
  goals: Target,
  kpis: ChartNoAxesCombined,
  chart: ChartNoAxesCombined,
  processes: ClipboardList,
  documents: FileText,
  recents: History,
};
export function Home({ data }: { data: Data }) {
  return <Workspace key={owner(data)} data={data} />;
}
function Workspace({ data }: { data: Data }) {
  const [layout, L] = useState<Layout>(),
    [draft, D] = useState<Widget[] | null>(null),
    [error, E] = useState(''),
    [busy, B] = useState(false),
    [picker, P] = useState(false),
    [settings, S] = useState<Widget | null>(null),
    [confirm, C] = useState<Widget | 'reset' | null>(null),
    [menu, M] = useState(''),
    [resize, R] = useState<{ id: string; size: Pick<Widget, 'width' | 'height'> } | null>(null);
  const source = useCharts(data),
    alive = useRef(true),
    drag = useRef('');
  const touch = useRef<{ id: string; x: number; y: number; target: string; moving: boolean } | null>(null);
  const [drop, Drop] = useState('');
  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, []);
  async function reload() {
    E('');
    try {
      const next = await load(data);
      if (alive.current) L(next);
    } catch (e) {
      if (alive.current) E(e instanceof Error ? e.message : 'دریافت چیدمان انجام نشد.');
    }
  }
  const allowed = kinds(data),
    widgets = (draft ?? layout?.widgets ?? []).filter((w) => allowed.includes(w.kind));
  function update(next: Widget[]) {
    if (draft) D(next);
  }
  async function commit() {
    if (!layout || !draft || busy) return;
    B(true);
    E('');
    try {
      const cleaned = draft
        .filter((w) => allowed.includes(w.kind))
        .map((w) => ({
          ...w,
          links: w.links.filter((r) => resolve(data, r)),
          selected: w.selected.filter((id) =>
            w.kind === 'documents'
              ? data.documents.some((d) => d.id === id)
              : data.nodes.some((n) => n.id === id && n.kind === 'PROCESS'),
          ),
          chart: w.chart,
        }));
      const next = await save(data, layout.revision, cleaned);
      if (alive.current) {
        L(next);
        D(null);
      }
    } catch (e) {
      if (alive.current) E(e instanceof Error ? e.message : 'ذخیره انجام نشد.');
    } finally {
      if (alive.current) B(false);
    }
  }
  function apply(w: Widget) {
    if (!draft) return;
    D(draft.some((v) => v.id === w.id) ? draft.map((v) => (v.id === w.id ? w : v)) : [...draft, w]);
    S(null);
    P(false);
  }
  function move(w: Widget, delta: number) {
    if (!draft) return;
    const i = draft.findIndex((v) => v.id === w.id);
    if (i + delta >= 0 && i + delta < draft.length) D(reorder(draft, i, i + delta));
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        R(null);
        drag.current = '';
        touch.current = null;
        Drop('');
        M('');
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  return (
    <section className={'home-v6 layout-page' + (draft ? ' home-edit' : '')} aria-label="خانه نما">
      <div className="home-top">
        <DashboardDate />
        <DashboardSearch data={data} />
        <button
          className="primary home-primary"
          data-tour="home-personalize"
          disabled={!layout || busy}
          title={draft ? 'ذخیره چیدمان' : 'شخصی‌سازی'}
          aria-label={draft ? 'ذخیره چیدمان' : 'شخصی‌سازی'}
          onClick={() => (draft ? commit() : D(structuredClone(layout!.widgets)))}
        >
          {draft ? <Save size={18} /> : <Settings2 size={18} />}
          <span>{draft ? 'ذخیره چیدمان' : 'شخصی‌سازی'}</span>
        </button>
      </div>
      {error && (
        <div role="alert" className="alert error">
          {error}
          <button className="secondary" disabled={busy} onClick={() => (draft ? commit() : reload())}>
            تلاش مجدد
          </button>
        </div>
      )}
      {!layout && !error && <p role="status">در حال دریافت چیدمان…</p>}
      {draft && (
        <div className="home-editbar">
          <button className="primary" data-tour="home-add-widget" onClick={() => P(true)}>
            <Plus size={17} />
            افزودن ویجت
          </button>
          <span />
          <button className="secondary" onClick={() => C('reset')}>
            <RotateCcw size={17} />
            بازنشانی چیدمان
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              D(null);
              R(null);
              E('');
              void reload();
            }}
          >
            <X size={17} />
            لغو تغییرات
          </button>
        </div>
      )}
      {layout && !widgets.length && (
        <p className="empty-inline">چیدمان خالی است. با شخصی‌سازی، ویجت دلخواه را اضافه کنید.</p>
      )}
      <div className="home-grid">
        {widgets.map((w, i) => {
          const Icon = icons[w.kind],
            size = resize?.id === w.id ? resize.size : w;
          return (
            <article
              key={w.id}
              className={'panel home-card' + (resize?.id === w.id ? ' home-preview' : '')}
              data-instance={w.id}
              data-drop={drop === w.id ? 'true' : undefined}
              data-widget={w.kind}
              data-width={size.width}
              data-height={size.height}
              onDragOver={(e) => {
                if (draft && !resize) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!draft || !drag.current || resize) return;
                const from = draft.findIndex((v) => v.id === drag.current),
                  to = draft.findIndex((v) => v.id === w.id);
                if (from >= 0 && to >= 0) D(reorder(draft, from, to));
                drag.current = '';
              }}
            >
              <header
                onPointerDown={(e) => {
                  if (
                    !draft ||
                    resize ||
                    e.pointerType === 'mouse' ||
                    (e.target as Element).closest('button')
                  )
                    return;
                  touch.current = { id: w.id, target: w.id, x: e.clientX, y: e.clientY, moving: false };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  const t = touch.current;
                  if (!t) return;
                  if (Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10 && !t.moving) return;
                  t.moving = true;
                  e.preventDefault();
                  const target = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest<HTMLElement>('.home-card')?.dataset.instance;
                  if (target) {
                    t.target = target;
                    Drop(target);
                  }
                }}
                onPointerUp={() => {
                  const t = touch.current;
                  touch.current = null;
                  Drop('');
                  if (t?.moving && draft) {
                    const a = draft.findIndex((v) => v.id === t.id),
                      b = draft.findIndex((v) => v.id === t.target);
                    if (a >= 0 && b >= 0) D(reorder(draft, a, b));
                  }
                }}
                onPointerCancel={() => {
                  touch.current = null;
                  Drop('');
                }}
                onLostPointerCapture={() => {
                  touch.current = null;
                  Drop('');
                }}
                draggable={!!draft && !resize}
                onDragStart={(e) => {
                  if ((e.target as Element).closest('button')) {
                    e.preventDefault();
                    return;
                  }
                  drag.current = w.id;
                  e.dataTransfer.setData('text/plain', w.id);
                }}
                onDragEnd={() => {
                  drag.current = '';
                }}
              >
                <h2>
                  <Icon size={21} />
                  {w.title}
                </h2>
                {draft && (
                  <div className="home-menu">
                    <button
                      className="icon-button"
                      aria-label={'منوی ' + w.title}
                      aria-expanded={menu === w.id}
                      onClick={() => M(menu === w.id ? '' : w.id)}
                    >
                      <MoreHorizontal size={19} />
                    </button>
                    {menu === w.id && (
                      <div className="panel" role="group">
                        <button
                          onClick={() => {
                            S(w);
                            M('');
                          }}
                        >
                          <Settings2 size={16} />
                          تنظیمات ویجت
                        </button>
                        <button
                          disabled={!i}
                          onClick={() => {
                            move(w, -1);
                            M('');
                          }}
                        >
                          <ArrowUp size={16} />
                          انتقال به قبل
                        </button>
                        <button
                          disabled={i === widgets.length - 1}
                          onClick={() => {
                            move(w, 1);
                            M('');
                          }}
                        >
                          <ArrowDown size={16} />
                          انتقال به بعد
                        </button>
                        <button
                          onClick={() => {
                            C(w);
                            M('');
                          }}
                        >
                          <Trash2 size={16} />
                          حذف ویجت
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </header>
              <div className="home-body" tabIndex={0}>
                <WidgetBody key={w.id} w={w} data={data} source={source} />
              </div>
              {!draft &&
                w.kind !== 'links' &&
                w.kind !== 'chart' &&
                w.kind !== 'recents' &&
                (w.kind !== 'goals' || mayViewOkr(data)) && (
                  <Link
                    className="home-view-all"
                    to={
                      w.kind === 'team'
                        ? '/organization/chart'
                        : w.kind === 'goals'
                          ? '/okr?tab=goals'
                          : w.kind === 'kpis'
                            ? '/kpis?tab=profiles'
                            : w.kind === 'processes'
                              ? '/processes'
                              : '/documents'
                    }
                  >
                    مشاهده همه
                  </Link>
                )}
              {draft && (
                <Resize
                  w={w}
                  preview={(s) => R(s ? { id: w.id, size: s } : null)}
                  apply={(s) => update(draft.map((v) => (v.id === w.id ? { ...v, ...s } : v)))}
                />
              )}
              {resize?.id === w.id && (
                <output aria-live="polite">
                  {size.width === 4 ? 'تمام عرض' : size.width === 2 ? 'نصف' : 'یک‌چهارم'} ·{' '}
                  {size.height * 108 - 16} پیکسل
                </output>
              )}
            </article>
          );
        })}
      </div>
      {picker && !settings && (
        <Modal label="افزودن ویجت" className="panel home-dialog" onClose={() => P(false)}>
          <h2>افزودن ویجت</h2>
          <div className="home-picker">
            {allowed.map((kind) => {
              const Icon = icons[kind],
                exists =
                  !['links', 'chart', 'documents'].includes(kind) && widgets.some((w) => w.kind === kind);
              return (
                <button className="secondary" disabled={exists} key={kind} onClick={() => S(create(kind))}>
                  <Icon size={24} />
                  {titles[kind]}
                  {exists && <Check size={16} />}
                </button>
              );
            })}
          </div>
          <button className="secondary" onClick={() => P(false)}>
            بستن
          </button>
        </Modal>
      )}
      {settings && draft && (
        <Settings initial={settings} data={data} source={source} close={() => S(null)} apply={apply} />
      )}
      {confirm && (
        <Modal
          label={confirm === 'reset' ? 'بازنشانی چیدمان' : 'حذف ویجت'}
          className="panel home-dialog"
          onClose={() => C(null)}
        >
          <h2>{confirm === 'reset' ? 'بازنشانی چیدمان' : `حذف «${confirm.title}»`}</h2>
          <p>
            {confirm === 'reset'
              ? 'چیدمان پیش‌فرض جایگزین پیش‌نویس شود؟'
              : 'فقط این ویجت از چیدمان حذف می‌شود. داده‌های اصلی حفظ می‌شوند.'}
          </p>
          <button className="secondary" onClick={() => C(null)}>
            انصراف
          </button>
          <button
            className="primary"
            onClick={() => {
              D(confirm === 'reset' ? defaults(data, []).widgets : draft!.filter((w) => w.id !== confirm.id));
              C(null);
            }}
          >
            تأیید
          </button>
        </Modal>
      )}
    </section>
  );
}
