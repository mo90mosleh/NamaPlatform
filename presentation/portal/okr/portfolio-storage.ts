import {moduleAvailable} from '../../modular-core/entitlements';
import {config} from '../api';
import type {Data} from '../types';
import {portfolioIsValid, withoutProcessLinks, type OkrPortfolio} from './model';

const empty: OkrPortfolio = {cycles: [], objectives: [], keyResults: [], checkins: []};

export function loadPortfolio(data: Data): OkrPortfolio {
  if (config.commercial) return data.okr?.portfolio ?? empty;
  if (!moduleAvailable(config.moduleAvailability, 'okr')) return empty;
  if (config.demoManagement) return data.okr?.portfolio ?? empty;
  try {
    const saved = data.user.role === 'ADMIN' ? localStorage.getItem('nama-okr-workspace-v1:' + data.organization.id) : null;
    const value: unknown = saved && JSON.parse(saved);
    if (portfolioIsValid(value)) return withoutProcessLinks(value);
  } catch {/* Browser storage unavailable. */}
  return empty;
}
