import {demoAuth} from '../demo-auth';
import {readMyGoals} from '../demo-access';
import {objectiveProgress,objectivePace,paceStatusLabels} from '../okr/model';
import {sampleGovernance,raciRoles} from '../process-governance';
import {latestKpiMeasurement} from '../KpiMonitoring';
import type {Data} from '../types';
import type {Reply} from './types';

export function personalQuestion(q:string) {
 return /کل سازمان|سراسر سازمان|(?:^| )من(?: |$)|(?:سمت|واحد|دپارتمان|مدیر|هدف|اهداف|شاخص|عملکرد|فرآیند|فرایند|اختیار|مسئولیت|نقش)(?:م|ام|هایم)(?: |$)/.test(q);
}

export async function authorizedContext() {
 const token=(await demoAuth.auth.getSession()).data.session?.access_token;
 if(!token) throw Error('برای گفتگو وارد حساب شوید.');
 const [identity,snapshot,access,positions]=await Promise.all([
   demoAuth.rpc('nama_demo_claim_account'),demoAuth.rpc('nama_demo_authenticated_snapshot'),demoAuth.rpc('nama_demo_session_access'),demoAuth.rpc('nama_demo_my_positions'),
 ]);
 if(positions.error||identity.error||snapshot.error||access.error||!access.data?.active||!snapshot.data ||
    (await demoAuth.auth.getSession()).data.session?.access_token!==token) throw Error('نشست یا دسترسی حساب تغییر کرده است. دوباره وارد شوید.');
 return {positionIds:(positions.data??[]) as string[],data:snapshot.data as Data,personId:identity.data as string|null,admin:access.data.admin===true};
}

export function authorizationSignature({data,personId,admin,positionIds}:Awaited<ReturnType<typeof authorizedContext>>) {
 return JSON.stringify([personId,admin,[...positionIds].sort(),data.access,data.nodes.map(n=>n.id),data.kpis.map(k=>k.id),data.governance,data.kpiOrgLinks,
   data.assignments,data.positions.map(p=>[p.id,p.org_unit_id,p.reports_to_position_id])]);
}

