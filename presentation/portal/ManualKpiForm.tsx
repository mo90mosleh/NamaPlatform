import {kpiProvider} from './kpi-workspace-provider';
import {demoKpiV110} from './demo-kpi-v110';
import { config } from './api';
import { type CommercialKpiV2Profile } from './demo-kpi-contract';
import { useEffect, useState, type FormEvent } from 'react';
import { kpiProfileOperations } from './kpi-profile-operations';
import { requireDemoAdmin } from './demo-auth';
import { errorMessage } from './ui';
import type { Data } from './types';
import './commercial-kpi-definition-v3.css';

type DesiredDirection = 'higher' | 'lower' | 'unknown';
const directionText = {higher: 'بیشتر بهتر است', lower: 'کمتر بهتر است'};

type Level = 'department' | 'position' | 'organization';
const normal = (value: string) => value.normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s\u200c]+/g,' ').trim().toLowerCase();

function DefinitionForm({
  data,
  id,
  refresh,
  close,
  custom,
}: {
  custom?: {
    frequencies: readonly string[];
    level?: Level;
    direction: DesiredDirection;
    links: readonly string[];
    adoption: 'checking' | 'required' | 'existing' | 'unavailable';
    rangeBlocked: boolean;
    save: (v: Record<string,string>, level: Level, links: string[]) => Promise<void>;
  };
  data: Data;
  id?: string;
  refresh: () => Promise<void>;
  close: () => void;
}) {
  const { create, edit } = kpiProfileOperations(data);
  const operation = id ? edit : create;
  const initial = id ? (edit.defaults?.(id) ?? {}) : {};
  const [expected] = useState(() => data.kpis.find((kpi) => kpi.id === id)?.updated_at);
  const directionLocked = Boolean(id && custom && custom.direction !== 'unknown');
  const [direction, setDirection] = useState<DesiredDirection>(() => custom?.direction ?? 'unknown');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [level, setLevel] = useState<Level | ''>(() => custom?.level ?? '');
  const [links, setLinks] = useState(() => new Set(custom?.links ?? []));
  const [confirmed, setConfirmed] = useState(false);
  const scopeReady = !custom || !custom.rangeBlocked && custom.adoption !== 'checking' &&
    custom.adoption !== 'unavailable' && (custom.adoption !== 'required' || confirmed);
  const [search, setSearch] = useState('');
  const options = level === 'department' ? data.units.map(u => ({id:u.id, label:u.name})) :
    level === 'position' ? data.positions.map(p => ({
      id:p.id, label:p.title, detail:data.units.find(u => u.id === p.org_unit_id)?.name,
    })) : [];
  const selected = options.filter(option => links.has(option.id));
  const matching = options.filter(option => normal(option.label + ' ' + ('detail' in option ? option.detail ?? '' : '')).includes(normal(search)));
  const noun = level === 'department' ? 'دپارتمان' : 'سمت';
  function toggle(id: string) {
    setLinks((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !scopeReady) return;
    const values = Object.fromEntries(
      Array.from(new FormData(event.currentTarget), ([k, v]) => [k, String(v).trim()]),
    );
    setBusy(true);
    try {
      if (!custom) await requireDemoAdmin();
      for (const field of operation.fields)
        if (field.name !== 'record' && !field.optional && !values[field.name])
          throw Error('لطفاً ' + (custom && field.name === 'description' ? 'توضیحات شاخص' : field.label) + ' را وارد کنید.');
      if (custom) {
        if (!level) throw Error('لطفاً سطح ارزیابی را انتخاب کنید.');
        const legacyOrganization = level === 'organization' && id && custom.level === 'organization';
        if (!legacyOrganization && (!selected.length || selected.length !== links.size))
          throw Error('حداقل یک ' + noun + ' معتبر انتخاب کنید.');
        if (!(direction === 'higher' || direction === 'lower'))
          throw Error('لطفاً جهت مطلوب را انتخاب کنید.');
        values.direction = directionLocked ? custom.direction : direction;
        await custom.save(values, level, legacyOrganization ? ['org'] : selected.map(option => option.id));
      } else {
        const change = operation.prepare({ ...values, record: id ?? '' });
        localStorage.setItem(change.key, JSON.stringify(change.next));
      }
      await refresh();
      close();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form data-tour="kpi-definition" className={'account-form account-form-grid' + (custom ? ' review-definition-form' : '')} onSubmit={save}>
      <h2>{id ? 'ویرایش شاخص' : 'تعریف شاخص'}</h2>
      {operation.fields
        .filter((f) => f.name !== 'record' && (!custom || !['position_id','org_unit_id'].includes(f.name)))
        .map((f) => (
            <label key={f.name} className={custom && f.type === 'textarea' ? 'review-definition-wide' : undefined}>
              {custom && f.name === 'description' ? 'توضیحات شاخص' : f.label}
              {custom && f.name === 'frequency' ? (
                <select required name="frequency" defaultValue={custom.frequencies.includes(initial.frequency) ? initial.frequency : ''}>
                  <option value="" disabled>تناوب را انتخاب کنید</option>
                  {custom.frequencies.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : f.options ? (
                <select name={f.name} defaultValue={initial[f.name]} required={!f.optional}>
                  <option value="">انتخاب کنید</option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea name={f.name} defaultValue={initial[f.name]} required={!f.optional} />
              ) : (
                <input name={f.name} defaultValue={initial[f.name]} required={!f.optional} />
              )}
            </label>
          ),
        )}
      {custom && (
        <label>جهت مطلوب
          <select name="direction" aria-label="جهت مطلوب" aria-describedby={directionLocked ? 'kpi-form-direction-note' : undefined}
            value={direction === 'unknown' ? '' : direction} disabled={directionLocked} required
            onChange={(event) => {
              const selected = event.target.value;
              setDirection(selected === 'higher' || selected === 'lower' ? selected : 'unknown');
            }}>
            <option value="" disabled={!id}>{id ? 'تعیین نشده' : 'جهت را انتخاب کنید'}</option>
            <option value="higher">{directionText.higher}</option>
            <option value="lower">{directionText.lower}</option>
          </select>
          {directionLocked && <small id="kpi-form-direction-note">جهت پس از اولین ثبت قابل تغییر نیست.</small>}
        </label>
      )}
      {custom && <section className="review-position-field review-definition-wide">
        <label data-tour="kpi-level">سطح ارزیابی
          <select value={level} onChange={(event) => {
            const next = event.target.value as Level | '';
            setLevel(next);
            setLinks(new Set());
            setSearch('');
            setError('');
          }} required>
            <option value="" disabled>سطح را انتخاب کنید</option>
            <option value="department">دپارتمان</option>
            <option value="position">سمت سازمانی</option>
            {id && custom.level === 'organization' && <option value="organization">سازمانی (شاخص موجود)</option>}
          </select>
        </label>
        {(level === 'department' || level === 'position') && (
          <details key={level} className="review-position-picker" onKeyDown={(event) => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }}>
            <summary>{noun} مرتبط · {new Intl.NumberFormat('fa-IR').format(selected.length)} انتخاب</summary>
            <div className="review-scope-search">
              <input type="search" aria-label={'جست‌وجوی ' + noun} placeholder={'جست‌وجوی ' + noun} value={search} onChange={event => setSearch(event.target.value)} />
              {search && <button className="secondary" type="button" onClick={(event) => {
                setSearch('');
                event.currentTarget.parentElement?.querySelector('input')?.focus();
              }}>پاک کردن جست‌وجو</button>}
            </div>
            <div className="review-position-options" role="group" aria-label={noun + '‌های قابل انتخاب'}>
              {matching.map((option) => (
                <button className="secondary" type="button" key={option.id} aria-pressed={links.has(option.id)} onClick={() => toggle(option.id)}>
                  <span aria-hidden="true">{links.has(option.id) ? '✓' : ''}</span>{option.label}{'detail' in option && option.detail ? ' · ' + option.detail : ''}
                </button>
              ))}
              {!matching.length && <p role="status">نتیجه‌ای پیدا نشد.</p>}
            </div>
          </details>
        )}
        {selected.length > 0 && <div className="review-scope-chips" aria-label="تخصیص‌های انتخاب‌شده">
          {selected.map((option) => <button type="button" className="secondary" key={option.id} aria-label={'حذف ' + option.label} onClick={() => toggle(option.id)}>{option.label} ×</button>)}
        </div>}
      </section>}
      {custom?.adoption === 'checking' && <p className="review-definition-wide" role="status">در حال بررسی شیوهٔ ثبت این شاخص…</p>}
      {custom?.adoption === 'unavailable' && <p className="review-definition-wide" role="alert">وضعیت شاخص قابل بررسی نیست. فرم را دوباره باز کنید.</p>}
      {custom?.rangeBlocked && <p className="review-definition-wide" role="alert">این شاخص جهت بازه‌ای دارد و برای تغییر به بررسی جداگانه نیاز دارد.</p>}
      {custom?.adoption === 'required' && !custom.rangeBlocked && <label className="review-definition-wide commercial-kpi-adoption">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        فعال‌کردن ثبت بر اساس تخصیص برای این شاخص؛ سوابق قبلی بدون تغییر می‌مانند.
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="form-actions">
        <button className="primary" disabled={busy || !scopeReady}>
          ذخیره
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={close}>
          انصراف
        </button>
      </div>
    </form>
  );
}

const commercialFrequencies = ['روزانه','هفتگی','ماهانه','فصلی','سالانه'] as const;
type DefinitionProps = {data: Data; id?: string; refresh: () => Promise<void>; close: () => void};
function CommercialDefinitionForm(props: DefinitionProps) {
  const {data, id} = props;
  const kpi = data.kpis.find(k => k.id === id);
  const [expected] = useState(() => kpi?.updated_at);
  const [adoption, setAdoption] = useState<'checking' | 'required' | 'existing' | 'unavailable'>(() => id ? 'checking' : 'existing');
  useEffect(() => {
    if (!id) return;
    let active = true;
    void kpiProvider(data).profile(id).then(result => {
      if (active) setAdoption(result.subjects.length ? 'existing' : 'required');
    }, () => {if (active) setAdoption('unavailable');});
    return () => {active = false;};
  }, [id]);
  const allocations = (data.kpiOrgLinks ?? []).filter(l => l.kpi_id === id);
  const positions = allocations.flatMap(l => l.position_id ? [l.position_id] : []);
  const departments = allocations.flatMap(l => l.org_unit_id ? [l.org_unit_id] : []);
  const potentiallyMixed = positions.length > 0 && departments.length > 0;
  const level = potentiallyMixed ? undefined : positions.length ? 'position' : departments.length ? 'department' : undefined;
  const links = level === 'position' ? positions : level === 'department' ? departments : [];
  return <DefinitionForm {...props} custom={{
    frequencies:commercialFrequencies,
    direction:kpi?.preferred_direction === 'HIGHER' ? 'higher' : kpi?.preferred_direction === 'LOWER' ? 'lower' : 'unknown',
    level, links:[...new Set(links)], adoption, rangeBlocked:kpi?.preferred_direction === 'TARGET_RANGE',
    save:async (values, chosenLevel, scopeIds) => {
      if (data.user.role !== 'ADMIN' || !['department','position'].includes(chosenLevel) || !scopeIds.length ||
        kpi?.preferred_direction === 'TARGET_RANGE') throw Error('ثبت این شاخص با تنظیمات فعلی ممکن نیست.');
      const frequency = commercialFrequencies.find(value => value === values.frequency);
      const readiness = (['UNASSESSED','DEFINED','GAP','READY'] as const).find(value => value === values.readiness_status);
      if (!frequency || !readiness || !['higher','lower'].includes(values.direction)) throw Error('تناوب، وضعیت و جهت مطلوب را بررسی کنید.');
      const profile: CommercialKpiV2Profile = {
        code:values.code, name:values.name, description:values.description, formula_text:values.formula_text,
        unit:values.unit, frequency, data_source:values.data_source, readiness_status:readiness,
        preferred_direction:values.direction === 'higher' ? 'HIGHER' : 'LOWER',
        level:chosenLevel === 'department' ? 'DEPARTMENT' : 'POSITION',scope_ids:scopeIds,
      };
      await kpiProvider(data).saveProfile(profile,id,expected);
    },
  }}/>;
}

export function ManualKpiForm(props: DefinitionProps) {
  if (demoKpiV110()) {
    if (props.data.user.role !== 'ADMIN') return <p role="alert">فقط مدیر می‌تواند شناسنامهٔ شاخص را تغییر دهد.</p>;
    return <CommercialDefinitionForm key={props.id ?? 'new'} {...props}/>;
  }
  return <DefinitionForm {...props}/>;
}
