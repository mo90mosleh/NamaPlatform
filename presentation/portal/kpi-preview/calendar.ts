// Keep the shared picker in its form, but lift the open calendar above scroll containers.
export function positionCalendars() {
  let active: HTMLDetailsElement | undefined;
  function place() {
    const box = active?.querySelector<HTMLElement>('.jalali-calendar');
    if (!box || !active?.open) return;
    const r = active.querySelector('summary')!.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, r.right - box.offsetWidth));
    const bottom = document.getElementById('main')!.getBoundingClientRect().bottom;
    const top =
      r.bottom + box.offsetHeight + 6 < bottom ? r.bottom + 4 : Math.max(6, r.top - box.offsetHeight - 4);
    Object.assign(box.style, { left: left + 'px', top: top + 'px' });
  }
  function toggle(e: Event) {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.matches('.kpi-date-picker')) return;
    const box = d.querySelector<HTMLElement>('.jalali-calendar')!;
    if (!d.open) {
      box.hidePopover?.();
      if (active === d) active = undefined;
      return;
    }
    if (active && active !== d) active.open = false;
    active = d;
    box.popover = 'manual';
    box.showPopover?.();
    place();
  }
  function outside(e: Event) {
    if (active && !active.contains(e.target as Node)) active.open = false;
  }
  document.addEventListener('toggle', toggle, true);
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('resize', place);
  document.addEventListener('scroll', place, true);
}
