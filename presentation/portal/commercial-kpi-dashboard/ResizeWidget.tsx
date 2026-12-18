import { useEffect, useRef, type PointerEvent } from 'react';
import { Grip } from 'lucide-react';
import type { Widget } from './model';
import './ResizeWidget.css';

type Size = Pick<Widget, 'width' | 'height'>;
import {heights,widths,pixels,spans,nearest,widgetSize} from './widget-size';
function step<T>(items: readonly T[], value: T, by: number) {
  return items[Math.max(0, Math.min(items.length - 1, items.indexOf(value) + by))];
}

export function ResizeHandle({ widget, update }: { widget: Widget; update: (size: Size) => void }) {
  const cleanup = useRef(()=>{});
  useEffect(()=>()=>cleanup.current(),[]);
  const initial=widgetSize(widget);
  function start(e:PointerEvent<HTMLButtonElement>){
    if(e.button!==0 || !e.isPrimary)return;
    const handle=e.currentTarget, card=handle.closest<HTMLElement>('.review-resizable-card')!;
    const grid=card.parentElement!, box=card.getBoundingClientRect();
    const css=getComputedStyle(grid), columns=css.gridTemplateColumns.split(' ').length;
    const gap=parseFloat(css.columnGap)||0, unit=(grid.clientWidth+gap)/columns;
    const sign=css.direction==='rtl'?-1:1, x=e.clientX, y=e.clientY, id=e.pointerId;
    let size=initial, frame=0, dx=0, dy=0;
    function draw(){
      frame=0;
      const width=columns===4?nearest(widths,w=>Math.abs(unit*spans[w]-gap-box.width-dx)):initial.width;
      const height=nearest(heights,h=>Math.abs(pixels[h]-box.height-dy));
      size={width,height};
      card.dataset.width=width;
      card.style.height=pixels[height]+'px';
      const rect=card.getBoundingClientRect();
      let aligned=false;
      for(const peer of grid.children){
        if(peer!==card && Math.abs(peer.getBoundingClientRect().bottom-rect.bottom)<1)aligned=true;
      }
      card.dataset.resizePreview=aligned?'aligned':'active';
    }
    function move(ev:globalThis.PointerEvent){
      if(ev.pointerId!==id)return;
      dx=(ev.clientX-x)*sign;dy=ev.clientY-y;
      if(!frame)frame=requestAnimationFrame(draw);
    }
    function stop(){
      cancelAnimationFrame(frame);
      card.dataset.width=initial.width;card.style.height=pixels[initial.height]+'px';
      delete card.dataset.resizePreview;
      handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);
      handle.removeEventListener('pointercancel',stop);handle.removeEventListener('lostpointercapture',stop);
      window.removeEventListener('keydown',key);window.removeEventListener('blur',stop);
      if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
      cleanup.current=()=>{};
    }
    function finish(ev:globalThis.PointerEvent){
      if(ev.pointerId!==id)return;
      move(ev);cancelAnimationFrame(frame);draw();stop();
      if(size.width!==initial.width||size.height!==initial.height)update(size);
    }
    function key(ev:KeyboardEvent){if(ev.key==='Escape')stop();}
    cleanup.current();cleanup.current=stop;
    handle.setPointerCapture(id);
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);
    handle.addEventListener('pointercancel',stop);handle.addEventListener('lostpointercapture',stop);
    window.addEventListener('keydown',key);window.addEventListener('blur',stop);draw();
  }
  return <button type="button" className="review-resize-grip" aria-label="تغییر اندازه نمودار"
    title="برای تغییر اندازه بکشید یا از کلیدهای جهت استفاده کنید." onPointerDown={start}
    onKeyDown={(e) => {
      if (!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key)) return;
      e.preventDefault();
      const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        update({ height: step(heights, initial.height, e.key === 'ArrowDown' ? 1 : -1) });
      else update({ width: step(widths, initial.width, (e.key === 'ArrowRight') !== rtl ? 1 : -1) });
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
