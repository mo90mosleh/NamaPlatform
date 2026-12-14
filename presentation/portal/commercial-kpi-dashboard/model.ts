import { measurementPeriodBounds } from '../kpi-periods';
import type { CommercialKpiWidgetV4 } from '../demo-kpi-contract';
import type { OkrPortfolio } from '../okr/model';
export const families = {
  card: 'کارت شاخص (KPI Card)', line: 'نمودار خطی (Line)', bar: 'نمودار ستونی (Column)',
  combo: 'نمودار ترکیبی (Combo)', gauge: 'درجه‌سنج (Gauge)',
} as const;
export type Family = keyof typeof families;
export type Definition = { id:string; name:string; unit:string; frequency:string; direction:'higher'|'lower'|'unknown' };
export type Assignment = { key:string; kpi:string; label:string; subjectId:string };
export type Measure = { key:string; period:string; value:number };
export type Widget = Omit<CommercialKpiWidgetV4,'b'|'kr'|'manual'> & {b:string;kr:string;manual:number};
export const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tehran',year:'numeric', month:'2-digit',day:'2-digit'}).format(new Date());
export function previous(iso:string, frequency:string) {
  const day = new Date(Date.parse(iso+'T00:00:00Z') - 86400000).toISOString().slice(0,10);
  return measurementPeriodBounds(day,frequency).start;
}
export function series(key:string, rows:Measure[], from='', to='9999') {
  return rows.filter(r=>r.key===key && from<=r.period && r.period<=to).sort((a,b)=>a.period.localeCompare(b.period));
}
export function eligibleKrs(portfolio: OkrPortfolio|undefined, kpi: string) {
  if (!portfolio) return [];
  const now=today();
  const cycles=new Set(portfolio.cycles.filter(c=>c.status==='ACTIVE'&&c.startDate<=now&&now<=c.endDate).map(c=>c.id));
  const objectives=new Set(portfolio.objectives.filter(o=>cycles.has(o.cycleId)).map(o=>o.id));
  return portfolio.keyResults.filter(r=>r.kpiId===kpi&&objectives.has(r.objectiveId)&&Number.isFinite(r.target))
    .map(r=>({id:r.id,name:r.title,value:r.target}));
}
export function recommend(d:Definition, count:number):Family {
  return count < 2 ? 'card' : /درخواست|تعداد/.test(d.unit) ? 'bar' : 'line';
}
