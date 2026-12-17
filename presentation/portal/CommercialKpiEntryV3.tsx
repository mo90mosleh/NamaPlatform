import {type Measure,parseValue,today} from './kpi-workbook';
import {KpiImportWizard} from './KpiImportWizard';
import {kpiProvider} from './kpi-workspace-provider';
import { useEffect, useMemo, useState } from 'react';
import './commercial-kpi-entry-v3.css';
import { Save } from 'lucide-react';
import { JalaliDatePicker } from './JalaliDatePicker';
import { isoToJalaliInput } from './persian-dates';
import { measurementPeriodBounds } from './kpi-periods';
import { errorMessage } from './ui';
import type { Data, KPI } from './types';

type Catalog = Awaited<ReturnType<ReturnType<typeof kpiProvider>["entry"]>>;
type Definition = KPI & { kind: 'position' | 'department' };
type Assignment = {
  key: string; kpi: string; position?: string; dept?: string; employee?: string;
  department: string; scopeName: string; personName: string; label: string;
};
const period = (date: string, frequency: string | null) => measurementPeriodBounds(date, frequency).start;
export function CommercialKpiEntryV3({data, onSaved}: {data: Data; onSaved?: () => Promise<void>}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [notice, setNotice] = useState('');
  const [refreshNotice, setRefreshNotice] = useState('');
  const [request, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setCatalog(null); setNotice('');
    void kpiProvider(data).entry().then(value => {
      if (active) setCatalog(value);
    }, error => {
      if (active) setNotice(errorMessage(error));
    });
    return () => {active = false;};
  }, [data.organization.id, data.user.personId, data.user.email, request]);
  const {defs, allowed, rows} = useMemo(() => {
    const allowed = (catalog?.subjects ?? []).filter(a => a.active && a.may_record_actual && data.kpis.some(k => k.id === a.kpi_id && !k.archived_at)).map((a): Assignment => {
      const position = a.level === 'POSITION' ? data.positions.find(x => x.id === a.subject_org_id) : undefined;
      const dept = a.level === 'DEPARTMENT' ? a.subject_org_id : undefined;
      const scopeName = position?.title ?? data.units.find(x => x.id === dept)?.name ?? 'تخصیص سازمانی';
      const personName = a.person_id ? data.persons.find(x => x.id === a.person_id)?.display_name ?? 'شخص مجاز' : '';
      return {key:a.subject_id,kpi:a.kpi_id,position:position?.id ?? (a.level === 'POSITION' ? a.subject_org_id : undefined),dept,
        employee:a.person_id ?? undefined, department:data.units.find(x=>x.id===position?.org_unit_id)?.name??'',scopeName, personName, label:personName ? personName + ' · ' + scopeName : scopeName};
    });
    const bySubject = new Map(allowed.map(a => [a.key, a]));
    const defs: Definition[] = data.kpis.filter(k => allowed.some(a => a.kpi === k.id)).map(k => ({...k,
      kind:allowed.some(a => a.kpi === k.id && a.position) ? 'position' : 'department',
    }));
    const rows: Measure[] = [];
    for (const row of catalog?.actuals ?? []) {
      if (bySubject.get(row.subject_id)?.kpi !== row.kpi_id || row.kind !== 'ACTUAL') continue;
      const latest = row.revisions.find(rev => rev.revision === row.revision);
      if (latest) rows.push({key:row.subject_id,period:row.start,value:latest.value,expected:row.revision,note:latest.note ?? '',
        history:row.revisions.filter(rev => rev.revision !== row.revision).sort((a,b) => b.revision-a.revision).map(rev => ({value:rev.value,note:rev.note ?? ''}))});
    }
    return {defs, allowed, rows};
  }, [catalog, data]);
  if (!catalog) return notice ? <div role="alert">{notice} <button type="button" className="secondary" onClick={() => retry(v => v + 1)}>تلاش دوباره</button></div> : <p role="status">در حال دریافت تخصیص‌های مجاز…</p>;
  const refreshAfterCommit = async () => {
    const [next, parent] = await Promise.allSettled([kpiProvider(data).entry(), Promise.resolve().then(onSaved)]);
    if (next.status === 'fulfilled') {
      setCatalog(next.value);
      setRefreshNotice(parent.status === 'rejected' ? 'ثبت انجام شد، ولی تازه‌سازی داشبورد ممکن نشد.' : '');
      return '';
    }
    setCatalog(null); setNotice('ثبت انجام شد، ولی تازه‌سازی سوابق ممکن نشد. برای دریافت دوباره تلاش کنید.');
    return 'ثبت انجام شد ولی تازه‌سازی سوابق ممکن نشد.';
  };
  return <>{refreshNotice && <p role="status">{refreshNotice}</p>}<Entry defs={defs} allowed={allowed} rows={rows}
    save={async (batch, mode) => {
      const bySubject = new Map(allowed.map(a => [a.key, a]));
      const ops = batch.map(row => {
        const assignment = bySubject.get(row.key);
        if (!assignment) throw Error('تخصیص انتخاب‌شده دیگر مجاز نیست.');
        return {kpi_id:assignment.kpi,subject_id:row.key,date:row.period,value:row.value,note:row.note,expected:row.expected??0,frequency:defs.find(d=>d.id===assignment.kpi)?.frequency??""};
      });
      if (mode === 'bulk') await kpiProvider(data).importActuals(ops);
      else {
        const op = ops[0];
        await kpiProvider(data).actual({p_kpi:op.kpi_id,p_subject:op.subject_id,p_date:op.date,p_value:op.value,p_note:op.note,p_expected:batch[0].expected ?? 0});
      }
      return refreshAfterCommit();
    }}/></>;
}

