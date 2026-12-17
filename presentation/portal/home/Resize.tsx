import { useRef, useEffect } from 'react';
import { Grip } from 'lucide-react';
import type { Widget } from './model';
type Size = Pick<Widget, 'width' | 'height'>;
export function Resize({
  w,
  preview,
  apply,
}: {
  w: Widget;
  preview: (s: Size | null) => void;
  apply: (s: Size) => void;
}) {
  const gesture = useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
    cols: number;
    size: Size;
  } | null>(null);
  function cancel() {
    gesture.current = null;
    preview(null);
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  return (
    <button
      className="home-resize"
      type="button"
      aria-label={'تغییر اندازه ' + w.title}
      data-tour="home-resize"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const card = e.currentTarget.closest<HTMLElement>('.home-card')!,
          grid = card.parentElement!,
          cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        gesture.current = {
          x: e.clientX,
          y: e.clientY,
          width: card.getBoundingClientRect().width,
          height: card.offsetHeight,
          cols,
          size: { width: w.width, height: w.height },
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        if (!g) return;
        const card = e.currentTarget.closest<HTMLElement>('.home-card')!,
          grid = card.parentElement!,
          gap = parseFloat(getComputedStyle(grid).columnGap),
          unit = (grid.clientWidth - gap * (g.cols - 1)) / g.cols;
        const width = [1, 2, 4]
          .filter((n) => n <= g.cols)
          .reduce(
            (a, b) =>
              Math.abs((unit + gap) * a - gap - (g.width + g.x - e.clientX)) <
              Math.abs((unit + gap) * b - gap - (g.width + g.x - e.clientX))
                ? a
                : b,
            1,
          );
        const height = [2, 3, 4].reduce(
          (a, b) =>
            Math.abs(a * 108 - 16 - (g.height + e.clientY - g.y)) <
            Math.abs(b * 108 - 16 - (g.height + e.clientY - g.y))
              ? a
              : b,
          2,
        );
        g.size = {
          width: (g.cols === 1
            ? w.width
            : g.cols === 2
              ? width === 2
                ? 4
                : w.width === 1
                  ? 1
                  : 2
              : width) as Widget['width'],
          height: height as Widget['height'],
        };
        preview(g.size);
      }}
      onPointerUp={() => {
        const g = gesture.current;
        if (g) {
          const s = g.size;
          cancel();
          apply(s);
        }
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
          return;
        }
        if (!e.key.startsWith('Arrow')) return;
        e.preventDefault();
        e.stopPropagation();
        const widths = [1, 2, 4] as const,
          heights = [2, 3, 4] as const;
        apply({
          width:
            widths[
              Math.max(
                0,
                Math.min(
                  2,
                  widths.indexOf(w.width) + (e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0),
                ),
              )
            ],
          height:
            heights[
              Math.max(
                0,
                Math.min(
                  2,
                  heights.indexOf(w.height) + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0),
                ),
              )
            ],
        });
      }}
    >
      <Grip size={16} />
    </button>
  );
}
