import {KpiDrag,reorder} from './KpiDrag';
import {createPortal} from 'react-dom';
import {kpiProvider} from './kpi-workspace-provider';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Eraser, Maximize2, Minimize2, MoreHorizontal, Pencil, Plus, Sparkles} from 'lucide-react';
import {JalaliDatePicker} from './JalaliDatePicker';
import {measurementPeriodBounds} from './kpi-periods';
import type {KpiTarget} from './kpi-targets';
import {errorMessage, go} from './ui';
import type {Data} from './types';
import type {CommercialKpiWidgetV4} from './demo-kpi-contract';
import {widgetSize,pixels} from './commercial-kpi-dashboard/widget-size';
import {chartPalettes,normalizedChartPalette} from './commercial-kpi-dashboard/palettes';
import {Configure} from './commercial-kpi-dashboard/Configure';
import {Chart} from './commercial-kpi-dashboard/Chart';
import {ChartOverflow} from './commercial-kpi-dashboard/ChartOverflow';
import {ResizeHandle, ResizeOptions} from './commercial-kpi-dashboard/ResizeWidget';
import {PeriodTargets} from './commercial-kpi-dashboard/targets';
import {recommend, series, today, type Assignment, type Definition, type Measure, type Widget} from './commercial-kpi-dashboard/model';
import './commercial-kpi-dashboard/dashboard.css';

