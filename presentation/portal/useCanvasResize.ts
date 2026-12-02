import {useEffect, type RefObject} from 'react';
import {useReactFlow} from '@xyflow/react';

export function useCanvasResize(container: RefObject<HTMLDivElement | null>) {
  const flow = useReactFlow();

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let width = element.clientWidth;
    let height = element.clientHeight;

    const observer = new ResizeObserver(() => {
      const nextWidth = element.clientWidth;
      const nextHeight = element.clientHeight;
      if (!nextWidth || !nextHeight) return;
      if (width && height && (width !== nextWidth || height !== nextHeight) && flow.viewportInitialized) {
        const viewport = flow.getViewport();
        // Keep the same point centered without changing the user's zoom.
        void flow.setViewport({
          x: viewport.x + (nextWidth - width) / 2,
          y: viewport.y + (nextHeight - height) / 2,
          zoom: viewport.zoom,
        });
      }
      width = nextWidth;
      height = nextHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [container, flow]);
}
