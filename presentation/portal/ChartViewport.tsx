import {useCanvasResize} from './useCanvasResize';
import {DepartmentPositions} from './DepartmentPositions';
import './department-chart.css';
import{PeopleAvatars}from'./PersonContacts';
import{useCallback,useEffect,useMemo,useRef,useState,memo,useId,type ReactNode}from'react';
import{ReactFlow,ReactFlowProvider,Handle,Position,MarkerType,MiniMap,Panel,Background,BackgroundVariant,useReactFlow,useUpdateNodeInternals,useStore,type Node,type NodeProps}from'@xyflow/react';
import{ZoomIn,ZoomOut,Maximize,Minus,Plus,ScanLine,GitFork,BriefcaseBusiness,Building2,ChevronLeft,ChevronDown}from'lucide-react';
import{number}from'./ui';import{layoutChart,chartNodeSize,type ChartItem,type ChartDirection,type DepartmentPosition}from'./chart-layout';import'@xyflow/react/dist/style.css';
type ItemData=Record<string,unknown>&{item:ChartItem;admin:boolean;direction:ChartDirection;select:(id:string)=>void;toggle:(id:string)=>void;onPath:boolean;position:(id:string)=>void;departmentPerson:(department:ChartItem,role:DepartmentPosition,id?:string)=>void;people:(item:ChartItem,personId?:string)=>void};
type ItemNode=Node<ItemData,'organization'>;
const OrganizationNode=memo(function OrganizationNode({data,id}:NodeProps<ItemNode>){const limit=useStore(s=>s.transform[2]<.7?1:s.transform[2]<1.2?3:5);const n=data.item,Icon=n.kind==='position'?BriefcaseBusiness:Building2;const update=useUpdateNodeInternals();
 useEffect(()=>{update(id);},[id,data.direction,data.admin,update]);
 return <div className={'org-node flow-org-node '+(n.kind==='position'?'org-position-node ':'')+(data.onPath?' on-reporting-path':'')+(n.selected?' selected':'')+(n.departmentPositions?' flow-department-node':'')} style={{height:chartNodeSize(n,data.admin).height,backgroundColor:n.tone??undefined}}>
 <Handle type="target" position={data.direction==='vertical'?Position.Top:Position.Right}/><button className="node-select nodrag" aria-label={(n.kind==='position'?'انتخاب سمت ':'انتخاب واحد ')+n.label+(n.kind==='position'?' در '+n.subtitle:'')} onClick={e=>{e.stopPropagation();data.select(n.id);}} title={n.label+(n.subtitle?' — '+n.subtitle:'')}><Icon size={19}/><span className="position-node-text"><strong>{n.label}</strong>{Boolean(n.people?.length)&&<small className="chart-person-names">{n.people!.map(p=>p.display_name).join('، ')}</small>}{n.subtitle&&<small className="position-department">{n.subtitle}</small>}{data.admin&&n.seatCount!==undefined&&<small className="position-seat-count">{number.format(n.seatCount)} جایگاه</small>}{data.admin&&n.mixed&&<small className="position-mixed-reporting">چند مسیر گزارش‌دهی</small>}{!n.departmentPositions&&n.childCount>0&&<small className="node-branch-total">{number.format(n.childCount)} مستقیم · {number.format(n.descendantCount??n.childCount)} کل</small>}{n.analysisLabel&&<small className="node-analysis-count">{number.format(n.analysisValue??0)} {n.analysisLabel}</small>}</span>{n.departmentPositions&&<small className="department-position-count">{number.format(n.departmentPositions.length)} سمت</small>}</button>
 <DepartmentPositions item={n} limit={1} onPosition={data.position} onPeople={(role,id)=>data.departmentPerson(n,role,id)}/>
 <PeopleAvatars people={n.people??[]} limit={limit} onOpen={id=>data.people(n,id)}/>
 {n.childCount>0&&<><button className="node-toggle nodrag" aria-label={(n.closed?'باز کردن':'جمع کردن')+(n.kind==='position'?' زیرمجموعه ':' ')+n.label+'، '+n.childCount+' مستقیم و '+(n.descendantCount??n.childCount)+' کل'} aria-expanded={!n.closed} aria-describedby={'chart-preview-'+n.id} onClick={e=>{e.stopPropagation();data.toggle(n.id);}}>{n.closed?<ChevronLeft size={16}/>:<ChevronDown size={16}/>}<span>{number.format(n.childCount)}</span></button><div className="chart-node-preview" id={'chart-preview-'+n.id} role="tooltip"><strong>زیرمجموعه‌های مستقیم</strong>{n.previewChildren?.map((title,index)=><span key={index}>{title}</span>)}{n.childCount>(n.previewChildren?.length??0)&&<small>و {number.format(n.childCount-(n.previewChildren?.length??0))} مورد دیگر</small>}</div></>}<Handle type="source" position={data.direction==='vertical'?Position.Bottom:Position.Left}/>
 </div>;});
