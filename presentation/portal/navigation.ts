import {LayoutDashboard,Network,ChartNoAxesCombined} from 'lucide-react';
import {ProcessIcon} from './ProcessIcon';
import {TargetArrowIcon} from './TargetArrowIcon';

export const primaryNavigation=[
  {id:'core.dashboard',path:'/dashboard',label:'داشبورد',short:'خانه',Icon:LayoutDashboard},
  {id:'org_chart',path:'/organization/chart',label:'چارت سازمانی',short:'سازمان',Icon:Network},
  {id:'process',path:'/architecture',label:'مدیریت فرآیندها',short:'فرآیندها',Icon:ProcessIcon},
  {id:'kpi',path:'/kpis',label:'شاخص‌های عملکرد',short:'شاخص‌ها',Icon:ChartNoAxesCombined},
  {id:'okr',path:'/okr',label:'مدیریت OKR',short:'OKR',Icon:TargetArrowIcon},
] as const;
