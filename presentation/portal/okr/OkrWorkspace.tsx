import {useAvailability} from '../AvailabilityContext';
import {EditAction} from '../EditAction';
import {ObjectiveStatus as Status} from './ObjectiveStatus';
import {Fragment} from 'react';
import {Modal} from '../Modal';
import{useEffect,useMemo,useRef,useState,type FormEvent}from'react';
import{Target,Network,LayoutList,Table2,ChartNoAxesCombined,Plus,CalendarDays,ChevronLeft,ChevronDown,ChevronsUpDown,ChevronsDownUp,ChartColumnIncreasing,Activity,CheckCircle2,ArrowUpLeft,X,RefreshCw,Search,Save}from'lucide-react';
import type{Data}from'../types';
import{config}from'../api';
import{Link,go,routeQuery}from'../ui';
import {saveDemoOkr} from '../demo-access';
import {loadPortfolio} from './portfolio-storage';
import{isoToJalaliInput,suggestCycleDates,validateCycleRange}from'./persian-cycle-dates';
import{activeObjectives,strategicPillars,keyResultProgress,number,objectivePace,objectiveProgress,paceStatusLabels,progressBand,registerCheckIn,withKeyResult,withObjective,type OkrPortfolio,type OkrObjective,type OkrPaceStatus,type OkrKeyResult}from'./model';
import'./okr.css';