export async function personalReply(q:string,{data,personId,admin,positionIds}:Awaited<ReturnType<typeof authorizedContext>>,processId?:string):Promise<Reply> {
 const reply=(paragraphs:string[],href='/organization/chart',label='چارت سازمانی'):Reply=>({paragraphs,links:[{label,href}],sources:[]});
 const person=data.persons.find(p=>p.id===personId);
 if(!person) return reply(['شخص سازمانی به این حساب متصل نیست.']);
 const assigned=new Set(positionIds);
 const organizationWide=/کل سازمان|سراسر سازمان|همه سازمان/.test(q);
 const positions=data.positions.filter(p=>assigned.has(p.id));
 const units=new Set(positions.map(p=>p.org_unit_id));
 const empty='رابطه‌ای برای این مورد ثبت نشده است.';
 if(/هدف|اهداف|نتایج کلیدی|نتیجه کلیدی|عملکرد|در مسیر|توجه/.test(q)&&!q.includes('شاخص')) {
   const goals=await readMyGoals();
   const wide=/کل سازمان|سراسر سازمان|همه سازمان/.test(q);
   if(wide&&!goals.wholeOrg)return reply(['اهداف کل سازمان خارج از سطح دسترسی فعلی شماست.'],'/dashboard','اهداف من');
   const lines=goals.objectives.filter(g=>wide||(g.level==='DEPARTMENT'&&units.has(g.ownerUnitId??''))).flatMap(g=>{
     const krs=goals.keyResults.filter(k=>k.objectiveId===g.id);
     const pace=objectivePace(goals,g.id,new Date());
     if(q.includes('در مسیر')&&pace.status!=='ON_TRACK'||q.includes('توجه')&&!['AT_RISK','OFF_TRACK'].includes(pace.status))return [];
     const progress=krs.length?objectiveProgress(goals,g.id)+'٪':'بدون نتیجهٔ کلیدی';
     return [g.title+' — '+progress+'، '+paceStatusLabels[pace.status],...krs.map(k=>k.title+' — '+k.current+' از '+k.target+' '+k.unit)];
   });
   return reply([wide?'اهداف جاری سازمان':'اهداف جاری دپارتمان‌های شما',...goals.cycles.map(c=>c.title),...(lines.length?lines:[empty])],'/dashboard','اهداف من');
 }
 if(/شاخص|kpi/.test(q)){
   if(/چگونه|از کجا|کدام بخش|چطور/.test(q))return reply([admin?'شناسنامه شاخص‌ها را باز کنید و «ثبت مقادیر» را بزنید. شاخص، تاریخ و مقدار واقعی را انتخاب و ذخیره کنید.':'در شناسنامه شاخص‌ها، شاخص را باز کنید یا از «ثبت مقادیر» سابقه را ببینید. ثبت مقدار به دسترسی مدیر نیاز دارد.'],'/kpis?tab=profiles','شناسنامه شاخص‌ها');
   if(organizationWide&&!admin&&!data.access?.all_kpis)return reply(['فهرست کل شاخص‌ها خارج از سطح دسترسی فعلی شماست.']);
   const department=/دپارتمان|واحد/.test(q);
   const ids=new Set(data.kpiOrgLinks?.filter(l=>department?l.org_unit_id&&units.has(l.org_unit_id):l.position_id&&assigned.has(l.position_id)).map(l=>l.kpi_id));
   const lines=data.kpis.filter(k=>organizationWide||ids.has(k.id)).map(k=>{
     const row=latestKpiMeasurement(data,k.id);
     return k.name+' — هدف: '+(k.target_value??'ثبت نشده')+'؛ آخرین مقدار در این مرورگر: '+(row?row.value+' ('+row.date+(row.note==='داده نمونه دمو'?'، نمونهٔ دمو':'')+')':'ثبت نشده');
   });
   return reply([organizationWide?'شاخص‌های کل سازمان':department?'شاخص‌های دپارتمان‌های شما':'شاخص‌های مرتبط با سمت‌های شما',...(lines.length?lines:[empty])],'/kpis?tab=profiles','شناسنامه شاخص‌ها');
 }
 if(/فرایند|فرآیند|مسئولیت|نقش|اختیار/.test(q)){
   if(organizationWide)return reply(admin||data.access?.all_processes?['فرآیندهای کل سازمان',...data.nodes.filter(n=>n.kind==='PROCESS').map(n=>n.name)]:['فهرست کل فرآیندها خارج از سطح دسترسی فعلی شماست.'],'/processes','شناسنامه فرآیندها');
   // These demo matrices are also part of the hosted snapshot authorization model.
   const matrices={...sampleGovernance(data),...data.governance};
   const lines=data.nodes.filter(n=>n.kind==='PROCESS'&&(!processId||!q.includes('این')||n.id===processId)).flatMap(n=>{
     const g=matrices[n.id];if(!g)return [];
     return [...g.raci.flatMap(r=>Object.entries(r.roles).filter(([id])=>assigned.has(id)).map(([,role])=>n.name+' — '+r.activity+'، '+raciRoles[role])),
       ...g.doa.filter(d=>assigned.has(d.position)).map(d=>n.name+' — '+d.decision+' '+d.condition+' '+d.limit)];
   });
   return reply(lines.length?lines:[empty],'/processes','شناسنامه فرآیندها');
 }
 if(/مدیر|مافوق/.test(q)){
   return reply(positions.length?positions.map(p=>{
     const managers=data.assignments.filter(a=>a.position_id===p.reports_to_position_id).map(a=>data.persons.find(person=>person.id===a.person_id)?.display_name).filter(Boolean);
     return p.title+' — مدیر مستقیم: '+(managers.join('، ')||'ثبت نشده');
   }):[empty]);
 }
 return reply([person.display_name,'سمت‌ها: '+(positions.map(p=>p.title).join('، ')||'ثبت نشده'),'دپارتمان‌ها: '+(data.units.filter(u=>units.has(u.id)).map(u=>u.name).join('، ')||'ثبت نشده')]);
}
