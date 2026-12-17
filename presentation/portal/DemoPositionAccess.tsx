import {useEffect, useState} from 'react';
import {demoAuth} from './demo-auth';
import {accessFields, type AccessRow, type PositionAccess} from './demo-access';
import type {Data} from './types';
import {Heading} from './ui';

const labels: Record<typeof accessFields[number], string> = {
  all_processes: 'مشاهدهٔ همهٔ فرآیندها',
  all_kpis: 'مشاهدهٔ همهٔ شاخص‌ها',
  view_okr: 'مشاهدهٔ OKR',
  view_reports: 'مشاهدهٔ داشبوردهای Power BI',
  all_current_goals: 'اهداف من · کل سازمان',
};
const defaults: PositionAccess = {all_processes:false,all_kpis:false,view_okr:false,view_reports:false,all_current_goals:false};

export function DemoPositionAccess({data}: {data: Data}) {
  const [rows,setRows] = useState<AccessRow[]>([]);
  const [positions,setPositions] = useState<Data['positions']>([]);
  const [busy,setBusy] = useState(true);
  const [ready,setReady] = useState(false);
  const [message,setMessage] = useState('');
  useEffect(()=>{
    let active = true;
    void (async()=>{
      try {
        const [access, chart] = await Promise.all([
          demoAuth.from('nama_demo_position_access').select('*'),
          demoAuth.rpc('nama_demo_access_positions'),
        ]);
        if (access.error || chart.error) throw Error();
        if (active) {setRows(access.data); setPositions(chart.data); setReady(true);}
      } catch {
        if (active) setMessage('دریافت سمت‌ها و مجوزها انجام نشد. صفحه را دوباره بار کنید.');
      } finally {if (active) setBusy(false);}
    })();
    return ()=>{active=false;};
  },[]);
  async function save(row: AccessRow, field: typeof accessFields[number], checked: boolean) {
    setBusy(true);
    setMessage('');
    const next = {...row,[field]:checked};
    try {
      const {error} = await demoAuth.from('nama_demo_position_access').upsert(next);
      if (error) throw error;
      setRows(current=>[...current.filter(item=>item.position_id!==next.position_id),next]);
      setMessage('مجوز سمت ذخیره شد.');
    } catch {setMessage('ذخیرهٔ مجوز انجام نشد. دوباره تلاش کنید.');}
    finally {setBusy(false);}
  }
  return <div className="layout-page layout-fill layout-list"><Heading title="دسترسی سمت‌ها" description="مشاهدهٔ فرآیندها و شاخص‌های مرتبط با سمت، دسترسی پایهٔ هر کاربر است."/>
    <section className="panel padded layout-column layout-grow"><div data-tour="grants" className="table-scroll layout-table access-list-table" tabIndex={0}><table>
      <thead><tr><th>سمت</th>{accessFields.map(field=><th key={field}>{labels[field]}</th>)}</tr></thead>
      <tbody>{positions.map(position=>{
        const row = rows.find(item=>item.position_id===position.id) ?? {position_id:position.id,...defaults};
        return <tr key={position.id}><th scope="row">{position.title}<br/><small>{data.units.find(unit=>unit.id===position.org_unit_id)?.name}</small></th>
          {accessFields.map(field=><td key={field}><input type="checkbox" checked={row[field]} disabled={busy || !ready}
            aria-label={position.title+'، '+labels[field]} onChange={event=>void save(row,field,event.target.checked)}/></td>)}
        </tr>;
      })}</tbody>
    </table></div>{message && <p role="status">{message}</p>}</section></div>;
}
