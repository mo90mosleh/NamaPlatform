import type{OkrCycle,OkrPortfolio}from'./model';
import demo from '../../data/nama-okr.json';
export const autumn1405 = demo as OkrPortfolio;
export function sampleAutumn1405(): OkrPortfolio {
 return withSampleHistory({...structuredClone(autumn1405),sampleVersion:2});
}

const historicalCycles: OkrCycle[] = [
 {id:'1404-winter',title:'زمستان ۱۴۰۴',status:'CLOSED',startDate:'2025-12-22',endDate:'2026-03-20'},
 {id:'1405-spring',title:'بهار ۱۴۰۵',status:'CLOSED',startDate:'2026-03-21',endDate:'2026-06-21'},
 {id:'1405-summer',title:'تابستان ۱۴۰۵',status:'CLOSED',startDate:'2026-06-22',endDate:'2026-09-22'},
];

export function withSampleHistory(portfolio: OkrPortfolio): OkrPortfolio {
 const missing=historicalCycles.filter(cycle=>!portfolio.cycles.some(item=>item.id===cycle.id||item.title.trim()===cycle.title));
 if(!missing.length)return portfolio;
 const goals=autumn1405.objectives;
 const results=autumn1405.keyResults;
 return {
  ...portfolio,
  cycles:[...portfolio.cycles,...missing],
  objectives:[...portfolio.objectives,...missing.flatMap(cycle=>goals.map(goal=>({
   ...goal,id:cycle.id+'-'+goal.id,cycleId:cycle.id,description:'هدف نمونه برای دوره '+cycle.title,
   parentId:goal.parentId?cycle.id+'-'+goal.parentId:null,
  })))],
  keyResults:[...portfolio.keyResults,...missing.flatMap(cycle=>{
   const period=historicalCycles.indexOf(cycle);
   return results.map((result,index)=>{
    const progress=index%7<period?1:0.42+period*0.08+(index%4)*0.075;
    return {...result,id:cycle.id+'-'+result.id,objectiveId:cycle.id+'-'+result.objectiveId,
     current:Number((result.baseline+(result.target-result.baseline)*progress).toFixed(2))};
   });
  })],
 };
}
