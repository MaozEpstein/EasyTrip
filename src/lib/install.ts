import { useEffect, useState } from 'react';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  // The browser offers installation once, as an event; it is kept until the person asks.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    saved = e as InstallEvent;
    tell();
  });
  window.addEventListener('appinstalled', () => {
    saved = null;
    tell();
  });
  // The service worker is what lets the browser treat the page as an app. Not while developing: it would cache old code.
  if ('serviceWorker' in navigator && import.meta.env.PROD && !import.meta.env.VITE_DEMO) window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const onIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * What the menu can offer: install with one tap (Android and desktop Chrome/Edge), instructions (iPhone, where the
 * browser has no such button), or nothing (already installed, or a browser that cannot).
 */
export function useInstall(): { kind: 'prompt' | 'ios' | null; install: () => void } {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const kind = standalone() ? null : saved ? 'prompt' : onIos() ? 'ios' : null;
  return {
    kind,
    install: () => {
      if (!saved) return;
      const e = saved;
      saved = null;
      void e.prompt().finally(tell);
    },
  };
}
