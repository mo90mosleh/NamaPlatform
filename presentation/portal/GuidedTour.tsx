import { AssistanceButton } from './AssistanceButton';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CircleHelp, X, ArrowLeft, ArrowRight } from 'lucide-react';
import { currentPath, number, pageScroll, scrollPage } from './ui';
import type { TourStep } from './tour-steps';
type Rect = { top: number; left: number; width: number; height: number };
function tourTarget(selector: string) {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return nodes.find((el) => el.getClientRects().length) ?? nodes[0];
}
export function GuidedTour() {
  const [steps, setSteps] = useState<TourStep[] | null>(null),
    [index, setIndex] = useState(0),
    [rect, setRect] = useState<Rect | null>(null),
    [position, setPosition] = useState({ top: 80, left: 16 }),
    [notice, setNotice] = useState('');
  const panel = useRef<HTMLDivElement>(null),
    next = useRef<HTMLButtonElement>(null),
    savedDetails = useRef(new Map<HTMLDetailsElement, boolean>()),
    startPath = useRef(''),
    previousFocus = useRef<HTMLElement | null>(null);
  const close = () => {
    setSteps(null);
    setRect(null);
  };
  useEffect(() => {
    const route = () => {
      setSteps(null);
      setNotice('');
    };
    window.addEventListener('hashchange', route);
    window.addEventListener('popstate', route);
    window.addEventListener('orgdocs:route', route);
    return () => {
      window.removeEventListener('hashchange', route);
      window.removeEventListener('popstate', route);
      window.removeEventListener('orgdocs:route', route);
    };
  }, []);
  useEffect(() => {
    const request = (event: Event) => launch((event as CustomEvent).detail);
    window.addEventListener('nama:tour-request', request);
    return () => window.removeEventListener('nama:tour-request', request);
  }, []);
  async function launch(taskId?: string) {
    const path = currentPath();
    // Route chunks and permission-dependent forms can mount after the launcher.
    if (document.querySelector('.nama-loading,[aria-busy="true"]')) {
      await new Promise<void>((resolve) => {
        const done = () => {
          observer.disconnect();
          clearTimeout(timer);
          resolve();
        };
        const observer = new MutationObserver(() => {
          if (!document.querySelector('.nama-loading,[aria-busy="true"]')) done();
        });
        const timer = setTimeout(done, 1500);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['aria-busy', 'class'],
        });
      });
    }
    let tourSteps;
    try {
      ({ tourSteps } = await import('./tour-steps'));
    } catch {
      setNotice('دریافت راهنما انجام نشد؛ دوباره تلاش کنید.');
      return;
    }
    if (path !== currentPath()) return;
    const { tasks, taskTour } = await import('./namayar/tasks');
    const task = tasks.find((t) => t.id === taskId);
    const activeWizard = document.querySelector('[data-tour="excel"]');
    const wizard = activeWizard && tasks.find((t) => t.id === 'excel');
    const available = (
      task
        ? taskTour(task)
        : wizard
          ? taskTour(wizard)
          : tourSteps(
              document.querySelector('.demo-login-form') ? '/login' : path,
              Boolean(document.querySelector('.layout-shell[data-role="ADMIN"]')),
            )
    ).filter((s) => {
      const el = tourTarget(s.selector);
      if (!el) return false;
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) return true;
      let details = el.closest('details');
      while (details) {
        const summary = details.querySelector(':scope > summary')?.getBoundingClientRect();
        if (summary && summary.width > 0 && summary.height > 0) return true;
        details = details.parentElement?.closest('details') ?? null;
      }
      return false;
    });
    if (!available.length) {
      setNotice('پس از بارگذاری محتوای صفحه، راهنما را باز کنید.');
      return;
    }
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    startPath.current = currentPath();
    setNotice('');
    setIndex(0);
    setSteps(available);
  }
  useEffect(() => {
    if (!steps) return;
    window.dispatchEvent(new Event('nama:tour-start'));
    const roots = ['app', 'feedback-mount']
        .map((id) => document.getElementById(id))
        .filter((e): e is HTMLElement => Boolean(e)),
      states = roots.map((r) => r.inert),
      previous = previousFocus.current,
      scroll = pageScroll(),
      overflow = document.body.style.overflow;
    roots.forEach((r) => (r.inert = true));
    document.body.style.overflow = 'hidden';
    return () => {
      window.dispatchEvent(new Event('nama:tour-end'));
      roots.forEach((r, i) => (r.inert = states[i]));
      document.body.style.overflow = overflow;
      savedDetails.current.forEach((open, node) => {
        if (node.isConnected) node.open = open;
      });
      savedDetails.current.clear();
      requestAnimationFrame(() => {
        if (currentPath() === startPath.current) {
          scrollPage(scroll.x, scroll.y);
          previous?.isConnected && previous.focus({ preventScroll: true });
        }
      });
    };
  }, [Boolean(steps)]);
  useLayoutEffect(() => {
    if (!steps) return;
    const target = tourTarget(steps[index].selector);
    if (!target) {
      if (index + 1 < steps.length) setIndex(index + 1);
      else close();
      return;
    }
    savedDetails.current.forEach((open, node) => {
      if (node.isConnected && !node.contains(target)) node.open = open;
    });
    let parent: Element | null = target;
    while (parent) {
      if (parent instanceof HTMLDetailsElement) {
        if (!savedDetails.current.has(parent)) savedDetails.current.set(parent, parent.open);
        parent.open = true;
      }
      parent = parent.parentElement;
    }
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!target.isConnected) return;
        const r = target.getBoundingClientRect(),
          left = Math.max(8, r.left - 7),
          top = Math.max(
            8,
            target.closest('.topbar,dialog')
              ? 0
              : (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0),
            r.top - 7,
          );
        setRect({
          left,
          top,
          width: Math.max(0, Math.min(innerWidth - 8, r.right + 7) - left),
          height: Math.max(0, Math.min(innerHeight - 8, r.bottom + 7) - top),
        });
      });
    };
    const initial = requestAnimationFrame(() => {
      target.scrollIntoView({
        block: target.getBoundingClientRect().height > innerHeight * 0.7 ? 'start' : 'center',
        inline: 'nearest',
        behavior: 'instant',
      });
      update();
      next.current?.focus({ preventScroll: true });
    });
    const observer = new ResizeObserver(update);
    observer.observe(target);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(initial);
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [steps, index]);
  useLayoutEffect(() => {
    if (!rect || !panel.current) return;
    const w = panel.current.offsetWidth,
      h = panel.current.offsetHeight,
      below = rect.top + rect.height + 14,
      above = rect.top - h - 14;
    setPosition({
      left: Math.max(12, Math.min(innerWidth - w - 12, rect.left + rect.width / 2 - w / 2)),
      top: Math.max(12, Math.min(innerHeight - h - 12, below + h <= innerHeight - 12 ? below : above)),
    });
  }, [rect, index]);
  function keys(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.key === 'Tab') {
      const buttons = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled)');
      if (!buttons?.length) return;
      e.preventDefault();
      const current = [...buttons].indexOf(document.activeElement as HTMLElement),
        n = (current + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
      buttons[n].focus();
    }
  }
  return createPortal(
    <div data-feedback-ui="true" data-tour-ui="true">
      <AssistanceButton>
        <button
          className="tour-launcher"
          aria-label="راهنمای این صفحه"
          title="راهنمای این صفحه"
          disabled={Boolean(steps)}
          onClick={() => void launch()}
        >
          <CircleHelp size={24} />
        </button>
      </AssistanceButton>
      {notice && (
        <div className="tour-notice" role="status">
          {notice}
          <button className="icon-button" aria-label="بستن پیام راهنما" onClick={() => setNotice('')}>
            <X size={15} />
          </button>
        </div>
      )}
      {steps &&
        createPortal(
          <div
            className="guided-tour"
            data-tour-dialog="true"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-title"
            aria-describedby="tour-description"
            onKeyDown={keys}
          >
            {rect && (
              <div
                className="tour-spotlight"
                style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
              />
            )}
            <div ref={panel} className="tour-popover" style={position}>
              <div className="tour-top">
                <span>
                  گام {number.format(index + 1)} از {number.format(steps.length)}
                </span>
                <button className="icon-button" aria-label="بستن راهنمای صفحه" onClick={close}>
                  <X size={19} />
                </button>
              </div>
              <div aria-live="polite">
                <h2 id="tour-title">{steps[index].title}</h2>
                <p id="tour-description">{steps[index].text}</p>
              </div>
              <div className="tour-progress" aria-hidden="true">
                <span style={{ width: ((index + 1) / steps.length) * 100 + '%' }} />
              </div>
              <div className="tour-actions">
                <button className="text-button" onClick={() => setIndex(0)}>
                  از ابتدا
                </button>
                <button className="secondary" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
                  <ArrowRight size={15} />
                  قبلی
                </button>
                <button
                  ref={next}
                  className="primary"
                  onClick={() => (index === steps.length - 1 ? close() : setIndex((i) => i + 1))}
                >
                  {index === steps.length - 1 ? 'پایان راهنما' : 'بعدی'}
                  <ArrowLeft size={15} />
                </button>
              </div>
            </div>
          </div>,
          document.querySelector('dialog[open]') ?? document.body,
        )}
    </div>,
    document.body,
  );
}
