import { createContext } from 'react';
import type { KpiTarget } from '../kpi-targets';

export const PeriodTargets = createContext<readonly KpiTarget[]>([]);
export function assignmentTarget(targets: readonly KpiTarget[], key: string, date: string) {
  return targets.find((row) => row.kpiId === key && row.start <= date && date <= row.end)?.revisions.at(-1);
}
