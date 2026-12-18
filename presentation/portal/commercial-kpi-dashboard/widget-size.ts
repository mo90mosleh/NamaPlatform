import type {Widget} from './model';
export const widths = ['small','normal','wide'] as const;
export const heights = ['compact','normal','tall'] as const;
export const spans = {small:1,normal:2,wide:4};
export const pixels = {compact:208,normal:280,tall:368};
export function widgetSize(w: Widget) {
  return {
    width:w.width && widths.includes(w.width) ? w.width : w.family==='card'?'small':'normal',
    height:w.height && heights.includes(w.height) ? w.height : w.family==='card'?'compact':'normal'
  } as const;
}
export function nearest<T>(values:readonly T[], distance:(value:T)=>number) {
  return values.reduce((a,b)=>distance(a)<=distance(b)?a:b);
}
