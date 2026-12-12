import {isMeasurementDate} from './kpi-periods';
import type {KPI} from './types';

export type TargetDirection = 'HIGHER' | 'LOWER';
export type TargetPeriod = {kpiId: string; start: string; end: string};
export type TargetRevision = {value: number; direction: TargetDirection; actor: string; savedAt: string};
export type KpiTarget = TargetPeriod & {revisions: TargetRevision[]};

export function overlapsPeriod(first: TargetPeriod, second: TargetPeriod): boolean {
  return first.kpiId === second.kpiId && first.start <= second.end && second.start <= first.end;
}

export function sameTargetPeriod(first: TargetPeriod, second: TargetPeriod): boolean {
  return first.kpiId === second.kpiId && first.start === second.start && first.end === second.end;
}

export function appendKpiTargetRevision(
  saved: readonly KpiTarget[], period: TargetPeriod, revision: TargetRevision, expectedRevisions: number,
): KpiTarget[] {
  if (!period.kpiId || !isMeasurementDate(period.start) || !isMeasurementDate(period.end) || period.start > period.end
      || !Number.isFinite(revision.value) || !targetDirection(revision.direction)) {
    throw Error('تاریخ، جهت و مقدار هدف را بررسی کنید.');
  }
  const overlapping = saved.filter(row => overlapsPeriod(row, period));
  const existing = overlapping.find(row => sameTargetPeriod(row, period));
  if (overlapping.length > Number(Boolean(existing))) {
    throw Error('برای این شاخص در دوره‌ای هم‌پوشان هدف ثبت شده است.');
  }
  if ((existing?.revisions.length ?? 0) !== expectedRevisions) {
    throw Error('هدف دوره تغییر کرده است. آخرین مقدار را بررسی و دوباره ذخیره کنید.');
  }
  return existing
    ? saved.map(row => row === existing ? {...row, revisions: [...row.revisions, revision]} : row)
    : [...saved, {...period, revisions: [revision]}];
}

const targetDirection = (direction: KPI['preferred_direction']) =>
  direction === 'HIGHER' || direction === 'LOWER' ? direction : undefined;

export function resolveKpiTarget(kpi: KPI, targets: readonly KpiTarget[], date: string) {
  const matches = targets.filter(row => row.kpiId === kpi.id && row.start <= date && date <= row.end);
  // A conflicting imported or damaged document must never select a winner.
  if (matches.length > 1) return null;
  if (matches.length === 1) {
    const revision = matches[0].revisions.at(-1);
    return revision && Number.isFinite(revision.value) && targetDirection(revision.direction)
      ? {value: revision.value, direction: revision.direction, source: 'period' as const} : null;
  }
  return kpi.target_value != null && Number.isFinite(kpi.target_value)
    ? {value: kpi.target_value, direction: targetDirection(kpi.preferred_direction), source: 'definition' as const} : null;
}

export function evaluateKpiAchievement(actual: number, target: ReturnType<typeof resolveKpiTarget>) {
  if (!target?.direction || !Number.isFinite(actual)) return null;
  const {value, direction} = target;
  const achieved = direction === 'HIGHER' ? actual >= value : actual <= value;
  const ratio = actual === value ? 1 :
    value <= 0 || actual < 0 ? null :
    direction === 'HIGHER' ? actual / value : actual === 0 ? null : value / actual;
  const percent = ratio === null ? null : ratio * 100;
  return {achieved, percent: percent !== null && Number.isFinite(percent) ? percent : null};
}
