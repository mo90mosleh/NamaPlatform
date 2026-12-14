import {kpiProvider} from './kpi-workspace-provider';
import {useEffect, useMemo, useState, type FormEvent} from 'react';
import {Target} from 'lucide-react';
import type {CommercialKpiV2Read} from './demo-kpi-contract';
import {CommercialSuggestedChart} from './CommercialKpiDashboardV4';
import {isoToJalaliInput, normalizePersianDigits} from './persian-dates';
import {JalaliDatePicker} from './JalaliDatePicker';
import {measurementPeriodBounds} from './kpi-periods';
import {ManualKpiForm} from './ManualKpiForm';
import {EditAction} from './EditAction';
import {Modal} from './Modal';
import {Requirements} from './References';
import {kpiOrganization} from './kpi-organization';
import {errorMessage, Heading, Link, number} from './ui';
import type {Data, KPI} from './types';
import './commercial-kpi-profile-v4.css';

type Subject = CommercialKpiV2Read['subjects'][number];
type Period = CommercialKpiV2Read['periods'][number];
const readinessText: Record<string, string> = {UNASSESSED:'بررسی‌نشده',DEFINED:'تعریف‌شده',GAP:'نیازمند داده',READY:'آمادهٔ پایش'};
const directionText = (direction: unknown) =>
  direction === 'HIGHER' ? 'بیشتر بهتر است' : direction === 'LOWER' ? 'کمتر بهتر است' : 'تعیین نشده';
const dateText = (date: string) => isoToJalaliInput(date) || '—';
const periodText = (start: string, end: string) => start === end ? dateText(start) : dateText(start) + ' تا ' + dateText(end);
const current = (period?: Period) => period?.revisions.find(row => row.revision === period.revision);

function assignmentLabel(data: Data, subject: Subject) {
  const title = subject.level === 'DEPARTMENT'
    ? data.units.find(unit => unit.id === subject.subject_org_id)?.name ?? 'دپارتمان'
    : data.positions.find(position => position.id === subject.subject_org_id)?.title ?? 'سمت سازمانی';
  const person = subject.person_id && data.persons.find(per => per.id === subject.person_id)?.display_name;
  return (person ? person + ' · ' + title : title) + (subject.active ? '' : ' (غیرفعال)');
}

