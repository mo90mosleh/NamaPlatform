import {isMeasurementDate} from '../kpi-periods';
import {overlapsPeriod, type KpiTarget, type TargetPeriod} from '../kpi-targets';
import type {KPI} from '../types';
import type {OkrPortfolio} from './model';

type ReviewIssue = 'missing-kpi' | 'invalid-period' | 'multiple-key-results' | 'different-kr-values' |
  'unit-mismatch' | 'different-period-target' | 'different-definition-target';

export function reviewLegacyKpiTargets(portfolio: OkrPortfolio, kpis: readonly KPI[], targets: readonly KpiTarget[]) {
  const objectiveCycles = new Map(portfolio.objectives.map(goal => [goal.id, goal.cycleId]));
  const cycles = new Map(portfolio.cycles.filter(Boolean).map(cycle => [cycle.id, cycle]));
  const candidates = portfolio.keyResults.flatMap(kr => {
    if (!kr.kpiId) return [];
    const cycle = cycles.get(objectiveCycles.get(kr.objectiveId) ?? '');
    const period: TargetPeriod | null = cycle && isMeasurementDate(cycle.startDate) &&
      isMeasurementDate(cycle.endDate) && cycle.startDate <= cycle.endDate
      ? {kpiId: kr.kpiId, start: cycle.startDate, end: cycle.endDate} : null;
    return [{kr, cycle, period}];
  });

  return candidates.map(({kr, cycle, period}) => {
    const kpi = kpis.find(row => row.id === kr.kpiId);
    const issues: ReviewIssue[] = [];
    if (!kpi) issues.push('missing-kpi');
    if (!period) issues.push('invalid-period');
    if (kpi && (kpi.unit?.trim() ?? '') !== (kr.unit?.trim() ?? '')) issues.push('unit-mismatch');
    const overlaps = candidates.filter(other => other.kr !== kr && period && other.period && overlapsPeriod(period, other.period));
    if (overlaps.length) issues.push('multiple-key-results');
    if (overlaps.some(other => other.kr.target !== kr.target)) issues.push('different-kr-values');
    if (period && targets.some(target => overlapsPeriod(period, target) && target.revisions.at(-1)?.value !== kr.target)) {
      issues.push('different-period-target');
    }
    if (kpi?.target_value != null && kpi.target_value !== kr.target) issues.push('different-definition-target');
    return {
      kpiId: kr.kpiId, keyResultId: kr.id, objectiveId: kr.objectiveId,
      cycleId: cycle?.id ?? null, period, krTarget: kr.target, krUnit: kr.unit,
      overlappingKeyResults: overlaps.map(other => other.kr.id).sort(), issues,
      disposition: 'retain-as-okr-reference' as const,
    };
  }).sort((a, b) => a.keyResultId.localeCompare(b.keyResultId));
}
