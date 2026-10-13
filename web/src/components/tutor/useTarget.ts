import { useEffect, useRef, useState } from 'react';
import { targetSelector } from './targets';

export interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const isVisible = (el: HTMLElement): boolean => {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
};

// The first visible element carrying data-tour="<id>".
export const findTarget = (id: string): HTMLElement | null => {
  try {
    const all = document.querySelectorAll<HTMLElement>(targetSelector(id));
    for (const el of Array.from(all)) if (isVisible(el)) return el;
  } catch { /* a bad selector must never break the app */ }
  return null;
};

const same = (a: TargetRect | null, b: TargetRect | null) =>
  a === b || (!!a && !!b && Math.abs(a.top - b.top) < 1 && Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1);

const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

// Watches for the real element of a step: pages render late, so it looks again on a short timer,
// on resize/scroll and when the page changes. `stepKey` restarts the search for each step.
export const useTarget = (targetId: string | undefined, stepKey: string, enabled: boolean) => {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [notFound, setNotFound] = useState(false);
  const scrolledFor = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setEl(null);
    setRect(null);
    setNotFound(false);
    scrolledFor.current = null;
    if (!enabled || !targetId) return;

    let stopped = false;
    const started = Date.now();

    const measure = () => {
      if (stopped) return;
      const found = findTarget(targetId);
      setEl((prev) => (prev === found ? prev : found));
      if (found) {
        if (scrolledFor.current !== found) {
          scrolledFor.current = found;
          const r0 = found.getBoundingClientRect();
          const inView = r0.top >= 0 && r0.bottom <= window.innerHeight;
          if (!inView) {
            try { found.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch { /* ignore */ }
          }
        }
        const r = found.getBoundingClientRect();
        const next = { top: r.top, left: r.left, width: r.width, height: r.height };
        setRect((prev) => (same(prev, next) ? prev : next));
        setNotFound(false);
      } else {
        setRect(null);
        if (Date.now() - started > 4000) setNotFound(true);
      }
    };

    measure();
    const timer = window.setInterval(measure, 250);
    let raf = 0;
    const onMove = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => { raf = 0; measure(); });
    };
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [targetId, stepKey, enabled]);

  return { el, rect, notFound };
};