const nodeTypes={organization:OrganizationNode};
const MIN=.01,MAX=2;
const fitOptions={padding:{top:'10px',bottom:'14px',left:'10px',right:'10px'},minZoom:MIN,maxZoom:1.25} as const;
export function ChartViewport(props:{items:ChartItem[];admin:boolean;direction:ChartDirection;focusId:string|null;selectedId:string|null;trailIds:string[];centerRequest:{id:string;nonce:number}|null;onSelect:(id:string)=>void;onToggle:(id:string)=>void;onFocus:(id:string|null)=>void;onPosition:(id:string)=>void;onDepartmentPerson:(department:ChartItem,role:DepartmentPosition,id?:string)=>void;onPeople:(item:ChartItem,personId?:string)=>void}){return <ReactFlowProvider><InteractiveChart {...props}/></ReactFlowProvider>;}
function InteractiveChart({items,admin,direction,focusId,selectedId,trailIds,centerRequest,onSelect,onToggle,onFocus,onPeople,onPosition,onDepartmentPerson}:Parameters<typeof ChartViewport>[0]){
 const flow=useReactFlow<ItemNode>(),container=useRef<HTMLDivElement>(null),[zoom,setZoom]=useState(1),[miniMapOpen,setMiniMapOpen]=useState(true);
 const layout=useMemo(()=>layoutChart(items,admin,direction),[items,admin,direction]);
 const pathKey=trailIds.join('|'),pathIds=new Set(trailIds);
 const nodes=useMemo(()=>layout.map(n=>({id:n.id,className:'organization-flow-node',type:'organization' as const,position:{x:n.x,y:n.y},width:n.width,height:n.height,data:{item:n,admin,direction,select:onSelect,toggle:onToggle,people:onPeople,position:onPosition,departmentPerson:onDepartmentPerson,onPath:pathIds.has(n.id)}})),[layout,admin,direction,onSelect,onToggle,onPeople,onPosition,onDepartmentPerson,pathKey]);
 const edges=useMemo(()=>{const ids=new Set(items.map(n=>n.id));return items.filter(n=>n.id!==focusId&&n.parentId&&ids.has(n.parentId)).map(n=>({id:n.parentId+'->'+n.id,source:n.parentId!,target:n.id,type:'smoothstep',pathOptions:{borderRadius:0,offset:0,stepPosition:.5},markerEnd:n.departmentPositions?{type:MarkerType.ArrowClosed,color:'#507093',width:14,height:14}:undefined,style:{stroke:pathIds.has(n.id)&&pathIds.has(n.parentId!)?'#568cae':n.departmentPositions?'#507093':'#526e62',strokeWidth:pathIds.has(n.id)&&pathIds.has(n.parentId!)?3.8:n.departmentPositions?2:2.5},interactionWidth:16,focusable:false}));},[items,focusId,pathKey]);
 const fit=useCallback(()=>void flow.fitView({...fitOptions,duration:180}),[flow]);
 const structure=JSON.stringify([direction,layout.map(n=>[n.id,n.x,n.y,n.width,n.height])]);
 const center=useCallback((id:string)=>{const n=flow.getNode(id);if(n)void flow.setCenter(n.position.x+(n.width??212)/2,n.position.y+(n.height??104)/2,{zoom:1,duration:200});},[flow]);
 useEffect(()=>{if(!centerRequest)return;const timer=setTimeout(()=>center(centerRequest.id),120);return()=>clearTimeout(timer);},[centerRequest?.nonce,center]);
 useEffect(()=>{const request=(event:Event)=>{const id=(event as CustomEvent<{id:string}>).detail?.id;if(id)center(id);};window.addEventListener('nama:chart-center',request);return()=>window.removeEventListener('nama:chart-center',request);},[center]);
 // Fit after layout, never after ordinary selection, panning or zooming.
 useEffect(()=>{
   const el=container.current;
   if(!el||!flow.viewportInitialized||!items.length)return;
   let frame=0;
   const observer=new ResizeObserver(()=>{
     if(!el.clientWidth||!el.clientHeight)return;
     observer.disconnect();
     frame=requestAnimationFrame(()=>{
       if(!centerRequest)void flow.fitView({...fitOptions,duration:0});
     });
   });
   observer.observe(el);
   return ()=>{observer.disconnect();cancelAnimationFrame(frame);};
 },[structure,flow.viewportInitialized,centerRequest?.nonce]);
 useCanvasResize(container);
 // Selecting a card never recenters or resizes the canvas. Navigation/search may center explicitly.
 return <section className="panel chart-viewport">
 <div ref={container} className={"interactive-chart layout-canvas layout-grow "+(zoom<.48?"chart-zoom-overview":zoom<.7?"chart-zoom-compact":"")} tabIndex={0} data-tour="chart-canvas" aria-label="نمودار تعاملی ساختار سازمانی" onKeyDown={e=>{if(e.target instanceof HTMLInputElement||e.ctrlKey||e.metaKey||e.altKey)return;if(['+','=','-','0'].includes(e.key)){e.preventDefault();void flow.zoomTo(e.key==='0'?1:Math.min(MAX,Math.max(MIN,zoom*(e.key==='-'?.8:1.2))),{duration:100});}else if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const v=flow.getViewport();void flow.setViewport({...v,x:v.x+(e.key==='ArrowLeft'?60:e.key==='ArrowRight'?-60:0),y:v.y+(e.key==='ArrowUp'?60:e.key==='ArrowDown'?-60:0)});}}}>
 <ReactFlow<ItemNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeClick={(_,node)=>onSelect(node.id)} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} zoomOnScroll zoomOnPinch panOnDrag panOnScroll={false} preventScrolling minZoom={MIN} maxZoom={MAX} fitView fitViewOptions={fitOptions} onInit={instance=>setZoom(instance.getZoom())} onMoveEnd={(_,v)=>setZoom(v.zoom)} onMove={(_,v)=>setZoom(v.zoom)} proOptions={{hideAttribution:false}} ariaLabelConfig={{'minimap.ariaLabel':'نقشهٔ کلی چارت؛ برای جابه‌جایی کلیک کنید'}}>
 <Panel position="bottom-left" className="chart-canvas-controls" data-tour="chart-zoom" aria-label="کنترل‌های نقشه چارت" role="group">
 <CanvasTool label="بزرگ‌نمایی چارت" disabled={zoom>=MAX} onClick={()=>void flow.zoomIn({duration:120})}><ZoomIn size={17}/></CanvasTool>
 <CanvasTool label="کوچک‌نمایی چارت" disabled={zoom<=MIN} onClick={()=>void flow.zoomOut({duration:120})}><ZoomOut size={17}/></CanvasTool>
 <CanvasTool label={focusId?'نمایش همهٔ شاخه‌ها':'تمرکز روی شاخهٔ انتخاب‌شده'} disabled={!focusId&&!selectedId} pressed={Boolean(focusId)} onClick={()=>onFocus(focusId?null:selectedId)}>{focusId?<GitFork size={17}/>:<ScanLine size={17}/>}</CanvasTool>
 <CanvasTool label="نمایش کل چارت" onClick={fit}><Maximize size={17}/></CanvasTool>
 </Panel><Background variant={BackgroundVariant.Dots} gap={22} size={1} color="#d3ded7"/><Panel position="bottom-right" className="chart-minimap-panel">
  {miniMapOpen&&<MiniMap<ItemNode> pannable zoomable nodeColor={n=>n.data.item.selected?'#b92737':n.data.item.tone??(n.data.onPath?'#568cae':'#769584')} maskColor="#f5f7f5c9" position="bottom-right"/>}
  <button type="button" className={'icon-button chart-minimap-toggle'+(miniMapOpen?' is-open':'')} aria-expanded={miniMapOpen}
   aria-label={miniMapOpen?'جمع کردن نقشهٔ کلی چارت':'نمایش نقشهٔ کلی چارت'}
   title={miniMapOpen?'جمع کردن نقشهٔ کلی چارت':'نمایش نقشهٔ کلی چارت'} onClick={()=>setMiniMapOpen(open=>!open)}>
   {miniMapOpen?<Minus size={16}/>:<Plus size={16}/>}
  </button>
 </Panel></ReactFlow></div></section>;
}

function CanvasTool({label,children,onClick,disabled,pressed}:{label:string;children:ReactNode;onClick:()=>void;disabled?:boolean;pressed?:boolean}){
 const id=useId();return <div className="chart-canvas-tool"><button type="button" aria-label={label} aria-describedby={id} aria-pressed={pressed} title={label} disabled={disabled} onClick={onClick}>{children}</button><span id={id} role="tooltip" className="chart-control-tooltip">{label}</span></div>;
}
