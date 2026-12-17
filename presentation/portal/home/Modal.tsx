import { useEffect, useRef, type ComponentProps } from 'react';
import { Modal as NamaModal } from '../Modal';
export function HomeModal(props: ComponentProps<typeof NamaModal>) {
  const trigger = useRef(
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : document.querySelector('[data-tour="home-personalize"]'),
  );
  useEffect(
    () => () => {
      const el = trigger.current;
      if (el instanceof HTMLElement && el.isConnected)
        requestAnimationFrame(() => el.focus({ preventScroll: true }));
    },
    [],
  );
  return <NamaModal {...props} />;
}
