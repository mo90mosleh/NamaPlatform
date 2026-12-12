import {useState, type FormEvent} from 'react';
import {measurementPeriodBounds} from './kpi-periods';
import {sameTargetPeriod, type KpiTarget, type TargetDirection, type TargetPeriod} from './kpi-targets';
import {isoToJalaliInput, jalaliInputToIso, normalizePersianDigits} from './persian-dates';
import type {KPI} from './types';
import {errorMessage, number} from './ui';

const directionLabels = {HIGHER: 'حداقل مقدار', LOWER: 'حداکثر مقدار'};
const labelPeriod = ({start, end}: TargetPeriod) => [start, end].map(isoToJalaliInput).join(' تا ');

export function KpiTargetEditor({kpis, targets, admin, initialKpi, onSave}: {
  kpis: readonly KPI[];
  targets: readonly KpiTarget[];
  admin: boolean;
  initialKpi: string;
  onSave: (period: TargetPeriod, value: number, direction: TargetDirection, expectedRevisions: number) => Promise<void>;
}) {
  const [kpiId, setKpiId] = useState(initialKpi || kpis[0]?.id || '');
  const [date, setDate] = useState('');
  const [editing, setEditing] = useState<KpiTarget | null>(null);
  const [value, setValue] = useState('');
  const [direction, setDirection] = useState<TargetDirection>(() =>
    kpis.find(row => row.id === kpiId)?.preferred_direction === 'LOWER' ? 'LOWER' : 'HIGHER');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{text: string; error?: boolean}>();
  const kpi = kpis.find(row => row.id === kpiId);
  const iso = jalaliInputToIso(date);
  const period = editing ?? (kpi && iso ? {kpiId, ...measurementPeriodBounds(iso, kpi.frequency)} : null);
  const history = targets.filter(row => row.kpiId === kpiId).sort((a, b) => b.start.localeCompare(a.start));
  const existing = period && history.find(row => sameTargetPeriod(row, period));
  const latest = existing?.revisions.at(-1);
  const needsEdit = Boolean(existing && !editing);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || !kpi || kpi.archived_at || busy || needsEdit) return;
    const parsed = Number(normalizePersianDigits(value).replace('٫', '.'));
    if (!period || !value.trim() || !Number.isFinite(parsed)) {
      setStatus({text: 'تاریخ و مقدار معتبر وارد کنید.', error: true});
      return;
    }
    setBusy(true);
    try {
      await onSave({kpiId, start: period.start, end: period.end}, parsed, direction, editing?.revisions.length ?? 0);
      setStatus({text: 'هدف دوره ذخیره شد.'});
      setEditing(null); setDate(''); setValue('');
    } catch (error) {
      setStatus({text: errorMessage(error), error: true});
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h2>هدف‌های شاخص</h2>
    <form className="kpi-form" onSubmit={submit}>
      <label>شاخص<select value={kpiId} disabled={busy} onChange={event => {
        const id = event.target.value;
        setKpiId(id);
        setDirection(kpis.find(row => row.id === id)?.preferred_direction === 'LOWER' ? 'LOWER' : 'HIGHER');
        setEditing(null); setDate(''); setValue(''); setStatus(undefined);
      }}>{kpis.map(row => <option value={row.id} key={row.id}>{row.name} ({row.code})</option>)}</select></label>
      {kpi?.archived_at && <p className="kpi-form-note">شاخص بایگانی شده است.</p>}
      {kpi?.target_value != null && <p className="kpi-form-note">هدف پیش‌فرض شناسنامه: {number.format(kpi.target_value)} {kpi.unit}</p>}
      {admin && <>
        {!editing && <label>تاریخ دورهٔ هدف<input value={date} placeholder="۱۴۰۵/۰۸/۰۱" disabled={busy}
          onChange={event => {setDate(event.target.value); setValue(''); setStatus(undefined);}}/></label>}
        {period && <p className="kpi-form-note">دوره: {labelPeriod(period)}{latest && ' · هدف فعلی: ' + number.format(latest.value)}</p>}
        {needsEdit && <p className="kpi-form-note">برای تغییر هدف موجود، آن دوره را از سابقه ویرایش کنید.</p>}
        <label>مقدار هدف<input inputMode="decimal" value={value} required disabled={busy} onChange={event => setValue(event.target.value)}/></label>
        <label>جهت مطلوب<select value={direction} disabled={busy} onChange={event => setDirection(event.target.value === 'LOWER' ? 'LOWER' : 'HIGHER')}>
          <option value="HIGHER">{directionLabels.HIGHER}</option><option value="LOWER">{directionLabels.LOWER}</option>
        </select></label>
        <div className="kpi-card-dialog-actions"><button className="primary" disabled={busy || !kpi || Boolean(kpi.archived_at) || needsEdit}>ذخیرهٔ هدف</button>
          {editing && <button type="button" className="secondary" disabled={busy} onClick={() => {
            setEditing(null); setDate(''); setValue(''); setStatus(undefined);
          }}>هدف دورهٔ دیگر</button>}
        </div>
      </>}
    </form>
    {status && <p className={'alert ' + (status.error ? 'error' : 'success')} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
    <h3>سابقهٔ هدف‌ها</h3>
    {!history.length && <p className="empty-inline">هنوز هدف دوره‌ای ثبت نشده است.</p>}
    {history.map(row => <details className="kpi-chart-values" key={row.start + ':' + row.end}>
      <summary>{labelPeriod(row)} · {number.format(row.revisions.at(-1)!.value)} {kpi?.unit}</summary>
      <ul>{[...row.revisions].reverse().map((revision, index) => <li key={index}>
        {number.format(revision.value)} · {directionLabels[revision.direction]} · {revision.actor} · {isoToJalaliInput(revision.savedAt.slice(0, 10))}
      </li>)}</ul>
      {admin && <button type="button" className="secondary" disabled={busy} onClick={() => {
        const revision = row.revisions.at(-1)!;
        setEditing(row); setDirection(revision.direction); setValue(String(revision.value)); setStatus(undefined);
      }}>ویرایش هدف این دوره</button>}
    </details>)}
  </>;
}
