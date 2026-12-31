import { useLayoutEffect, useRef } from 'react';

/** Scales an element up or down so it fills the screen without scrolling (TV mode). */
export function useFitScale(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    // offsetWidth/Height ignore the transform, so this can't feed back on itself.
    const fit = () => {
      const scale = Math.min((window.innerHeight * 0.94) / el.offsetHeight, (window.innerWidth * 0.95) / el.offsetWidth);
      el.style.transform = `scale(${Math.min(3, scale)})`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
      el.style.transform = '';
    };
  }, [enabled]);
  return ref;
}
