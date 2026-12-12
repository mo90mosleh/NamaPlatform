import {readFile} from 'node:fs/promises';
import {reviewLegacyKpiTargets} from '../portal/okr/kpi-target-review.ts';
import {portfolioIsValid} from '../portal/okr/model.ts';

const [kpiSnapshot, okrPortfolio, monitoringDocument] = process.argv.slice(2);
if (!kpiSnapshot || !okrPortfolio || process.argv.length > 5) {
  throw Error('Usage: node --import tsx scripts/review-kpi-targets.mjs KPI_SNAPSHOT.json OKR_PORTFOLIO.json [MONITORING_DOCUMENT.json]');
}
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const [snapshot, portfolio, monitoring] = await Promise.all([
  read(kpiSnapshot), read(okrPortfolio), monitoringDocument ? read(monitoringDocument) : {},
]);
if (!Array.isArray(snapshot?.kpis) || !portfolioIsValid(portfolio) ||
    !monitoring || (monitoring.targets !== undefined &&
      (!Array.isArray(monitoring.targets) || !monitoring.targets.every(target => target &&
        typeof target.kpiId === 'string' && typeof target.start === 'string' && typeof target.end === 'string' &&
        Array.isArray(target.revisions) && target.revisions.length && target.revisions.every(revision => Number.isFinite(revision?.value)))))) {
  throw Error('Expected a KPI snapshot, OKR portfolio and optional KPI monitoring document.');
}
console.log(JSON.stringify(reviewLegacyKpiTargets(portfolio, snapshot.kpis, monitoring.targets ?? []), null, 2));
