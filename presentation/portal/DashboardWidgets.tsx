import {useAvailability} from './AvailabilityContext';
import {decideRoute,type Availability} from './availability';
import {primaryNavigation} from './navigation';
import {MyGoals} from './MyGoals';
import {mayViewOkr} from './demo-access';
import orgArt from './assets/slide-org.jpg';
import processArt from './assets/slide-process.jpg';
import kpiArt from './assets/slide-kpi.jpg';
import okrArt from './assets/slide-okr.jpg';
import {PowerBiIcon} from './PowerBiReports';
import {groupPositions} from './position-groups';
import {useEffect,useState} from 'react';
import {Search,History,ChartNoAxesCombined,Target,Pause,Play,UserRound,BriefcaseBusiness,Building2,BookOpen,Files,ArrowLeft,CalendarDays,Clock3} from 'lucide-react';
import {ProcessIcon} from './ProcessIcon';
import {normalizeSearch} from './architecture-navigation';
import {availablePowerBiReports,latestKpiMeasurement} from './KpiMonitoring';
import {evaluateKpiAchievement,resolveKpiTarget} from './kpi-targets';
import {loadPortfolio} from './okr/portfolio-storage';
import type {Data} from './types';
import {Link,number} from './ui';

const modules = [
 {id:'org_chart',path:'/organization/chart',name:'چارت سازمانی',art:orgArt,detail:['ساختار دپارتمان‌ها و سمت‌های سازمانی را','مرور کنید و مسیر گزارش‌دهی هر سمت را ببینید.'],hint:['همکاران را با نام، سمت یا دپارتمان پیدا کنید','و اطلاعات تماسشان را از روی کارتشان ببینید.']},
 {id:'process',path:'/architecture',name:'فرآیندها',art:processArt,detail:['در نقشه ببینید فرآیندها چگونه به هم وصل‌اند','و هرکدام چه نقشی در جریان کار سازمان دارند.'],hint:['مالک، مراحل اجرا و مستندات هر فرآیند را','کنار ورودی‌ها، خروجی‌ها و شاخص‌هایش ببینید.']},
 {id:'kpi',path:'/kpis',name:'شاخص‌ها',art:kpiArt,detail:['تعریف، تناوب سنجش و منبع دادهٔ هر شاخص را','در شناسنامه ببینید و مقادیر ثبت‌شده را مرور کنید.'],hint:['بازهٔ زمانی را انتخاب کنید و روند شاخص را','با هدف تعریف‌شده برای دورهٔ فعال مقایسه کنید.']},
 {id:'okr',path:'/okr',name:'OKR',art:okrArt,detail:['در نقشهٔ استراتژی ببینید اهداف دپارتمان‌ها','چطور به اهداف سازمان و نتایج کلیدی وصل‌اند.'],hint:['پیشرفت نتایج کلیدی را در طول دوره دنبال کنید','و ببینید کدام هدف‌ها به پیگیری نیاز دارند.']},
] as const;
const visibleModules = (data: Data) => modules.filter(module=>module.path!=='/okr'||mayViewOkr(data));
const mainPaths=new Set<string>(modules.map(module=>module.path));
const todayFormat=new Intl.DateTimeFormat('fa-IR-u-ca-persian',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Tehran'});

const timeFormat=new Intl.DateTimeFormat('fa-IR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Tehran'});

export function DashboardDate(){
 const [date,setDate]=useState(()=>new Date());
 useEffect(()=>{let timer:number;
  function tick(){const now=new Date();setDate(now);timer=window.setTimeout(tick,60000-now.getTime()%60000);}
  tick();return()=>clearTimeout(timer);},[]);
 const parts=new Map(todayFormat.formatToParts(date).map(part=>[part.type,part.value]));
 return <div className="dashboard-date" dir="rtl"><CalendarDays size={19}/><time dir="rtl" dateTime={date.toISOString()}>
  {parts.get('weekday')}، {parts.get('day')} {parts.get('month')} {parts.get('year')}
 </time><span className="dashboard-clock"><Clock3 size={15} aria-hidden="true"/><time dir="ltr" dateTime={date.toISOString()}>{timeFormat.format(date)}</time></span></div>;
}

const searchIcons = {بخش:BookOpen, فرآیند:ProcessIcon, شاخص:ChartNoAxesCombined, هدف:Target, 'Power BI':PowerBiIcon,
  شخص:UserRound, سمت:BriefcaseBusiness, دپارتمان:Building2, سند:Files};
