import {useAvailability} from './AvailabilityContext';
import {EditAction} from './EditAction';
import {Modal} from './Modal';
import{PeopleAvatars,PersonContactDialog}from'./PersonContacts';
import{ChartSearch,type ChartSearchItem}from'./ChartSearch';
import './chart-canvas-controls.css';
import{MobileChart,useMobile}from'./mobile';
import{usePageSelection,useRequestedSelection}from'./namayar/PageContextProvider';
import{SegmentedControl}from'./SegmentedControl';import{ChartViewport}from'./ChartViewport';import{visibleChartItems,type ChartItem,type ChartDirection}from'./chart-layout';import{groupPositions}from'./position-groups';import{enrichChartItems,type ChartAnalysisMode}from'./chart-insights';import{chartLinks}from'./chart-links';
import{useEffect,useRef,useState}from'react';import{ChevronDown,ChevronLeft,Plus,BriefcaseBusiness,Users,Trash2,Pencil,Building2,Network,ArrowRight,ClipboardList,ChartNoAxesCombined,ArrowLeftRight,ArrowDownUp,X}from'lucide-react';import type{Data,Person}from'./types';import{EntityForm,type FormTarget,type Entity}from'./Forms';import{mutate,config}from'./api';import{Link,number,errorMessage,Empty}from'./ui';
import{chartTrail,chartLink,readChartLink,type ChartReference}from'./chart-navigation';
export function Chart({data,refresh}:{data:Data;refresh:()=>Promise<void>}){
 const mobile=useMobile();
 const [contact,setContact]=useState<{people:Person[];title:string;unit:string;personId?:string}|null>(null);
 function showPeople(item:ChartItem,personId?:string){setDetailsOpen(false);setContact({people:item.people??[],title:item.label,unit:item.subtitle??item.label,personId});}
 function peopleFor(positionIds:string[]){const ids=new Set(data.assignments.filter(a=>positionIds.includes(a.position_id)).map(a=>a.person_id));return data.persons.filter(p=>ids.has(p.id));}
 const device=mobile?'mobile':'desktop';
 type ChartView='diagram'|'list';
 const viewKey=(size:string)=>'nama-chart-v4-'+size+'-view:'+data.organization.id+':'+data.user.role;
 function readView(size:string,fallback:ChartView):ChartView {
   try {const view=sessionStorage.getItem(viewKey(size));return view==='diagram'||view==='list'?view:fallback;}
   catch {return fallback;}
 }
 const [views,setViews]=useState(()=>({mobile:readView('mobile','diagram'),desktop:readView('desktop','diagram')}));
 const view=views[device];
 function changeView(next:ChartView){
   setViews(previous=>({...previous,[device]:next}));
   try{sessionStorage.setItem(viewKey(device),next);}catch{}
 }
 const availability=useAvailability(),commercial=availability.mode==='commercial';
 const editable=availability.canEdit();
 const showKpis=availability.canView('kpi'),showProcesses=availability.canView('process');
 const popupRef=useRef<HTMLElement>(null),linkHandled=useRef<string|null>(null),centerCounter=useRef(0);const admin=data.user.role==='ADMIN',cacheKey='nama-chart-view-v4:'+data.organization.id+':'+data.user.role;
 const[saved]=useState(()=>{try{return (JSON.parse(sessionStorage.getItem(cacheKey)??'{}')??{}) as {closed?:string[];mode?:string;direction?:ChartDirection;selection?:{kind:'unit'|'position';id:string};focusId?:string;detailsOpen?:boolean};}catch{return{};}});
 const [relatedTab,setRelatedTab]=useState<'kpis'|'processes'>('kpis');const [closed,setClosed]=useState<Set<string>>(new Set(Array.isArray(saved.closed)?saved.closed.filter(x=>typeof x==='string'):[])),[selection,setSelection]=useState<{kind:'unit'|'position';id:string}|null>(saved.selection&&['unit','position'].includes(saved.selection.kind)&&typeof saved.selection.id==='string'?saved.selection:null),[chartMode,setChartMode]=useState<'positions'|'units'>(saved.mode==='units'?'units':data.positions.length?'positions':'units'),[direction,setDirection]=useState<ChartDirection>(saved.direction==='horizontal'?'horizontal':'vertical'),[focusId,setFocusId]=useState<string|null>(typeof saved.focusId==='string'?saved.focusId:null),[managementOpen,setManagementOpen]=useState(false),[settingsTab,setSettingsTab]=useState('units'),[target,setTarget]=useState<FormTarget|null>(null),[error,setError]=useState(''),[pending,setPending]=useState(false),[search,setSearch]=useState(''),[analysisMode,setAnalysisMode]=useState<ChartAnalysisMode>('normal'),[detailsOpen,setDetailsOpen]=useState(Boolean(saved.detailsOpen&&saved.selection)),[centerRequest,setCenterRequest]=useState<{id:string;nonce:number}|null>(null),[pathVisible,setPathVisible]=useState(false);
 useEffect(()=>{try{sessionStorage.setItem(cacheKey,JSON.stringify({closed:[...closed],mode:chartMode,direction,selection,focusId,detailsOpen}));}catch{}},[cacheKey,closed,chartMode,direction,selection,focusId,detailsOpen]);
 const roles=groupPositions(data.positions),position=selection?.kind==='position'?roles.find(p=>p.id===selection.id):null;const selected=position?.org_unit_id??(selection?.kind==='unit'?selection.id:null),current=data.units.find(u=>u.id===selected);const selectedPositions=data.positions.filter(p=>p.org_unit_id===selected&&(!position||position.members.some(m=>m.id===p.id)));const related=current?chartLinks(data,current.id,position?.id??''):null;
 usePageSelection('/organization/chart',position?{kind:'position',id:position.id}:current?{kind:'unit',id:current.id}:null);
 function activateCard(ref:ChartReference,options:{center?:boolean;diagram?:boolean;updateUrl?:boolean;showPath?:boolean;keepMode?:boolean}={}){
  const valid=ref.kind==='position'?roles.some(role=>role.id===ref.id):data.units.some(unit=>unit.id===ref.id);
  if(!valid)return;
  if(options.diagram){setViews(old=>({...old,[device]:'diagram'}));try{sessionStorage.setItem(viewKey(device),'diagram');}catch{}}
  if(!options.keepMode)setChartMode(ref.kind==='position'?'positions':'units');
  setSelection(ref);setDetailsOpen(true);setRelatedTab('kpis');if(options.showPath!==false)setPathVisible(true);
  if(options.center){
   // Reveal the chosen node and its ancestors without losing the rest of the chart.
   const parents=new Map<string,string|null>(ref.kind==='position'?roles.map(role=>[role.id,role.parent_id]):data.units.map(unit=>[unit.id,unit.parent_id]));
   const ancestry=new Set<string>();let parent:string|null=ref.id;
   while(parent&&!ancestry.has(parent)){ancestry.add(parent);parent=parents.get(parent)??null;}
   setClosed(old=>new Set([...old].filter(id=>!ancestry.has(id))));
   setFocusId(null);
   setCenterRequest({id:ref.id,nonce:++centerCounter.current});
  }
  if(options.updateUrl!==false){
   const href=chartLink(window.location.href,config.mode,ref);
   window.history.replaceState({...window.history.state,namaChartVisited:true},'',href);
   linkHandled.current=ref.kind+':'+ref.id;
  }
 }
 useRequestedSelection('/organization/chart',entity=>{
  if(entity.kind==='position'||entity.kind==='unit')activateCard({kind:entity.kind,id:entity.id},{center:true,diagram:true});
 });
 // Handle direct entry and browser Back/Forward. Invalid or obsolete IDs are ignored.
 useEffect(()=>{
  const restore=()=>{
   const url=new URL(window.location.href);
   const query=new URLSearchParams(config.mode==='public'?url.hash.split('?')[1]:url.search);
   if(query.get('kind')==='person'){
    const person=data.persons.find(item=>item.id===query.get('node'));
    if(person&&linkHandled.current!=='person:'+person.id){
     linkHandled.current='person:'+person.id;
     const assignment=data.assignments.find(item=>item.person_id===person.id);
     const role=roles.find(item=>item.members.some(member=>member.id===assignment?.position_id));
     if(role)activateCard({kind:'position',id:role.id},{center:true,diagram:true,updateUrl:false,showPath:false});
     setDetailsOpen(false);
     setContact({people:[person],personId:person.id,title:role?.title??person.display_name,unit:data.units.find(unit=>unit.id===role?.org_unit_id)?.name??''});
    }
    return;
   }
   const ref=readChartLink(window.location.href,config.mode);
   if(!ref){linkHandled.current=null;setContact(null);return;}
   setContact(null);
   const key=ref.kind+':'+ref.id;
   if(linkHandled.current===key)return;
   if(ref.kind==='position'?!roles.some(p=>p.id===ref.id):!data.units.some(u=>u.id===ref.id))return;
   const returning=Boolean(window.history.state?.namaChartVisited);
   linkHandled.current=key;
   activateCard(ref,{center:!returning,diagram:!returning,updateUrl:false,showPath:false});
   window.history.replaceState({...window.history.state,namaChartVisited:true},'',window.location.href);
  };
  restore();window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);
  return()=>{window.removeEventListener('popstate',restore);window.removeEventListener('hashchange',restore);};
 },[data.positions,data.units]);
 useEffect(()=>{if(!detailsOpen)return;const esc=(event:KeyboardEvent)=>{if(event.key==='Escape')closeDetails();};const outside=(event:PointerEvent)=>{if(event.target instanceof Element&&!event.target.closest('.chart-insight-popover, .flow-org-node .node-select, .mobile-chart-select, [data-department-id] h2 button'))setDetailsOpen(false);};document.addEventListener('keydown',esc);document.addEventListener('pointerdown',outside);return()=>{document.removeEventListener('keydown',esc);document.removeEventListener('pointerdown',outside);};},[detailsOpen]);
 useEffect(()=>{if(detailsOpen)requestAnimationFrame(()=>popupRef.current?.focus({preventScroll:true}));},[detailsOpen]);
 useEffect(()=>{
  if(!detailsOpen)return;
  const header=document.querySelector<HTMLElement>('.chart-header');if(!header)return;
  let frame=0;
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>popupRef.current?.style.setProperty('--chart-popup-top',Math.max(8,header.getBoundingClientRect().bottom+8)+'px'));};
  const observer=new ResizeObserver(update);observer.observe(header);update();
  window.addEventListener('resize',update);window.addEventListener('scroll',update,true);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);};
 },[detailsOpen]);

 function closeDetails(){setDetailsOpen(false);requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.flow-org-node.selected .node-select, .mobile-chart-browser li.selected .mobile-chart-select')?.focus({preventScroll:true}));}
 function choose(id:string){activateCard({kind:chartMode==='positions'?'position':'unit',id});}
 const [departmentReveal,setDepartmentReveal]=useState<{unitId:string;personId:string;nonce:number}|null>(null);
 function chooseSearch(item:ChartSearchItem){
  if(item.kind!=='person'){
   activateCard({kind:item.kind,id:item.id},{center:true});
   return;
  }
  const person=data.persons.find(person=>person.id===item.id);
  const assignment=data.assignments.find(row=>row.person_id===item.id);
  const position=data.positions.find(row=>row.id===assignment?.position_id);
  if(person&&position&&config.demoManagement&&chartMode==='units'){
   activateCard({kind:'unit',id:position.org_unit_id},{center:true,showPath:false});
   setDetailsOpen(false);
   setDepartmentReveal({unitId:position.org_unit_id,personId:person.id,nonce:++centerCounter.current});
   return;
  }
  if(person){setDetailsOpen(false);setContact({people:[person],personId:person.id,title:person.display_name,unit:item.keywords??''});}
 }
 const searchItems:ChartSearchItem[]=[
  ...data.units.map(unit=>({id:unit.id,kind:'unit' as const,label:unit.name,subtitle:'واحد'})),
  ...roles.map(role=>({id:role.id,kind:'position' as const,label:role.title,subtitle:'سمت',keywords:data.units.find(unit=>unit.id===role.org_unit_id)?.name})),
  ...data.persons.map(person=>{
   const positions=data.assignments.filter(a=>a.person_id===person.id).map(a=>data.positions.find(p=>p.id===a.position_id));
   const unit=data.units.find(u=>u.id===positions[0]?.org_unit_id)?.name;
   return {id:person.id,kind:'person' as const,label:person.display_name,subtitle:['شخص',...positions.map(p=>p?.title)].filter(Boolean).join(' · '),keywords:unit};
  }),
 ];

 function toggle(id:string){setDetailsOpen(false);setSelection({kind:chartMode==='positions'?'position':'unit',id});setClosed(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});}
 async function remove(kind:Entity,id:string){if(!confirm('این رکورد حذف شود؟ حذف دادهٔ دارای وابستگی ممکن نیست.'))return;setPending(true);setError('');try{await mutate(kind+'/'+id,'DELETE');await refresh();}catch(e){setError(errorMessage(e));}finally{setPending(false);}}
 function actions(kind:Entity,record:Data['units'][number]|Data['positions'][number]|Data['persons'][number]|Data['assignments'][number]){return <div className="row-actions"><button className="text-button" onClick={()=>setTarget({kind,record})}><Pencil size={13}/>ویرایش</button><button className="text-button danger" disabled={pending} onClick={()=>void remove(kind,record.id)}><Trash2 size={13}/>حذف</button></div>;}
 const departmentBoxes=config.demoManagement&&chartMode==='units';
 const roleBySeat=new Map(roles.flatMap(role=>role.members.map(member=>[member.id,role.id] as const)));
 const allItems:ChartItem[]=enrichChartItems(chartMode==='positions'?roles.map(p=>({id:p.id,parentId:p.parent_id,label:p.title,subtitle:data.units.find(u=>u.id===p.org_unit_id)?.name??'واحد نامشخص',unitId:p.org_unit_id,kind:'position' as const,closed:closed.has(p.id),childCount:roles.filter(c=>c.parent_id===p.id).length,selected:selection?.kind==='position'&&selection.id===p.id,people:peopleFor(p.members.map(m=>m.id)),seatCount:p.members.length,mixed:p.reporting_variants>1})):data.units.map(u=>({id:u.id,parentId:u.parent_id,label:u.name,people:departmentBoxes?[]:peopleFor(data.positions.filter(p=>p.org_unit_id===u.id).map(p=>p.id)),departmentPositions:departmentBoxes?data.positions.filter(seat=>seat.org_unit_id===u.id).map(seat=>({id:seat.id,roleId:roleBySeat.get(seat.id),parentId:seat.reports_to_position_id,title:seat.title,people:peopleFor([seat.id])})):undefined,departmentReveal:departmentReveal?.unitId===u.id?departmentReveal:undefined,unitId:u.id,kind:'unit' as const,closed:closed.has(u.id),childCount:data.units.filter(c=>c.parent_id===u.id).length,selected:selected===u.id})),data,analysisMode);
 const activeFocus=allItems.some(n=>n.id===focusId)?focusId:null,items=visibleChartItems(allItems,closed,activeFocus),selectedId=chartMode==='units'?selected:selection?.kind==='position'?selection.id:null;
 const choosePosition=(id:string)=>activateCard({kind:'position',id},{keepMode:true,updateUrl:false,showPath:false});
 const showDepartmentPerson=(unit:ChartItem,role:NonNullable<ChartItem['departmentPositions']>[number],personId?:string)=>{
  setDetailsOpen(false);
  setContact({people:role.people,title:role.title,unit:unit.label,personId});
 };
 const trail=chartTrail(allItems,selectedId),trailIds=trail.map(node=>node.id),selectedRef=selectedId?{kind:chartMode==='positions'?'position' as const:'unit' as const,id:selectedId}:null;
 function focus(id:string|null){setFocusId(id);if(id)setClosed(old=>{const next=new Set(old);next.delete(id);return next;});}
 const viewSwitch=<SegmentedControl label="محتوای چارت" className="chart-view-switch" value={chartMode} options={[{value:'positions',label:'سمت‌های سازمانی',icon:<BriefcaseBusiness size={16}/>},{value:'units',label:'دپارتمان‌ها',icon:<Building2 size={16}/>}]} onChange={mode=>{if(mode===chartMode)return;setCenterRequest(null);setDepartmentReveal(null);setChartMode(mode);setClosed(new Set());setSelection(null);setPathVisible(false);setDetailsOpen(false);setFocusId(null);linkHandled.current=null;const href=new URL(window.location.href);if(config.mode==='public')href.hash='/organization/chart';else{href.pathname='/organization/chart';href.search='';}window.history.replaceState({...window.history.state},'',href.toString());}}/>;
 const directionSwitch=<SegmentedControl label="جهت نمایش چارت" className="chart-direction-switch" value={direction} options={[{value:'vertical',label:'عمودی',icon:<ArrowDownUp size={16}/>},{value:'horizontal',label:'افقی',icon:<ArrowLeftRight size={16}/>}]} onChange={value=>{setDetailsOpen(false);setDirection(value);}}/>;
 const relatedOptions=[
  ...(showKpis?[{value:'kpis' as const,label:'شاخص‌ها ('+number.format(related?.kpis.length??0)+')',icon:<ChartNoAxesCombined size={16}/>}]:[]),
  ...(showProcesses?[{value:'processes' as const,label:'فرآیندها ('+number.format(related?.processes.length??0)+')',icon:<ClipboardList size={16}/>}]:[]),
 ];
 const displayedRelated=relatedOptions.some(option=>option.value===relatedTab)?relatedTab:relatedOptions[0]?.value;
 const detail=current&&related&&detailsOpen?<aside className="panel unit-detail chart-insight-popover" role="dialog" aria-modal="false" ref={popupRef} tabIndex={-1} aria-label={commercial?"اطلاعات گره انتخاب‌شده":"فرآیندها و شاخص‌های مرتبط با گره انتخاب‌شده"}><div className="panel-title"><h2>{position?.title??current.name}</h2><button className="icon-button" aria-label="بستن اطلاعات مرتبط" onClick={closeDetails}><X size={18}/></button></div>{position?<><button className="text-button" onClick={()=>{setChartMode('units');setSelection({kind:'unit',id:current.id});setRelatedTab('kpis');setDetailsOpen(true);}}><Building2 size={14}/>{current.name}</button>{showKpis&&showProcesses?<p className="chart-link-note">فرآیندها براساس دپارتمان این سمت و شاخص‌ها براساس ارتباط مستقیم با همین سمت نمایش داده می‌شوند.</p>:showKpis&&<p className="chart-link-note">شاخص‌ها براساس ارتباط مستقیم با همین سمت نمایش داده می‌شوند.</p>}</>:<p className="muted">{data.units.find(u=>u.id===current.parent_id)?.name??'بدون واحد بالادستی'}</p>}
 {editable&&!position&&<><div className="detail-actions"><button className="secondary" onClick={()=>setTarget({kind:'positions',unitId:current.id})}><Plus size={14}/>افزودن سمت</button><button className="secondary" onClick={()=>setTarget({kind:'org-units',unitId:current.id})}>افزودن زیرواحد</button></div>{actions('org-units',current)}</>}

 {position&&<PeopleAvatars people={peopleFor(position.members.map(m=>m.id))} limit={3} onOpen={personId=>{setDetailsOpen(false);setContact({people:peopleFor(position.members.map(m=>m.id)),title:position.title,unit:current.name,personId});}}/>}
 {displayedRelated&&relatedOptions.length>1&&<SegmentedControl label="نمایش اطلاعات مرتبط" className="chart-insight-toggle" value={displayedRelated} options={relatedOptions} onChange={setRelatedTab}/>}
 {displayedRelated==='kpis'?
 <section className="chart-related" aria-label="شاخص‌های مرتبط"><h3 className="section-label"><ChartNoAxesCombined size={16}/>شاخص‌های مرتبط <span className="badge neutral">{number.format(related.kpis.length)}</span></h3>{related.kpis.length?related.kpis.map(k=><Link key={k.id} to={'/kpis/'+k.id} className="related-link"><span>{k.name}<small><bdi>{k.code}</bdi></small></span><ChevronLeft size={14}/></Link>):<p className="empty-inline">هنوز شاخصی مستقیماً به این سمت یا دپارتمان مرتبط نشده است.</p>}</section>:
 displayedRelated==='processes'&&<section className="chart-related" aria-label="فرآیندهای مرتبط"><h3 className="section-label"><ClipboardList size={16}/>فرآیندهای مرتبط <span className="badge neutral">{number.format(related.processes.length)}</span></h3>{related.processes.length?related.processes.map(p=><Link key={p.id} to={'/processes/'+p.id} className="related-link"><span>{p.name}<small><bdi>{p.code}</bdi></small></span><ChevronLeft size={14}/></Link>):<p className="empty-inline">هنوز فرآیندی به این دپارتمان مرتبط نشده است.</p>}</section>}
 {admin&&<><h3 className="section-label">{position?'جایگاه‌های این سمت':'سمت‌های واحد'}</h3>{selectedPositions.length?selectedPositions.map(p=><div className="position-item" key={p.id}><BriefcaseBusiness size={16}/><div><strong>{p.title}</strong>{admin&&data.assignments.filter(a=>a.position_id===p.id).map(a=><small key={a.id}>{data.persons.find(person=>person.id===a.person_id)?.display_name??'—'}</small>)}</div></div>):<p className="empty-inline">هنوز سمتی در این واحد ثبت نشده است.</p>}
 </>}</aside>:null;
 return <><header className="chart-focus-controls chart-header" data-tour="chart-focus">{<div className="chart-header-switches">{viewSwitch}{(view==='diagram')&&<><span className="chart-header-divider" aria-hidden="true"/>{directionSwitch}</>}<div className="chart-query-controls"><label className="chart-analysis-select">رنگ چارت<select aria-label="رنگ‌بندی تحلیلی چارت" value={analysisMode} onChange={e=>setAnalysisMode(e.target.value as ChartAnalysisMode)}><option value="normal">عادی</option><option value="department">واحدهای سازمانی</option>{showProcesses&&<option value="processes">تعداد فرآیندها</option>}{showKpis&&<option value="kpis">تعداد شاخص‌ها</option>}</select></label><ChartSearch items={searchItems} onChoose={chooseSearch}/></div><SegmentedControl label="نمای چارت" className="chart-format-switch" value={view} options={[{value:'diagram',label:'نمودار',icon:<Network size={16}/>},{value:'list',label:'فهرست',icon:<ClipboardList size={16}/>}]} onChange={changeView}/>
 {editable&&<EditAction tour="edit-chart" label="ویرایش چارت" onClick={()=>{setDetailsOpen(false);setManagementOpen(true);}}/>}</div>}{view==='diagram'&&pathVisible&&selectedRef&&trail.length>0&&<nav className="chart-navigation-strip" aria-label="مسیر سازمانی"><div className="chart-crumbs" role="group" aria-label="مسیر بالادستی">{trail.map((node,index)=><span className="chart-crumb" key={node.id}>{index>0&&<ChevronLeft size={13} aria-hidden="true"/>}<button className={node.id===selectedId?'current':''} aria-current={node.id===selectedId?'location':undefined} title={node.label+(node.subtitle?' — '+node.subtitle:'')} onClick={()=>activateCard({kind:node.kind,id:node.id},{center:true})}>{node.label}</button></span>)}</div></nav>}</header><div className="chart-content"> {<>{(chartMode==='positions'?!data.positions.length:!data.units.length)?<Empty title={chartMode==='positions'?'هنوز سمتی ثبت نشده است':'هنوز واحدی ثبت نشده است'} text="ساختار سازمانی پس از ثبت اطلاعات نمایش داده می‌شود."/>:<div className="chart-layout chart-layout-full">{view==='list'?<MobileChart onPeople={showPeople} onPosition={choosePosition} onDepartmentPerson={showDepartmentPerson} key={chartMode} cacheKey={cacheKey+':'+chartMode} items={allItems} selectedId={selectedId} revealRequest={centerRequest} onSelect={choose}/>:<ChartViewport onPeople={showPeople} onPosition={choosePosition} onDepartmentPerson={showDepartmentPerson} key={chartMode+':'+direction+':'+activeFocus} items={items} admin={editable} direction={direction} focusId={activeFocus} selectedId={selectedId} trailIds={trailIds} centerRequest={centerRequest} onSelect={choose} onToggle={toggle} onFocus={focus}/>} {analysisMode!=='normal'&&<span className="chart-analysis-legend">{analysisMode==='department'?'رنگ‌ها بر اساس شاخهٔ سازمانی':analysisMode==='processes'?'رنگ‌ها بر اساس تعداد فرآیندهای مالکیت واحد':'رنگ‌ها بر اساس تعداد شاخص‌های مرتبط'} · {analysisMode==='kpis'?(chartMode==='positions'?'شاخص‌های مستقیم سمت':'شاخص‌های مرتبط با دپارتمان'):(chartMode==='positions'?'از طریق واحد مرتبط با سمت':'برای هر واحد')}</span>}{detail}</div>}</>}
