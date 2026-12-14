import {defaults, id, input, nullable, option, saveDemoEdits, select, unique, type Operation, type Values} from './demo-operation-fields';
import type {Data} from './types';

const readinessLabels: Record<string, string> = {
  READY: 'آمادهٔ پایش', UNASSESSED: 'بررسی‌نشده', DEFINED: 'تعریف‌شده', GAP: 'نیازمند داده',
};

export function kpiProfileOperations(data: Data) {
  const units = data.units.map(row => option(row.id, row.name));
  const positions = data.positions.map(row => option(row.id, row.title));
  const indicators = data.kpis.map(row => option(row.id, row.name));
  const kpiFields = [
    input('name', 'نام شاخص'), input('code', 'کد شاخص'), input('description', 'تعریف شاخص', false, 'textarea'),
    input('formula_text', 'فرمول محاسبه'), input('unit', 'واحد سنجش'), input('frequency', 'تناوب'),
    input('data_source', 'منبع داده', true),
    select('readiness_status', 'آمادگی داده', [...new Set([...Object.keys(readinessLabels), ...data.kpis.map(row => row.readiness_status)])]
      .map(value => option(value, readinessLabels[value] ?? value))),
    select('org_unit_id', 'دپارتمان مرتبط', units, true),
    select('position_id', 'سمت مرتبط', positions, true),
  ];
  const kpiRecord = (v: Values, editing: boolean) => {
    const current = editing ? data.kpis.find(row => row.id === v.record) : undefined;
    unique(data.kpis, v.code, current?.id);
    if (Boolean(v.org_unit_id) === Boolean(v.position_id)) throw Error('یک دپارتمان یا یک سمت مرتبط انتخاب کنید.');
    const row = {
      ...current, id: current?.id ?? id(), name: v.name, code: v.code, description: v.description,
      formula_text: v.formula_text, unit: v.unit, frequency: v.frequency, data_source: nullable(v.data_source),
      readiness_status: v.readiness_status, target_value: current?.target_value ?? null,
    };
    const links = data.kpiOrgLinks ?? [];
    const existing = links.filter(link => link.kpi_id === row.id);
    const primary = existing[0];
    const unchanged = primary?.org_unit_id === nullable(v.org_unit_id) && primary?.position_id === nullable(v.position_id);
    return saveDemoEdits({
      kpis: current ? data.kpis.map(kpi => kpi.id === row.id ? row : kpi) : [...data.kpis, row],
      kpiOrgLinks: unchanged ? links : [...links.filter(link => link !== primary && !(link.kpi_id === row.id && link.org_unit_id === nullable(v.org_unit_id) && link.position_id === nullable(v.position_id))), {
        kpi_id: row.id, org_unit_id: nullable(v.org_unit_id), position_id: nullable(v.position_id),
      }],
    }, '/kpis/' + row.id);
  };

  const [create, edit]: [Operation, Operation] = [
      {title: 'تعریف شاخص و شناسنامه', fields: kpiFields, prepare: v => kpiRecord(v, false)},
      {title: 'ویرایش شناسنامهٔ شاخص', fields: [select('record', 'شاخص', indicators), ...kpiFields],
        defaults: record => defaults(kpiFields, {...data.kpis.find(row => row.id === record), ...data.kpiOrgLinks?.find(link => link.kpi_id === record)}),
        prepare: v => kpiRecord(v, true)}
  ];
  return {create, edit};
}