function chartPath(kind:string,id:string) {
 return '/organization/chart?'+new URLSearchParams({kind,node:id});
}
function destinations(data:Data, availability?:Availability) {
 const goals=!availability||availability.canView('okr')?loadPortfolio(data).objectives:[];
 return [
  ...visibleModules(data).map(({path,name})=>({path,name,type:'بخش'})),
  {path:'/process-map',name:'نقشه فرآیندها',type:'بخش'},
  {path:'/process-governance/apqc',name:'طبقه‌بندی APQC',type:'بخش'},
  {path:'/kpis?tab=profiles',name:'شناسنامهٔ شاخص‌ها',type:'بخش'},
  {path:'/kpis?tab=power-bi',name:'داشبوردهای Power BI',type:'بخش'},
  {path:'/okr?tab=goals',name:'اهداف و نتایج کلیدی',type:'بخش'},
  {path:'/okr?tab=monitor',name:'پایش و عملکرد',type:'بخش'},
  {path:'/processes',name:'شناسنامه فرآیندها',type:'بخش'},
  {path:'/documents',name:'مستندات',type:'بخش'},
  ...data.persons.map(person=>({path:chartPath('person',person.id),name:person.display_name,type:'شخص'})),
  ...groupPositions(data.positions).map(role=>({path:chartPath('position',role.id), name:role.title,type:'سمت',code:data.units.find(unit=>unit.id===role.org_unit_id)?.name})),
  ...data.units.map(unit=>({path:chartPath('unit',unit.id),name:unit.name,type:'دپارتمان',code:unit.code})),
  ...data.nodes.filter(node=>node.kind==='PROCESS').map(node=>({path:'/processes/'+node.id,name:node.name,type:'فرآیند',code:node.code})),
  ...data.kpis.map(kpi=>({path:'/kpis/'+kpi.id,name:kpi.name,type:'شاخص',code:kpi.code})),
  ...goals.map(goal=>({path:'/okr/'+goal.id,name:goal.title,type:'هدف',code:goal.code})),
  ...availablePowerBiReports(data).map(report=>({path:'/kpis/power-bi/'+report.id,name:report.name,type:'Power BI'})),
 ].filter(item=>!availability||decideRoute(item.path,availability,data)==='allowed');
}
const historyKey=(data:Data)=>(data.policyGeneration!==undefined?'nama-commercial-recent:':'nama-recent-v1:')+JSON.stringify([data.organization.id,data.user.email.toLowerCase()]);
function recent(data:Data):string[]{
 try {
  const saved:unknown=JSON.parse(localStorage.getItem(historyKey(data))??'[]');
  return Array.isArray(saved)?saved.filter((path):path is string=>typeof path==='string'&&!mainPaths.has(path)).slice(0,10):[];
 }catch{return [];}
}
export function rememberVisit(data:Data,path:string,availability?:Availability){
 if(mainPaths.has(path)||!destinations(data,availability).some(item=>item.path===path))return;
 try{localStorage.setItem(historyKey(data),JSON.stringify([path,...recent(data).filter(item=>item!==path)].slice(0,10)));}catch{}
}

export function DashboardSearch({data}:{data:Data}){
 const availability=useAvailability();
 const [query,setQuery]=useState('');
 const [open,setOpen]=useState(false);
 const term=normalizeSearch(query.trim());
 const terms=term.split(/\s+/);
 const matches=term?destinations(data,availability).filter(item=>{
  const searchable=normalizeSearch([item.name,item.type,'code' in item?item.code:''].join(' '));
  return terms.every(word=>searchable.includes(word));
 })
  .sort((a,b)=>Number(normalizeSearch(b.name)===term)-Number(normalizeSearch(a.name)===term)).slice(0,12):[];
 return <div className="dashboard-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>
  <label><Search size={21}/><input type="search" aria-label="جست‌وجو در نما" placeholder="جست‌وجو در نما" value={query} onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);}}/></label>
  {open&&term&&<div className="panel dashboard-search-results" aria-label="نتایج جست‌وجو">
   {matches.map(item=>{const Icon=searchIcons[item.type as keyof typeof searchIcons];return <Link key={item.path} to={item.path}><span><Icon size={17} aria-hidden="true"/>{item.name}</span><small>{item.type}</small></Link>;})}
   {!matches.length&&<p className="empty-inline">نتیجه‌ای پیدا نشد.</p>}
  </div>}
 </div>;
}

export function DashboardSlideshow({data, linkToModules = true, publicModules}:{
 data?:Data; linkToModules?:boolean; publicModules?:readonly string[];
}){
 const slides=publicModules?modules.filter(module=>publicModules.includes(module.id)):linkToModules&&data?visibleModules(data):modules;
 const [index,setIndex]=useState(0);
 const [playing,setPlaying]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
 useEffect(()=>{
  if(!playing||slides.length<2)return;
  const timer=window.setInterval(()=>setIndex(value=>(value+1)%slides.length),8000);
  return ()=>window.clearInterval(timer);
 },[playing,index,slides.length]);
 if(!slides.length)return null;
 const selectedIndex=index%slides.length;
 const active=slides[selectedIndex];
 return (
  <section className="panel dashboard-tour" aria-label="آشنایی با بخش‌های نما">
   <div className="dashboard-slide" data-slide={selectedIndex} key={active.path}>
    <div className="dashboard-slide-copy"><h2>{active.name}</h2>{[active.detail,active.hint].map(lines=><p key={lines[0]}>{lines.map(line=><span key={line}>{line}{' '}</span>)}</p>)}</div>
    <img className="dashboard-slide-art" src={active.art} width={560} height={560} alt=""/>
   </div>
   {(slides.length>1||linkToModules)&&<footer className="dashboard-slide-footer">
   {slides.length>1&&<div className="dashboard-slide-controls">{slides.map((item,i)=><button type="button" key={item.path} aria-label={item.name} aria-pressed={i===selectedIndex} onClick={()=>setIndex(i)}/>)}
    <button type="button" className="icon-button" aria-label={playing?'توقف اسلایدر':'پخش اسلایدر'} onClick={()=>setPlaying(!playing)}>{playing?<Pause size={15}/>:<Play size={15}/>}</button></div>}{linkToModules&&<Link className="dashboard-view-link" to={active.path} ariaLabel={'مشاهده '+active.name}>مشاهده<ArrowLeft size={15}/></Link>}</footer>}
  </section>
 );
}