type Snapshot = Awaited<ReturnType<ReturnType<typeof kpiProvider>["dashboard"]>>;
function scopeOf(data:Data, snapshot:Snapshot|null) {
  const availableKpis=data.kpis.filter(k=>!k.archived_at);
  const defs:Definition[] = availableKpis.map(k=>({id:k.id,name:k.name,unit:k.unit??'',frequency:k.frequency??'',
    direction:k.preferred_direction==='LOWER'?'lower':k.preferred_direction==='HIGHER'?'higher':'unknown'}));
  const kpis=new Set(defs.map(k=>k.id));
  const allowed:Assignment[] = (snapshot?.subjects??[]).filter(s=>s.active && kpis.has(s.kpi_id)).map(s=>{
    const scope = s.level==='POSITION'
      ? data.positions.find(x=>x.id===s.subject_org_id)?.title
      : data.units.find(x=>x.id===s.subject_org_id)?.name;
    const person=s.person_id ? data.persons.find(x=>x.id===s.person_id)?.display_name ?? 'شخص مجاز' : '';
    return {key:s.kpi_id+'/'+s.subject_id,kpi:s.kpi_id,subjectId:s.subject_id,label:[person, scope ?? 'تخصیص مجاز'].filter(Boolean).join(' · ')};
  });
  const bySubject = new Map(allowed.map(a=>[a.subjectId,a]));
  const rows:Measure[]=[], targets:KpiTarget[]=[];
  for(const period of snapshot?.periods??[]) {
    const assignment=bySubject.get(period.subject_id);
    if(!assignment || assignment.kpi!==period.kpi_id) continue;
    const current=period.revisions.find(r=>r.revision===period.revision);
    if(!current || !Number.isFinite(current.value)) continue;
    if(period.kind==='ACTUAL') rows.push({key:assignment.key,period:period.start,value:current.value});
    else if(period.kind==='TARGET' && (current.direction==='HIGHER'||current.direction==='LOWER')) {
      targets.push({kpiId:assignment.key,start:period.start,end:period.end,
        revisions:[{value:current.value,direction:current.direction,savedAt:current.saved_at,actor:''}]});
    }
  }
  const widgets=(snapshot?.widgets??[]).flatMap(w=>{
    const a=bySubject.get(w.a), b=w.b ? bySubject.get(w.b) : undefined;
    if(!a || (w.family==='combo'&&!b)) return [];
    return [{...w,a:a.key,b:b?.key ?? '',kr:w.kr ?? '',manual:w.manual ?? NaN}];
  });
  return {defs,allowed,rows,targets,widgets};
}
function stored(w:Widget):CommercialKpiWidgetV4 {
  const {id,family,target,theme,labels,width,height}=w;
  return {id,family,a:w.a.split('/')[1],target:family==='combo'?'none':target,theme,labels,width,height,
    ...(family==='combo'?{b:w.b.split('/')[1]}:target==='kr'?{kr:w.kr}:target==='manual'?{manual:w.manual}:{})};
}
function createWidget(assignment:Assignment,defs:Definition[],rows:Measure[]):Widget {
  return {id:crypto.randomUUID(),family:recommend(defs.find(d=>d.id===assignment.kpi)!,series(assignment.key,rows).length),a:assignment.key,b:'',target:'none',kr:'',manual:NaN};
}
function useDashboard(data:Data) {
  const [snapshot,S]=useState<Snapshot|null>(null), [readError,E]=useState(''), [writeError,W]=useState('');
  const [busy,B]=useState(false), [reload,R]=useState(0);
  const writing=useRef(false);
  const requestId=useRef(0);
  const identity=data.organization.id+'|'+(data.user.personId??data.user.email);
  const snapshotIdentity=useRef('');
  useEffect(()=>{
    const request=++requestId.current;
    S(null); E(''); W('');
    void kpiProvider(data).dashboard().then(value=>{
      if(requestId.current!==request) return;
      snapshotIdentity.current=identity; S(value);
    },error=>{if(requestId.current===request) E(errorMessage(error));});
    return ()=>{++requestId.current;};
  },[identity,reload,data]);
  const active=snapshotIdentity.current===identity?snapshot:null;
  const scoped=useMemo(()=>scopeOf(data,active),[data,active]);
  async function save(next:CommercialKpiWidgetV4[]) {
    if(!active || writing.current) return false;
    writing.current=true; B(true); W('');
    const request=requestId.current;
    try {
      const layout_revision=await kpiProvider(data).layout(next,active.layout_revision);
      if(requestId.current!==request) return false;
      S({...active,widgets:next,layout_revision}); return true;
    } catch(e) {
      if(requestId.current===request) W(errorMessage(e));
      return false;
    } finally { writing.current=false; B(false); }
  }
  return {...scoped,snapshot:active,readError,writeError,busy,retry:()=>R(n=>n+1),save};
}
export function CommercialSuggestedChart({data,kpiId,subjectId}:{data:Data;kpiId:string;subjectId?:string}) {
  const state=useDashboard(data);
  const [draft,D]=useState<Widget|null>(null);
  const assignment=state.allowed.find(a=>a.kpi===kpiId && a.subjectId===subjectId) ?? (!subjectId ? state.allowed.find(a=>a.kpi===kpiId) : undefined);
  const okr=data.okr?.portfolio;
  return <div className="commercial-kpi-suggestion">
    <button className="primary" type="button" disabled={!assignment || state.busy}
      onClick={()=>{if(assignment) D(createWidget(assignment,state.defs,state.rows));}}><Sparkles size={16}/>نمودار پیشنهادی</button>
    {state.readError&&<span role="alert">{state.readError} <button type="button" className="secondary" onClick={state.retry}>تلاش دوباره</button></span>}
    {draft && state.snapshot && state.allowed.some(a=>a.key===draft.a) && <PeriodTargets.Provider value={state.targets}>
      <Configure key={draft.id} initial={draft} editing={false} suggested defs={state.defs} allowed={state.allowed} rows={state.rows}
        okr={okr} close={()=>{if(!state.busy) D(null);}} notice={state.writeError} saving={state.busy} save={async w=>{
          if(await state.save([...state.snapshot!.widgets,stored(w)])) {D(null);go('/kpis');}
        }}/>
    </PeriodTargets.Provider>}
  </div>;
}
const ranges:Record<string,string> = {'بازه دلخواه':'','همین هفته':'هفتگی','همین ماه':'ماهانه','همین فصل':'فصلی','همین سال':'سالانه'};
export function CommercialKpiDashboardV4({data,dateToolbar}:{data:Data;dateToolbar?:HTMLElement|null}) {
  const state=useDashboard(data);
  const [draft,D]=useState<Widget|null>(null), [max,M]=useState(''), [menu,U]=useState('');
  const [from,F]=useState(''),[to,T]=useState(''),[range,R]=useState('بازه دلخواه');
  const grid=useRef<HTMLDivElement>(null);
  const scroll=useRef<{el:Element;y:number}[]>([]);
  function maximize(id:string) {
    if(id) scroll.current=[document.getElementById('main'),grid.current].flatMap(el=>el?[{el,y:el.scrollTop}]:[]);
    M(id); U('');
    requestAnimationFrame(()=>scroll.current.forEach(({el,y})=>{el.scrollTop=id ? 0 : y;}));
  }
  useEffect(()=>{
    if(!max || draft) return;
    const esc=(event:KeyboardEvent)=>{if(event.key==='Escape')maximize('');};
    window.addEventListener('keydown',esc);
    return ()=>window.removeEventListener('keydown',esc);
  },[max,draft]);
  const widgets=state.widgets;
  const activeMax=widgets.some(w=>w.id===max)?max:'';
  const okr=data.okr?.portfolio;
  const errorDates=Boolean(from&&to&&to<from);
  async function update(w:Widget){
    if(!state.snapshot) return false;
    const value=stored(w);
    const list=state.snapshot.widgets;
    return state.save(list.some(x=>x.id===value.id)?list.map(x=>x.id===value.id?value:x):[...list,value]);
  }
  function resize(w:Widget,patch:Pick<Widget,'width'|'height'>){
    if(!state.busy) void update({...w,...patch});
  }
  async function move(id:string,delta:number) {
    if(!state.snapshot) return;
    const next=widgets[widgets.findIndex(w=>w.id===id)+delta];
    if(!next) return;
    const list=[...state.snapshot.widgets], a=list.findIndex(w=>w.id===id), b=list.findIndex(w=>w.id===next.id);
    if(a>=0&&b>=0){[list[a],list[b]]=[list[b],list[a]];if(await state.save(list)) U('');}
  }
  if(!state.snapshot) return state.readError ? <p role="alert" className="alert error">{state.readError} <button type="button" className="secondary" onClick={state.retry}>تلاش دوباره</button></p>:<p role="status">در حال دریافت داشبورد شاخص‌ها…</p>;
  const dateFilters = (
    <div className="kpi-date-filters review-dates">
      <select aria-label="بازه زمانی" value={range} onChange={event=>{
        const choice=event.target.value;R(choice);
        if(ranges[choice]){const now=today();F(measurementPeriodBounds(now,ranges[choice]).start);T(now);}
      }}>{Object.keys(ranges).map(r=><option key={r}>{r}</option>)}</select>
      <JalaliDatePicker label="از تاریخ" shortLabel="از" value={from} onChange={value=>{F(value);R('بازه دلخواه');}}/>
      <JalaliDatePicker label="تا تاریخ" shortLabel="تا" value={to} onChange={value=>{T(value);R('بازه دلخواه');}}/>
      <button type="button" className="secondary kpi-clear-dates" aria-label="پاک کردن تاریخ" disabled={!from&&!to} onClick={()=>{F('');T('');R('بازه دلخواه');}}><Eraser size={18}/></button>
    </div>
  );
  return <div data-tour="kpi-charts" className="commercial-kpi-dashboard kpi-review">
    {dateToolbar === undefined ? dateFilters : dateToolbar ? createPortal(dateFilters, dateToolbar) : null}
    {errorDates&&<p role="alert" className="alert error">تاریخ پایان باید برابر یا بعد از تاریخ شروع باشد.</p>}
    {state.writeError&&!draft&&<p role="alert" className="alert error">{state.writeError} <button type="button" className="secondary" onClick={state.retry}>بازخوانی داشبورد</button></p>}
    {!widgets.length&&<p className="panel empty-inline">{state.allowed.length?'برای ساخت داشبورد، اولین نمودار را اضافه کنید.':'شاخص و تخصیص قابل مشاهده‌ای وجود ندارد.'}</p>}
    <PeriodTargets.Provider value={state.targets}>
      <div ref={grid} className={'kpi-card-grid layout-card-grid review-grid'+(activeMax?' review-max':' review-grid-resized')}>
        {widgets.map((w,index)=>{
          if(activeMax&&w.id!==activeMax)return null;
          const a=state.allowed.find(x=>x.key===w.a), definition=state.defs.find(x=>x.id===a?.kpi);
          if(!a||!definition)return null;
          const second=w.family==='combo'?state.defs.find(item=>item.id===w.b.split('/')[0]):undefined;
          const palette=chartPalettes[normalizedChartPalette(w.theme)];
          return <section key={w.id} className={'panel kpi-monitor-card'+(w.family==='card'?' review-metric-card':'')+(!activeMax?' review-resizable-card':'')}
            data-family={w.family} data-width={!activeMax?widgetSize(w).width:undefined} data-height={!activeMax?widgetSize(w).height:undefined}
            style={activeMax?undefined:{height:pixels[widgetSize(w).height]}}>
            <header><KpiDrag id={w.id} disabled={!!activeMax||state.busy||widgets.length<2}
              order={widgets.map(item=>item.id).join('|')}
              drop={target=>{
                if(!state.snapshot)return;
                const list=reorder(state.snapshot.widgets,widgets.map(item=>item.id),w.id,target);
                if(list!==state.snapshot.widgets){U('');void state.save(list);}
              }}><h2 title={second?[definition,second].map(k=>k.name+' '+k.unit).join(' · '):definition.name}>{second?<span className="kp-series-title">{[definition,second].map((k,i)=><span key={k.id}><i aria-hidden="true" style={{background:i?palette.line:palette.bar}}/>{k.name}{k.unit&&' ('+k.unit+')'}</span>)}</span>:definition.name}</h2><small>{a.label}{!second&&definition.unit&&' · '+definition.unit}</small></KpiDrag>
              <div className="kpi-actions">
                <button type="button" className="icon-button" aria-label={activeMax?'بازگرداندن نمودار':'بزرگ‌نمایی نمودار'} onClick={()=>maximize(activeMax?'':w.id)}>{activeMax?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
                <button type="button" className="icon-button" aria-label="ویرایش نمودار" disabled={state.busy} onClick={()=>D(w)}><Pencil size={16}/></button>
                <button type="button" className="icon-button" id={'chart-overflow-'+w.id} aria-label="گزینه‌های نمودار" aria-expanded={menu===w.id} disabled={state.busy} onClick={()=>U(menu===w.id?'':w.id)}><MoreHorizontal size={16}/></button>
                {menu===w.id&&<ChartOverflow anchorId={'chart-overflow-'+w.id} canPrevious={index>0&&!activeMax&&!state.busy} canNext={index<widgets.length-1&&!activeMax&&!state.busy}
                  previous={()=>void move(w.id,-1)} next={()=>void move(w.id,1)}
                  remove={async()=>{if(await state.save(state.snapshot!.widgets.filter(x=>x.id!==w.id))){maximize('');U('');}}}
                  close={()=>U('')}>{!activeMax&&<ResizeOptions widget={w} update={patch=>resize(w,patch)}/>}</ChartOverflow>}
              </div>
            </header>
            {!errorDates&&<Chart w={w} defs={state.defs} rows={state.rows} okr={okr} maximized={!!activeMax} from={from||undefined} to={to||undefined}/>}
            {!activeMax&&!state.busy&&<ResizeHandle widget={w} update={patch=>resize(w,patch)}/>}
          </section>;
        })}
      </div>
      {!activeMax&&<div className="kpi-actions kpi-add-card"><button type="button" className="primary" disabled={!state.allowed.length||state.busy}
        onClick={()=>D(createWidget(state.allowed[0],state.defs,state.rows))}><Plus size={16}/>افزودن نمودار</button></div>}
      {draft&&state.allowed.some(x=>x.key===draft.a)&&<Configure key={draft.id} initial={draft} editing={widgets.some(w=>w.id===draft.id)}
        defs={state.defs} allowed={state.allowed} rows={state.rows} okr={okr} suggested={false} notice={state.writeError} saving={state.busy}
        close={()=>{if(!state.busy)D(null);}} save={async w=>{if(await update(w))D(null);}}/>}
    </PeriodTargets.Provider>
  </div>;
}