type Tab='strategy'|'goals'|'monitor';
type SummaryDetail='progress'|'achieved'|'departments'|OkrPaceStatus;
const overviewStatuses: OkrPaceStatus[]=['ON_TRACK','AT_RISK','OFF_TRACK','NO_DATA','NOT_STARTED'];
type MonitorFilter='all'|'risk'|'no-checkin';
const monitorLabels:Record<MonitorFilter,string>={all:'همه',risk:'نیازمند توجه','no-checkin':'بدون به‌روزرسانی'};
const tabs:Tab[]=['strategy','goals','monitor'];
type DetailTab='results'|'links'|'history';
type FormKind='cycle'|'objective'|'kr'|'checkin'|null;
type Draft={objectiveId?:string;keyResultId?:string;cycleId?:string};
type CycleDraft={title:string;start:string;end:string;editedStart:boolean;editedEnd:boolean};
const initialCycleDraft:CycleDraft={title:'',start:'',end:'',editedStart:false,editedEnd:false};
const actionTime=()=>new Date().toISOString();
function okrTabFromUrl():Tab {
 const tab=routeQuery().get('tab');
 return tab==='goals'||tab==='monitor'?tab:'strategy';
}
const titleByTab:Record<Tab,string>={strategy:'مرور OKR',goals:'اهداف و نتایج کلیدی',monitor:'پایش و عملکرد'};
const paceExplanation:Record<OkrPaceStatus,string>={
 ON_TRACK:'هم‌سطح یا جلوتر از پیشرفت پیش‌بینی‌شده با توجه به زمان سپری‌شده از دوره',
 AT_RISK:'کمتر از پیشرفت پیش‌بینی‌شده با توجه به زمان سپری‌شده از دوره',
 OFF_TRACK:'به‌طور قابل‌توجهی عقب‌تر از پیشرفت پیش‌بینی‌شده با توجه به زمان سپری‌شده از دوره',
 NOT_STARTED:'تاریخ شروع دوره هنوز نرسیده است',
 NO_DATA:'دادهٔ کافی برای سنجش پیشرفت ثبت نشده است',
};
function Progress({value}:{value:number}){const band=progressBand(value);return <div className={'okr-progress okr-progress-'+band} role="progressbar" aria-label="درصد پیشرفت" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><span style={{width:value+'%'}}/></div>;}
export function OkrWorkspace({data,objectiveId}:{data:Data;objectiveId?:string}){
 const [portfolio,setPortfolio]=useState<OkrPortfolio>(()=>loadPortfolio(data));
 const linkedObjective=portfolio.objectives.find(goal=>goal.id===objectiveId);
 const [activeCycle,setActiveCycle]=useState(()=>linkedObjective?.cycleId??portfolio.cycles.find(c=>c.status==='ACTIVE')?.id??portfolio.cycles[0]?.id??'');
 const availability=useAvailability();
 const canEdit=availability.canEdit();
 const showKpiLinks=availability.mode==='legacy'||availability.canView('kpi');
 const [requestedTab,setTab]=useState<Tab>(okrTabFromUrl),[selectedPillars,setSelectedPillars]=useState<string[]>([]),[listView,setListView]=useState<'tree'|'table'>('tree');
 const [summaryDetail,setSummaryDetail]=useState<SummaryDetail|null>(null);
 const [expandedResults,setExpandedResults]=useState<Record<string,boolean>>({});
 const [search,setSearch]=useState(''),[scope,setScope]=useState('ALL');
 const [selectedId,setSelectedId]=useState<string|null>(linkedObjective?.id??null),[detailTab,setDetailTab]=useState<DetailTab>('results');
 const [form,setForm]=useState<FormKind>(null),[draft,setDraft]=useState<Draft>({}),[cycleManagerOpen,setCycleManagerOpen]=useState(false),[settingsSection,setSettingsSection]=useState<'cycles'|'pillars'>('cycles');
 const [cycleDraft,setCycleDraft]=useState<CycleDraft>(initialCycleDraft);
 const [feedback,setFeedback]=useState(''),[error,setError]=useState('');
 const [today,setToday]=useState(()=>new Date());
 const ref=useRef<HTMLDivElement>(null);
 const demo=config.mode==='public';
 const tab=requestedTab==='monitor'&&!canEdit?'strategy':requestedTab;
 const [comparison,setComparison]=useState<'progress'|'achieved'>('progress');
 const [monitorFilter,setMonitorFilter]=useState<MonitorFilter>('all');
 // Refresh pacing after each local midnight, including when a background tab is reopened.
 useEffect(()=>{
  const sync=()=>{setTab(okrTabFromUrl());setSelectedId(availability.mode==='commercial'?objectiveId??null:null);};
  window.addEventListener('popstate',sync);
  window.addEventListener('hashchange',sync);
  return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('hashchange',sync);};
 },[availability.mode,objectiveId]);
 useEffect(()=>{
  let timer:number;
  const refresh=()=>{const now=new Date();setToday(now);const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);timer=window.setTimeout(refresh,Math.max(1000,tomorrow.getTime()-now.getTime()+1000));};
  const onVisible=()=>{if(document.visibilityState==='visible'){window.clearTimeout(timer);refresh();}};
  refresh();document.addEventListener('visibilitychange',onVisible);
  return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',onVisible);};
 },[]);
 useEffect(()=>{if(!selectedId&&!form&&!cycleManagerOpen)return;const listener=(e:KeyboardEvent)=>{if(e.key==='Escape'){if(form)setForm(null);else if(cycleManagerOpen)setCycleManagerOpen(false);}};window.addEventListener('keydown',listener);return()=>window.removeEventListener('keydown',listener);},[selectedId,form,cycleManagerOpen]);
 const cycle=portfolio.cycles.find(c=>c.id===activeCycle)??portfolio.cycles[0]??null;
 const objectives=useMemo(()=>cycle?activeObjectives(portfolio,cycle.id):[],[portfolio,cycle?.id]);
 const selected=portfolio.objectives.find(x=>x.id===selectedId)??null;
 const selectedResults=portfolio.keyResults.filter(x=>x.objectiveId===selectedId);
 const results=portfolio.keyResults.filter(x=>objectives.some(g=>g.id===x.objectiveId));
 const checkins=portfolio.checkins.filter(x=>results.some(k=>k.id===x.keyResultId)).slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 const owner=(g:OkrObjective)=>g.ownerUnitId?data.units.find(u=>u.id===g.ownerUnitId)?.name??'واحد نامشخص':'کل سازمان';
 const metric=(id:SummaryDetail,name:string,value:string,description:string)=> <button type="button" className="okr-metric" onClick={()=>setSummaryDetail(id)}><span>{name}</span><strong>{value}</strong><small>{description}</small></button>;
 const paceById=useMemo(()=>new Map(objectives.map(g=>[g.id,objectivePace(portfolio,g.id,today)])),[objectives,portfolio,today]);
 const pace=(g:OkrObjective)=>paceById.get(g.id)??objectivePace(portfolio,g.id,today);
 function summarize(goals:OkrObjective[]){
  const achieved=goals.filter(goal=>{
   const scored=portfolio.keyResults.filter(kr=>kr.objectiveId===goal.id&&kr.weight>0&&Number.isFinite(kr.weight));
   return scored.length>0&&scored.every(kr=>Number.isFinite(kr.current)&&Number.isFinite(kr.baseline)&&Number.isFinite(kr.target)&&
    (kr.target===kr.baseline?kr.current===kr.target:kr.target>kr.baseline?kr.current>=kr.target:kr.current<=kr.target));
  });
  const progress=goals.length?Math.round(goals.reduce((sum,goal)=>sum+objectiveProgress(portfolio,goal.id),0)/goals.length):null;
  return {progress,achieved,total:goals.length};
 }
 const overview=summarize(objectives);
 const orderedCycles=[...portfolio.cycles].sort((a,b)=>a.startDate.localeCompare(b.startDate)||a.endDate.localeCompare(b.endDate));
 const cycleIndex=orderedCycles.findIndex(item=>item.id===cycle?.id);
 const timeline=cycleIndex<0?[]:orderedCycles.slice(Math.max(0,cycleIndex-3),cycleIndex+1)
  .map(item=>({...item,...summarize(activeObjectives(portfolio,item.id))}));
 const comparisonMax=comparison==='progress'?100:Math.max(1,...timeline.map(item=>item.achieved.length));
 const open=(id:string)=>{setSelectedId(id);setDetailTab('results');setFeedback('');};
 const showForm=(kind:FormKind,d:Draft={})=>{
  if(!canEdit){setError('برای ثبت اطلاعات، دسترسی ویرایش لازم است.');return;}
  if(kind==='cycle'){
   const existing=portfolio.cycles.find(c=>c.id===d.cycleId);
   if(existing){
    const suggestion=suggestCycleDates(existing.title);
    setCycleDraft({
     title:existing.title,
     start:isoToJalaliInput(existing.startDate)||suggestion?.start||'',
     end:isoToJalaliInput(existing.endDate)||suggestion?.end||'',
     editedStart:Boolean(existing.startDate),editedEnd:Boolean(existing.endDate)
    });
   }else setCycleDraft({...initialCycleDraft});
  }
  setDraft(d);setForm(kind);setError('');setFeedback('');
 };
 const changeCycleName=(title:string)=>{
  setCycleDraft(prev=>{
   const suggestion=suggestCycleDates(title);
   return{...prev,title,
    start:!prev.editedStart&&suggestion?suggestion.start:prev.start,
    end:!prev.editedEnd&&suggestion?suggestion.end:prev.end
   };
  });
 };
 const restoreCycleSuggestion=()=>{
  const suggestion=suggestCycleDates(cycleDraft.title);
  if(suggestion)setCycleDraft(prev=>({...prev,start:suggestion.start,end:suggestion.end,editedStart:false,editedEnd:false}));
 };
 const write=async(next:OkrPortfolio,message:string)=>{
  if(!canEdit)return false;
  try{if(config.demoManagement)await saveDemoOkr(next);else localStorage.setItem('nama-okr-workspace-v1:'+data.organization.id,JSON.stringify(next));}
  catch{setError('ذخیرهٔ تغییرات OKR انجام نشد.');return false;}
  setPortfolio(next);setFeedback(message);setError('');return true;
 };
 const cycleDateFormat=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{year:'numeric',month:'short',day:'numeric'});
 const cycleDates=(start:string,end:string)=>start&&end?cycleDateFormat.format(new Date(start+'T12:00:00'))+' تا '+cycleDateFormat.format(new Date(end+'T12:00:00')):'تاریخ شروع و پایان ثبت نشده';
 const selectCycle=(id:string)=>{setActiveCycle(id);setSelectedId(null);setSelectedPillars([]);setCycleManagerOpen(false);setFeedback('');};
 const pillars=strategicPillars(portfolio);
 const activePillars=pillars.filter(axis=>axis.active);
 const cyclePillars=pillars.filter(axis=>axis.active||objectives.some(goal=>goal.pillar===axis.name));
 async function addPillar(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!canEdit)return;
  const formElement=event.currentTarget;
  const name=String(new FormData(formElement).get('pillarName')??'').trim().replace(/\s+/g,' ');
  if(!name||name.length>80){setError('نام محور باید بین ۱ تا ۸۰ کاراکتر باشد.');return;}
  if(pillars.some(axis=>axis.name===name)){setError('محوری با این نام وجود دارد.');return;}
  if(await write({...portfolio,pillars:[...pillars,{name,active:true}]},'محور استراتژیک اضافه شد.'))formElement.reset();
 }
 async function togglePillar(name:string,active:boolean){
  const saved=await write({...portfolio,pillars:pillars.map(axis=>axis.name===name?{...axis,active}:axis)},
   active?'محور استراتژیک فعال شد.':'محور استراتژیک غیرفعال شد.');
  if(saved&&!active&&!objectives.some(goal=>goal.pillar===name))setSelectedPillars(previous=>previous.filter(item=>item!==name));
 }

 const filtered=objectives.filter(g=>(!selectedPillars.length||selectedPillars.includes(g.pillar))&&(scope==='ALL'||g.level===scope)&&(!search.trim()||(g.title+' '+g.code+' '+owner(g)).includes(search.trim())));
 async function saveForm(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!canEdit)return;
  const values=new FormData(e.currentTarget);
  try{
   if(form==='checkin'){
    const value=Number(values.get('value'));
    const next=registerCheckIn(portfolio,{keyResultId:draft.keyResultId??'',value,note:String(values.get('note')??'')},actionTime());
    if(await write(next,'پیشرفت ذخیره شد.'))setForm(null);return;
   }
   if(form==='cycle'){
    const title=cycleDraft.title.trim();
    if(title.length<4||title.length>70)throw Error('نام دوره باید بین ۴ تا ۷۰ کاراکتر باشد.');
    const {startDate,endDate}=validateCycleRange(cycleDraft.start,cycleDraft.end);
    if(portfolio.cycles.some(c=>c.id!==draft.cycleId&&c.title.trim()===title))throw Error('دوره‌ای با همین نام قبلاً ثبت شده است.');
    if(draft.cycleId){
     const existing=portfolio.cycles.find(c=>c.id===draft.cycleId);
     if(!existing)throw Error('دوره برای ویرایش پیدا نشد.');
     if(!await write({...portfolio,cycles:portfolio.cycles.map(c=>c.id===draft.cycleId?{...c,title,startDate,endDate}:c)},'نام و تاریخ‌های دوره ذخیره شد.'))return;
    }else{
     const id='cycle-'+Date.now();
     if(!await write({...portfolio,cycles:[...portfolio.cycles,{id,title,status:'PLANNING' as const,startDate,endDate}]},'دوره جدید با بازه زمانی شمسی ثبت شد.'))return;
     setActiveCycle(id);
    }
    setForm(null);return;
   }
   if(form==='objective'){
    if(!cycle)throw Error('ابتدا یک دوره ایجاد کنید.');
    const title=String(values.get('title')??'').trim();
    if(title.length<8||title.length>220)throw Error('عنوان هدف باید بین ۸ تا ۲۲۰ کاراکتر باشد.');
    const parentId=String(values.get('parentId')??'')||null;
    const ownerUnitId=String(values.get('ownerUnitId')??'')||null;
    const level=parentId?'DEPARTMENT' as const:'COMPANY' as const;
    const objectivePillar=String(values.get('pillar')??'');
    if(!activePillars.some(axis=>axis.name===objectivePillar))throw Error('یک محور استراتژیک فعال انتخاب کنید.');
    const objective:OkrObjective={id:'obj-'+Date.now(),code:'O-'+String(Date.now()).slice(-5),title,description:String(values.get('description')??'').slice(0,500),cycleId:cycle.id,parentId,level,ownerUnitId,pillar:objectivePillar,confidence:'ON_TRACK'};
    if(await write(withObjective(portfolio,objective),'هدف جدید اضافه شد.')){setForm(null);open(objective.id);}return;
   }
   if(form==='kr'){
    const title=String(values.get('title')??'').trim();
    const baseline=Number(values.get('baseline')),target=Number(values.get('target'));
    if(title.length<8||title.length>220)throw Error('عنوان نتیجه کلیدی باید بین ۸ تا ۲۲۰ کاراکتر باشد.');
    if(!Number.isFinite(baseline)||!Number.isFinite(target)||baseline===target)throw Error('مقدار مبنا و هدف باید عددی و متفاوت باشند.');
    const kpiId=String(values.get('kpiId')??'')||null;
    const kr:OkrKeyResult={id:'kr-'+Date.now(),objectiveId:draft.objectiveId??'',title,baseline,target,current:baseline,unit:String(values.get('unit')??'').trim().slice(0,25),kpiId,weight:1};
    if(await write(withKeyResult(portfolio,kr),'نتیجه کلیدی اضافه شد.'))setForm(null);return;
   }
  }catch(err){setError(err instanceof Error?err.message:'ذخیره انجام نشد.');}
 }
 async function resetDemo(){if(!canEdit||!demo||!data.okr?.initial)return;if(!window.confirm('تغییرات داده‌های نمونه OKR بازنشانی شود؟'))return;const next=data.okr.initial;if(!await write(next,'اطلاعات نمونه پاییز ۱۴۰۵ بازنشانی شد.'))return;setSelectedPillars([]);setActiveCycle('1405-fall');setSelectedId(null);}
 const statusGroups=overviewStatuses.map(status=>({
  status,
  goals:objectives.filter(goal=>pace(goal).status===status),
 })).filter(group=>group.status!=='NOT_STARTED'||group.goals.length>0);
 const statusMax=Math.max(1,...statusGroups.map(group=>group.goals.length));
 const statusDetail=statusGroups.find(group=>group.status===summaryDetail);
 const departmentsTitle='دپارتمان‌های دارای هدف';
 const summaryTitle=summaryDetail==='departments'?departmentsTitle:statusDetail?paceStatusLabels[statusDetail.status]:summaryDetail==='achieved'?'اهداف محقق‌شده':'تحقق اهداف';
 const departments=data.units.filter(unit=>unit.parent_id!==null);
 const departmentsWithGoals=departments.map(unit=>({
  unit,
  goals:objectives.filter(goal=>goal.level==='DEPARTMENT'&&goal.ownerUnitId===unit.id),
 })).filter(group=>group.goals.length>0);
 const strategy=<div className="okr-overview">
  <div className="okr-metrics">
   {metric('progress','تحقق اهداف',overview.progress===null?'—':number.format(overview.progress)+'٪','میانگین تحقق اهداف دوره')}
   {metric('achieved','اهداف محقق‌شده',number.format(overview.achieved.length)+' از '+number.format(overview.total),'اهداف با تحقق کامل')}
   {metric('departments',departmentsTitle,number.format(departmentsWithGoals.length)+' از '+number.format(departments.length),'دارای هدف در دورهٔ انتخابی')}
  </div>
  <div className="okr-overview-grid">
   <section className="okr-panel">
    <div className="okr-panel-head"><h3>مقایسه دوره‌ها</h3>
     <select aria-label="معیار مقایسه دوره‌ها" value={comparison} onChange={e=>setComparison(e.target.value==='achieved'?'achieved':'progress')}>
      <option value="progress">درصد تحقق</option><option value="achieved">اهداف محقق‌شده</option>
     </select>
    </div>
    {timeline.length?<ol className="okr-comparison-chart" dir="ltr">{timeline.map(item=>{
     const value=comparison==='progress'?item.progress:item.total?item.achieved.length:null;
     return <li key={item.id} dir="rtl" className={item.id===cycle?.id?'is-current':''}>
      <div className="okr-comparison-track"><div className="okr-comparison-column" style={{height:((value??0)/comparisonMax)*100+'%'}}>
       <strong>{value===null?'بدون داده':number.format(value)+(comparison==='progress'?'٪':'')}</strong>
      </div></div><span>{item.title}</span>
     </li>;
    })}</ol>:<p className="okr-empty">دوره‌ای برای مقایسه وجود ندارد.</p>}
   </section>
   <section className="okr-panel">
    <div className="okr-panel-head"><h3>وضعیت اهداف دوره</h3></div>
    <ul className="okr-comparison-chart okr-status-chart">
     {statusGroups.map(({status,goals})=><li key={status}>
      <button type="button" data-status={status} onClick={()=>setSummaryDetail(status)}
       aria-label={paceStatusLabels[status]+'، '+number.format(goals.length)+' هدف'}>
       <span className="okr-comparison-track"><span className="okr-comparison-column" style={{height:goals.length/statusMax*100+'%'}}>
        <strong>{number.format(goals.length)}</strong>
       </span></span>
       <span>{paceStatusLabels[status]}</span>
      </button>
     </li>)}
    </ul>
   </section>
   <section className="okr-panel okr-overview-axis">
    <div className="okr-panel-head"><h3>نقشه استراتژی</h3></div>
    {cyclePillars.map(axis=>{
     const totals=summarize(objectives.filter(goal=>goal.pillar===axis.name));
     return <button key={axis.name} type="button" className="okr-axis-card" onClick={()=>{
      setSelectedPillars([axis.name]);setSearch('');setScope('ALL');go('/okr?tab=goals');
     }}>
      <span><strong>{axis.name}</strong><small>{number.format(totals.achieved.length)} از {number.format(totals.total)} هدف محقق‌شده</small></span>
      {totals.progress!==null&&<span><Progress value={totals.progress}/>{number.format(totals.progress)}٪</span>}
      <ChevronLeft size={16}/>
     </button>;
    })}
    {!cyclePillars.length&&<p className="okr-empty">محور استراتژیکی تعریف نشده است.</p>}
   </section>
  </div>
 </div>;
 const detailDate=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'medium',timeZone:'Asia/Tehran'});
 const detailGoals=statusDetail?.goals??(summaryDetail==='achieved'?overview.achieved:objectives);
 const resultsFor = (goal:OkrObjective) => results.filter(row=>row.objectiveId===goal.id);
 const isExpanded = (goal:OkrObjective) => Boolean(expandedResults[goal.id]);
 function resultBadge(goal:OkrObjective){
  const count=resultsFor(goal).length;
  const expanded=isExpanded(goal);
  return count>0&&<button aria-expanded={expanded} type="button" className="okr-kr-badge"
    aria-label={(expanded?'جمع کردن ':'نمایش ')+number.format(count)+' نتیجهٔ کلیدی '+goal.title}
    onClick={()=>setExpandedResults(old=>({...old,[goal.id]:!expanded}))}><bdi>{number.format(count)} KR</bdi><ChevronDown size={12}/></button>;
 }
 function inlineResults(goal:OkrObjective){
  const rows=resultsFor(goal);
  if(!isExpanded(goal)||!rows.length)return null;
  return <ul className="okr-inline-results">{rows.map(result=><li key={result.id}>
   <div className="okr-kr-caption"><strong>{result.title}</strong> <small>(مبنا: {number.format(result.baseline)}، فعلی: {number.format(result.current)}، هدف: {number.format(result.target)}{result.unit?' '+result.unit:''})</small></div><div className="okr-kr-progress"><Progress value={keyResultProgress(result)}/><b>{number.format(keyResultProgress(result))}٪</b></div>
  </li>)}</ul>;
 }
 function goalTone(goal:OkrObjective){
  const index=data.units.findIndex(unit=>unit.id===goal.ownerUnitId);
  return index<0?undefined:{backgroundColor:'hsl('+((index*137.508)%360)+' 51% 95%)'};
 }
 const expandableGoals=filtered.filter(goal=>resultsFor(goal).length>0);
 const allResultsExpanded=expandableGoals.length>0&&expandableGoals.every(isExpanded);
 const toggleResultsLabel=allResultsExpanded?'بستن همهٔ نتایج کلیدی':'باز کردن همهٔ نتایج کلیدی';
 const goals=<div className="okr-goals-content">
  <div className="okr-goal-toolbar"><label className="okr-search"><Search size={17}/><input value={search} placeholder="نام یا کد هدف" onChange={e=>setSearch(e.target.value)} aria-label="جست‌وجوی اهداف"/></label>
   <select aria-label="سطح اهداف" value={scope} onChange={e=>setScope(e.target.value)}><option value="ALL">همه سطوح</option><option value="COMPANY">سازمانی</option><option value="DEPARTMENT">دپارتمانی</option></select>
   <div className="okr-view-toggle" role="group" aria-label="نمایش اهداف"><button type="button" className={listView==='tree'?'active':''} aria-label="درختی" title="درختی" onClick={()=>setListView('tree')} aria-pressed={listView==='tree'}><LayoutList size={16}/><span>درختی</span></button><button type="button" className={listView==='table'?'active':''} aria-label="جدولی" title="جدولی" onClick={()=>setListView('table')} aria-pressed={listView==='table'}><Table2 size={16}/><span>جدولی</span></button></div>
   <div className="okr-view-toggle okr-expand-results">
    <button type="button" className={allResultsExpanded?'active':''} aria-pressed={allResultsExpanded}
     aria-label={toggleResultsLabel} title={toggleResultsLabel} disabled={!expandableGoals.length}
     onClick={()=>setExpandedResults(previous=>({...previous,...Object.fromEntries(expandableGoals.map(goal=>[goal.id,!allResultsExpanded]))}))}>
     {allResultsExpanded?<ChevronsDownUp size={16}/>:<ChevronsUpDown size={16}/>}<span>{toggleResultsLabel}</span>
    </button>
   </div>
   {selectedPillars.length>0&&<button type="button" className="okr-button okr-button-muted" onClick={()=>setSelectedPillars([])}><X size={14}/>{selectedPillars.join('، ')}</button>}

  </div>
  <section className="okr-panel">{filtered.length?listView==='tree'?<div className="okr-list">
   {filtered.map(g=><div key={g.id} className="okr-goal-entry"><div className="okr-goal-row-wrap">{resultBadge(g)}<div className="okr-list-row" style={goalTone(g)}>
    <div className={'okr-list-title '+(g.parentId?'is-child':'')}><small>{g.code} · {g.level==='COMPANY'?'سازمانی':'دپارتمانی'}</small><div className="okr-goal-name"><button type="button" className="text-button" onClick={()=>open(g.id)}>{g.title}</button></div><small>{owner(g)}</small></div>
    <div className="okr-list-progress"><Progress value={objectiveProgress(portfolio,g.id)}/><strong className="okr-objective-percent">{number.format(objectiveProgress(portfolio,g.id))}٪</strong></div><Status value={pace(g).status}/>
   </div></div>{inlineResults(g)}</div>)}
  </div>:<div className="okr-table-wrap layout-table"><table><thead><tr><th>هدف</th><th>مالک</th><th>نتایج کلیدی</th><th>تحقق</th><th>وضعیت</th></tr></thead><tbody>{filtered.map(g=><Fragment key={g.id}><tr style={goalTone(g)}><td><button type="button" className="text-button" onClick={()=>open(g.id)}>{g.title}</button><small>{g.code}</small></td><td>{owner(g)}</td><td>{resultBadge(g)}</td><td>{number.format(objectiveProgress(portfolio,g.id))}٪</td><td><Status value={pace(g).status}/></td></tr>{isExpanded(g)&&resultsFor(g).length>0&&<tr style={goalTone(g)}><td colSpan={5}>{inlineResults(g)}</td></tr>}</Fragment>)}</tbody></table></div>:<p className="okr-empty">هدفی با این شرایط پیدا نشد.</p>}</section>
 </div>;
 const lastCheckins=new Map<string,string>();
 for(const item of checkins) if(!lastCheckins.has(item.keyResultId))lastCheckins.set(item.keyResultId,item.createdAt);
 const goalsById=new Map(objectives.map(goal=>[goal.id,goal]));
 const followups=results.filter(result=>{
  if(monitorFilter==='all')return true;
  if(monitorFilter==='no-checkin')return !lastCheckins.has(result.id);
  const status=paceById.get(result.objectiveId)?.status;
  return status==='AT_RISK'||status==='OFF_TRACK';
 }).sort((a,b)=>(goalsById.get(a.objectiveId)?.title??'').localeCompare(goalsById.get(b.objectiveId)?.title??'','fa') || a.title.localeCompare(b.title,'fa'));
 const monitoring=<section className="okr-panel okr-followups">
  <div className="okr-view-toggle" role="group" aria-label="فیلتر پیگیری">
   {(Object.keys(monitorLabels) as MonitorFilter[]).map(filter=><button key={filter} type="button" className={filter===monitorFilter?'active':''}
    aria-pressed={filter===monitorFilter} onClick={()=>setMonitorFilter(filter)}>{monitorLabels[filter]}</button>)}
  </div>
  {followups.length?<div className="okr-table-wrap layout-table"><table><thead><tr>
   <th>تحقق</th><th>هدف مرتبط</th><th>نتیجه کلیدی</th><th>مسئول</th><th>آخرین به‌روزرسانی</th><th>اقدام</th>
  </tr></thead><tbody>{followups.map(kr=>{
   const goal=goalsById.get(kr.objectiveId)!;
   const latest=lastCheckins.get(kr.id);
   const linked=data.kpis.find(kpi=>kpi.id===kr.kpiId);
   const progress=keyResultProgress(kr);
   return <tr key={kr.id}>
    <td><div className="okr-followup-progress"><b>{number.format(progress)}٪</b><Progress value={progress}/></div></td>
    <td><button type="button" className="text-button" onClick={()=>open(goal.id)}>{goal.title}</button></td><td>{kr.title}</td><td>{owner(goal)}</td>
    <td>{latest?detailDate.format(new Date(latest)):'—'}</td>
    <td><div className="okr-followup-actions"><button type="button" className="okr-button okr-button-primary" onClick={()=>showForm('checkin',{keyResultId:kr.id})}>ثبت پیشرفت</button>
     {linked&&<Link className="okr-button okr-button-muted" to={'/kpis/'+linked.id}>مشاهده شاخص</Link>}</div></td>
   </tr>;
  })}</tbody></table></div>:<p className="okr-empty">نتیجهٔ کلیدی مطابق فیلتر پیدا نشد.</p>}
 </section>;
 return <div ref={ref} className={'okr-workspace layout-page okr-workspace-'+tab+(tab==='strategy' ? ' layout-fill' : '')}>
  <div className="module-toolbar layout-toolbar">
   <nav className="process-workspace-tabs" aria-label="بخش‌های مدیریت OKR">{tabs.filter(t=>canEdit||t!=='monitor').map((t,i)=><button key={t} className={tab===t?'active':''} aria-label={titleByTab[t]} aria-current={tab===t?'page':undefined} onClick={()=>go(t==='strategy'?'/okr':'/okr?tab='+t)}>{i===0?<Network size={17}/>:i===1?<Target size={17}/>:<ChartColumnIncreasing size={17}/>}<span className="workspace-tab-label">{titleByTab[t]}</span><span className="workspace-tab-label-short" aria-hidden="true">{['مرور','اهداف','پایش'][i]}</span></button>)}</nav>
   <div className="okr-heading-actions"><label className="okr-cycle-control"><CalendarDays size={16}/><select aria-label="دوره OKR" value={cycle?.id??''} onChange={e=>{setActiveCycle(e.target.value);setSelectedId(null);setSelectedPillars([]);}}>{!portfolio.cycles.length&&<option value="">دوره‌ای تعریف نشده</option>}{portfolio.cycles.map(c=><option key={c.id} value={c.id}>{c.title} {c.status==='PLANNING'?'· برنامه‌ریزی':''}</option>)}</select><ChevronDown size={13}/></label>
    {canEdit&&<button className="okr-button okr-button-primary" onClick={()=>showForm('objective')}><Plus size={17}/>هدف جدید</button>}
    {canEdit&&<EditAction secondary label="تنظیمات OKR" onClick={()=>{setSelectedId(null);setSettingsSection('cycles');setCycleManagerOpen(true);setError('');setFeedback('');}}/>}
   </div>
  </div>
  {feedback&&<p className="okr-feedback" role="status">{feedback}<button onClick={()=>setFeedback('')} aria-label="بستن پیام">×</button></p>}
  {error&&!form&&<p className="okr-error" role="alert">{error}<button onClick={()=>setError('')}>×</button></p>}


  {!cycle&&<p className="okr-empty">برای شروع، از «مدیریت دوره‌ها» یک دوره هدف‌گذاری بسازید.</p>}
  {tab==='strategy'?strategy:tab==='goals'?goals:monitoring}
  {summaryDetail&&<Modal className="okr-detail okr-modal" label={summaryTitle} onClose={()=>setSummaryDetail(null)}>
   <header><h2>{summaryTitle}</h2><button type="button" className="okr-icon-button" aria-label="بستن جزئیات" onClick={()=>setSummaryDetail(null)}><X size={20}/></button></header>
   {summaryDetail==='departments'?(departmentsWithGoals.length?<ul className="okr-summary-list">
    {departmentsWithGoals.map(({unit,goals})=><li key={unit.id}>
     <strong>{unit.name}</strong><small>{number.format(goals.length)} هدف</small>
     <div className="okr-summary-results"><ul>{goals.map(goal=><li key={goal.id}>
      <button type="button" className="text-button" onClick={()=>{setSummaryDetail(null);open(goal.id);}}>{goal.title}</button>
     </li>)}</ul></div>
    </li>)}
   </ul>:<p className="okr-empty">در این دوره هدف دپارتمانی ثبت نشده است.</p>):detailGoals.length?<ul className="okr-summary-list">{detailGoals.map(goal=><li key={goal.id}>
    <button type="button" className="text-button" onClick={()=>{setSummaryDetail(null);open(goal.id);}}>{goal.title}</button>
    <small>{owner(goal)} · {number.format(objectiveProgress(portfolio,goal.id))}٪</small>
    {statusDetail&&<div className="okr-summary-results">
     {resultsFor(goal).length?<ul>{resultsFor(goal).map(kr=><li key={kr.id}>
      <span>{kr.title}</span><strong>{number.format(keyResultProgress(kr))}٪</strong>
     </li>)}</ul>:<small>نتیجهٔ کلیدی ثبت نشده است.</small>}
    </div>}
   </li>)}</ul>:<p className="okr-empty">موردی ثبت نشده است.</p>}
  </Modal>}
  {selected&&!form&&<Modal className="okr-detail okr-modal" label="جزئیات هدف OKR" onClose={()=>setSelectedId(null)}>
   <header><div><span className="okr-code">{selected.code}</span><h2>{selected.title}</h2><p>{owner(selected)} · {cycle?.title}{selected.pillar&&<> · {selected.pillar}</>}</p></div><button className="okr-icon-button" aria-label="بستن جزئیات" onClick={()=>setSelectedId(null)}><X size={20}/></button></header>
   <div className="okr-detail-summary"><span>پیشرفت واقعی هدف</span><strong>{number.format(objectiveProgress(portfolio,selected.id))}٪</strong><Progress value={objectiveProgress(portfolio,selected.id)}/><div><Status value={pace(selected).status}/><small>({paceExplanation[pace(selected).status]})</small></div></div>
   {selected.description&&<p className="okr-description">{selected.description}</p>}
   <div className="okr-detail-tabs" role="tablist" aria-label="اطلاعات هدف">{(['results','links','history']as DetailTab[]).filter(section=>section!=='links'||showKpiLinks).map(key=><button role="tab" aria-selected={detailTab===key} className={detailTab===key?'active':''} key={key} onClick={()=>setDetailTab(key)}>{{results:'نتایج کلیدی',links:'ارتباطات',history:'تاریخچه'}[key]}</button>)}</div>
   {detailTab==='results'&&<div className="okr-detail-body">{selectedResults.map(kr=><div className="okr-result" key={kr.id}><div className="okr-result-head"><strong>{kr.title}</strong><span>{number.format(keyResultProgress(kr))}٪</span></div><Progress value={keyResultProgress(kr)}/><div className="okr-value-row"><span>مبنا: <b>{number.format(kr.baseline)}</b></span><span>فعلی: <b>{number.format(kr.current)}</b></span><span>هدف: <b>{number.format(kr.target)} {kr.unit}</b></span></div>{canEdit&&<button className="okr-button okr-button-muted" onClick={()=>showForm('checkin',{keyResultId:kr.id})}><Activity size={15}/>ثبت Check-in</button>}</div>)}
    {!selectedResults.length&&<p className="okr-empty">نتیجه کلیدی برای این هدف تعریف نشده است.</p>}
    {canEdit&&<button className="okr-button okr-add-kr" onClick={()=>showForm('kr',{objectiveId:selected.id})}><Plus size={16}/>تعریف نتیجه کلیدی</button>}
   </div>}
   {showKpiLinks&&detailTab==='links'&&<div className="okr-detail-body"><h3><ChartNoAxesCombined size={17}/>KPIهای مرتبط</h3>{selectedResults.filter(k=>k.kpiId&&data.kpis.some(item=>item.id===k.kpiId)).map(k=>{const linked=data.kpis.find(item=>item.id===k.kpiId)!;return <Link key={k.id} to={'/kpis/'+linked.id} className="okr-related-link" >{linked.name}<ArrowUpLeft size={16}/></Link>;})}{!selectedResults.some(k=>data.kpis.some(item=>item.id===k.kpiId))&&<p className="okr-empty">ارتباط KPI ثبت نشده است.</p>}<p className="okr-note">این پیوندها، ارتباط مستندشده را نمایش می‌دهند و نشان‌دهنده اثر علّی اثبات‌شده نیستند.</p></div>}
   {detailTab==='history'&&<div className="okr-detail-body">{portfolio.checkins.filter(c=>c.objectiveId===selected.id).slice().reverse().map(c=><div className="okr-history-row" key={c.id}><strong>{portfolio.keyResults.find(k=>k.id===c.keyResultId)?.title}</strong><small>{new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'medium'}).format(new Date(c.createdAt))}</small><p>{c.note||'ثبت مقدار نتیجه کلیدی'}</p><span>{number.format(c.previous)} ← {number.format(c.value)}</span></div>)}{!portfolio.checkins.some(c=>c.objectiveId===selected.id)&&<p className="okr-empty">هنوز تغییری برای این هدف ثبت نشده است.</p>}</div>}
  </Modal>}
  {canEdit&&cycleManagerOpen&&<div className="okr-form-backdrop okr-cycle-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget)setCycleManagerOpen(false);}}><section className="okr-cycle-manager layout-dialog layout-scroll" role="dialog" aria-modal={form?undefined:true} aria-label="تنظیمات OKR">
    <header className="okr-cycle-manager-header"><div><h2>تنظیمات OKR</h2></div><button className="okr-icon-button" aria-label="بستن مدیریت دوره‌ها" onClick={()=>setCycleManagerOpen(false)}><X size={19}/></button></header>
    <div className="layout-toolbar okr-settings-tabs" aria-label="بخش‌های تنظیمات OKR">
      <button type="button" className="secondary" aria-pressed={settingsSection==='cycles'} onClick={()=>setSettingsSection('cycles')}>مدیریت دوره‌ها</button>
      <button type="button" className="secondary" aria-pressed={settingsSection==='pillars'} onClick={()=>setSettingsSection('pillars')}>مدیریت محورهای استراتژیک</button>
    </div>
    {error&&!form&&<p className="okr-error" role="alert">{error}</p>}
    {feedback&&<p className="okr-feedback" role="status">{feedback}</p>}
    {settingsSection==='pillars' ?   <section className="okr-pillar-management">
   <p>محور غیرفعال برای هدف جدید قابل انتخاب نیست. اهداف قبلی آن در نقشه و گزارش‌ها باقی می‌مانند.</p>
   <form onSubmit={addPillar}>
    <label>نام محور جدید<input name="pillarName" maxLength={80} required/></label>
    <button className="okr-button okr-button-primary" type="submit"><Plus size={16}/>افزودن محور</button>
   </form>
   {pillars.length?<ul>{pillars.map(axis=><li key={axis.name}><label>
    <input type="checkbox" checked={axis.active} onChange={e=>togglePillar(axis.name,e.target.checked)} aria-label={'فعال بودن محور '+axis.name}/>
    <span>{axis.name}</span><small>{axis.active?'فعال':'غیرفعال'}</small>
   </label></li>)}</ul>:<p>هنوز محوری تعریف نشده است.</p>}
  </section> : <>
    <div className="okr-cycle-manager-tools"><span>{number.format(portfolio.cycles.length)} دوره تعریف‌شده</span>{canEdit&&<button className="okr-button okr-button-primary" onClick={()=>showForm('cycle')}><Plus size={16}/>دوره جدید</button>}</div>
    <div className="okr-cycle-list">{portfolio.cycles.map(c=>{const cycleObjectives=portfolio.objectives.filter(o=>o.cycleId===c.id),ids=new Set(cycleObjectives.map(o=>o.id)),countKrs=portfolio.keyResults.filter(k=>ids.has(k.objectiveId)).length,selectedCycle=c.id===cycle?.id;return <article key={c.id} className={'okr-cycle-item '+(selectedCycle?'selected':'')}>
      <div className="okr-cycle-item-heading"><h3>{c.title}</h3><span className={'okr-cycle-state '+(c.status==='ACTIVE'?'is-active':c.status==='CLOSED'?'is-closed':'is-planning')}>{c.status==='ACTIVE'?'فعال':c.status==='CLOSED'?'بسته‌شده':'برنامه‌ریزی'}</span></div>
      <p className="okr-cycle-dates"><CalendarDays size={15}/>{cycleDates(c.startDate,c.endDate)}</p>
      <div className="okr-cycle-counts"><span>{number.format(cycleObjectives.length)} هدف</span><span>{number.format(countKrs)} نتیجه کلیدی</span></div>
      <div className="okr-cycle-actions"><button className={'okr-button '+(selectedCycle?'okr-button-muted':'okr-button-primary')} onClick={()=>selectCycle(c.id)}>{selectedCycle?'دوره انتخاب‌شده':'مشاهده دوره'}<ChevronLeft size={15}/></button>{canEdit&&<button className="okr-button okr-button-muted" onClick={()=>showForm('cycle',{cycleId:c.id})}>ویرایش تاریخ‌ها</button>}</div>
    </article>;})}{!portfolio.cycles.length&&<p className="okr-empty">هنوز دوره‌ای تعریف نشده است. از «دوره جدید» شروع کنید.</p>}</div>
    {canEdit&&demo&&<footer className="okr-cycle-manager-footer"><button className="okr-text-button" onClick={resetDemo}><RefreshCw size={14}/>بازنشانی داده‌های نمونه</button></footer>}</>}
   </section></div>}
  {canEdit&&form&&<div className="okr-form-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget)setForm(null);}}><form className="okr-form layout-dialog layout-scroll" onSubmit={saveForm} role="dialog" aria-label="فرم مدیریت OKR" aria-modal="true"><header><h2>{form==='checkin'?'ثبت Check-in':form==='kr'?'تعریف نتیجه کلیدی':form==='objective'?'هدف جدید':(draft.cycleId?'ویرایش دوره':'ایجاد دوره جدید')}</h2><button type="button" aria-label="بستن فرم" onClick={()=>setForm(null)}><X size={19}/></button></header>
   {form==='cycle'&&<><label>نام دوره<input name="title" required minLength={4} maxLength={70} placeholder="مثلاً بهار ۱۴۰۶" value={cycleDraft.title} onChange={e=>changeCycleName(e.target.value)}/></label><div className="okr-form-numbers"><label>تاریخ شروع (شمسی)<input name="startDate" inputMode="numeric" autoComplete="off" required placeholder="۱۴۰۶/۰۱/۰۱" value={cycleDraft.start} onChange={e=>setCycleDraft(prev=>({...prev,start:e.target.value,editedStart:true}))}/></label><label>تاریخ پایان (شمسی)<input name="endDate" inputMode="numeric" autoComplete="off" required placeholder="۱۴۰۶/۰۳/۳۱" value={cycleDraft.end} onChange={e=>setCycleDraft(prev=>({...prev,end:e.target.value,editedEnd:true}))}/></label></div><div className="okr-cycle-form-help"><span>با نامی مثل «بهار ۱۴۰۶» بازه به‌طور خودکار پیشنهاد می‌شود. می‌توانید هر دو تاریخ را تغییر دهید.</span>{suggestCycleDates(cycleDraft.title)&&<button type="button" className="okr-text-button" onClick={restoreCycleSuggestion}>بازگردانی تاریخ پیشنهادی</button>}</div></>}
   {form==='objective'&&<><label>عنوان هدف<input name="title" required minLength={8} maxLength={220} placeholder="هدف روشن و نتیجه‌محور"/></label><label>توضیح<textarea name="description" maxLength={500} rows={2}/></label><label>هدف بالادستی<select name="parentId"><option value="">هدف سازمانی (ریشه)</option>{objectives.filter(x=>x.level==='COMPANY').map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select></label><label>واحد مالک<select name="ownerUnitId"><option value="">کل سازمان</option>{data.units.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label>محور استراتژیک<select name="pillar" required defaultValue=""><option value="" disabled>{activePillars.length?'انتخاب محور':'محور فعالی وجود ندارد'}</option>{activePillars.map(axis=><option key={axis.name} value={axis.name}>{axis.name}</option>)}</select></label>{!activePillars.length&&<p className="okr-note">از «مدیریت محورهای استراتژیک» یک محور اضافه یا فعال کنید.</p>}</>}
   {form==='kr'&&<><label>عنوان نتیجه کلیدی<input name="title" required minLength={8} maxLength={220} placeholder="کاهش / افزایش عددی قابل سنجش"/></label><div className="okr-form-numbers"><label>مقدار مبنا<input name="baseline" required type="number" step="any" defaultValue={10}/></label><label>مقدار هدف<input name="target" required type="number" step="any" defaultValue={5}/></label></div><label>واحد سنجش<input name="unit" maxLength={25} placeholder="روز، درصد، عدد…"/></label><label>ارتباط با KPI موجود<select name="kpiId"><option value="">بدون KPI مرتبط</option>{data.kpis.map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></label></>}
   {form==='checkin'&&<>{(()=>{const kr=portfolio.keyResults.find(k=>k.id===draft.keyResultId);return <><p className="okr-form-subtitle">{kr?.title}</p><label>مقدار واقعی جدید ({kr?.unit})<input type="number" step="any" required name="value" defaultValue={kr?.current}/></label><p className="okr-note">مبنا: {number.format(kr?.baseline??0)} · هدف: {number.format(kr?.target??0)}</p><p className="okr-note">وضعیت «در مسیر / نیازمند توجه / خارج از مسیر» به‌صورت خودکار از پیشرفت واقعی و زمان دوره محاسبه می‌شود.</p><label>توضیحات و موانع<textarea name="note" rows={3} maxLength={800}/></label></>;})()}</>}
   {error&&<p className="okr-error" role="alert">{error}</p>}
   <footer><button type="submit" className="okr-button okr-button-primary"><Save size={16}/>ذخیره</button><button type="button" className="okr-button okr-button-muted" onClick={()=>setForm(null)}>انصراف</button></footer>
  </form></div>}
 </div>;
}