function Entry({
  defs,
  allowed,
  rows,
  save,
}: {
  defs: Definition[];
  allowed: Assignment[];
  rows: Measure[];
  save: (batch: Measure[], mode: 'manual' | 'bulk') => Promise<string>;
}) {
  const [bulk, B] = useState(false),
    [kid, K] = useState(''),
    [key, A] = useState(''),
    [value, V] = useState(''),
    [note, N] = useState(''),
    [busy, Y] = useState(false);
  const [when, setWhen] = useState('');
  const [memo, M] = useState('');
  const visible = defs.filter((d) => allowed.some((a) => a.kpi === d.id)),
    d = visible.find((v) => v.id === kid),
    group = allowed.filter((a) => a.kpi === kid);
  const existing =
    d && when ? rows.find((r) => r.key === key && r.period === period(when, d.frequency)) : undefined;
  function clear() {
    N('');
  }
  if (!allowed.length)
    return <p className="kp-empty">شما مجوز مشاهده دارید. ثبت عملکرد این تخصیص‌ها بر عهده مدیر مجاز است.</p>;
  return (
    <section className="review-entry commercial-kpi-entry-v3">
      <div className="process-workspace-tabs">
        {['ثبت تکی', 'ورود گروهی از اکسل'].map((t, i) => (
          <button
            data-tour={i?"bulk-tab":"single-tab"} aria-pressed={bulk===!!i} className={bulk === !!i ? 'active' : ''}
            key={t}
            disabled={busy}
            onClick={() => {
              B(!!i);
              clear();
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {bulk ? (
        <KpiImportWizard busy={busy} pending={Y} actuals={rows} save={batch=>save(batch,'bulk')}
          items={allowed.map(a=>{
            const def=defs.find(d=>d.id===a.kpi)!;
            return {id:a.key,name:def.name,code:def.code??'',unit:a.scopeName,department:a.department,scope:a.position??a.dept??'',person:a.personName,f:def.frequency??''};
          })}/>
      ) : (
        <>
          <form
            className="panel kpi-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const amount = parseValue(value);
              if (busy || !d || !key || !when || when > today()) return;
              if (!Number.isFinite(amount)) {N('عدد معتبر وارد کنید.'); return;}
              Y(true); N('');
              try {
                const message = await save([{key,period:period(when,d.frequency),value:amount,note:memo,expected:existing?.expected}], 'manual');
                M(''); V(''); N(message || 'مقدار ثبت شد.');
              } catch (error) {N('ثبت انجام نشد: ' + errorMessage(error));}
              finally {Y(false);}
            }}
          >
            <label>
              شاخص
              <select
                required
                data-tour="single-choice" aria-label="شاخص"
                value={kid}
                onChange={(e) => {
                  V('');
                  M('');
                  K(e.target.value);
                  A(allowed.find((a) => a.kpi === e.target.value)!.key);
                  clear();
                }}
              >
                <option value="" disabled>
                  انتخاب کنید
                </option>
                {visible.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            {d && (group.length > 1 || d.kind === 'position') && (
              <label>
                {d?.kind === 'position' ? 'شخص و سمت' : 'تخصیص سازمانی'}
                <select
                  value={key}
                  aria-label={d.kind === "position" ? "شخص و سمت" : "تخصیص سازمانی"}
                  onChange={(e) => {
                    V('');
                    M('');
                    A(e.target.value);
                    clear();
                  }}
                >
                  {group.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div data-tour="single-date"><JalaliDatePicker
              label="تاریخ اندازه‌گیری"
              value={when}
              onChange={(date) => {
                setWhen(date);
                clear();
              }}
            /></div>
            <label data-tour="single-value">
              مقدار واقعی ({d?.unit})
              <input inputMode="decimal" value={value} required onChange={(e) => V(e.target.value)} />
            </label>
            <label>
              توضیح اختیاری
              <input maxLength={300} value={memo} onChange={(e) => M(e.target.value)} />
            </label>
            {d && (
              <small className="kpi-form-note">
                {existing && 'مقدار فعلی ' + existing.value + ' · '}
                دوره {d?.frequency} · {d && when ? isoToJalaliInput(period(when, d.frequency)) : '—'}
              </small>
            )}
            <button className="primary" disabled={busy || !key || !when || when > today()}>
              <Save size={16} />
              {existing ? 'ثبت اصلاح' : 'ثبت مقدار'}
            </button>
          </form>
          {d && (
            <section className="panel kpi-monitor-card">
              <h2>سابقهٔ مقادیر</h2>
              {rows
                .filter((r) => r.key === key)
                .sort((a, b) => b.period.localeCompare(a.period))
                .map((r) => (
                  <details key={r.period} className="kpi-chart-values">
                    <summary>
                      {isoToJalaliInput(r.period)} · {r.value} {d?.unit}
                    </summary>
                    {r.note}
                    <ul>
                      {r.history?.map((rev, i) => (
                        <li key={i}>
                          {rev.value} · {rev.note}
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
            </section>
          )}
        </>
      )}
      {!bulk && <p role="status">{note}</p>}
    </section>
  );
}
