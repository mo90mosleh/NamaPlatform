import {useAvailability} from './AvailabilityContext';
import {recordCommercialKpi} from './commercial-api';
import {requireDemoAdmin} from './demo-auth';
import {mayViewReports} from './demo-access';
import {useDemoPreference} from './demo-preferences';
import {moduleAvailable} from '../modular-core/entitlements';
import {appendKpiTargetRevision, evaluateKpiAchievement, resolveKpiTarget, type KpiTarget, type TargetDirection, type TargetPeriod} from './kpi-targets';
import {KpiTargetEditor} from './KpiTargetEditor';
import {useEffect, useState, type FormEvent, type ReactNode} from 'react';
import {LayoutDashboard, ClipboardList, Plus, Save, Pencil, Trash2, Eraser} from 'lucide-react';
import type {Data, KPI, KpiMeasurement} from './types';
import {latestPerPeriod} from './kpi-periods';
import {Modal} from './Modal';
import {currentPath, go, number, routeQuery} from './ui';
import {JalaliDatePicker} from './JalaliDatePicker';
import {PowerBiIcon, PowerBiReports, type PowerBiReport} from './PowerBiReports';
import './kpi-monitoring.css';
import {config} from './api';

type ChartKind = 'line' | 'bar' | 'pie';
type Theme = 'ocean' | 'forest' | 'sunset';
type Card = {id: string; kpiId: string; kind: ChartKind; theme?: Theme; labels?: boolean};
type Measurement = KpiMeasurement;
type Model = {cards: Card[]; measurements: Measurement[]; targets?: KpiTarget[]; reports: PowerBiReport[]; hiddenReportIds?: string[]; samplesInitialized: boolean; sampleVersion?: number};

const empty: Model = {cards: [], measurements: [], reports: [], samplesInitialized: true};
const charts = {line: 'خطی', bar: 'میله‌ای', pie: 'دایره‌ای'} as const;
const tabs = [
  ['dashboard', 'داشبورد شاخص‌ها', LayoutDashboard, 'داشبورد'],
  ['profiles', 'شناسنامه شاخص‌ها', ClipboardList, 'شناسنامه'],
  ['power-bi', 'PowerBI', PowerBiIcon, 'PowerBI'],
] as const;
const themes = {
  ocean: {name:'آبی اقیانوسی', colors:['#2669a7','#1a8391','#6b60af','#4b8cbf','#277173','#754e88']},
  forest: {name:'سبز جنگلی', colors:['#267452','#63994c','#257a75','#906d37','#57744e','#749d8a']},
  sunset: {name:'غروب گرم', colors:['#af492e','#b87b29','#963a5b','#8a5191','#8a654c','#c28843']},
};
const dates = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Tehran'});
const timestamps = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran'});
const labelDate = (date: string) => dates.format(new Date(date + 'T12:00:00Z'));
const current = (measurement: Measurement) => measurement.revisions[measurement.revisions.length - 1];
export function storageKey(data: Data) { return (config.commercial ? 'nama-commercial-kpi-ui:' : 'nama-kpi-monitoring-v1:') + data.organization.id; }

// Synthetic operating history for the four dashboard examples.
const sampleSeries = [
  {code:'K-01',kind:'line',values:[23,21,18,16,13,11,10]},
  {code:'K-02',kind:'bar',values:[81,85,88,90,93,96,97]},
  {code:'K-03',kind:'bar',values:[69,73,77,81,86,89,92]},
  {code:'K-07',kind:'line',values:[5.2,4.7,3.8,3,2.4,1.8,1.6]},
] as const;
const sampleDates=['2026-05-15','2026-06-15','2026-07-15','2026-08-15','2026-09-15','2026-10-15','2026-11-15'];
const sampleVersion=6;

export function initialModel(data:Data):Model {
 if(config.commercial||!config.demoManagement)return empty;
 const cards:Card[]=[],measurements:Measurement[]=[];
 for(const {code,kind,values} of sampleSeries){
  const kpi=data.kpis.find(item=>item.code===code);
  if(!kpi)continue;
  cards.push({id:'sample-'+code,kpiId:kpi.id,kind});
  values.forEach((value,index)=>{
   const date=sampleDates[index];
   measurements.push({kpiId:kpi.id,date,revisions:[{value,actor:'دمو',note:'داده نمونه دمو',savedAt:date+'T12:00:00Z'}]});
  });
 }
 return {cards,measurements,reports:[],samplesInitialized:true,sampleVersion};
}

