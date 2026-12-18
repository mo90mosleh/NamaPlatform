import {useState,type FormEvent} from 'react';
import {X} from 'lucide-react';
import type {Data,ProcessRelation,ProcessRelationType} from './types';
import {Link,errorMessage} from './ui';
import {config,mutate} from './api';
import {requireDemoAdmin} from './demo-auth';
import {Modal} from './Modal';
import {duplicateRelation,loadProcessRelationOverlay,mergeProcessRelations,processNeighbors,processRelationTypes,removeDraftRelation,saveProcessRelationOverlay,upsertDraftRelation,validRelation,visibleProcessRelations,type RelationOverlay} from './process-relationships';
export function RelatedProcesses({data,id,refresh}:{data:Data;id:string;refresh:()=>Promise<void>}){
 const editable=data.user.role==='ADMIN';
 const demo=editable&&config.mode==='public'&&!config.authEnabled;
 const [overlay,setOverlay]=useState<RelationOverlay>(()=>demo?loadProcessRelationOverlay(data):{additions:[],updates:[],deletedIds:[]});
 const relations=demo?mergeProcessRelations(data.relations??[],overlay):visibleProcessRelations(data);
 const processes=data.nodes.filter(n=>n.kind==='PROCESS');
 const current=processes.find(p=>p.id===id);
 const [edit,setEdit]=useState<ProcessRelation|null|undefined>(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const neighbors=processNeighbors(relations,id);
 const writeOverlay=(next:RelationOverlay)=>{saveProcessRelationOverlay(data,next);setOverlay(next);};
 const save=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();if(!editable)return;
  const f=new FormData(e.currentTarget);
  const item:ProcessRelation={id:edit?.id,source_process_id:String(f.get('source_process_id')??''),target_process_id:String(f.get('target_process_id')??''),relation_type:String(f.get('relation_type')??'RELATED') as ProcessRelationType,note:String(f.get('note')??'').trim()};
  if(![item.source_process_id,item.target_process_id].includes(id)||!validRelation(item,data.nodes)){setError('مبدأ و مقصد باید دو فرآیند معتبر و متفاوت باشند.');return;}
  if(item.note&&item.note.length>400){setError('توضیح رابطه باید حداکثر ۴۰۰ کاراکتر باشد.');return;}
  if(duplicateRelation(relations,item,edit?.id)){setError('این رابطه قبلاً ثبت شده است.');return;}
  setBusy(true);setError('');setMessage('');
  try{
   if(demo){
    if(config.demoManagement)await requireDemoAdmin();
    const next=upsertDraftRelation(overlay,data.relations??[],{...item,id:item.id??'local-'+crypto.randomUUID(),content_status:'DRAFT'});
    writeOverlay(next);
   }else{
    await mutate(edit?.id?'relations/'+edit.id:'relations',edit?.id?'PATCH':'POST',item);
    await refresh();
   }
   setEdit(undefined);setMessage(demo?'ارتباط به‌صورت آزمایشی در همین مرورگر ذخیره شد.':'ارتباط در اطلاعات سازمان ذخیره شد.');
  }catch(err){setError(errorMessage(err));}finally{setBusy(false);}
 };
 const remove=async(rel:ProcessRelation)=>{
  if(!editable||!rel.id)return;
  if(!window.confirm('این ارتباط از شناسنامه حذف شود؟'))return;
  setBusy(true);setError('');setMessage('');
  try{
   if(demo){if(config.demoManagement)await requireDemoAdmin();writeOverlay(removeDraftRelation(overlay,data.relations??[],rel.id));}
   else{await mutate('relations/'+rel.id,'DELETE');await refresh();}
   setMessage(demo?'حذف ارتباط فقط در همین مرورگر ثبت شد.':'ارتباط حذف شد.');
  }catch(err){setError(errorMessage(err));}finally{setBusy(false);}
 };
 return <div data-tour="related-processes">
 {neighbors.map(r=>{const target=processes.find(p=>p.id===r.otherId);return target&&<div key={r.id??r.otherId} className="related-link"><Link to={'/processes/'+target.id}>{target.name}</Link><small>{processRelationTypes[r.relation_type]} · {r.relation_type==='RELATED'?'دوطرفه':r.direction==='incoming'?'ورودی':'خروجی'} · {r.content_status==='DRAFT'?'پیشنهادی':'ثبت‌شده'} {r.note}</small>{editable&&r.id&&<><button className="text-button" onClick={()=>{setError('');setEdit(r)}}>ویرایش</button><button className="text-button danger" disabled={busy} onClick={()=>void remove(r)}>حذف</button></>}</div>})}
 {!neighbors.length&&<p>هنوز ارتباطی برای این فرآیند ثبت نشده است.</p>}
 {editable&&<button className="secondary" onClick={()=>{setError('');setEdit(null)}}>افزودن ارتباط</button>}
 {message&&<p role="status">{message}</p>}{error&&edit===undefined&&<p role="alert">{error}</p>}
 {editable&&edit!==undefined&&<Modal className="panel record-editor" label="ویرایش ارتباطات" onClose={()=>{if(!busy)setEdit(undefined)}}><form onSubmit={save}>
   <header><h2>ویرایش ارتباطات</h2><button type="button" className="icon-button" aria-label="بستن فرم ارتباط" onClick={()=>setEdit(undefined)}><X size={20}/></button></header>
   <label>فرآیند مبدأ<select name="source_process_id" required defaultValue={edit?.source_process_id??current?.id??''}>{processes.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
   <label>نوع ارتباط<select name="relation_type" required defaultValue={edit?.relation_type??'RELATED'}>{Object.entries(processRelationTypes).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label>فرآیند مقصد<select name="target_process_id" required defaultValue={edit?.target_process_id??processes.find(p=>p.id!==current?.id)?.id}>{processes.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label>توضیح ارتباط<textarea name="note" rows={3} maxLength={400} defaultValue={edit?.note??''} placeholder="این دو فرآیند چه ورودی، خروجی یا وابستگی مشترکی دارند؟"/></label>
   <p className="process-map-hint">ارتباط «مرتبط با» دوطرفه است؛ ارتباط‌های دیگر با مبدأ و مقصد مشخص ذخیره می‌شوند.</p>
   {error&&<p className="alert error" role="alert">{error}</p>}
   <footer><button className="primary" type="submit" disabled={busy}>{busy?'در حال ذخیره…':'ذخیره ارتباط'}</button><button className="secondary" type="button" onClick={()=>setEdit(undefined)} disabled={busy}>انصراف</button></footer>
  </form></Modal>}
 </div>;
}
