import {useState,type FormEvent} from 'react';
import {useAvailability} from './AvailabilityContext';
import {commercialNamasaz,saveCommercialOrganization} from './commercial-api';
import {input,option,select,type Values} from './demo-operation-fields';
import {kpiProfileOperations} from './kpi-profile-operations';
import {Modal} from './Modal';
import {errorMessage,Heading,Link} from './ui';
import type {Data} from './types';

const operations={
  'department-create':'تعریف دپارتمان',
  'position-create':'تعریف سمت',
  'position-edit':'ویرایش سمت و جایگاه آن',
  'kpi-create':'تعریف شاخص',
  'kpi-edit':'ویرایش شاخص',
};
type Action=keyof typeof operations;
type Preview={values:Values;id?:string;expected?:unknown};

export function CommercialNamasaz({data,refresh}:{data:Data;refresh:()=>Promise<void>}) {
  const availability=useAvailability();
  const options=(Object.keys(operations) as Action[])
    .filter(action=>availability.canView(action.startsWith('kpi')?'admin.namasaz.kpi':'admin.namasaz.org_chart'));
  const [picked,setPicked]=useState<Action|undefined>(options[0]);
  const action=picked&&options.includes(picked)?picked:options[0];
  const [record,setRecord]=useState('');
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
  if(!action)return null;
  const kpi=action.startsWith('kpi'),editing=action.endsWith('-edit');
  const units=data.units.map(row=>option(row.id,row.name));
  const positions=data.positions.map(row=>option(row.id,row.title));
  const kpiOperation=kpiProfileOperations(data)[editing?'edit':'create'];
  const department=action==='department-create';
  const fields=kpi?kpiOperation.fields.filter(field=>field.name!=='record'):department?[
    input('name','نام دپارتمان'),input('code','کد دپارتمان',true),select('parent_id','دپارتمان بالادست',units,true),
  ]:[
    input('title','عنوان سمت'),select('org_unit_id','دپارتمان',units),select('reports_to_position_id','سمت بالادست',positions,true),
  ];
  const position=data.positions.find(row=>row.id===record);
  const initial=kpi?kpiOperation.defaults?.(record)??{}:position??{};
  function prepare(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setError('');setSaved('');
    const values=Object.fromEntries(Array.from(new FormData(event.currentTarget),([key,value])=>[key,String(value).trim()]));
    const expected=kpi?data.kpis.find(row=>row.id===record)?.updated_at:position&&{
      title:position.title,org_unit_id:position.org_unit_id,reports_to_position_id:position.reports_to_position_id,
    };
    setPreview({values,id:editing?record:undefined,expected});
  }
  async function commit() {
    if(!preview||busy||!data.policyGeneration)return;
    setBusy(true);setError('');
    try {
      const id=await commercialNamasaz(action,preview.values,data.policyGeneration,preview.id,preview.expected);
      setPreview(null);setSaved(kpi?'/kpis/'+id:'/organization/chart');
      await refresh();
    } catch(issue){setError(errorMessage(issue));}
    finally{setBusy(false);}
  }
  return <section className="layout-page">
    <Heading title="نماساز"/>
    <section className="panel settings-panel">
      <label data-tour="commercial-namasaz-actions">عملیات<select value={action} onChange={event=>{setPicked(event.target.value as Action);setRecord('');setPreview(null);setSaved('');}}>
        {options.map(id=><option key={id} value={id}>{operations[id]}</option>)}</select></label>
      {editing&&<label>رکورد<select value={record} onChange={event=>{setRecord(event.target.value);setPreview(null);}}>
        <option value="">انتخاب کنید</option>{(kpi?data.kpis.filter(row=>!row.archived_at).map(row=>option(row.id,row.name)):positions)
          .map(row=><option key={row.value} value={row.value}>{row.label}</option>)}</select></label>}
      {(!editing||record)&&<form onSubmit={prepare} key={action+record} className="account-form account-form-grid">
        {fields.map(field=><label key={field.name}>{field.label}
          {field.options?<select name={field.name} defaultValue={String((initial as Record<string,unknown>)[field.name]??'')} required={!field.optional}>
            <option value="">انتخاب کنید</option>{field.options.map(row=><option key={row.value} value={row.value}>{row.label}</option>)}</select>:
            field.type==='textarea'?<textarea name={field.name} defaultValue={String((initial as Record<string,unknown>)[field.name]??'')} required={!field.optional}/>:
            <input name={field.name} defaultValue={String((initial as Record<string,unknown>)[field.name]??'')} required={!field.optional}/>}
        </label>)}
        <button className="secondary">پیش‌نمایش تغییر</button></form>}
      {saved&&<p role="status">تغییر ثبت شد. <Link to={saved}>مشاهدهٔ نتیجه</Link></p>}
      {!preview&&error&&<p role="alert">{error}</p>}
    </section>
    {preview&&<Modal className="panel settings-panel" label="تأیید تغییر نماساز" onClose={()=>{if(!busy)setPreview(null);}}>
      <h2>{operations[action]}</h2><dl>{fields.flatMap(field=>{
        const value=preview.values[field.name];
        return value?[<div key={field.name}><dt>{field.label}</dt><dd>{field.options?.find(row=>row.value===value)?.label??value}</dd></div>]:[];
      })}</dl>
      {error&&<p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={()=>void commit()}>تأیید و ثبت</button>
    </Modal>}
  </section>;
}

export function CommercialOrganization({data,refresh}:{data:Data;refresh:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    setBusy(true);setError('');setSaved(false);
    try {
      await saveCommercialOrganization(String(values.get('name')),String(values.get('display_name')),String(values.get('primary_color')));
      await refresh();setSaved(true);
    } catch(issue){setError(errorMessage(issue));}
    finally{setBusy(false);}
  }
  return <section className="layout-page organization-settings"><Heading title="تنظیمات سازمان"/>
    <section className="panel settings-panel"><form onSubmit={submit} className="organization-settings-form">
      <label>نام سازمان<input name="name" defaultValue={data.organization.name} required maxLength={150}/></label>
      <label>نام نمایشی سامانه<input name="display_name" defaultValue={data.organization.display_name} required maxLength={150}/></label>
      <label>رنگ اصلی برند<input name="primary_color" type="color" defaultValue={data.organization.primary_color}/></label>
      {error&&<p role="alert">{error}</p>}{saved&&<p role="status">تنظیمات سازمان ذخیره شد.</p>}
      <button className="primary" disabled={busy}>ذخیره</button></form></section>
  </section>;
}
