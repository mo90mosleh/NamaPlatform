import { Chart as LegacyChart, latestKpiMeasurement } from '../KpiMonitoring';
import { activeKpiTargets } from '../okr/kpi-targets';
import { loadPortfolio } from '../okr/portfolio-storage';
import { isoToJalaliInput } from '../persian-dates';
import { mayViewOkr } from '../demo-access';
import { useState } from 'react';
import {
  FileText,
  Link2,
  History,
  Maximize2,
  Target,
  ChartNoAxesCombined,
  ClipboardList,
} from 'lucide-react';
import type { Data } from '../types';
import { Link } from '../ui';
import { HomeModal as Modal } from './Modal';
import { Avatar } from '../PersonContacts';
import { objectivePace, keyResultProgress, number } from '../okr/model';
import { ObjectiveStatus } from '../okr/ObjectiveStatus';
import { Chart, SeriesTitle } from '../commercial-kpi-dashboard/Chart';
import { PeriodTargets } from '../commercial-kpi-dashboard/targets';
import { series } from '../commercial-kpi-dashboard/model';
import { evaluateKpiAchievement } from '../kpi-targets';
import { DocumentCards } from '../References';
import { departments, tree, personalProcesses, resolve, url, type Widget } from './model';
import type { useCharts } from './source';
type Source = ReturnType<typeof useCharts>;
export function SourceChart({
  id,
  source,
  data,
  maximized,
}: {
  id?: string;
  source: Source;
  data: Data;
  maximized?: boolean;
}) {
  if (source.error) return <p role="status">{source.error}</p>;
  if (source.legacy) {
    const c = source.legacy.cards.find((c) => c.id === id),
      k = c && data.kpis.find((k) => k.id === c.kpiId);
    if (!c || !k) return <p>نمودار انتخاب نشده، حذف شده یا دیگر در دسترس نیست.</p>;
    const targets = mayViewOkr(data) ? (activeKpiTargets(loadPortfolio(data)).get(k.id) ?? []) : [];
    return (
      <LegacyChart
        card={c}
        kpi={k}
        rows={source.legacy.measurements.filter((r) => r.kpiId === k.id)}
        targets={[...targets]}
      />
    );
  }
  if (!source.value) return <p role="status">در حال دریافت نمودار…</p>;
  const s = source.value,
    w = s.widgets.find((w) => w.id === id);
  if (!w) return <p>نمودار انتخاب نشده، حذف شده یا دیگر در دسترس نیست.</p>;
  const primary = s.defs.find(d => d.id === w.a.split('/')[0]);
  const secondary = w.family === 'combo' ? s.defs.find(d => d.id === w.b.split('/')[0]) : undefined;
  if (!primary || (w.family === 'combo' && !secondary)) return <p>نمودار در دسترس نیست.</p>;
  return (
    <PeriodTargets.Provider value={s.targets}>
      <div className="home-series"><SeriesTitle primary={primary} secondary={secondary} theme={w.theme}/></div>
      <Chart w={w} defs={s.defs} rows={s.rows} okr={data.okr?.portfolio} maximized={maximized} />
    </PeriodTargets.Provider>
  );
}
export function WidgetBody({ w, data, source }: { w: Widget; data: Data; source: Source }) {
  const [goal, G] = useState(''),
    [large, L] = useState(false);
  const p = data.myGoals,
    selected = p?.objectives.find((g) => g.id === goal);
  const cycle = p?.cycles[0],
    now = new Date();
  if (w.kind === 'links')
    return (
      <ul>
        {w.links.map((r, i) => {
          const v = resolve(data, r);
          const Icon = {
            url: Link2,
            process: ClipboardList,
            objective: Target,
            kpi: ChartNoAxesCombined,
            powerBi: ChartNoAxesCombined,
          }[r.kind];
          return v ? (
            <li key={i}>
              {r.kind === 'url' ? (
                <a href={v.path} target="_blank" rel="noopener noreferrer">
                  <Icon size={18} />
                  {v.name}
                </a>
              ) : (
                <Link to={v.path}>
                  <Icon size={18} />
                  {v.name}
                </Link>
              )}
            </li>
          ) : null;
        })}
        {!w.links.some((r) => resolve(data, r)) && <p>از تنظیمات ویجت لینک اضافه کنید.</p>}
      </ul>
    );
  if (w.kind === 'team') {
    const units = departments(data),
      unit = units.find((u) => u.id === w.department) ?? units[0];
    return unit ? (
      <>
        <small>{unit.name}</small>
        <ul className="home-team">
          {tree(data, unit.id).map(({ position, depth }) => (
            <li style={{ paddingInlineStart: Math.min(depth, 6) * 14 }} key={position.id}>
              <strong>{position.title}</strong>
              {data.assignments
                .filter((a) => a.position_id === position.id)
                .map((a) => {
                  const person = data.persons.find((p) => p.id === a.person_id);
                  return person ? (
                    <div key={a.id}>
                      <Avatar person={person} />
                      <span>{person.display_name}</span>
                      {person.id === data.user.personId && <small>شما</small>}
                    </div>
                  ) : null;
                })}
            </li>
          ))}
        </ul>
      </>
    ) : (
      <p>دپارتمان مرتبط با حساب شما مشخص نشده است.</p>
    );
  }
  if (w.kind === 'goals')
    return (
      <>
        {cycle && <small>{cycle.title}</small>}
        {!p ? (
          <p>دریافت اهداف انجام نشد.</p>
        ) : !p.objectives.length ? (
          <p>برای دورهٔ جاری هدفی ثبت نشده است.</p>
        ) : (
          <ul>
            {p.objectives.map((g) => {
              const pace = objectivePace(p, g.id, now);
              return (
                <li key={g.id}>
                  <button className="home-goal" data-tour="home-goal" onClick={() => G(g.id)}>
                    <span>{g.title}</span>
                    <span>
                      <ObjectiveStatus value={pace.status} />
                      <b>{number.format(pace.actual)}٪</b>
                    </span>
                    <progress max={100} value={pace.actual} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {selected && p && (
          <Modal label={selected.title} className="panel home-dialog" onClose={() => G('')}>
            <h2>{selected.title}</h2>
            <ObjectiveStatus value={objectivePace(p, selected.id, now).status} />
            <p>{number.format(objectivePace(p, selected.id, now).actual)}٪</p>
            {p.keyResults
              .filter((r) => r.objectiveId === selected.id)
              .map((r) => (
                <section className="home-kr" key={r.id}>
                  <h3>{r.title}</h3>
                  <p>
                    مقدار فعلی {number.format(r.current)} · هدف {number.format(r.target)} {r.unit}
                  </p>
                  <progress value={keyResultProgress(r)} max={100} />
                  <b>{number.format(keyResultProgress(r))}٪</b>
                </section>
              ))}
            <button className="secondary" onClick={() => G('')}>
              بستن
            </button>
          </Modal>
        )}
      </>
    );
  if (w.kind === 'kpis' && source.legacy) {
    const positions = new Set(
      data.assignments.filter((a) => a.person_id === data.user.personId).map((a) => a.position_id),
    );
    const ids = new Set(
      (data.kpiOrgLinks ?? [])
        .filter((l) => l.position_id && positions.has(l.position_id))
        .map((l) => l.kpi_id),
    );
    return (
      <ul>
        {data.kpis
          .filter((k) => ids.has(k.id))
          .map((k) => {
            const measured = latestKpiMeasurement(data, k.id);
            const last = measured && Number.isFinite(measured.value) ? measured : undefined;
            const target =
              typeof k.target_value === 'number' && Number.isFinite(k.target_value)
                ? {
                    value: k.target_value,
                    direction:
                      k.preferred_direction === 'LOWER'
                        ? ('LOWER' as const)
                        : k.preferred_direction === 'HIGHER'
                          ? ('HIGHER' as const)
                          : undefined,
                    source: 'definition' as const,
                  }
                : null;
            const status = last ? evaluateKpiAchievement(last.value, target) : null;
            return (
              <li key={k.id}>
                <Link to={'/kpis/' + k.id}>
                  <span>{k.name}</span>
                  <span>
                    {last ? number.format(last.value) + ' ' + k.unit : 'ثبت نشده'}
                    <small>
                      {last ? isoToJalaliInput(last.date) : ''}{' '}
                      {status ? (status.achieved ? 'محقق شده' : 'زیر هدف') : 'هدف معتبر تعریف نشده'}
                    </small>
                  </span>
                </Link>
              </li>
            );
          })}
        {!ids.size && <p>تخصیص شخصی ثبت نشده است.</p>}
      </ul>
    );
  }
  if (w.kind === 'kpis') {
    const s = source.value;
    // Match authoritative subject identity, never organization-wide visibility.
    const mine = source.value?.allowed.filter((a) => sourceSubjects(source, data, a.subjectId)) ?? [];
    return source.error ? (
      <p>{source.error}</p>
    ) : (
      <ul>
        {mine.map((a) => {
          const k = data.kpis.find((k) => k.id === a.kpi)!,
            last = series(a.key, s!.rows).at(-1),
            target = last
              ? s!.targets
                  .find((t) => t.kpiId === a.key && t.start <= last.period && t.end >= last.period)
                  ?.revisions.at(-1)
              : undefined,
            performance =
              last && target
                ? evaluateKpiAchievement(last.value, {
                    value: target.value,
                    direction: target.direction,
                    source: 'period',
                  })
                : null;
          return (
            <li key={a.key}>
              <Link to={'/kpis/' + a.kpi}>
                <span>
                  {k.name}
                  <small>{a.label}</small>
                </span>
                <span>
                  {last ? number.format(last.value) + ' ' + k.unit : 'ثبت نشده'}
                  <small>
                    {last ? isoToJalaliInput(last.period) : ''}{' '}
                    {performance ? (performance.achieved ? 'محقق شده' : 'زیر هدف') : ''}
                  </small>
                </span>
              </Link>
            </li>
          );
        })}
        {!mine.length && <p>تخصیص شخصی ثبت نشده است.</p>}
      </ul>
    );
  }
  if (w.kind === 'chart')
    return (
      <>
        <SourceChart id={w.chart} source={source} data={data} />
        <button className="icon-button" aria-label="بزرگ‌نمایی نمودار منتخب" onClick={() => L(true)}>
          <Maximize2 size={17} />
        </button>
        {large && (
          <Modal className="panel home-chart-dialog" label="نمودار منتخب" onClose={() => L(false)}>
            <button className="secondary" onClick={() => L(false)}>
              بستن
            </button>
            <SourceChart id={w.chart} source={source} data={data} maximized />
          </Modal>
        )}
      </>
    );
  if (w.kind === 'processes') {
    const personal = personalProcesses(data),
      ids = new Set(personal.map((n) => n.id));
    const nodes = [
      ...personal,
      ...w.selected.flatMap((id) => {
        const n = data.nodes.find((n) => n.id === id && n.kind === 'PROCESS');
        return n && !ids.has(id) ? [n] : [];
      }),
    ];
    return (
      <ul>
        {nodes.map((n) => (
          <li key={n.id}>
            <Link to={'/processes/' + n.id}>
              {n.name}
              {!ids.has(n.id) && <small>منتخب</small>}
            </Link>
          </li>
        ))}
        {!nodes.length && <p>فرآیند مرتبط یا منتخب ثبت نشده است.</p>}
      </ul>
    );
  }
  if (w.kind === 'documents')
    return (
      <DocumentCards
        data={{
          ...data,
          documents: w.selected.flatMap((id) => {
            const d = data.documents.find((d) => d.id === id);
            return d &&
              (!d.process_id || data.nodes.some((n) => n.id === d.process_id)) &&
              url(d.external_url ?? '')
              ? [d]
              : [];
          }),
        }}
      />
    );
  let recent: string[] = [];
  try {
    const raw = JSON.parse(
      localStorage.getItem(
        'nama-recent-v1:' + JSON.stringify([data.organization.id, data.user.email.toLowerCase()]),
      ) ?? '[]',
    );
    if (Array.isArray(raw)) recent = [...new Set(raw.filter((v): v is string => typeof v === 'string'))];
  } catch {}
  const links = recent.flatMap((path) => {
    if (path.startsWith('/process-map')) return [];
    for (const kind of ['process', 'kpi', 'objective', 'powerBi'] as const) {
      const prefix = {
        process: '/processes/',
        kpi: '/kpis/',
        objective: '/okr/',
        powerBi: '/kpis/power-bi/',
      }[kind];
      if (path.startsWith(prefix)) {
        const r = resolve(data, { kind, id: path.slice(prefix.length) });
        if (r) return [r];
      }
    }
    return [];
  });
  return (
    <ul>
      {links.map((l) => (
        <li key={l.path}>
          <Link to={l.path}>
            <History size={17} />
            {l.name}
          </Link>
        </li>
      ))}
      {!links.length && <p>هنوز بازدیدی ثبت نشده است.</p>}
    </ul>
  );
}
function sourceSubjects(source: Source, data: Data, id: string) {
  return (
    source.subjects?.some(
      (s) => s.subject_id === id && s.person_id === data.user.personId && !!data.user.personId,
    ) ?? false
  );
}
