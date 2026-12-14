export type CommercialKpiV2Level = 'DEPARTMENT' | 'POSITION';

export type CommercialKpiV2Direction = 'HIGHER' | 'LOWER';

export type CommercialKpiV2Profile = {
  code: string;
  name: string;
  description: string;
  formula_text: string;
  unit: string;
  frequency: 'روزانه' | 'هفتگی' | 'ماهانه' | 'فصلی' | 'سالانه';
  preferred_direction: CommercialKpiV2Direction;
  data_source: string;
  readiness_status: 'UNASSESSED' | 'DEFINED' | 'GAP' | 'READY';
  level: CommercialKpiV2Level;
  scope_ids: string[];
};

export type CommercialKpiV2Read = {
  subjects: {
    kpi_id: string; subject_id: string; level: CommercialKpiV2Level; subject_org_id: string;
    person_id: string | null; active: boolean; may_record_actual: boolean;
  }[];
  periods: {
    subject_id: string; kind: 'ACTUAL' | 'TARGET'; start: string; end: string; revision: number;
    revisions: {
      revision: number; value: number; direction: CommercialKpiV2Direction | null; note: string | null; saved_at: string;
    }[];
  }[];
};

export type CommercialKpiEntryV3Data = {
  subjects: CommercialKpiV2Read['subjects'];
  actuals: (CommercialKpiV2Read['periods'][number] & {kpi_id:string})[];
};

export type CommercialKpiWidgetV4 = {
  id:string; family:'line'|'bar'|'combo'|'card'|'gauge'; a:string; b?:string;
  target:'none'|'period'|'manual'|'kr'; manual?:number; kr?:string;
  theme?:'ocean'|'forest'|'sunset'|'graphite'; labels?:boolean;
  width?:'small'|'normal'|'wide'; height?:'compact'|'normal'|'tall';
};

export type CommercialKpiDashboardV4Data = {
  subjects:CommercialKpiV2Read['subjects'];
  periods:(CommercialKpiV2Read['periods'][number] & {kpi_id:string})[];
  widgets:CommercialKpiWidgetV4[];
  layout_revision:number;
};
