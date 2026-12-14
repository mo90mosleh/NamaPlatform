import { useRef, type PointerEvent } from 'react';
import { Grip } from 'lucide-react';
import type { Widget } from './model';
import './ResizeWidget.css';

type Size = Pick<Widget, 'width' | 'height'>;
const widths = ['small', 'normal', 'wide'] as const;
const heights = ['compact', 'normal', 'tall'] as const;
function step<T>(items: readonly T[], value: T, by: number) {
  return items[Math.max(0, Math.min(items.length - 1, items.indexOf(value) + by))];
}

export function ResizeHandle({ widget, update }: { widget: Widget; update: (size: Size) => void }) {
  const grip = useRef<{ x: number; y: number; right: boolean } | null>(null);
  function finish(e: PointerEvent<HTMLButtonElement>) {
    const start = grip.current;
    grip.current = null;
    if (!start) return;
    const dx = (e.clientX - start.x) * (start.right ? -1 : 1);
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 28 && Math.abs(dy) < 28) return;
    update({
      ...(Math.abs(dx) >= 28 ? { width: step(widths, widget.width ?? (widget.family === 'card' ? 'small' : 'normal'), Math.sign(dx)) } : {}),
      ...(Math.abs(dy) >= 28 ? { height: step(heights, widget.height ?? (widget.family === 'card' ? 'compact' : 'normal'), Math.sign(dy)) } : {}),
    });
  }
  return <button type="button" className="review-resize-grip" aria-label="تغییر اندازه نمودار"
    title="برای تغییر اندازه بکشید؛ با صفحه‌کلید از کلیدهای جهت استفاده کنید."
    onPointerDown={(e) => {
      if (e.button !== 0) return;
      grip.current = { x: e.clientX, y: e.clientY, right: getComputedStyle(e.currentTarget).direction === 'rtl' };
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerUp={finish} onPointerCancel={() => { grip.current = null; }}
    onKeyDown={(e) => {
      if (!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key)) return;
      e.preventDefault();
      const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        update({ height: step(heights, widget.height ?? (widget.family === 'card' ? 'compact' : 'normal'), e.key === 'ArrowDown' ? 1 : -1) });
      else update({ width: step(widths, widget.width ?? (widget.family === 'card' ? 'small' : 'normal'), (e.key === 'ArrowRight') !== rtl ? 1 : -1) });
    }}><Grip size={14} aria-hidden="true" /></button>;
}

export function ResizeOptions({ widget, update }: { widget: Widget; update: (size: Size) => void }) {
  return <div className="review-resize-options">
    <label>عرض نمودار<select value={widget.width ?? ''} onChange={(e) => update({ width: (e.target.value || undefined) as Widget['width'] })}>
      <option value="">پیش‌فرض</option><option value="small">کوچک</option><option value="normal">متوسط</option><option value="wide">تمام عرض</option>
    </select></label>
    <label>ارتفاع نمودار<select value={widget.height ?? ''} onChange={(e) => update({ height: (e.target.value || undefined) as Widget['height'] })}>
      <option value="">پیش‌فرض</option><option value="compact">کوتاه</option><option value="normal">متوسط</option><option value="tall">بلند</option>
    </select></label>
  </div>;
}
