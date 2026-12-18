import { currentPath, go } from '../ui';
import { routeRegistry } from './router';
import { tasks, available, target, type Access } from './tasks';
import { authorizedContext } from './personal';

export function activeContext() {
  const wizard = document.querySelector<HTMLElement>('[data-tour="excel"]');
  const visible = (id: string) => Boolean(document.querySelector(target(id))?.getClientRects().length);
  const targets = [
    ['level-list', 'levels'],
    ['position-level', 'level-assignment'],
    ['add-position', 'position'],
    ['add-unit', 'unit'],
    ['person-positions', 'people'],
    ['add-person', 'people'],
    ['kpi-definition', 'create-kpi'],
    ['single-choice', 'actual'],
    ['chart-focus', 'explore'],
    ['architecture-controls', 'architecture'],
    ['apqc-cards', 'apqc'],
    ['process-tabs', 'process'],
    ['kpi-charts', 'charts'],
    ['kpi-entry', 'profiles'],
    ['okr-goals', 'okr'],
    ['accounts', 'accounts'],
    ['grants', 'grants'],
    ['settings', 'settings'],
    ['documents', 'documents'],
    ['builder', 'builder'],
    ['dashboard-find', 'home'],
  ];
  const tab = new URLSearchParams(location.hash.split('?')[1] || location.search).get('tab');
  const fallback = visible('kpi-tabs')
    ? tab === 'power-bi'
      ? 'bi'
      : tab === 'profiles'
        ? 'profiles'
        : 'charts'
    : visible('okr-tabs')
      ? tab === 'monitor'
        ? 'progress'
        : 'okr'
      : undefined;
  const dialog = document.querySelector('dialog[open]');
  return {
    excel: wizard ? Number(wizard.dataset.step) : undefined,
    dialog: dialog ? targets.find(([id]) => dialog.querySelector(target(id)) && visible(id))?.[1] : undefined,
    tab: targets.find(([id]) => visible(id))?.[1] ?? fallback,
  };
}
export async function freshAccess(
  access: Access,
  auth?: Awaited<ReturnType<typeof authorizedContext>>,
): Promise<Access> {
  if (!window.__PORTAL_CONFIG__.accountLifecycle) return access;
  const current = auth ?? (await authorizedContext());
  const modules = new Set(access.modules);
  if (!current.admin && current.personId) {
    if (!current.data.access?.view_okr) modules.delete('okr');
    if (!current.data.access?.view_reports) modules.delete('reports');
  }
  return { ...access, admin: access.admin && current.admin, modules };
}
function waitForTarget(id: string, path: string, interactive = true) {
  return new Promise<HTMLElement>((resolve, reject) => {
    const finish = (node?: HTMLElement) => {
      clearTimeout(timer);
      observer.disconnect();
      if (node) resolve(node);
      else reject(Error('ابتدا پیش‌نیازهای این بخش را بررسی کنید.'));
    };
    const check = () => {
      if (currentPath() !== path) return finish();
      const node = Array.from(document.querySelectorAll<HTMLElement>(target(id))).find(
        (el) => el.getClientRects().length,
      );
      if (node?.getClientRects().length && (!interactive || !node.matches(':disabled'))) finish(node);
    };
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => finish(), 6000);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'class', 'open', 'aria-expanded'],
    });
    check();
  });
}
// Only these non-mutating controls can be activated. No selector or URL from model output.
const controls = new Set([
  'chart-positions',
  'chart-diagram',
  'edit-chart',
  'tab-units',
  'tab-people',
  'tab-positions',
  'tab-levels',
  'new-kpi',
  'kpi-entry',
  'bulk-tab',
  'single-tab',
]);
export async function navigateTask(id: string, access: Access, tour: boolean) {
  const task = tasks.find((t) => t.id === id);
  if (!task || !available(task, await freshAccess(access)))
    throw Error('این کار در دسترسی فعلی شما مجاز نیست.');
  const destination = routeRegistry[task.route].path,
    path = destination.split('?')[0];
  go(destination);
  for (const key of task.open ?? []) {
    if (!controls.has(key)) throw Error('کنترل ناشناخته');
    const node = await waitForTarget(key, path);
    if (!node.matches('[aria-expanded=true],[aria-checked=true],[aria-pressed=true],.active')) node.click();
  }
  const node = await waitForTarget(task.steps[0][0], path, false);
  if (tour && task.id !== 'fold')
    await Promise.all(task.steps.slice(1).map(([id]) => waitForTarget(id, path, false)));
  if (tour) window.dispatchEvent(new CustomEvent('nama:tour-request', { detail: task.id }));
  else {
    node.scrollIntoView({ block: 'center' });
    node.focus({ preventScroll: true });
  }
}
