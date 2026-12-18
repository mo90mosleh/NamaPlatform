import {readLevels} from './chart-level-store';
import {applyDemoKpiV110,demoKpiShared,readDemoKpiCatalogV110} from './demo-kpi-v110';
import {accountRequest} from './account-lifecycle';
import {loadDemoAccess, mayViewOkr, readDemoOkr, readMyGoals} from './demo-access';
import {loadDemoPerson} from './DemoAccounts';
import {demoAuth, refreshDemoAdmin, requireDemoAdmin, VIEWER_EMAIL} from './demo-auth';
import{applyDemoEdits,updateDemoData,readEdits}from'./demo-store';
import{loadLivePages,mutatePages}from'./pages-store';
import type{Data,Config}from './types';
export const ORG='a0000000-0000-4000-8000-000000000001';
export const config=window.__PORTAL_CONFIG__;
/** Render the public read-only snapshot immediately while live data checks run separately. */
export async function loadInitialSnapshot():Promise<Data|null>{
 if(config.mode!=='public'||!config.authEnabled||!config.snapshotPath)return null;
 const r=await fetch(config.snapshotPath,{cache:'default',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('نسخه ذخیره‌شده قابل دریافت نیست.');
 const d=normalize(await r.json());
 d.user={name:'مشاهده‌گر',email:'',role:'VIEWER'};
 d.dataSource='snapshot';
 d.syncWarning='نسخه ذخیره‌شده نمایش داده می‌شود؛ دریافت اطلاعات زنده در پس‌زمینه ادامه دارد.';
 return d;
}
async function loadDemo(data: Data) {
 const person = await loadDemoPerson(applyDemoEdits(data));
 const scoped = await loadDemoAccess(person, data);
 const [okr, myGoals] = await Promise.all([
  mayViewOkr(scoped) ? readDemoOkr().catch(()=>undefined) : undefined,
  scoped.user.personId ? readMyGoals().catch(()=>undefined) : undefined,
 ]);
 const shared = !scoped.user.personId && okr;
 const cycle = shared ? okr.portfolio.cycles.filter(c=>c.status==='ACTIVE').sort((a,b)=>b.startDate.localeCompare(a.startDate))[0] : undefined;
 const objectives = cycle && shared ? okr.portfolio.objectives.filter(g=>g.cycleId===cycle.id) : [];
 const overview = shared ? {...okr.portfolio, cycles:cycle?[cycle]:[], objectives,
  keyResults:okr.portfolio.keyResults.filter(k=>objectives.some(g=>g.id===k.objectiveId)), wholeOrg:true, unitIds:[]} : undefined;
 // Browser-only example assignments are never valid shared KPI subjects.
 const [chartLevels,catalog]=await Promise.all([readLevels(scoped,data),demoKpiShared()?readDemoKpiCatalogV110():undefined]);
 const publishedKpiSeats=catalog&&scoped.user.role==='ADMIN'?new Map(data.positions.map(p=>[p.id,
   data.assignments.filter(a=>a.position_id===p.id&&data.persons.some(person=>person.id===a.person_id)).map(a=>a.person_id)
 ])):undefined;
 const edits=readEdits();
 // Existing browser-only organization edits stay in their original store.
 const sharedPeople=config.demoChartShared&&scoped.user.role==='ADMIN'&&!edits.persons&&!edits.assignments
   ? {people:new Set(data.persons.map(p=>p.id)),positions:new Set(data.positions.map(p=>p.id))}:undefined;
 return applyDemoKpiV110({...scoped,sharedPeople,chartLevels,publishedKpiSeats,...catalog,okr,myGoals:myGoals??overview});
}

export async function loadSignedInDemo(): Promise<Data | null> {
 await refreshDemoAdmin();
 const {data:{session}}=await demoAuth.auth.getSession();
 if (!session) return null;
 const claim=await demoAuth.rpc('nama_demo_claim_account');
 if (claim.error) throw claim.error;
 const response=await demoAuth.rpc('nama_demo_authenticated_snapshot');
 if (response.error) throw response.error;
 if (!response.data?.organization?.id) return null;
 const source=normalize(response.data);
 source.user={name:'مشاهده‌گر دمو',role:'VIEWER',email:session.user.email===VIEWER_EMAIL?VIEWER_EMAIL:''};
 return loadDemo(source);
}

export async function loadData():Promise<Data>{
 if(config.demoManagement){const data=await loadSignedInDemo();if(!data)throw Error('ورود به حساب لازم است.');return data;}
 if(config.authEnabled){try{return normalize(await loadLivePages());}catch{if(!config.snapshotPath)throw Error('اتصال به اطلاعات زنده انجام نشد.');const r=await fetch(config.snapshotPath,{cache:'default',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('اطلاعات در دسترس نیست.');const d=normalize(await r.json());d.user={name:'مشاهده‌گر',email:'',role:'VIEWER'};d.dataSource='snapshot';d.syncWarning='اتصال به اطلاعات زنده برقرار نیست؛ نسخهٔ ذخیره‌شده نمایش داده می‌شود و ویرایش غیرفعال است.';return d;}}
 if(config.snapshotPath&&config.url&&config.publishableKey){
  try {
   const response=await fetch(config.url+'/rest/v1/nama_demo_snapshot?select=data&id=eq.1',{headers:{apikey:config.publishableKey},signal:AbortSignal.timeout(6000)});
   if(response.ok){
    const [row]=await response.json();
    if(row?.data?.organization?.id){const data=normalize(row.data);return config.demoManagement?loadDemo(data):data;}
   }
  }catch{/* The packaged demo remains available offline. */}
 }
 if(config.snapshotPath){const r=await fetch(config.snapshotPath,{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('دریافت فایل اطلاعات انجام نشد. دوباره تلاش کنید.');const data=normalize(await r.json());return config.demoManagement?loadDemo(data):data;}
 if(config.mode==='private'){const r=await fetch('/api/data',{cache:'no-store',signal:AbortSignal.timeout(25000)});const v=await r.json();if(!r.ok)throw Error(v.error||'دریافت اطلاعات انجام نشد.');return normalize(v);}
 const cfg=config as Required<Config>;
 const get=async(table:string,query:string)=>{const r=await fetch(cfg.url+'/rest/v1/'+table+'?'+query,{headers:{apikey:cfg.publishableKey},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('دریافت اطلاعات انجام نشد؛ اتصال را بررسی کنید.');return r.json();};
 const [orgs,units,nodes,kpis,links,documents,profiles]=await Promise.all([
 get('organizations','select=id,name,display_name,primary_color,logo_data_url&id=eq.'+ORG),get('org_units','select=id,name,parent_id,code,sort_order&organization_id=eq.'+ORG+'&order=sort_order'),get('process_nodes','select=id,parent_id,kind,classification,code,name,summary,owner_org_unit_id,created_at,updated_at&organization_id=eq.'+ORG+'&order=code'),get('kpis','select=id,code,name,description,formula_text,unit,frequency,readiness_status,target_value,data_source&organization_id=eq.'+ORG+'&order=code'),get('process_kpis','select=process_id,kpi_id&organization_id=eq.'+ORG),get('documents','select=id,title&organization_id=eq.'+ORG),get('process_profiles','select=id,process_id,objective,start_event,end_event,inputs,outputs,roles,expected_outcome,notes&organization_id=eq.'+ORG)]);
 if(!orgs.length)throw Error('اطلاعات سازمان در دسترس نیست.');return normalize({organization:orgs[0],units,nodes,kpis,links,documents,profiles,positions:[],persons:[],assignments:[],user:{name:'مشاهده‌گر',email:'',role:'VIEWER'}});
}
function normalize(data:Data):Data{for(const key of ['units','nodes','kpis','links','documents','profiles','positions','persons','assignments','kpiOrgLinks']as const)data[key]??=[];return data;}
export async function mutate(path:string,method:string,value?:unknown){if(config.authEnabled)return mutatePages(path,method,value);if(config.demoManagement){await requireDemoAdmin();if(config.accountLifecycle&&method==='DELETE'&&path.startsWith('persons/'))await accountRequest('protect-person',{personId:path.split('/')[1]});return updateDemoData(await loadData(),path,method,value);}if(config.mode!=='private')throw Error('برای ثبت تغییرات وارد پنل مدیریت شوید.');const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:value===undefined?undefined:JSON.stringify(value)});let result;try{result=await r.json();}catch{throw Error('پاسخ سامانه قابل دریافت نیست. دوباره تلاش کنید.');}if(!r.ok)throw Error(result.error||'ذخیره انجام نشد.');return result;}