export function readMonitoring(key: string, initial = empty): Model {
  try {
    const saved: Model | null = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Array.isArray(saved?.cards) && Array.isArray(saved.measurements)) {
      const targets = Array.isArray(saved.targets) ? saved.targets : [];
      const reports = Array.isArray(saved.reports) ? saved.reports : [];
      if (!initial.sampleVersion || saved.sampleVersion===initial.sampleVersion) return {...saved,reports,targets};
      const measurements=saved.measurements.flatMap(row=>{
        const revisions=row.revisions.filter(revision=>revision.actor!=='دمو'||revision.note!=='داده نمونه دمو');
        return revisions.length?[{...row,revisions}]:[];
      });
      const occupied=new Set(measurements.map(row=>row.kpiId+':'+row.date));
      const merged={...initial,targets,cards:saved.samplesInitialized?saved.cards:initial.cards,reports,hiddenReportIds:saved.hiddenReportIds,measurements:[...measurements,...initial.measurements.filter(row=>!occupied.has(row.kpiId+':'+row.date))]};
      try{localStorage.setItem(key,JSON.stringify(merged));}catch{}
      return merged;
    }
  } catch {}
  return initial;
}

const samplePowerBiReport: PowerBiReport = {
  id: 'sample-public-esg',
  name: 'پایش سرمایه‌گذاری مسئولانه',
  area: 'پایداری',
  description: 'رصد تعهدات زیست‌محیطی، اجتماعی و حاکمیتی در سبد دارایی‌ها.',
  embed: 'https://app.powerbi.com/view?r=eyJrIjoiYjc2ZTEyZjItODI0Yi00NzY2LWJkNTMtODAwYjNlNWNjYTQ5IiwidCI6IjUwZDhjMTE1LWI3N2YtNDM5NS1hM2JhLTNiNDA3Y2FmMGQ4OCIsImMiOjh9',
  guide: '',
};

const reportSamples: PowerBiReport[] = [
  ['sales','فروش و سفارش‌ها','فروش','روند ثبت سفارش، نرخ تبدیل پیش‌فاکتور و عملکرد فروش به تفکیک منطقه.'],
  ['capacity','ظرفیت خطوط تولید','تولید','مقایسه ظرفیت برنامه‌ریزی‌شده و تولید واقعی به تفکیک خط و شیفت.'],
  ['suppliers','عملکرد تأمین‌کنندگان','تدارکات','نرخ تحویل به‌موقع، کیفیت ورودی و تمرکز خرید روی تأمین‌کنندگان اصلی.'],
  ['shipping','تحویل سفارش مشتری','لجستیک','پایش سفارش‌های معوق و سهم تحویل کامل و به‌موقع به تفکیک مقصد.'],
  ['quality','کیفیت و دوباره‌کاری','کنترل کیفیت','تحلیل نرخ قبولی در آزمون اول و بیشترین علت‌های دوباره‌کاری.'],
  ['service','خدمات پس از فروش','خدمات مشتری','روند زمان پاسخ، نرخ بازگشایی و رضایت از رسیدگی به درخواست‌ها.'],
  ['cash','جریان نقد و مطالبات','مالی','مانده مطالبات بر اساس سررسید و مقایسه وصول واقعی با پیش‌بینی.'],
  ['stock','موجودی و گردش انبار','انبار','پایش کسری موجودی، اقلام کم‌گردش و دقت شمارش دوره‌ای.'],
  ['learning','آموزش و مهارت کارکنان','منابع انسانی','پوشش آموزش ایستگاه‌های کاری و وضعیت اعتبار گواهی‌های مهارتی.'],
].map(([id,name,area,description])=>({id:'sample-'+id,name,area,description,embed:'',guide:''}));

