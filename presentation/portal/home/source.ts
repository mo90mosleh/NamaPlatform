import { useEffect, useState, useRef } from 'react';
import { kpiProvider } from '../kpi-workspace-provider';
import { scopeOf } from '../CommercialKpiDashboardV4';
import { readMonitoring, storageKey, initialModel } from '../KpiMonitoring';
import { demoKpiV110 } from '../demo-kpi-v110';
import { demoAuth } from '../demo-auth';
import type { CommercialKpiDashboardV4Data } from '../demo-kpi-contract';
import type { Data } from '../types';
import { owner } from './model';
type Legacy = ReturnType<typeof readMonitoring>;
export function useCharts(data: Data) {
  const [subjects, SS] = useState<CommercialKpiDashboardV4Data['subjects']>([]),
    [legacy, LL] = useState<Legacy | null>(null);
  const [value, S] = useState<ReturnType<typeof scopeOf> | null>(null),
    [error, E] = useState('');
  const loaded = useRef<Data | null>(null),
    identity = owner(data);
  useEffect(() => {
    let active = true,
      request = 0;
    const refresh = async () => {
      const serial = ++request;
      loaded.current = null;
      S(null);
      SS([]);
      LL(null);
      try {
        if (demoKpiV110()) {
          const snapshot = await kpiProvider(data).dashboard();
          if (active && serial === request) {
            loaded.current = data;
            S(scopeOf(data, snapshot));
            SS(snapshot.subjects);
            E('');
          }
        } else {
          const model = readMonitoring(storageKey(data), initialModel(data));
          if (data.user.personId) {
            const result = await demoAuth
              .from('nama_demo_preferences')
              .select('value')
              .eq('person_id', data.user.personId)
              .eq('section', 'kpi-cards')
              .maybeSingle();
            if (result.error) throw result.error;
            model.cards = Array.isArray(result.data?.value) ? result.data.value : model.cards;
          }
          model.cards = model.cards.filter((c) => data.kpis.some((k) => k.id === c.kpiId));
          model.measurements = model.measurements.filter((r) => data.kpis.some((k) => k.id === r.kpiId));
          if (active && serial === request) {
            loaded.current = data;
            LL(model);
            E('');
          }
        }
      } catch {
        if (active && serial === request) {
          loaded.current = null;
          E('دریافت نمودارهای داشبورد شاخص‌ها انجام نشد.');
        }
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [identity, data]);
  const current = loaded.current === data;
  const scoped = current ? value : null,
    old = current ? legacy : null;
  const charts =
    scoped?.widgets.map((w) => ({
      id: w.id,
      name:
        [w.a, ...(w.family === 'combo' ? [w.b] : [])]
          .map(key => scoped.defs.find(d => d.id === key.split('/')[0])?.name).filter(Boolean).join(' و ') +
        ' · ' +
        (scoped.allowed.find((a) => a.key === w.a)?.label ?? ''),
    })) ??
    old?.cards.map((c) => ({ id: c.id, name: data.kpis.find((k) => k.id === c.kpiId)?.name ?? '' })) ??
    [];
  return { value: scoped, legacy: old, charts, error, subjects: current ? subjects : [] };
}
