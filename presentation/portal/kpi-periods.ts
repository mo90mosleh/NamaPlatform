import {isoToJalaliInput, normalizePersianDigits} from './persian-dates';

const months = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {month:'short', year:'numeric', timeZone:'UTC'});
const days = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {day:'numeric', month:'short', timeZone:'UTC'});
const number = new Intl.NumberFormat('fa-IR', {useGrouping:false});

export function measurementPeriod(date: string, frequency: string | null) {
  const timestamp = new Date(date + 'T00:00:00Z');
  const format = frequency?.trim().toLowerCase() ?? '';
  const [year, month] = normalizePersianDigits(isoToJalaliInput(date)).split('/').map(Number);
  const week = Math.floor((timestamp.getTime() / 86400000 - 2) / 7);
  if (/ماهانه|monthly/.test(format)) return {index:year*12+month, label:months.format(timestamp)};
  if (/فصل|quarter/.test(format)) {
    const quarter = Math.floor((month-1)/3);
    return {index:year*4+quarter, label:['بهار','تابستان','پاییز','زمستان'][quarter]+' '+number.format(year)};
  }
  if (/سالانه|annual|yearly/.test(format)) return {index:year,label:number.format(year)};
  if (/هفتگی|weekly/.test(format)) return {index:week,label:'از '+days.format(new Date((week*7+2)*86400000))};
  return {index:timestamp.getTime()/86400000,label:days.format(timestamp)};
}

export function latestPerPeriod<T extends {date: string}>(rows:T[], frequency:string|null) {
  const periods = new Map<number, {index:number; label:string; row:T}>();
  for (const row of rows) {
    const period = measurementPeriod(row.date, frequency);
    const previous = periods.get(period.index);
    if (!previous || previous.row.date <= row.date) periods.set(period.index,{...period,row});
  }
  return [...periods.values()].sort((a,b)=>a.index-b.index);
}

const dayMs = 86400000;
export function isMeasurementDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const stamp = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date;
}

export function measurementPeriodBounds(date: string, frequency: string | null) {
  if (!isMeasurementDate(date) || !isoToJalaliInput(date)) throw Error('تاریخ دوره معتبر نیست.');
  const index = measurementPeriod(date, frequency).index;
  const day = Date.parse(date + 'T00:00:00Z') / dayMs;
  const iso = (value: number) => new Date(value * dayMs).toISOString().slice(0, 10);
  // Reuse the chart's period boundaries, including Persian leap years and Saturday weeks.
  function edge(direction: -1 | 1) {
    let inside = 0, outside = 370;
    while (outside - inside > 1) {
      const offset = Math.floor((inside + outside) / 2);
      if (measurementPeriod(iso(day + offset * direction), frequency).index === index) inside = offset;
      else outside = offset;
    }
    return iso(day + inside * direction);
  }
  return {start: edge(-1), end: edge(1)};
}
