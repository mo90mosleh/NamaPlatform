import {useEffect,useRef,type PointerEvent as ReactPointer,type ReactNode} from 'react';

// Only visible slots change. Hidden widgets keep their original positions.
export function reorder<T extends {id:string}>(all:T[], visible:readonly string[],from:string,to:string){
  const ids=new Set(visible);
  const items=all.filter(w=>ids.has(w.id));
  const a=items.findIndex(w=>w.id===from), b=items.findIndex(w=>w.id===to);
  if(a<0||b<0||a===b||items.length!==visible.length)return all;
  items.splice(b,0,...items.splice(a,1));
  let i=0;
  return all.map(w=>ids.has(w.id)?items[i++]:w);
}

export function KpiDrag({id,disabled,children,drop,order}:{
  id:string;disabled:boolean;children:ReactNode;drop:(target:string)=>void;order:string;
}){
  const stop=useRef(()=>{});
  useEffect(()=>()=>stop.current(),[order,disabled]);
  if(disabled)return <div>{children}</div>;
  function start(e:ReactPointer<HTMLDivElement>){
    if(!e.isPrimary||e.button!==0)return;
    const handle=e.currentTarget, source=handle.closest<HTMLElement>('.kpi-monitor-card');
    const grid=source?.parentElement;
    if(!source||!grid)return;
    stop.current();
    const {clientX:x,clientY:y,pointerId}=e;
    let active=false, target:HTMLElement|null=null, timer=0, frame=0, px=x, py=y;
    const oldOpacity=source.style.opacity;
    let outline='';
    function mark(next:HTMLElement|null){
      if(target===next)return;
      if(target)target.style.outline=outline;
      target=next;
      if(target){outline=target.style.outline;target.style.outline='2px dashed currentColor';}
    }
    function track(){
      const el=document.elementFromPoint(px,py)?.closest<HTMLElement>('.kpi-monitor-card');
      mark(el&&el!==source&&el.parentElement===grid&&el.querySelector('[data-kpi-move]')?el:null);
    }
    const ghost=document.createElement('div');
    function tick(){
      if(!active)return;
      const rect=grid!.getBoundingClientRect();
      const dy=py>Math.min(innerHeight,rect.bottom)-32?10:py<Math.max(0,rect.top)+32?-10:0;
      if(dy){
        let scroller:HTMLElement|null=grid!;
        while(scroller&&!(scroller.scrollHeight>scroller.clientHeight&&/auto|scroll/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
        (scroller??window).scrollBy(0,dy);
        track();
      }
      frame=requestAnimationFrame(tick);
    }
    function activate(){
      active=true;
      source!.style.opacity='.55';
      ghost.textContent=handle.querySelector('h2')?.textContent??'';
      ghost.style.cssText='position:fixed;pointer-events:none;z-index:99999;background:white;color:#23483f;border-radius:8px;padding:8px;box-shadow:0 3px 14px #0003;max-width:45vw;direction:rtl;translate:-50% -120%';
      ghost.style.left=px+'px';ghost.style.top=py+'px';
      document.body.append(ghost);
      tick();
    }
    function move(ev:PointerEvent){
      if(ev.pointerId!==pointerId)return;
      px=ev.clientX;py=ev.clientY;
      if(!active&&Math.hypot(px-x,py-y)>6){
        if(ev.pointerType==='touch'){cancel();return;}
        activate();
      }
      if(!active)return;
      ghost.style.left=px+'px';ghost.style.top=py+'px';track();
    }
    function cancel(){
      active=false;clearTimeout(timer);cancelAnimationFrame(frame);
      mark(null);ghost.remove();source!.style.opacity=oldOpacity;
      handle.removeEventListener('pointermove',move);
      handle.removeEventListener('pointerup',finish);
      handle.removeEventListener('lostpointercapture',cancel);
      handle.removeEventListener('pointercancel',cancel);
      window.removeEventListener('keydown',key);window.removeEventListener('blur',cancel);
      if(handle.hasPointerCapture(pointerId))handle.releasePointerCapture(pointerId);
      stop.current=()=>{};
    }
    function key(ev:KeyboardEvent){if(ev.key==='Escape')cancel();}
    function finish(ev:PointerEvent){
      if(ev.pointerId!==pointerId)return;
      if(active){px=ev.clientX;py=ev.clientY;track();}
      const dest=target?.querySelector<HTMLElement>('[data-kpi-move]')?.dataset.kpiMove;
      cancel();if(dest)drop(dest);
    }
    handle.setPointerCapture(pointerId);
    stop.current=cancel;
    if(e.pointerType==='touch')timer=window.setTimeout(activate,350);
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',finish);
    handle.addEventListener('lostpointercapture',cancel);
    handle.addEventListener('pointercancel',cancel);
    window.addEventListener('keydown',key);window.addEventListener('blur',cancel);
  }
  return <div data-kpi-move={id} onPointerDown={start} title="برای جابه‌جایی، عنوان نمودار را بکشید"
    style={{touchAction:'none',cursor:'grab',userSelect:'none',WebkitTouchCallout:'none'}}>{children}</div>;
}