function visibleReports({reports, hiddenReportIds = []}: Model) {
  if(!config.demoManagement)return reports;
  const byId=new Map([samplePowerBiReport,...reportSamples].map(report=>[report.id,report]));
  for(const report of reports)byId.set(report.id,report);
  return [...byId.values()].filter(report => !hiddenReportIds.includes(report.id));
}

export function availablePowerBiReports(data: Data) {
  if(config.commercial)return data.commercialReports??[];
  return moduleAvailable(config.moduleAvailability, 'kpi.power_bi') && mayViewReports(data) ? visibleReports(readMonitoring(storageKey(data))) : [];
}

export function latestKpiMeasurement(data: Data, id: string) {
  const measurements = config.commercial ? data.kpiMonitoring?.measurements ?? []
    : readMonitoring(storageKey(data), initialModel(data)).measurements;
  const latest = measurements.filter(row => row.kpiId === id)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.start ?? b.date).localeCompare(a.start ?? a.date))[0];
  return latest && {...current(latest),date:latest.date};
}

export function latestKpiValue(data:Data,id:string) {
  return latestKpiMeasurement(data,id);
}

function performanceLabel(kpi: KPI, measurement: Measurement, targets: readonly KpiTarget[]) {
  const target = resolveKpiTarget(kpi, targets, measurement.date);
  if (!target) return '';
  const achievement = evaluateKpiAchievement(current(measurement).value, target);
  return ' · هدف شاخص: ' + number.format(target.value)
    + (achievement ? ' · ' + (achievement.achieved ? 'محقق‌شده' : 'محقق‌نشده') : '')
    + (achievement?.percent != null ? ' · ' + number.format(achievement.percent) + '٪' : '');
}

