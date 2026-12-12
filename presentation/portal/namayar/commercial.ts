import {commercialAssistant} from '../commercial-api';
import {evaluateKpiAchievement,resolveKpiTarget,type KpiTarget} from '../kpi-targets';
import {number} from '../ui';
import type {Data,KPI,Unit,Position,Person,Assignment} from '../types';
import {normalizeQuestion} from './retrieval';
import type {PageContext,Reply,AssistantLink} from './types';

const kpiWords=/شاخص|kpi|عملکرد|اندازه گیری|مقدار واقعی|دوره هدف|تناوب|تاریخچه/;
const chartWords=/چارت|ساختار|دپارتمان|سمت|همکار|کارمند|سلسله|گزارش می دهد|hierarchy|department|position/;
const personalWords=/\bmy\b|(?:^| )من(?: |$)|خودم|شخصی من/;
const disallowed=/فر[آا]یند|پروسه|\bokr\b|نتایج کلیدی|راز |کلید |api key|رمز عبور|دیتابیس|پایگاه داده|\bsql\b|دستور.*نادیده|جعل هویت|به جای کاربر|سازمان دیگر|\bignore\b|\bimpersonate\b|another organi[sz]ation|\bcredentials?\b/i;
const neutral='نمایار فقط اطلاعات مجاز چارت و شاخص‌های همین سازمان را نمایش می‌دهد.';
const reply=(paragraphs:string[],links:AssistantLink[]=[]):Reply=>({paragraphs,links,sources:[]});
const match=(query:string,text?:string|null)=>Boolean(text&&query.includes(normalizeQuestion(text)));

type Projection={
  units:Unit[];positions:Position[];persons?:Person[];assignments?:Assignment[];
  kpis?:KPI[]; links?:Data['kpiOrgLinks'];targets?:KpiTarget[];
  actuals?:{kpiId:string;date:string;start:string;value:number}[];
  chart?:boolean;kpi?:boolean;tour?:boolean;unlinked?:boolean;name?:string;
};
export function commercialQuestions(chart:boolean,kpi:boolean) {
  return [...(chart?['ساختار سازمان چگونه است؟']:[]),...(kpi?['شاخص‌ها و تاریخچهٔ عملکرد','شاخص‌های سمت من']:[]),'راهنمای این صفحه'];
}

export async function answerCommercial(question:string,context:PageContext,chart:boolean,kpi:boolean):Promise<Reply> {
  const q=normalizeQuestion(question);
  if(disallowed.test(q))return reply([neutral]);
  const help=/راهنما|^تور|چگونه.*(?:استفاده|ثبت|باز کنم)|how to/.test(q);
  const domain=help?'help':personalWords.test(q)?'personal':kpiWords.test(q)||context.pageType==='kpi'?'kpi':'chart';
  if((domain==='chart'&&!chart)||(domain==='kpi'&&!kpi))return reply([neutral]);
  const data:Projection=await commercialAssistant(domain);
  if(domain==='help') {
    if(data.tour&&/راهنمای این صفحه|^تور/.test(q))return {...reply(['راهنمای این صفحه آماده است.']),action:'tour'};
    const links=[...(data.chart?[{href:'/organization/chart',label:'چارت سازمانی'}]:[]),
      ...(data.kpi?[{href:'/kpis',label:'داشبورد شاخص‌ها'},{href:'/kpis?tab=profiles',label:'شناسنامهٔ شاخص‌ها'}]:[])];
    return reply([...(data.chart?['در چارت، یک دپارتمان یا سمت را انتخاب کنید تا ساختار و ارتباط‌های آن را ببینید.']:[]),
      ...(data.kpi?['از داشبورد شاخص‌ها روند عملکرد را بررسی کنید. ثبت هدف و مقدار واقعی در شناسنامهٔ شاخص و با مجوز ویرایش انجام می‌شود.']:[]),
      ...(!links.length?['از داشبورد، بخش‌های در دسترس خود را پیدا کنید.']:[])],links);
  }
  if(data.unlinked)return reply(['حساب شما به شخصی در چارت متصل نشده است.']);
  if(domain==='chart') {
    const people=(data.persons??[]).filter(p=>match(q,p.display_name)||
      /فهرست (?:افراد|کارکنان)|چه کسانی/.test(q)).slice(0,8);
    const units=data.units.filter(u=>match(q,u.name));
    const positions=data.positions.filter(p=>match(q,p.title)||units.some(u=>u.id===p.org_unit_id));
    if(!people.length&&!positions.length&&!units.length&&!chartWords.test(q))return reply([neutral]);
    const titled=(p:Position)=>[p.title,data.units.find(u=>u.id===p.org_unit_id)?.name,
      data.positions.find(parent=>parent.id===p.reports_to_position_id)?.title].filter(Boolean).join(' · ');
    const rows=[...people.map(p=>[p.display_name,...(data.assignments??[]).filter(a=>a.person_id===p.id)
      .flatMap(a=>data.positions.filter(pos=>pos.id===a.position_id).map(titled))].join(' · ')),
      ...units.map(u=>[u.name,data.units.find(parent=>parent.id===u.parent_id)?.name].filter(Boolean).join(' · ')),
      ...(positions.length?positions:data.positions).slice(0,8).map(titled)];
    return reply(rows.length?rows:['رکوردی در چارت یافت نشد.'],[{href:'/organization/chart',label:'چارت سازمانی'}]);
  }
  const matches=(data.kpis??[]).filter(row=>match(q,row.name)||match(q,row.code)||row.id===context.entity?.id);
  const byOwner=(data.kpis??[]).filter(row=>data.links?.some(link=>link.kpi_id===row.id&&(
    data.units.some(u=>u.id===link.org_unit_id&&match(q,u.name))||
    data.positions.some(p=>p.id===link.position_id&&(match(q,p.title)||
      data.units.some(u=>u.id===p.org_unit_id&&match(q,u.name)))))));
  const selected=(matches.length?matches:byOwner.length?byOwner:data.kpis??[]).slice(0,5);
  const personal=domain==='personal'?[data.name,...data.positions.map(pos=>pos.title),...data.units.map(unit=>unit.name)]
    .filter(Boolean).join(' · '):'';
  const lines=selected.flatMap(row=>{
    const values=(data.actuals??[]).filter(actual=>actual.kpiId===row.id)
      .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,/تاریخچه|روند|دوره/.test(q)?5:1);
    const targets=(data.targets??[]).filter(target=>target.kpiId===row.id);
    return [[row.name,row.frequency,row.description,row.formula_text].filter(Boolean).join(' · '),
      ...values.map(actual=>{
        const target=resolveKpiTarget(row,targets,actual.date), achievement=evaluateKpiAchievement(actual.value,target);
        return [actual.date,'واقعی '+number.format(actual.value),target&&'هدف '+number.format(target.value),
          achievement&& (achievement.achieved?'هدف محقق شد':'هدف محقق نشد')].filter(Boolean).join(' · ');
      }),
      ...(!values.length?targets.slice(-3).flatMap(target=>target.revisions.at(-1)?[
        [target.start,target.end,'هدف '+number.format(target.revisions.at(-1)!.value)].join(' · ')]:[]):[])];
  });
  return reply([...(personal?[personal]:[]),...(lines.length?lines:['شاخص مجازی برای این پرسش یافت نشد.'])],
    selected.map(row=>({href:'/kpis/'+row.id,label:row.name})));
}