export function DashboardWidgets({data}:{data:Data}){
 const availability=useAvailability(),commercial=availability.mode==='commercial';
 const byPath=new Map(destinations(data,availability).map(item=>[item.path,item]));
 const visits=recent(data).flatMap(path=>{const item=byPath.get(path);return item?[item]:[];});
 const hasGoals = Boolean(data.myGoals || data.user.personId || data.user.role==='ADMIN') &&
  (!commercial || availability.canView('okr.my_goals'));
 if(commercial&&!hasGoals&&!visits.length)return null;
 return <div className={'dashboard-widgets'+(commercial?'':' layout-grow')+(hasGoals?' layout-split':' dashboard-widgets-single')}>
  {hasGoals && <MyGoals data={data}/>}
  <section className="panel dashboard-recent layout-column"><h2><History size={18}/>آخرین بازدیدها</h2>
   {visits.length?<ol>{visits.map(item=><li key={item.path}><Link to={item.path}><span>{item.name}</span><small>{item.type}</small></Link></li>)}</ol>:<p className="empty-inline">هنوز بازدیدی ثبت نشده است.</p>}
  </section>
 </div>;
}

export function DashboardKpiSummary({data}:{data:Data}){
 const availability=useAvailability();
 const monitoring=data.kpiMonitoring;
 if(availability.mode!=='commercial'||!availability.canView('kpi')||!monitoring)return null;
 const active=data.kpis.filter(kpi=>!kpi.archived_at);
 const byId=new Set(active.map(kpi=>kpi.id));
 const links=(data.kpiOrgLinks??[]).filter(link=>byId.has(link.kpi_id));
 const positions=new Set(links.filter(link=>link.position_id).map(link=>link.kpi_id));
 const departments=new Set(links.filter(link=>link.org_unit_id).map(link=>link.kpi_id));
 const outcomes=active.flatMap(kpi=>{
  const actual=latestKpiMeasurement(data,kpi.id);
  const outcome=actual&&evaluateKpiAchievement(actual.value,resolveKpiTarget(kpi,monitoring.targets,actual.date));
  return outcome?[outcome]:[];
 });
 if(!positions.size&&!departments.size&&!outcomes.length)return null;
 return <section className="panel dashboard-kpi-summary" aria-labelledby="dashboard-kpi-summary">
  <h2 id="dashboard-kpi-summary">خلاصهٔ عملکرد</h2>
  <dl>
   {departments.size>0&&<div><dt>شاخص‌های دپارتمان</dt><dd>{number.format(departments.size)}</dd></div>}
   {positions.size>0&&<div><dt>شاخص‌های سمت</dt><dd>{number.format(positions.size)}</dd></div>}
   {outcomes.length>0&&<div><dt>هدف‌های محقق‌شده در آخرین سنجش</dt><dd>{number.format(outcomes.filter(result=>result.achieved).length)} از {number.format(outcomes.length)}</dd></div>}
  </dl>
 </section>;
}

export function DashboardModules({data}:{data:Data}){
 const availability=useAvailability();
 if(availability.mode!=='commercial')return null;
 const cards=modules.filter(module=>availability.canView(module.id));
 if(!cards.length)return null;
 return <section className="dashboard-modules dashboard-modules-adaptive" aria-label="فضاهای کاری">
  {cards.map(module=>{
   const Icon=primaryNavigation.find(item=>item.path===module.path)!.Icon;
   return <Link key={module.path} to={module.path} className="panel dashboard-module">
    <Icon size={28}/><div><h2>{module.name}</h2><p>{module.id==='process'?'معماری، نقشه و شناسنامهٔ فرآیندهای سازمان را مرور کنید.':module.detail.join(' ')}</p>
     {module.id==='org_chart'&&<small>{new Intl.NumberFormat('fa-IR').format(data.units.length)} دپارتمان · {new Intl.NumberFormat('fa-IR').format(data.positions.length)} سمت</small>}
     {module.id==='kpi'&&<small>{new Intl.NumberFormat('fa-IR').format(data.kpis.length)} شاخص</small>}
    </div><ArrowLeft size={18}/>
   </Link>;
  })}
 </section>;
}
