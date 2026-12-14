import * as demo from './demo-kpi-v110';
import type {CommercialKpiWidgetV4} from './demo-kpi-contract';
import type {Data} from './types';
export function kpiProvider(data:Data) {
  return {
    dashboard: () => demo.demoDashboardV110(data),
    profile: (kpi:string) => demo.demoProfileV110(data,kpi),
    entry: () => demo.demoEntryV110(data),
    layout: (widgets:CommercialKpiWidgetV4[],expected:number) => demo.saveDemoDashboardV110(data,widgets,expected),
    target: (args:Parameters<typeof demo.recordDemoV110>[1]) => demo.recordDemoV110(data,args,'TARGET'),
    actual: (args:Parameters<typeof demo.recordDemoV110>[1]) => demo.recordDemoV110(data,args,'ACTUAL'),
    importActuals: (rows:Parameters<typeof demo.importDemoV110>[1]) => demo.importDemoV110(data,rows),
    saveProfile: (profile:Parameters<typeof demo.saveDemoKpiV110>[1],id?:string,expected?:string) => demo.saveDemoKpiV110(data,profile,id,expected),
  };
}
