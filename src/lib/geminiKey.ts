import { useSyncExternalStore } from 'react';

/**
 * A visitor's own Gemini key. It lives only in this browser (localStorage), is never part of a saved trip,
 * and travels as a header on this app's own /api calls so the server can talk to Gemini for this one request.
 */
const STORE = 'easytrip-gemini-key';
const EVENT = 'easytrip-gemini-key-changed';
export const KEY_HEADER = 'x-gemini-key';

export const getGeminiKey = (): string => {
  try {
    return localStorage.getItem(STORE) ?? '';
  } catch {
    return '';
  }
};

export function setGeminiKey(key: string) {
  try {
    const k = key.trim();
    if (k) localStorage.setItem(STORE, k);
    else localStorage.removeItem(STORE);
  } catch {
    /* private mode: the key then lasts nothing, and the dialog says the call failed */
  }
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
};
export const useGeminiKey = () => useSyncExternalStore(subscribe, getGeminiKey, () => '');

/** Adds the key to this app's own API calls (same origin, under /api), and to nothing else. */
export function installKeyHeader() {
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const key = getGeminiKey();
    if (!key) return original(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = url.startsWith('http') ? (new URL(url).origin === location.origin ? new URL(url).pathname : '') : url;
    if (!path.startsWith('/api/')) return original(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(KEY_HEADER, key);
    return original(input, { ...init, headers });
  };
}
