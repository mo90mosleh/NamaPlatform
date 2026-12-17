import {groupPositions} from './position-groups';
import {LevelSelect} from './LevelManager';
import {assignLevel,rankError} from './chart-levels';
import {saveLevels} from './chart-level-store';
import{useEffect,useRef,useState,type FormEvent}from'react';import{X}from'lucide-react';import{mutate}from'./api';import type{Data,Unit,Position,Person,Assignment}from'./types';import{errorMessage}from'./ui';
export type Entity='org-units'|'positions'|'persons'|'assignments';
export type FormTarget={kind:Entity;record?:Unit|Position|Person|Assignment;unitId?:string};
const names:Record<Entity,string>={'org-units':'واحد سازمانی',positions:'سمت',persons:'شخص',assignments:'تخصیص سمت'};
export function EntityForm({data,target,onClose,onSaved}:{data:Data;target:FormTarget;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [photo,setPhoto]=useState((target.record as Person|undefined)?.avatar_data_url??''),[photoPending,setPhotoPending]=useState(false);
 const [pending,setPending]=useState(false),[error,setError]=useState('');const ref=useRef<HTMLDialogElement>(null);const record=target.record as unknown as Record<string,string>|undefined;
 useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);
 const currentSeats=target.kind==='positions'&&record
   ?groupPositions(data.positions).find(g=>g.members.some(m=>m.id===record.id))?.members
   :undefined;
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(pending||photoPending)return;setPending(true);setError('');const values=Object.fromEntries(new FormData(e.currentTarget));if(target.kind==='persons'){delete values.photo;values.avatar_data_url=photo;}try{
 const config=target.kind==='positions'?data.chartLevels:undefined;
 const level=String(values.chartLevel??'');delete values.chartLevel;
 const seat={id:record?.id??'new',title:String(values.title),org_unit_id:String(values.org_unit_id),reports_to_position_id:String(values.reports_to_position_id)||null};
 const rest=data.positions.filter(p=>p.id!==seat.id);
 let seats=[seat];
 if(config&&!config.unavailable){
   const group=groupPositions([...rest,seat]).find(g=>g.members.includes(seat));
   // Only an edit of this existing role may change its other seats together.
   const peers=group?.members.filter(m=>m!==seat)??[];
   if(peers.some(m=>!currentSeats?.includes(m)&&(config.bindings[m.id]??'')!==level))
     throw Error('سطح جایگاه‌های یک سمت باید یکسان باشد. در زبانهٔ «سمت‌ها» سطح سمت موجود را بررسی کنید.');
   if(level!==(config.bindings[seat.id]??''))seats=[seat,...peers];
   const problem=rankError([...rest,seat],assignLevel(config,seats,level));
   if(problem)throw Error(problem);
 }
 const result=await mutate(target.kind+(record?'/'+record.id:''),record?'PATCH':'POST',values);
 if(config&&!config.unavailable&&level!==(config.bindings[seat.id]??'')){
   seat.id=record?.id??result.savedId;
   try{await saveLevels({...data,positions:[...rest,seat]},assignLevel(config,seats,level))}
   catch(err){await onSaved();onClose();window.alert('سمت ذخیره شد، اما سطح آن ذخیره نشد. '+errorMessage(err));return}
 }
 await onSaved();onClose();}catch(e){setError(errorMessage(e));}finally{setPending(false);}}
 async function readPhoto(file?:File){if(!file)return;setError('');if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5000000){setError('یک تصویر PNG، JPEG یا WebP با حجم کمتر از ۵ مگابایت انتخاب کنید.');return;}setPhotoPending(true);try{const bitmap=await createImageBitmap(file);const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192;const context=canvas.getContext('2d')!;const size=Math.min(bitmap.width,bitmap.height);context.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,192,192);bitmap.close();setPhoto(canvas.toDataURL('image/jpeg',.85));}catch{setError('خواندن تصویر انجام نشد.');}finally{setPhotoPending(false);}}
 return <dialog ref={ref} className="entity-dialog layout-dialog layout-scroll" onCancel={e=>{e.preventDefault();if(!pending)onClose();}} aria-labelledby="entity-title"><header><h2 id="entity-title">{record?'ویرایش':'افزودن'} {names[target.kind]}</h2><button className="icon-button" aria-label="بستن فرم" onClick={onClose} disabled={pending}><X size={20}/></button></header><form onSubmit={save} aria-busy={pending}>
 {target.kind==='org-units'&&<><label>نام واحد<input name="name" required maxLength={150} defaultValue={record?.name}/></label><label>کد واحد<input name="code" maxLength={150} defaultValue={record?.code??''} dir="ltr"/></label><label>واحد بالادستی<select name="parent_id" defaultValue={record?.parent_id??target.unitId??''}><option value="">بدون والد</option>{data.units.filter(u=>u.id!==record?.id).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label></>}
 {target.kind==='positions'&&<><label>عنوان سمت<input name="title" required maxLength={150} defaultValue={record?.title}/></label><label>واحد سازمانی<select name="org_unit_id" required defaultValue={record?.org_unit_id??target.unitId??''}><option value="">انتخاب واحد</option>{data.units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>{data.chartLevels&&!data.chartLevels.unavailable&&<label>سطح سازمانی{currentSeats&&currentSeats.length>1&&' (همهٔ جایگاه‌های این سمت)'}<LevelSelect data-tour="position-level" config={data.chartLevels} name="chartLevel" defaultValue={data.chartLevels.bindings[record?.id??'']??''}/></label>}<label>سمت بالادستی<select name="reports_to_position_id" defaultValue={record?.reports_to_position_id??''}><option value="">بدون سمت بالادستی</option>{data.positions.filter(p=>p.id!==record?.id).map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label></>}
 {target.kind==='persons'&&<><label>نام و نام خانوادگی<input name="display_name" required maxLength={150} defaultValue={record?.display_name}/></label><label>ایمیل<input name="email" type="email" maxLength={254} dir="ltr" defaultValue={record?.email??''}/></label><label>شماره موبایل<input name="phone" type="tel" maxLength={40} dir="ltr" defaultValue={record?.phone??''}/></label><label>شماره داخلی<input name="extension" inputMode="numeric" pattern="[0-9]{1,10}" maxLength={10} dir="ltr" defaultValue={record?.extension??''}/></label><div className="person-photo-field"><label>عکس شخص<input name="photo" type="file" accept="image/png,image/jpeg,image/webp" disabled={pending||photoPending} onChange={e=>void readPhoto(e.target.files?.[0])}/></label>{photo&&<><img src={photo} alt="پیش‌نمایش عکس شخص"/><button type="button" className="text-button" onClick={()=>setPhoto('')}>حذف عکس</button></>}{photoPending&&<small>آماده‌سازی تصویر…</small>}</div></>}
 {target.kind==='assignments'&&<><label>شخص<select name="person_id" required defaultValue={record?.person_id??''}><option value="">انتخاب شخص</option>{data.persons.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label><label>سمت<select name="position_id" required defaultValue={record?.position_id??''}><option value="">انتخاب سمت</option>{data.positions.map(p=><option key={p.id} value={p.id}>{p.title} — {data.units.find(u=>u.id===p.org_unit_id)?.name}</option>)}</select></label></>}
 {error&&<p className="alert error" role="alert">{error}</p>}<div className="form-actions"><button className="primary" disabled={pending||photoPending}>{pending?'در حال ذخیره…':'ذخیره'}</button><button type="button" className="secondary" onClick={onClose} disabled={pending}>انصراف</button></div></form></dialog>;
}
