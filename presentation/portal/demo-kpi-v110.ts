// Demo-only adapter. Existing demo Auth, legacy local records and remote
// preferences remain untouched. This is not a shared production datastore.
import {demoAuth,requireDemoAdmin} from './demo-auth';
import {measurementPeriodBounds} from './kpi-periods';
import type {Data,KPI} from './types';
import type {CommercialKpiDashboardV4Data,CommercialKpiEntryV3Data,CommercialKpiV2Profile,CommercialKpiV2Read,CommercialKpiWidgetV4} from './demo-kpi-contract';

type Subject = CommercialKpiV2Read['subjects'][number];
type SeriesPeriod = CommercialKpiDashboardV4Data['periods'][number];
type Store = {periods:SeriesPeriod[]; widgets:CommercialKpiWidgetV4[]; revision:number};
const empty = ():Store => ({periods:[],widgets:[],revision:0});
export function demoKpiV110() {
  const c=window.__PORTAL_CONFIG__;
  return c.demoManagement===true && c.demoKpiV110===true &&
    new URLSearchParams(location.search).get('legacyKpi')!=='1';
}
export function demoKpiShared() {
  return demoKpiV110() && window.__PORTAL_CONFIG__.demoKpiShared===true;
}
async function sharedRpc<T>(name:string,args?:Record<string,unknown>):Promise<T> {
  const {data,error}=await demoAuth.rpc(name,args);
  if(error) {
    if(error.code==='42501') throw Error('این عملیات فقط با دسترسی معتبر انجام می‌شود.');
    if(error.code==='40001') throw Error('داده تغییر کرده است. صفحه را تازه‌سازی کنید و دوباره تلاش کنید.');
    if(error.code==='22023') throw Error('مقدار، بازه یا تخصیص معتبر نیست؛ تناوب و جهت مطلوب را در شناسنامه بررسی کنید.');
    throw Error('اتصال به ذخیرهٔ مشترک شاخص‌ها برقرار نشد. هیچ تغییری به‌صورت محلی جایگزین نمی‌شود.');
  }
  return data as T;
}
export async function readDemoKpiCatalogV110():Promise<Pick<Data,'kpis'|'kpiOrgLinks'>> {
  const data=await sharedRpc<Pick<Data,'kpis'|'kpiOrgLinks'>>('nama_demo_kpi_catalog_v110');
  if(!data || !Array.isArray(data.kpis) || !Array.isArray(data.kpiOrgLinks)) throw Error('شناسنامهٔ مشترک شاخص‌ها قابل دریافت نیست.');
  return data;
}
async function readings(data:Data,kpi?:string):Promise<SeriesPeriod[]> {
  if(!demoKpiShared()) return get(data).periods;
  const rows=await sharedRpc<SeriesPeriod[]>('nama_demo_kpi_readings_v110',{p_kpi:kpi??null});
  if(!Array.isArray(rows)) throw Error('سوابق مشترک شاخص قابل دریافت نیست.');
  return rows;
}
function key(data:Data) {
  // Account scopes aren't inferred from roles alone. Shared Demo Admin and
  // shared Viewer deliberately get distinct local namespaces.
  const user=data.user.personId || data.user.email || (data.user.role==='ADMIN'?'demo-admin':'demo-viewer');
  return 'nama-demo-kpi-v110:'+encodeURIComponent(data.organization.id)+'/'+encodeURIComponent(user);
}
const draftKey = (data:Data) => 'nama-demo-kpi-definitions-v110:'+encodeURIComponent(data.organization.id);
function draft(data:Data):Pick<Data,'kpis'|'kpiOrgLinks'>|null {
  const blob=localStorage.getItem(draftKey(data));
  if(!blob) return null;
  const parsed=JSON.parse(blob);
  return parsed && Array.isArray(parsed.kpis) && Array.isArray(parsed.kpiOrgLinks) ? parsed : null;
}
export function applyDemoKpiV110(data:Data):Data {
  if(!demoKpiV110() || demoKpiShared() || data.user.role!=='ADMIN') return data;
  try {return {...data,...draft(data)};} catch {return data;}
}
function get(data:Data):Store {
  const raw=localStorage.getItem(key(data));
  if(!raw) return empty();
  const values=JSON.parse(raw);
  if(!values || !Array.isArray(values.periods) || !Array.isArray(values.widgets) ||
    !Number.isSafeInteger(values.revision) || values.revision<0) throw Error('تنظیمات ذخیره‌شدهٔ دمو قابل خواندن نیست؛ از نمای قبلی استفاده کنید.');
  return values;
}
function put(data:Data,value:Store){localStorage.setItem(key(data),JSON.stringify(value));}
function allSubjects(data:Data,kpiId?:string):Subject[] {
  const out=new Map<string,Subject>();
  const person=data.user.personId;
  for(const k of data.kpis.filter(k=>!k.archived_at&&(!kpiId||k.id===kpiId))) {
    for(const l of (data.kpiOrgLinks??[]).filter(l=>l.kpi_id===k.id)) {
      if(l.position_id && !l.org_unit_id) {
        const pos=l.position_id;
        if(!data.positions.some(p=>p.id===pos)) continue;
        const people=data.assignments.filter(a=>a.position_id===pos&&data.persons.some(p=>p.id===a.person_id));
        // Scoped snapshots are already minimized; don't show another person's
        // position record by simply changing a browser filter.
        if(data.publishedKpiSeats&&!data.publishedKpiSeats.has(pos))continue;
        const assigned=data.publishedKpiSeats?.get(pos)??people.map(a=>a.person_id);
        const candidates=assigned.length?assigned:[null];
        for(const actor of candidates) {
          if(person && data.user.role!=='ADMIN' && actor!==person) continue;
          const id=pos+':'+(actor??'')+':'+k.id;
          out.set(id,{kpi_id:k.id,subject_id:id,level:'POSITION',subject_org_id:pos,person_id:actor,active:true,may_record_actual:data.user.role==='ADMIN'});
        }
      } else if(l.org_unit_id && !l.position_id && data.units.some(u=>u.id===l.org_unit_id)) {
        const unit=l.org_unit_id,id=unit+'::'+k.id;
        out.set(id,{kpi_id:k.id,subject_id:id,level:'DEPARTMENT',subject_org_id:unit,person_id:null,active:true,may_record_actual:data.user.role==='ADMIN'});
      }
    }
  }
  return [...out.values()];
}
export async function demoDashboardV110(data:Data):Promise<CommercialKpiDashboardV4Data> {
  const model=get(data),subjects=allSubjects(data),used=new Set(subjects.map(s=>s.subject_id));
  const periods=(await readings(data)).filter(p=>used.has(p.subject_id));
  const widgets=model.widgets.filter(w=>used.has(w.a)&&(!w.b||used.has(w.b)));
  if(demoKpiShared() && model.revision===0 && !widgets.length) {
    const pick=(code:string)=>subjects.find(s=>s.level==='DEPARTMENT'&&data.kpis.some(k=>k.code===code&&k.id===s.kpi_id)
      &&periods.some(p=>p.subject_id===s.subject_id&&p.kind==='ACTUAL'&&p.revisions.some(r=>r.note==='مقدار نمونهٔ دمو')))?.subject_id;
    const defaults=[['K-01','card','ocean'],['K-02','line','forest'],['K-03','bar','sunset'],
      ['K-04','gauge','graphite'],['K-05','combo','ocean']] as const;
    for(const [code,family,theme] of defaults) {
      const a=pick(code),b=family==='combo'?pick('K-06'):undefined;
      if(a&&(family!=='combo'||b)) widgets.push({id:'demo-sample-'+code,family,a,b,target:'period',theme,
        width:family==='card'?'small':'normal',height:family==='card'?'compact':'normal'});
    }
  }
  return {subjects,periods,widgets,layout_revision:model.revision};
}
export async function demoProfileV110(data:Data,kpi:string):Promise<CommercialKpiV2Read> {
  const subjects=allSubjects(data,kpi),ids=new Set(subjects.map(s=>s.subject_id));
  return {subjects,periods:(await readings(data,kpi)).filter(r=>r.kpi_id===kpi&&ids.has(r.subject_id))};
}
export async function demoEntryV110(data:Data):Promise<CommercialKpiEntryV3Data> {
  if(data.user.role!=='ADMIN') return {subjects:[],actuals:[]};
  const source=await demoDashboardV110(data);
  return {subjects:source.subjects.filter(s=>s.may_record_actual),actuals:source.periods.filter(p=>p.kind==='ACTUAL')};
}
export async function saveDemoDashboardV110(data:Data,widgets:CommercialKpiWidgetV4[],expected:number) {
  const state=get(data);
  const known=new Set(allSubjects(data).map(s=>s.subject_id));
  if(widgets.length>60||widgets.some(w=>!known.has(w.a)||(w.b&&!known.has(w.b))))throw Error('تخصیص نمودار در این حساب قابل مشاهده نیست.');
  if(expected!==state.revision)throw Error('چیدمان تغییر کرده. صفحه را تازه‌سازی کنید.');
  put(data,{...state,widgets,revision:expected+1});
  return expected+1;
}
type RecordArgs = {p_kpi:string;p_subject:string;p_date:string;p_value:number;p_expected:number;p_note?:string};
async function authorize(data:Data) {
  if(data.user.role!=='ADMIN')throw Error('ثبت فقط برای مدیر دمو مجاز است.');
  await requireDemoAdmin();
}
function writePeriod(data:Data,state:Store,row:RecordArgs,kind:'ACTUAL'|'TARGET') {
  const kpi=data.kpis.find(k=>k.id===row.p_kpi&&!k.archived_at);
  const subject=allSubjects(data,row.p_kpi).find(s=>s.subject_id===row.p_subject);
  if(!kpi||!subject||!Number.isFinite(row.p_value)||Math.abs(row.p_value)>1e100||!Number.isSafeInteger(row.p_expected)||row.p_expected<0||
    (row.p_note?.length??0)>300)throw Error('مقدار یا تخصیص معتبر نیست.');
  const direction=kind==='TARGET'?kpi.preferred_direction:null;
  if(kind==='TARGET'&&direction!=='HIGHER'&&direction!=='LOWER')throw Error('ابتدا جهت مطلوب را در شناسنامهٔ شاخص مشخص کنید.');
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tehran'});
  if(kind==='ACTUAL'&&row.p_date>today)throw Error('تاریخ عملکرد نمی‌تواند در آینده باشد.');
  const {start,end}=measurementPeriodBounds(row.p_date,kpi.frequency);
  const same=state.periods.find(p=>p.subject_id===row.p_subject&&p.kind===kind&&p.start===start&&p.end===end);
  if(row.p_expected!==(same?.revision??0))throw Error('این دوره تغییر کرده یا قبلاً ثبت شده. دوباره اعتبارسنجی کنید.');
  if(state.periods.some(p=>p!==same&&p.subject_id===row.p_subject&&p.kind===kind&&p.start<=end&&p.end>=start))
    throw Error('بازه با یک دورهٔ ثبت‌شده هم‌پوشانی دارد.');
  const rev={revision:row.p_expected+1,value:row.p_value,note:row.p_note??null,
    direction:direction==='HIGHER'||direction==='LOWER'?direction:null,saved_at:new Date().toISOString()};
  const next={kpi_id:row.p_kpi,subject_id:row.p_subject,kind,start,end,revision:rev.revision,revisions:[...(same?.revisions??[]),rev]};
  state.periods=[...state.periods.filter(p=>p!==same),next];
  return rev.revision;
}
export async function recordDemoV110(data:Data,row:RecordArgs,kind:'ACTUAL'|'TARGET') {
  await authorize(data);
  if(demoKpiShared()) return sharedRpc<number>('nama_demo_kpi_record_v110',{...row,p_kind:kind});
  const state=get(data);
  const rev=writePeriod(data,state,row,kind);
  put(data,state);
  return rev;
}
export async function importDemoV110(data:Data,rows:{kpi_id:string;subject_id:string;date:string;value:number;expected:number;frequency:string;note?:string}[]) {
  await authorize(data);
  if(!rows.length||rows.length>5000)throw Error('تعداد ردیف‌های فایل معتبر نیست.');
  if(demoKpiShared()) {
    const count=await sharedRpc<number>('nama_demo_import_actuals',{p_org:data.organization.id,p_rows:rows});
    if(count!==rows.length)throw Error('پاسخ ثبت کامل دریافت نشد. سوابق را دوباره بررسی کنید.');
    return count;
  }
  const seen=new Set<string>();
  for(const row of rows){
    const id=JSON.stringify([row.subject_id,row.date]);
    if(seen.has(id)||data.kpis.find(k=>k.id===row.kpi_id)?.frequency!==row.frequency||measurementPeriodBounds(row.date,row.frequency).start!==row.date)
      throw Error('ردیف تکراری یا دورهٔ نامعتبر است.');
    seen.add(id);
  }
  const state=get(data);
  for(const row of rows)writePeriod(data,state,{p_kpi:row.kpi_id,p_subject:row.subject_id,p_date:row.date,p_value:row.value,p_expected:row.expected,p_note:"ورود گروهی از اکسل"},'ACTUAL');
  // One write; exceptions above don't save a partial file.
  put(data,state);
  return rows.length;
}
export async function saveDemoKpiV110(data:Data,p:CommercialKpiV2Profile,id?:string,expected?:string) {
  await authorize(data);
  if(demoKpiShared()) return sharedRpc<string>('nama_demo_kpi_save_profile_v110',{p_profile:p,p_id:id??null,p_expected:expected??null});
  const edits=draft(data)??{kpis:data.kpis,kpiOrgLinks:data.kpiOrgLinks};
  const kpis=edits.kpis??data.kpis;
  const previous=kpis.find(k=>k.id===id);
  if(id&&(!previous||previous.updated_at!==expected))throw Error('شناسنامه تغییر کرده است. دوباره آن را باز کنید.');
  if(previous?.preferred_direction&&previous.preferred_direction!==p.preferred_direction)throw Error('جهت مطلوب پس از ثبت ثابت است.');
  if(previous&&previous.frequency!==p.frequency&&get(data).periods.some(row=>row.kpi_id===id))
    throw Error('شاخص دارای مقادیر ثبت‌شده است؛ تناوب قابل تغییر نیست.');
  if(!p.code.trim()||!p.name.trim()||kpis.some(k=>k.id!==id&&k.code===p.code))throw Error('نام یا کد شاخص معتبر نیست.');
  const ids=p.level==='POSITION'?data.positions:data.units;
  if(!p.scope_ids.length||new Set(p.scope_ids).size!==p.scope_ids.length||p.scope_ids.some(id=>!ids.some(row=>row.id===id)))
    throw Error('تخصیص‌های یک سطح را انتخاب کنید.');
  const newId=id??crypto.randomUUID();
  const next:KPI={...previous,id:newId,updated_at:new Date().toISOString(),target_value:previous?.target_value??null,
    code:p.code,name:p.name,description:p.description,formula_text:p.formula_text,unit:p.unit,frequency:p.frequency,
    preferred_direction:p.preferred_direction,readiness_status:p.readiness_status,data_source:p.data_source};
  const links=edits.kpiOrgLinks??data.kpiOrgLinks??[];
  localStorage.setItem(draftKey(data),JSON.stringify({kpis:[...kpis.filter(k=>k.id!==newId),next],
    kpiOrgLinks:[...links.filter(l=>l.kpi_id!==newId),...p.scope_ids.map(i=>({kpi_id:newId,
      position_id:p.level==='POSITION'?i:null,org_unit_id:p.level==='DEPARTMENT'?i:null}))]}));
  return newId;
}
