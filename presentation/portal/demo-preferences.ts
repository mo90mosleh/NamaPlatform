import {useEffect, useRef, useState} from 'react';
import {demoAuth} from './demo-auth';

type Section = 'quick-links' | 'kpi-cards';

export function useDemoPreference<T>(personId: string | undefined, section: Section, parse: (value: unknown) => T[]) {
  const parser = useRef(parse);
  parser.current = parse;
  const [value, setValue] = useState<T[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!personId) return;
    let active = true;
    void (async () => {
      try {
        const {data, error} = await demoAuth.from('nama_demo_preferences').select('value')
          .eq('person_id', personId).eq('section', section).maybeSingle();
        if (error) throw error;
        if (active) setValue(parser.current(data?.value));
      } catch {
        if (active) setError('دریافت تنظیمات شخصی انجام نشد. صفحه را دوباره بار کنید.');
      }
    })();
    return () => {active = false;};
  }, [personId, section]);

  async function save(next: T[]) {
    if (!personId || value === undefined || busy) return false;
    setBusy(true);
    setError('');
    try {
      const {error} = await demoAuth.from('nama_demo_preferences').upsert({person_id: personId, section, value: next});
      if (error) throw error;
      setValue(next);
      return true;
    } catch {
      setError('ذخیرهٔ تنظیمات شخصی انجام نشد. دوباره تلاش کنید.');
      return false;
    } finally {setBusy(false);}
  }
  return {value, save, error, disabled: Boolean(personId && (busy || value === undefined))};
}
