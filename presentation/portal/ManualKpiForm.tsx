import {useState,type FormEvent} from 'react';
import {kpiProfileOperations} from './kpi-profile-operations';
import {requireDemoAdmin} from './demo-auth';
import {errorMessage} from './ui';
import type {Data} from './types';

export function ManualKpiForm({data,id,refresh,close}:{data:Data;id?:string;refresh:()=>Promise<void>;close:()=>void}) {
  const {create, edit} = kpiProfileOperations(data);
  const operation = id ? edit : create;
  const initial = id ? edit.defaults?.(id) ?? {} : {};
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values=Object.fromEntries(Array.from(new FormData(event.currentTarget),([k,v])=>[k,String(v).trim()]));
    setBusy(true);
    try {
      await requireDemoAdmin();
      for(const field of operation.fields) if(field.name!=='record'&&!field.optional&&!values[field.name]) throw Error('لطفاً '+field.label+' را وارد کنید.');
      const change=operation.prepare({...values,record:id ?? ''});
      localStorage.setItem(change.key,JSON.stringify(change.next));
      await refresh();
      close();
    } catch(e) {setError(errorMessage(e));} finally {setBusy(false);}
  }
  return <form className="account-form account-form-grid" onSubmit={save}>
    <h2>{id ? 'ویرایش شاخص' : 'تعریف شاخص'}</h2>
    {operation.fields.filter(f=>f.name!=='record').map(f=><label key={f.name}>{f.label}
      {f.options?<select name={f.name} defaultValue={initial[f.name]} required={!f.optional}><option value="">انتخاب کنید</option>{f.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:
      f.type==='textarea'?<textarea name={f.name} defaultValue={initial[f.name]} required={!f.optional}/>:<input name={f.name} defaultValue={initial[f.name]} required={!f.optional}/>}
    </label>)}
    {error&&<p role="alert">{error}</p>}
    <div className="form-actions"><button className="primary" disabled={busy}>ذخیره</button><button type="button" className="secondary" disabled={busy} onClick={close}>انصراف</button></div>
  </form>;
}