function TargetDialog({kpi, subject, name, periods, afterCommit, close, saveTarget}: {
  saveTarget: (args:Parameters<ReturnType<typeof kpiProvider>["target"]>[0])=>Promise<number>;
  kpi: KPI; subject: Subject; name: string; periods: Period[]; afterCommit: () => Promise<boolean>; close: () => void;
}) {
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [alert, setAlert] = useState('');
  const [requiresRefresh, setRequiresRefresh] = useState(false);
  const targets = periods.filter(row => row.kind === 'TARGET' && row.subject_id === subject.subject_id);
  const bounds = date ? measurementPeriodBounds(date, kpi.frequency) : undefined;
  const prior = bounds && targets.find(row => row.start === bounds.start && row.end === bounds.end);
  function chooseDate(next: string) {
    setDate(next); setStatus(''); setAlert('');
    const nextBounds = next ? measurementPeriodBounds(next, kpi.frequency) : undefined;
    const value = nextBounds && current(targets.find(row => row.start === nextBounds.start && row.end === nextBounds.end))?.value;
    setAmount(value === undefined ? '' : String(value));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || requiresRefresh || !date || !subject.active || (kpi.preferred_direction !== 'HIGHER' && kpi.preferred_direction !== 'LOWER')) return;
    const raw = normalizePersianDigits(amount).replace('٫','.').trim();
    const value = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isFinite(value)) {setAlert('مقدار هدف را به صورت عدد معتبر وارد کنید.'); return;}
    setBusy(true); setAlert(''); setStatus('');
    try {
      await saveTarget({p_kpi:kpi.id,p_subject:subject.subject_id,p_date:date,p_value:value,p_expected:prior?.revision ?? 0});
      setStatus(prior ? 'اصلاح هدف دوره ذخیره شد.' : 'هدف دوره ذخیره شد.');
      if (!await afterCommit()) {
        setRequiresRefresh(true);
        setAlert('هدف ثبت شد، ولی تازه‌سازی سوابق ممکن نشد.');
      } else {
        setDate(''); setAmount('');
      }
    } catch (error) {
      setAlert(errorMessage(error));
    } finally {setBusy(false);}
  }
  return <Modal label="هدف شاخص" className="panel kpi-card-settings commercial-kpi-profile-target" onClose={close}>
    <h2>هدف شاخص</h2>
    <p>{kpi.name} · {name}</p>
    <form className="kpi-form" onSubmit={save}>
      <JalaliDatePicker label="تاریخ دورهٔ هدف" value={date} onChange={(value) => {if (!busy) chooseDate(value);}} />
      <label>مقدار هدف<input aria-label="مقدار هدف" inputMode="decimal" value={amount} required disabled={busy || requiresRefresh} onChange={event => setAmount(event.target.value)} /></label>
      {bounds && <p className="kpi-form-note">{periodText(bounds.start,bounds.end)}{prior ? ' · ذخیره به‌عنوان اصلاح همین دوره' : ''}</p>}
      <div className="kpi-card-dialog-actions"><button className="primary" type="submit" disabled={!date || busy || requiresRefresh}>ذخیرهٔ هدف</button></div>
    </form>
    {status && <p role="status">{status}</p>}
    {alert && <p role="alert">{alert}</p>}
    {requiresRefresh && <button type="button" className="secondary" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        if (await afterCommit()) { setRequiresRefresh(false); setAlert(''); setDate(''); setAmount(''); }
      } finally {setBusy(false);}
    }}>تازه‌سازی سوابق</button>}
    <details className="commercial-kpi-profile-history">
      <summary>سوابق هدف</summary>
      {!targets.length ? <p>هنوز برای این تخصیص هدف دوره‌ای ثبت نشده است.</p> : (
        <div className="table-wrap">
          <table aria-label="سوابق هدف همین تخصیص">
            <thead><tr>{['دورهٔ هدف','تاریخ ثبت','مقدار هدف','نسخه'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
            <tbody>{[...targets].sort((a,b) => b.start.localeCompare(a.start)).flatMap(row =>
              [...row.revisions].sort((a,b) => b.revision-a.revision).map(revision => <tr key={row.start + ':' + revision.revision}>
                <td data-label="دورهٔ هدف">{periodText(row.start,row.end)}</td>
                <td data-label="تاریخ ثبت">{dateText(revision.saved_at.slice(0,10))}</td>
                <td data-label="مقدار هدف">{number.format(revision.value)} {kpi.unit}</td>
                <td data-label="نسخه">
                  <span className={'badge commercial-kpi-target-version' + (revision.revision === row.revision ? ' status-ready' : '')}>
                    {number.format(revision.revision)} · {revision.revision === row.revision ? 'فعلی' : 'قبلی'}
                  </span>
                </td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </details>
  </Modal>;
}

export function CommercialKpiProfileV4({data,kpi,refresh}: {data:Data; kpi:KPI; refresh:()=>Promise<void>}) {
  const admin = data.user.role === 'ADMIN' && !kpi.archived_at;
  const [entry, setEntry] = useState<CommercialKpiV2Read | null>(null);
  const [fault, setFault] = useState('');
  const [selected, setSelected] = useState('');
  const [targetId, setTargetId] = useState('');
  const [editing, setEditing] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let live = true;
    setEntry(null); setFault('');
    void kpiProvider(data).profile(kpi.id).then(result => {
      if (live) setEntry(result);
    }, error => {if (live) setFault(errorMessage(error));});
    return () => {live = false;};
  }, [kpi.id, kpi.updated_at, version]);
  const subjects = (entry?.subjects ?? []).filter(a => a.kpi_id === kpi.id);
  const subject = subjects.find(row => row.subject_id === selected) ?? subjects.find(row => row.active) ?? subjects[0];
  const targetSubject = subjects.find(row => row.subject_id === targetId && row.active);
  const periods = entry?.periods ?? [];
  const visiblePeriods = useMemo(() => {
    const grouped = new Map<string,{start:string;end:string;actual?:Period;target?:Period}>();
    for (const period of entry?.periods ?? []) {
      if (period.subject_id !== subject?.subject_id) continue;
      const key = period.start + ':' + period.end;
      const row = grouped.get(key) ?? {start:period.start,end:period.end};
      if (period.kind === 'ACTUAL') row.actual = period;
      if (period.kind === 'TARGET') row.target = period;
      grouped.set(key,row);
    }
    return [...grouped.values()].sort((a,b) => b.start.localeCompare(a.start));
  }, [entry, subject?.subject_id]);
  const measured = visiblePeriods.find(row => current(row.actual) !== undefined);
  const hierarchy = kpiOrganization(data,kpi.id);
  const maySetTarget = admin && (kpi.preferred_direction === 'HIGHER' || kpi.preferred_direction === 'LOWER');
  return <div className="kpi-profile-page commercial-kpi-profile">
    <Heading title={kpi.name} description="شناسنامهٔ شاخص عملکرد" action={<>
      <bdi className="code">{kpi.code}</bdi>
      {admin && <div className="commercial-kpi-profile-actions" role="group" aria-label="اقدام‌های شناسنامهٔ شاخص">
        <EditAction label="ویرایش شاخص" onClick={() => setEditing(true)}/>
        {maySetTarget && subject?.active && <button className="primary section-edit-action" type="button" onClick={() => setTargetId(subject.subject_id)}>
          <Target size={16} aria-hidden="true"/>هدف شاخص
        </button>}
      </div>}
    </>}/>
    <div className="detail-grid">
      <section className="panel padded">
        <div className="panel-title"><h2>تعریف شاخص</h2><span className={'badge status-' + kpi.readiness_status.toLowerCase()}>{readinessText[kpi.readiness_status] ?? kpi.readiness_status}</span></div>
        <p className="description">{kpi.description}</p>
        <div className="formula"><small>فرمول</small><p>{kpi.formula_text ?? 'ثبت نشده'}</p></div>
        <div className="facts">
          {([
            ['سطح ارزیابی',hierarchy.label],['دپارتمان مرتبط',hierarchy.units.map(unit=>unit.name).join('، ')],
            ['سمت مرتبط',hierarchy.roles.map(role=>role.title).join('، ')],['واحد سنجش',kpi.unit],
            ['جهت مطلوب',directionText(kpi.preferred_direction)],['تناوب',kpi.frequency],['منبع داده',kpi.data_source],
          ] as const).map(([label,value]) => <div key={label}><span>{label}</span><b>{value || '—'}</b></div>)}
        </div>
      </section>
      <section className="panel padded commercial-kpi-profile-series">
        <h2>آخرین مقدار ثبت‌شده</h2>
        {fault ? <p role="alert">{fault} <button type="button" className="secondary" onClick={() => reload(value => value + 1)}>تلاش دوباره</button></p> : !entry ? <p role="status">در حال دریافت سوابق…</p> :
          subject ? <>
            <label>تخصیص برای مشاهده<select aria-label="تخصیص برای مشاهده" value={subject.subject_id} onChange={event => {setSelected(event.target.value); setTargetId('');}}>
              {subjects.map(row => <option key={row.subject_id} value={row.subject_id}>{assignmentLabel(data,row)}</option>)}
            </select></label>
            <p>{measured ? number.format(current(measured.actual)!.value) + ' ' + (kpi.unit ?? '') : 'هنوز اندازه‌گیری ثبت نشده است.'}</p>
            <div className="kpi-actions">
              <Link to="/kpis">داشبورد شاخص‌ها</Link>
              {subject.active && <CommercialSuggestedChart data={data} kpiId={kpi.id} subjectId={subject.subject_id}/>}
            </div>
            {visiblePeriods.length > 0 && <div className="table-wrap commercial-kpi-profile-periods">
              <table aria-label="سوابق مقدار و هدف تخصیص">
                <thead><tr>{['دوره گزارش','مقدار واقعی','هدف همان دوره'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
                <tbody>{visiblePeriods.map(row => <tr key={row.start + ':' + row.end}>
                  <td data-label="دوره گزارش">{periodText(row.start,row.end)}</td>
                  <td data-label="مقدار واقعی">{current(row.actual) ? number.format(current(row.actual)!.value) : '—'}</td>
                  <td data-label="هدف همان دوره">{current(row.target) ? number.format(current(row.target)!.value) : '—'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          </> : <p>{admin ? 'هنوز تخصیص ثبت‌شدنی برای این شاخص فعال نیست. برای تنظیم آن، شناسنامه را ویرایش کنید.' : 'تخصیص قابل مشاهده‌ای برای این شاخص در دسترس نیست.'}</p>}
      </section>
    </div>
    <Requirements data={data} kpiId={kpi.id}/>
    {editing && admin && <Modal className="panel record-editor" label="ویرایش شاخص" onClose={() => setEditing(false)}>
      <ManualKpiForm data={data} id={kpi.id} refresh={refresh} close={() => setEditing(false)}/>
    </Modal>}
    {maySetTarget && targetSubject && <TargetDialog saveTarget={kpiProvider(data).target} key={targetSubject.subject_id} kpi={kpi} subject={targetSubject}
      name={assignmentLabel(data,targetSubject)} periods={periods.filter(row => row.subject_id === targetSubject.subject_id)}
      close={() => setTargetId('')} afterCommit={async () => {
        try {setEntry(await kpiProvider(data).profile(kpi.id)); return true;} catch {return false;}
      }}/>}
  </div>;
}
