import { useEffect, useState } from 'react';

const HIDE_AFTER_MS = 3000;

/** Keeps the screen on and hides the pointer while a page is shown on a TV. Returns whether controls should show. */
export function useTvScreen(enabled: boolean) {
  const [controls, setControls] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      setControls(true);
      clearTimeout(timer);
      timer = setTimeout(() => setControls(false), HIDE_AFTER_MS);
    };
    wake();
    let lock: WakeLockSentinel | undefined;
    const keepOn = async () => {
      if (document.hidden) return;
      // Not supported everywhere, and refused on battery saver: the page still works.
      lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    };
    keepOn();
    window.addEventListener('pointermove', wake);
    window.addEventListener('keydown', wake);
    document.addEventListener('visibilitychange', keepOn);
    return () => {
      clearTimeout(timer);
      lock?.release().catch(() => undefined);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('keydown', wake);
      document.removeEventListener('visibilitychange', keepOn);
    };
  }, [enabled]);
  return controls;
}
