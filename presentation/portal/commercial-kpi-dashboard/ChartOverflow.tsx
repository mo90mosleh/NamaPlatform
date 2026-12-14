import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal, ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import './ChartOverflow.css';

export function ChartOverflow({ anchorId, children, canPrevious, canNext, previous, next, remove, close }: {
  anchorId: string; children?: ReactNode; canPrevious: boolean; canNext: boolean;
  previous: () => void; next: () => void; remove: () => void; close: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useLayoutEffect(() => {
    const anchor = document.getElementById(anchorId), popover = panel.current;
    if (!anchor || !popover) return;
    function place() {
      if (!anchor || !popover) return;
      const a = anchor.getBoundingClientRect();
      const bounds = popover.getBoundingClientRect();
      const spaceBelow = innerHeight-a.bottom-8, spaceAbove = a.top-8;
      const above = spaceBelow < bounds.height && spaceAbove > spaceBelow;
      popover.style.left = Math.max(8, Math.min(innerWidth-bounds.width-8, a.right-bounds.width))+'px';
      popover.style.top = Math.max(8, Math.min(innerHeight-bounds.height-8, above ? a.top-bounds.height-6 : a.bottom+6))+'px';
    }
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !anchor?.contains(e.target) && !popover?.contains(e.target)) closeRef.current();
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation(); closeRef.current(); anchor?.focus();
      }
    }
    place(); popover.querySelector<HTMLElement>('select,button:not([disabled])')?.focus({preventScroll:true});
    const observer = new ResizeObserver(place);
    observer.observe(popover);
    observer.observe(anchor);
    window.addEventListener('resize',place);
    document.addEventListener('scroll',place,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',keys,true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize',place);
      document.removeEventListener('scroll',place,true);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',keys,true);
    };
  },[anchorId]);
  return createPortal(<div ref={panel} id={anchorId+'-popup'} dir="rtl" className="chart-overflow" role="group" aria-label="گزینه‌های نمودار">
    <div className="chart-overflow-title"><SlidersHorizontal size={16}/> تنظیمات نمودار</div>
    {children && <div className="chart-overflow-sizing">{children}</div>}
    <div className="chart-overflow-order" role="group" aria-label="جابه‌جایی نمودار">
      <small>جابه‌جایی</small>
      <button type="button" disabled={!canPrevious} onClick={previous}><ArrowUp size={15}/>قبلی</button>
      <button type="button" disabled={!canNext} onClick={next}><ArrowDown size={15}/>بعدی</button>
    </div>
    <div className="chart-overflow-danger">
      <button type="button" onClick={remove}><Trash2 size={16}/>حذف نمودار</button>
    </div>
  </div>,document.body);
}
