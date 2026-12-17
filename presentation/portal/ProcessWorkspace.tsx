import {createPortal} from 'react-dom';
import {EditAction} from './EditAction';
import {Modal} from './Modal';
import{lazy,Suspense,useState}from'react';
import{Layers3,GitBranch,ClipboardList,Tags}from'lucide-react';
import {config} from './api';
import type {GovernanceSection} from './process-governance';
import type{Data}from'./types';
import{Link}from'./ui';
const Architecture=lazy(()=>import('./Architecture').then(module=>({default:module.Architecture})));
const ProcessCatalog=lazy(()=>import('./ProcessCatalog').then(module=>({default:module.ProcessCatalog})));
const ProcessMap=lazy(()=>import('./ProcessMap').then(module=>({default:module.ProcessMap})));
const ProcessProfile=lazy(()=>import('./ProcessDetail').then(module=>({default:module.ProcessProfile})));
const ProcessGovernance = lazy(() => import('./ProcessGovernance').then(module => ({default: module.ProcessGovernance})));
const GovernanceOverview = lazy(() => import('./ProcessGovernance').then(module => ({default: module.GovernanceOverview})));
import'./process-workspace.css';
export type ProcessWorkspaceSection='architecture'|'map'|'catalog'|Extract<GovernanceSection,'apqc'>;
const tabs:[ProcessWorkspaceSection,string,string,typeof Layers3][]=[
 ['architecture','معماری فرآیندها','/architecture',Layers3],
 ...(config.demoManagement ? [['apqc','APQC','/process-governance/apqc',Tags] satisfies [ProcessWorkspaceSection,string,string,typeof Layers3]] : []),
 ['map','نقشه فرآیندها','/process-map',GitBranch],
 ['catalog','شناسنامه فرآیندها','/processes',ClipboardList],
];
const mobileTabLabels: Record<ProcessWorkspaceSection,string> = {architecture:'معماری', apqc:'APQC', map:'نقشه', catalog:'شناسنامه'};
export function ProcessWorkspace({data,section,refresh,detailId}:{data:Data;section:ProcessWorkspaceSection;refresh:()=>Promise<void>;detailId?:string}){
 const [apqcOpen,setApqcOpen]=useState(false),[processId,setProcessId]=useState('');
 const [controls,setControls]=useState<HTMLDivElement|null>(null);
 return <div className={'process-workspace layout-page' + (section === 'map' ? ' layout-fill' : section === 'catalog' && !detailId ? ' layout-fill layout-list' : '')}>
  <div className="process-toolbar-row layout-toolbar">
  <nav data-tour="process-tabs" className="process-workspace-tabs" aria-label="بخش‌های مدیریت فرآیندها">
   {tabs.map(([id,label,to,Icon])=><Link key={id} to={to} className={section===id?'active':''} ariaLabel={label}><Icon size={17}/><span className="workspace-tab-label">{label}</span><span className="workspace-tab-label-short" aria-hidden="true">{mobileTabLabels[id]}</span></Link>)}
  </nav><div className="process-toolbar-controls" ref={setControls}/>
  </div>
  {section==='apqc'&&data.user.role==='ADMIN'&&controls&&createPortal(<EditAction label="ویرایش APQC" onClick={()=>setApqcOpen(true)}/>, controls)}
  {section==='apqc'&&data.user.role==='ADMIN'&&apqcOpen&&<Modal className="panel record-editor" label="ویرایش APQC" onClose={()=>setApqcOpen(false)}>
    <div className="layout-toolbar management-dialog-header"><h2>ویرایش APQC</h2><button className="secondary" onClick={()=>setApqcOpen(false)}>بستن</button></div>
    <label>فرآیند<select value={processId} onChange={event=>setProcessId(event.target.value)}><option value="">انتخاب فرآیند</option>
      {data.nodes.filter(node=>node.kind==='PROCESS').map(node=><option key={node.id} value={node.id}>{node.name}</option>)}
    </select></label>
    {processId&&<Suspense fallback={null}><ProcessGovernance key={processId} data={data} id={processId} section="apqc" refresh={refresh}/></Suspense>}
  </Modal>}
  <section data-tour="process-body" className="process-workspace-body layout-grow layout-column" aria-label={section==='catalog'?'شناسنامه فرآیندها':tabs.find(x=>x[0]===section)?.[1]}>
   <Suspense fallback={<p className="loading" role="status">در حال دریافت بخش فرآیندها…</p>}>{section==='architecture'?<Architecture data={data} controls={controls} refresh={refresh} embedded/>:section==='map'?<ProcessMap data={data} refresh={refresh} controls={controls}/>:section==='apqc'?<GovernanceOverview key={section} data={data} section={section} controls={controls}/>:detailId?<ProcessProfile key={detailId} data={data} id={detailId} refresh={refresh}/>:<ProcessCatalog data={data} embedded/>}</Suspense>
  </section>
 </div>;
}