export function Chart({kpi, card, rows, targets, krReferences}: {
  kpi: KPI; card: Card; rows: Measurement[]; targets: readonly KpiTarget[]; krReferences: readonly number[];
}) {
  const points = latestPerPeriod(rows, kpi.frequency);
  if (!points.length) return <p className="empty-inline">در این بازه مقداری ثبت نشده است.</p>;
  const {kind, labels = true} = card;
  const colors = (themes[card.theme ?? 'ocean'] ?? themes.ocean).colors;
  const values = points.map(point => current(point.row).value);
  const periodTargets = points.map(({row}) => resolveKpiTarget(kpi, targets, row.date));
  const targetValues = periodTargets.flatMap(target => target ? [target.value] : []);
  const total = values.reduce((sum, value) => sum + value, 0);
  if (kind === 'pie' && (values.some(value => value < 0) || total <= 0 || !Number.isFinite(total))) {
    return <p className="empty-inline">نمودار دایره‌ای به مقادیر غیرمنفی با مجموع بیشتر از صفر نیاز دارد.</p>;
  }
  let cumulative = 0;
  const segments = kind === 'pie' ? values.map((value, index) => {
    const start = cumulative;
    cumulative += value / total * 100;
    return colors[index % colors.length] + ' ' + start + '% ' + cumulative + '%';
  }) : [];
  const low = Math.min(0, ...krReferences, ...targetValues, ...values);
  const high = Math.max(0, ...krReferences, ...targetValues, ...values) || (low===0?1:0);
  const scale = Math.max(Math.abs(low), Math.abs(high)) || 1;
  const range = high / scale - low / scale || 1;
  const y = (value: number) => 110 - (value / scale - low / scale) / range * 82;
  const span = points[points.length - 1].index - points[0].index + 1;
  const left = labels ? 24 : 49;
  const spacing = (320-left) / span;
  const x = (index: number) => left + (points[index].index - points[0].index + .5) * spacing;
  const stride = Math.ceil(points.length / 8);
  const shortMonth = /ماهانه|monthly/i.test(kpi.frequency??'');
  return <>
    {kind === 'pie' ? <div className="kpi-pie-layout"><div className="kpi-pie" aria-hidden="true" style={{background:'conic-gradient('+segments.join(',')+')'}}/>
      {labels&&<ul className="kpi-pie-labels">{points.map((point,index)=><li key={point.index}><i style={{background:colors[index%colors.length]}}/>{point.label} · {number.format(Math.round(values[index]/total*100))}٪</li>)}</ul>}
    </div> :
      <svg className="kpi-plot" viewBox="0 0 345 142" aria-hidden="true" direction="ltr" style={{color:colors[0]}}>
        {!labels && [0,.25,.5,.75,1].map(fraction=>{
          const value=low+(high-low)*fraction;
          return <g key={fraction} className="kpi-y-tick">
           <line x1={left} x2="320" y1={y(value)} y2={y(value)} stroke="currentColor" opacity=".17"/>
           <text x={left-6} y={y(value)+3} textAnchor="end" fill="currentColor" fontSize="9">{number.format(Number(value.toPrecision(3)))}</text>
          </g>;
        })}
        {!labels && <line x1={left} x2={left} y1={y(low)} y2={28} stroke="currentColor" opacity=".4"/>}
        <line x1={left} y1={y(0)} x2="320" y2={y(0)} stroke="currentColor" opacity=".25"/>
        {krReferences.map(target=><line key={target} x1={left} x2="320" y1={y(target)} y2={y(target)} stroke="#9a5b2c" strokeDasharray="4 3"/>)}
        {periodTargets.map((target, index) => target && <line key={points[index].index} className="kpi-period-target"
          x1={x(index)-spacing*.33} x2={x(index)+spacing*.33} y1={y(target.value)} y2={y(target.value)}
          stroke="#267e68" strokeWidth="2" strokeDasharray="3 2"/>)}
        {kind === 'line' && <polyline points={values.map((value, index) => x(index)+','+y(value)).join(' ')} fill="none" stroke="currentColor" strokeWidth="2"/>}
        {values.map((value, index) => <g key={points[index].index}>
          <title>{points[index].label} · {number.format(value)}</title>
          {kind==='line'?<circle cx={x(index)} cy={y(value)} r="3" fill="currentColor"/>:
            <rect x={x(index)-Math.min(12,spacing*.33)} y={Math.min(y(value),y(0))}
              width={Math.min(24,spacing*.66)} height={Math.max(1,Math.abs(y(value)-y(0)))} rx="2" fill="currentColor"/>}
          {labels&&<text className="kpi-data-label" x={x(index)} y={Math.min(y(value),y(0))-5} textAnchor="middle" fill="currentColor" fontSize="9">{number.format(value)}</text>}
          {index%stride===0&&<text x={x(index)} y="132" textAnchor="middle" fill="currentColor" fontSize="8">{shortMonth?points[index].label.split(' ')[0]:points[index].label}</text>}
        </g>)}
      </svg>}
    <div className="kpi-chart-meta">
    {kind !== 'pie' && krReferences.map(target=><small key={target} className="kpi-chart-target">هدف KR {number.format(target)} {kpi.unit}</small>)}
    {kind !== 'pie' && targetValues.length > 0 && <small className="kpi-chart-target">خط سبز: هدف شاخص در دوره</small>}
    <details className="kpi-chart-values"><summary>مقادیر نمودار {kpi.unit && '(' + kpi.unit + ')'}</summary>
      <ul>{points.map((point, index) => <li key={point.index}>
        {point.label} · {number.format(values[index])}{performanceLabel(kpi, point.row, targets)}
      </li>)}</ul>
    </details></div>
  </>;
}