</div>{editable&&managementOpen&&<Modal className="panel chart-management" label="ویرایش چارت" onClose={()=>setManagementOpen(false)}><div className="layout-toolbar management-dialog-header"><h2>ویرایش چارت</h2><button className="secondary" onClick={()=>setManagementOpen(false)}>بستن</button></div><nav className="tabs" aria-label="تنظیمات ساختار">{[['units','دپارتمان‌ها'],['positions','سمت‌ها'],['people','افراد و تخصیص‌ها']].map(([id,label])=><button key={id} className={settingsTab===id?'active':''} onClick={()=>setSettingsTab(id)}>{label}</button>)}</nav>{settingsTab==='units'&&<><div className="toolbar"><h2>دپارتمان‌ها</h2><button className="primary" onClick={()=>setTarget({kind:'org-units'})}><Plus size={16}/>افزودن واحد</button></div><section className="panel table-wrap layout-table" tabIndex={0}><table><thead><tr><th>دپارتمان</th><th>واحد بالادستی</th><th>اقدام</th></tr></thead><tbody>{data.units.map(unit=><tr key={unit.id}><td>{unit.name}</td><td>{data.units.find(parent=>parent.id===unit.parent_id)?.name??'—'}</td><td>{actions('org-units',unit)}</td></tr>)}</tbody></table></section></>}{error&&<p className="alert error" role="alert">{error}</p>}
 {settingsTab==='positions'&&<><div className="toolbar"><input className="search" aria-label="جست‌وجوی سمت" placeholder="عنوان سمت" value={search} onChange={e=>setSearch(e.target.value)}/><button className="primary" onClick={()=>setTarget({kind:'positions'})} disabled={!data.units.length}><Plus size={16}/>تعریف سمت</button></div><section className="panel table-wrap layout-table" tabIndex={0}><table><thead><tr><th>عنوان سمت</th><th>واحد سازمانی</th><th>گزارش به</th><th>اقدام</th></tr></thead><tbody>{data.positions.filter(p=>p.title.includes(search)).map(p=><tr key={p.id}><td data-label="عنوان سمت">{p.title}</td><td data-label="واحد سازمانی">{data.units.find(u=>u.id===p.org_unit_id)?.name}</td><td data-label="گزارش به">{data.positions.find(x=>x.id===p.reports_to_position_id)?.title??'—'}</td><td data-label="اقدام">{actions('positions',p)}</td></tr>)}</tbody></table>{!data.positions.length&&<p className="empty-inline">هنوز سمتی ثبت نشده است.</p>}</section></>}
 {settingsTab==='people'&&<><div className="toolbar"><h2>افراد سازمان</h2><button className="primary" onClick={()=>setTarget({kind:'persons'})}><Plus size={16}/>افزودن شخص</button></div><section className="panel table-wrap layout-table" tabIndex={0}><table><thead><tr><th>نام و نام خانوادگی</th><th>ایمیل</th><th>شماره تماس</th><th>اقدام</th></tr></thead><tbody>{data.persons.map(p=><tr key={p.id}><td data-label="نام و نام خانوادگی">{p.display_name}</td><td data-label="ایمیل" dir="ltr">{p.email??'—'}</td><td data-label="شماره تماس" dir="ltr">{p.phone??'—'}</td><td data-label="اقدام">{actions('persons',p)}</td></tr>)}</tbody></table>{!data.persons.length&&<p className="empty-inline">هنوز شخصی ثبت نشده است.</p>}</section><div className="toolbar section-gap"><h2><Users size={18}/>تخصیص سمت به افراد</h2><button className="primary" onClick={()=>setTarget({kind:'assignments'})} disabled={!data.persons.length||!data.positions.length}><Plus size={16}/>تخصیص سمت</button></div><section className="panel table-wrap layout-table" tabIndex={0}><table><thead><tr><th>شخص</th><th>سمت</th><th>واحد</th><th>اقدام</th></tr></thead><tbody>{data.assignments.map(a=>{const position=data.positions.find(p=>p.id===a.position_id);return <tr key={a.id}><td data-label="شخص">{data.persons.find(p=>p.id===a.person_id)?.display_name}</td><td data-label="سمت">{position?.title}</td><td data-label="واحد">{data.units.find(u=>u.id===position?.org_unit_id)?.name}</td><td data-label="اقدام">{actions('assignments',a)}</td></tr>;})}</tbody></table>{!data.assignments.length&&<p className="empty-inline">هنوز تخصیصی ثبت نشده است.</p>}</section></>}
 </Modal>}{contact&&<PersonContactDialog {...contact} data={data} mobile={mobile} onClose={()=>setContact(null)}/>}
 {target&&<EntityForm key={target.kind+(target.record?.id??'new')} target={target} data={data} onClose={()=>setTarget(null)} onSaved={refresh}/>}</>;
}
