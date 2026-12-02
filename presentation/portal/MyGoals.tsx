import {ObjectiveStatus} from './okr/ObjectiveStatus';
import {Target} from 'lucide-react';
import {keyResultProgress, number, objectivePace} from './okr/model';
import type {Data} from './types';

function GoalProgress({value, label}: {value: number; label: string}) {
  return <span className="dashboard-goal-progress">
    <progress max={100} value={value} aria-label={label}/>
    <b>{number.format(value)}٪</b>
  </span>;
}

export function MyGoals({data}: {data: Data}) {
  const portfolio = data.myGoals;
  const today = new Date();
  const cycle = portfolio?.cycles[0];
  const unitName = (id: string) => data.units.find(unit=>unit.id===id)?.name ?? 'دپارتمان';
  const unitIds = portfolio?.wholeOrg
    ? [...new Set(portfolio.objectives.flatMap(goal=>goal.ownerUnitId ? [goal.ownerUnitId] : []))]
    : portfolio?.unitIds ?? [];
  const title = portfolio?.wholeOrg ? 'کل سازمان' : unitIds.map(unitName).join('، ');
  const groups = [
    ...(portfolio?.wholeOrg ? [{id:null, label:'اهداف سازمان', collapsed:false}] : []),
    ...unitIds.map(id=>({id,label:unitName(id),collapsed:Boolean(portfolio?.wholeOrg)})),
  ];
  return <section className="panel dashboard-my-goals layout-column" aria-labelledby="dashboard-goals-title">
    <header><h2 id="dashboard-goals-title"><Target size={18}/>اهداف من</h2>
      {cycle && <p>{[cycle.title,title].filter(Boolean).join(' · ')}</p>}
    </header>
    {!portfolio ? <p role="status">دریافت اهداف من انجام نشد. صفحه را دوباره بار کنید.</p> :
      !portfolio.objectives.length ? <p>برای این دوره هدفی ثبت نشده.</p> :
      <div className="dashboard-goal-groups layout-scroll">{groups.map(group=>{
        const goals = portfolio.objectives.filter(goal=>group.id
          ? goal.level==='DEPARTMENT' && goal.ownerUnitId===group.id
          : goal.level==='COMPANY' || !goal.ownerUnitId);
        if (!goals.length) return null;
        const items = <ul>{goals.map(goal=>{
          const pace = objectivePace(portfolio,goal.id,today);
          return <li key={goal.id}>
          <details className="dashboard-goal"><summary>
            <span>{goal.title}</span><span className="dashboard-goal-indicators"><ObjectiveStatus value={pace.status}/><GoalProgress value={pace.actual} label={'پیشرفت هدف ' + goal.title}/></span>
          </summary>
            {portfolio.keyResults.some(result=>result.objectiveId===goal.id) ?
              <ul>{portfolio.keyResults.filter(result=>result.objectiveId===goal.id).map(result=><li key={result.id}>
                <span>{result.title}<small className="dashboard-kr-target">
                  {result.target < result.baseline ? 'کاهش' : result.target > result.baseline ? 'افزایش' : 'حفظ'}
                  {' از '}{number.format(result.baseline)}{' به '}{number.format(result.target)}{' '}{result.unit}
                </small></span><GoalProgress value={keyResultProgress(result)} label={'پیشرفت نتیجهٔ کلیدی ' + result.title}/>
              </li>)}</ul> : <p>نتیجهٔ کلیدی ثبت نشده.</p>}
          </details>
        </li>;})}</ul>;
        return group.collapsed ? <details key={group.id} className="dashboard-goal-group">
          <summary>{group.label}</summary>{items}
        </details> : <section key={group.id ?? 'company'}><h3>{group.label}</h3>{items}</section>;
      })}</div>}
  </section>;
}
