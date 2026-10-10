import { useSyncExternalStore } from 'react';

// Whether the KSF Guide panel is open. It lives outside the dashboard's components so a redraw of
// the page (a window resize, a phone turned sideways) does not close the Guide on the person.
let open = false;
const listeners = new Set<() => void>();

export const setGuideOpen = (value: boolean) => {
  open = value;
  listeners.forEach((notify) => notify());
};

export const useGuideOpen = (): boolean =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    () => open,
  );
