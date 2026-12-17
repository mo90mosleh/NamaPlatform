import type { Data, Position } from './types';
export type ChartLevels = {
  organization: string;
  revision: number;
  levels: { id: string; title: string }[];
  bindings: Record<string, string>;
};
export type ChartConfig = ChartLevels & { published?: string[]; unavailable?: boolean };
export function rankError(positions: Position[], config: ChartLevels) {
  const titles = config.levels.map((l) => l.title.trim());
  if (titles.some((t) => !t) || new Set(titles).size !== titles.length)
    return 'عنوان هر سطح باید یکتا و غیرخالی باشد.';
  const ranks = new Map(config.levels.map((l, i) => [l.id, i]));
  if (Object.values(config.bindings).some((id) => !ranks.has(id)))
    return 'برای حذف سطح، ابتدا سطح سمت‌های آن را در زبانهٔ «سمت‌ها» تغییر دهید.';
  const byId = new Map(positions.map((p) => [p.id, p]));
  for (const seat of positions) {
    const rank = ranks.get(config.bindings[seat.id]);
    const seen = new Set([seat.id]);
    let parent = byId.get(seat.reports_to_position_id ?? '');
    while (parent) {
      if (seen.has(parent.id)) return 'مسیر گزارش‌دهی حلقه دارد. سمت بالادستی را بررسی کنید.';
      seen.add(parent.id);
      const above = ranks.get(config.bindings[parent.id]);
      if (above !== undefined && rank !== undefined && above > rank)
        return 'سطح «' + seat.title + '» نباید بالاتر از «' + parent.title + '» باشد. ترتیب سطح‌ها را بررسی کنید یا سطح سمت را در زبانهٔ «سمت‌ها» تغییر دهید.';
      parent = byId.get(parent.reports_to_position_id ?? '');
    }
  }
  return '';
}
export function assignLevel(config: ChartConfig, seats: Position[], id: string) {
  const bindings = { ...config.bindings };
  for (const p of seats)
    if (id) bindings[p.id] = id;
    else delete bindings[p.id];
  return { ...config, bindings };
}