export type KpiExtension = {
  scope: ReactNode;
  includes: (id:string)=>boolean;
  latest: ReadonlyMap<string,number>;
  detail?: ReactNode;
  editor: (close:()=>void)=>ReactNode;
  dates: ReactNode;
  dashboard: ReactNode;
  count: number;
  entry: ReactNode;
  targetEditor: ReactNode;
};
export function KpiMonitoring({data, profiles, reportId, legacyReferences, refresh, extension}: {
  extension?: KpiExtension;
  data: Data; reportId?: string; profiles: (values: ReadonlyMap<string, number>) => ReactNode;
  legacyReferences: ReadonlyMap<string, readonly number[]>; refresh: () => Promise<void>;
}) {
  const key = storageKey(data);
  const [browserModel, setModel] = useState(() => readMonitoring(key, initialModel(data)));
  const model = config.commercial ? {...browserModel, reports:availablePowerBiReports(data),
    measurements:data.kpiMonitoring?.measurements ?? [], targets:data.kpiMonitoring?.targets ?? []} : browserModel;
  const personalPreference=config.commercial?undefined:data.user.personId;
  const preference = useDemoPreference<Card>(personalPreference, 'kpi-cards', value =>
    Array.isArray(value) ? value.filter(card => card && typeof card.id === 'string'
      && typeof card.kpiId === 'string' && Object.hasOwn(charts, card.kind)) : model.cards);
  const cards = (personalPreference ? preference.value ?? [] : model.cards).filter(card=>data.kpis.some(kpi=>kpi.id===card.kpiId));
  const tabFromUrl = () => currentPath().startsWith('/kpis/power-bi/') ? 'power-bi' : tabs.find(([id])=>id===routeQuery().get('tab'))?.[0] ?? 'dashboard';
  const [reportActions, setReportActions] = useState<HTMLDivElement | null>(null);
  const [selectedTab, setTab] = useState(tabFromUrl);
  const showReports = useAvailability().canView('kpi.power_bi');
  const tab = selectedTab === 'power-bi' && !showReports ? 'dashboard' : selectedTab;
  useEffect(()=>{
    const sync=()=>{setTab(tabFromUrl());setMessage(null);};
    window.addEventListener('popstate',sync);
    window.addEventListener('hashchange',sync);
    return ()=>{window.removeEventListener('popstate',sync);window.removeEventListener('hashchange',sync);};
  },[]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [entryOpen, setEntryOpen] = useState(false);
  const [targetOpen, setTargetOpen] = useState(false);
  const [entryKpi, setEntryKpi] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [savingActual, setSavingActual] = useState(false);
  const [expectedActual, setExpectedActual] = useState(0);
  const [cardDraft, setCardDraft] = useState<Card | null>(null);
  const [message, setMessage] = useState<{text: string; error?: boolean} | null>(null);
  const admin = data.user.role === 'ADMIN';
  const allowedKpis = new Set(data.kpis.map(kpi=>kpi.id));
  const selected = data.kpis.find(kpi => kpi.id === entryKpi);
  const existing = model.measurements.find(row => row.kpiId === entryKpi && row.date === entryDate && (row.start ?? row.date) === row.date);
  const history = model.measurements.filter(row => row.kpiId === entryKpi).sort((a, b) => b.date.localeCompare(a.date));
  const dateError = Boolean(start && end && start > end);
  const dashboardMeasurements = model.measurements.filter(({date}) =>
    (!start || date >= start) && (!end || date <= end));

  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) setModel(readMonitoring(key, initialModel(data))); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  function persist(next: Model) {
    localStorage.setItem(key, JSON.stringify(next));
    setModel(next);
  }

  async function saveTarget(period: TargetPeriod, value: number, direction: TargetDirection, expectedRevisions: number) {
    if (!admin || !data.kpis.some(kpi => kpi.id === period.kpiId && !kpi.archived_at)) throw Error('ویرایش هدف این شاخص مجاز نیست.');
    if (config.commercial) {
      await recordCommercialKpi({p_kpi:period.kpiId,p_kind:'target',p_start:period.start,p_end:period.end,
        p_value:value,p_direction:direction,p_expected:expectedRevisions});
      await refresh();
      return;
    }
    await requireDemoAdmin();
    const saved = readMonitoring(key, initialModel(data));
    const targets = appendKpiTargetRevision(saved.targets ?? [], period, {
      value, direction, actor: data.user.name || data.user.email, savedAt: new Date().toISOString(),
    }, expectedRevisions);
    try {
      persist({...saved, targets});
    } catch {
      throw Error('ذخیرهٔ هدف در این مرورگر انجام نشد.');
    }
  }

  function update(change: (saved: Model) => Model, success: string) {
    try {
      const next = change(readMonitoring(key, initialModel(data)));
      persist(next);
      setMessage({text: success});
      return true;
    } catch {
      setMessage({text: 'ذخیره در این مرورگر انجام نشد.', error: true});
      return false;
    }
  }

  async function authorizeReportChange(change: (saved: Model) => Model, success: string) {
    if (!admin) return false;
    try {
      await requireDemoAdmin();
      return update(change, success);
    } catch {
      setMessage({text:'برای ثبت تغییر، نشست معتبر مدیر دمو لازم است.', error:true});
      return false;
    }
  }

  async function saveMeasurement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || !selected || selected.archived_at || !entryDate || savingActual || !value.trim() || !Number.isFinite(Number(value))) return;
    const revision = {value: Number(value), note: note.trim(), actor: data.user.name || data.user.email, savedAt: new Date().toISOString()};
    if (config.commercial) {
      setSavingActual(true);
      try {
        await recordCommercialKpi({p_kpi:entryKpi,p_kind:'actual',p_start:entryDate,p_end:entryDate,
          p_value:revision.value,p_note:revision.note,p_expected:expectedActual});
        await refresh();
        setExpectedActual(expectedActual + 1);
        setValue(''); setNote('');
        setMessage({text:'مقدار شاخص ذخیره شد.'});
      } catch (error) {
        setMessage({text:error instanceof Error ? error.message : 'ذخیره انجام نشد.',error:true});
      } finally {setSavingActual(false);}
      return;
    }
    const saved = update(model => {
      const row = model.measurements.find(item => item.kpiId === entryKpi && item.date === entryDate);
      const measurements = row ? model.measurements.map(item => item === row ? {...row, revisions: [...row.revisions, revision]} : item)
        : [...model.measurements, {kpiId: entryKpi, date: entryDate, revisions: [revision]}];
      return {...model, measurements};
    }, 'مقدار شاخص ذخیره شد.');
    if (saved) { setValue(''); setNote(''); }
  }

  function selectMeasurement(kpiId: string, date: string) {
    setEntryKpi(kpiId); setEntryDate(date); setValue(''); setNote('');
    const row = model.measurements.find(item => item.kpiId === kpiId && item.date === date && (item.start ?? date) === date);
    setExpectedActual(row?.revisions.length ?? 0);
  }

  async function saveCards(next: Card[], success: string) {
    if (!personalPreference) return update(saved => ({...saved, cards: next}), success);
    const saved = await preference.save(next);
    if (saved) setMessage({text: success});
    return saved;
  }

  async function saveCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cardDraft?.kpiId) return;
    const card = {...cardDraft, id: cardDraft.id || crypto.randomUUID()};
    const saved = await saveCards(cardDraft.id ?
      cards.map(item => item.id === card.id ? card : item) : [...cards, card], 'کارت ذخیره شد.');
    if (saved) setCardDraft(null);
  }

  const selectKpi = (id: string, change: (id: string) => void) => <select required value={id} onChange={event => change(event.target.value)}>
    <option value="">انتخاب شاخص</option>
    {data.kpis.map(kpi => <option key={kpi.id} value={kpi.id}>{kpi.name} ({kpi.code})</option>)}
  </select>;

  return <div className={'kpi-workspace layout-page'+(tab==='dashboard'&&(extension ? extension.count<=4 : model.cards.length>0&&cards.length<=4)?' kpi-workspace-fit layout-fill':tab==='profiles'&&!entryOpen?' layout-fill layout-list':'')}>
    <div className="module-toolbar layout-toolbar">
      <nav className="process-workspace-tabs" aria-label="بخش‌های شاخص‌های عملکرد">
        {tabs.filter(([id])=>id!=='power-bi'||showReports).map(([id, title, Icon, shortTitle]) => <button key={id} type="button" className={tab === id ? 'active' : ''}
          aria-label={title} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id==='dashboard'?'/kpis':'/kpis?tab='+id)}><Icon size={17}/><span className="workspace-tab-label">{title}</span><span className="workspace-tab-label-short" aria-hidden="true">{shortTitle}</span></button>)}
      </nav>
      {tab === 'power-bi' && <div className="report-toolbar-actions" ref={setReportActions}/>}
      {tab === 'dashboard' && (extension?.dates ?? <div className="kpi-date-filters">
        <JalaliDatePicker label="از تاریخ" shortLabel="از" value={start} onChange={setStart}/>
        <JalaliDatePicker label="تا تاریخ" shortLabel="تا" value={end} onChange={setEnd}/>
        <button type="button" className="secondary kpi-clear-dates" disabled={!start&&!end}
          aria-label="پاک کردن تاریخ" title="پاک کردن تاریخ"
          onClick={()=>{setStart('');setEnd('');}}><Eraser size={18} aria-hidden="true"/></button>
      </div>)}
      {tab === 'profiles' && <button type="button" className="secondary" data-tour="kpi-targets" disabled={!data.kpis.length}
        onClick={() => setTargetOpen(true)}>هدف‌های شاخص</button>}
      {tab === 'profiles'&&<button type="button" className="primary" data-tour="kpi-entry" aria-expanded={entryOpen}
        onClick={()=>setEntryOpen(!entryOpen)}><Save size={16}/>ثبت مقادیر</button>}
    </div>
    {message && <p className={'alert ' + (message.error ? 'error' : 'success')} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    {tab === 'profiles' && targetOpen && <Modal className="kpi-card-settings panel" label="هدف‌های شاخص" onClose={() => setTargetOpen(false)}>
      {extension?.targetEditor ?? <KpiTargetEditor kpis={data.kpis} targets={model.targets ?? []} initialKpi={entryKpi} admin={admin} onSave={saveTarget}/>}
    </Modal>}
    {tab === 'profiles' && entryOpen && (extension?.entry ?? <>
      {admin && <form className="panel kpi-form" onSubmit={saveMeasurement}>
        <label>شاخص{selectKpi(entryKpi, id => selectMeasurement(id,entryDate))}</label>
        <JalaliDatePicker label="تاریخ اندازه‌گیری" value={entryDate}
          onChange={date => selectMeasurement(entryKpi,date)}/>
        <label>مقدار واقعی {selected?.unit && '(' + selected.unit + ')'}<input type="number" step="any" required value={value} onChange={event => setValue(event.target.value)}/></label>
        <label>توضیح اختیاری<input maxLength={300} value={note} onChange={event => setNote(event.target.value)}/></label>
        {existing && <p className="kpi-form-note">مقدار فعلی این تاریخ {number.format(current(existing).value)} است. مقدار جدید همراه با سابقهٔ اصلاح ذخیره می‌شود.</p>}
        <button className="primary" disabled={!entryDate||savingActual||Boolean(selected?.archived_at)}><Save size={16}/>{existing ? 'ثبت اصلاح' : 'ثبت مقدار'}</button>
      </form>}
      {!admin && <><p className="empty-inline">ثبت و اصلاح مقدار در حالت مدیریت در دسترس است.</p><div className="kpi-form"><label>شاخص{selectKpi(entryKpi, setEntryKpi)}</label></div></>}
      {selected && <section className="panel kpi-monitor-card"><h2>سابقهٔ مقادیر</h2>
        {!history.length && <p className="empty-inline">هنوز مقداری برای این شاخص ثبت نشده است.</p>}
        {history.map(row => <details key={row.date+':'+(row.start??row.date)} className="kpi-chart-values">
          <summary>{row.start && row.start !== row.date && labelDate(row.start)+' تا '}{labelDate(row.date)} · {number.format(current(row).value)} {selected.unit}{performanceLabel(selected, row, model.targets ?? [])}</summary>
          <ul>{[...row.revisions].reverse().map((revision, index) => <li key={index}>
            {number.format(revision.value)} {selected.unit} · {revision.actor} · {timestamps.format(new Date(revision.savedAt))}
            {revision.note && ' · ' + revision.note}
          </li>)}</ul>
        </details>)}
      </section>}
    </>)}
    {tab === 'profiles' && profiles(new Map(model.measurements.filter(row=>allowedKpis.has(row.kpiId))
      .sort((a, b) => a.date.localeCompare(b.date)).map(row => [row.kpiId, current(row).value])))}
    {tab === 'dashboard' && (extension?.dashboard ?? <>
      {dateError && <p role="alert" className="alert error">تاریخ پایان باید برابر یا بعد از تاریخ شروع باشد.</p>}
      {preference.error && <p role="alert" className="alert error">{preference.error}</p>}
      {!preference.disabled && !cards.length && <p className="panel empty-inline">برای ساخت داشبورد، اولین کارت را اضافه کنید.</p>}
      <div className={'kpi-card-grid layout-card-grid layout-grow'+(cards.length<=4?' kpi-card-grid-compact':'')}>{cards.map(card => {
        const kpi = data.kpis.find(item => item.id === card.kpiId);
        const rows = dashboardMeasurements.filter(row => row.kpiId === card.kpiId);
        return <section className="panel kpi-monitor-card" key={card.id}>
          <header><div><h2>{kpi?.name ?? 'شاخص در دسترس نیست'}</h2><small>{charts[card.kind]}{kpi?.unit && ' · ' + kpi.unit}</small></div>
            <div className="kpi-actions"><button className="icon-button" type="button" title="ویرایش" aria-label="ویرایش" disabled={preference.disabled} onClick={() => setCardDraft(card)}><Pencil size={16}/></button>
              <button className="icon-button" type="button" title="حذف کارت" aria-label="حذف کارت" disabled={preference.disabled} onClick={async () => {
                if (await saveCards(cards.filter(item => item.id !== card.id), 'کارت حذف شد.') && cardDraft?.id === card.id) setCardDraft(null);
              }}><Trash2 size={16}/></button></div>
          </header>
          {kpi && !dateError && <Chart kpi={kpi} card={card} rows={rows} targets={model.targets ?? []} krReferences={legacyReferences.get(kpi.id) ?? []}/>}
        </section>;
      })}</div>
      <div className="kpi-actions kpi-add-card"><button type="button" className="primary" disabled={!data.kpis.length || preference.disabled}
        onClick={() => setCardDraft({id: '', kpiId: '', kind: 'line'})}><Plus size={16}/>افزودن کارت</button></div>
      {cardDraft && <Modal className="kpi-card-settings panel" label={cardDraft.id?'ویرایش کارت':'افزودن کارت'} onClose={()=>setCardDraft(null)}>
        <h2>{cardDraft.id?'ویرایش کارت':'افزودن کارت'}</h2>
        <form className="kpi-form" onSubmit={saveCard}>
        <label>شاخص{selectKpi(cardDraft.kpiId, kpiId => setCardDraft({...cardDraft, kpiId}))}</label>
        <label>نوع نمودار<select value={cardDraft.kind} onChange={event => setCardDraft({...cardDraft, kind: event.target.value as ChartKind})}>
          {Object.entries(charts).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        {cardDraft.kind === 'pie' && <p className="kpi-form-note">فقط برای شاخص‌هایی انتخاب کنید که مجموع مقادیر تاریخ‌های انتخاب‌شده معنادار است.</p>}
        <label>تم رنگی<select value={cardDraft.theme??'ocean'} onChange={event=>setCardDraft({...cardDraft,theme:event.target.value as Theme})}>
          {Object.entries(themes).map(([id,theme])=><option key={id} value={id}>{theme.name}</option>)}
        </select></label>
        <label className="kpi-label-option"><input type="checkbox" checked={cardDraft.labels??true} onChange={event=>setCardDraft({...cardDraft,labels:event.target.checked})}/>نمایش برچسب داده</label>
        <div className="kpi-card-dialog-actions"><button className="primary" disabled={preference.disabled}>ذخیرهٔ کارت</button>
        <button type="button" className="secondary" onClick={() => setCardDraft(null)}>انصراف</button></div>
      </form></Modal>}
    </>)}
    {tab === 'power-bi' && <PowerBiReports reportId={reportId} reports={visibleReports(model)} canManage={admin&&!config.commercial} commercial={config.commercial} controls={reportActions}
      onAdd={report => authorizeReportChange(saved => ({...saved, reports: [...saved.reports.filter(item=>item.id!==report.id), report]}), 'داشبورد ذخیره شد.')}
      onDelete={report => authorizeReportChange(saved => ({...saved, reports: saved.reports.filter(item=>item.id!==report.id),
        hiddenReportIds: [...new Set([...(saved.hiddenReportIds ?? []), report.id])]}), 'داشبورد حذف شد.')}/>}
  </div>;
}
