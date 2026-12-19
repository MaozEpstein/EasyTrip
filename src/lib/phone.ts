import { useEffect, useState } from 'react';
import { useApp } from '../store';

const NARROW = '(max-width: 767px)';

/**
 * True on a phone-sized screen, unless the person chose the computer view there. The computer view is the same page
 * as on a computer, scaled down by the browser: they can pinch to look closer.
 */
export function usePhone(): boolean {
  const mode = useApp((s) => s.viewMode);
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const q = window.matchMedia(NARROW);
    const on = () => setNarrow(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return narrow && mode === 'auto';
}

const PHONE_VIEWPORT = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content';
const DESKTOP_VIEWPORT = 'width=1280';

/** The computer view asks the browser for a wide page; the phone view goes back to the screen's own width. */
export function useViewport() {
  const mode = useApp((s) => s.viewMode);
  useEffect(() => {
    document.querySelector('meta[name="viewport"]')?.setAttribute('content', mode === 'desktop' ? DESKTOP_VIEWPORT : PHONE_VIEWPORT);
  }, [mode]);
}
