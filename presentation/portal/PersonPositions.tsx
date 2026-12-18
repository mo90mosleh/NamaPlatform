import {useState} from 'react';
import {normalizeSearch} from './architecture-navigation';
import type {Data,Position} from './types';

export function positionLabel(data:Data,position:Position){
  return [position.title,data.units.find(unit=>unit.id===position.org_unit_id)?.name].filter(Boolean).join(' — ');
}
export function personSeats(data:Data,id:string){
  const ids=new Set(data.assignments.filter(row=>row.person_id===id).map(row=>row.position_id));
  return data.positions.filter(position=>ids.has(position.id));
}
export function PersonPositions({data,selected,change}:{data:Data;selected:string[];change:(ids:string[])=>void}){
  const [query,search]=useState('');
  return <fieldset data-tour="person-positions" className="person-positions">
    <legend>سمت‌های سازمانی *</legend>
    {selected.length>0&&<div className="position-chips">{selected.map(id=>{
      const position=data.positions.find(p=>p.id===id);
      return position&&<button type="button" key={id} disabled={selected.length===1} onClick={()=>change(selected.filter(p=>p!==id))} aria-label={'حذف '+positionLabel(data,position)}>{positionLabel(data,position)} ×</button>;
    })}</div>}
    {data.positions.length?<><input placeholder="جست‌وجوی عنوان سمت یا دپارتمان" aria-label="جست‌وجوی سمت سازمانی" value={query} onChange={e=>search(e.target.value)}/>
    <div className="position-choices">{data.positions.filter(p=>normalizeSearch(positionLabel(data,p)).includes(normalizeSearch(query))).map(position=>{
      const checked=selected.includes(position.id);
      return <label key={position.id}><input type="checkbox" checked={checked} disabled={checked&&selected.length===1} onChange={()=>change(checked?selected.filter(id=>id!==position.id):[...selected,position.id])}/>{positionLabel(data,position)}</label>;
    })}</div></>:<p>ابتدا یک سمت سازمانی بسازید.</p>}
  </fieldset>;
}
