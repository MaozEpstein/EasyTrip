// "My trips" kept in this browser, for the places that have no server of their own (the public site, the demo).
// On a machine that runs the full app the trips are files on that machine, and nothing here is used.
// A trip saved here stays on this device only: nobody else sees it, and clearing the browser's data removes it.
import { normalizeTrip } from '../../shared/reducer';
import { outlineOf } from '../../shared/outline';
import type { Trip } from '../../shared/types';

const KEY = 'autoroute-my-trips';
interface Stored {
  title: string;
  savedAt: string;
  trip: Trip;
}
const read = (): Record<string, Stored> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
const summary = (id: string, s: Stored) => ({ id, title: s.title, savedAt: s.savedAt, days: s.trip.daysCount, places: Object.keys(s.trip.places).length, destination: s.trip.destination, family: s.trip.family ?? null, outline: outlineOf(s.trip), local: true });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Answers the /api/my-trips calls from the browser's own storage. */
export async function localTripsRoute(method: string, id: string | null, body: unknown): Promise<Response> {
  const all = read();
  if (method === 'GET' && !id) return json(Object.entries(all).map(([k, v]) => summary(k, v)).sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
  if (method === 'GET' && id) {
    const s = Object.hasOwn(all, id) ? all[id] : null;
    return s ? json({ trip: normalizeTrip(s.trip), title: s.title }) : json({ error: 'No such trip' }, 404);
  }
  if (method === 'DELETE' && id) {
    if (!Object.hasOwn(all, id)) return json({ error: 'No such trip' }, 404);
    delete all[id];
    localStorage.setItem(KEY, JSON.stringify(all));
    return json({ ok: true });
  }
  if (method === 'PUT') {
    const { id: given, title, trip } = (body ?? {}) as { id?: string; title?: string; trip?: Trip };
    if (!trip || typeof trip !== 'object' || !trip.places || !Array.isArray(trip.days)) return json({ error: 'Bad request' }, 400);
    const clean = normalizeTrip(trip);
    if (clean.daysCount === 0 && Object.keys(clean.places).length === 0) return json({ error: 'The trip is empty' }, 400);
    const name = (typeof title === 'string' && title.trim()) || clean.title || clean.destination || 'טיול ללא שם';
    const key = given && Object.hasOwn(all, given) ? given : `tl-${Math.random().toString(36).slice(2, 10)}`;
    const stored: Stored = { title: name.slice(0, 120), savedAt: new Date().toISOString(), trip: clean };
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...all, [key]: stored }));
    } catch {
      return json({ error: 'The browser has no room left' }, 507);
    }
    return json(summary(key, stored));
  }
  return json({ error: 'Bad request' }, 400);
}

/** Wraps fetch: when the server cannot keep trips (it says so in /api/health), they are kept in this browser instead. */
export function installLocalTrips() {
  const real = window.fetch.bind(window);
  let local: Promise<boolean> | null = null;
  const isLocal = () =>
    (local ??= real('/api/health')
      .then((r) => r.json())
      .then((h: { saving?: boolean; demo?: boolean }) => h.saving === false || Boolean(h.demo))
      .catch(() => false));
  window.fetch = async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, location.href);
    const m = url.origin === location.origin && /^\/api\/my-trips(?:\/([\w-]+))?$/.exec(url.pathname);
    if (!m || !(await isLocal())) return real(input, init);
    let body: unknown = null;
    try {
      body = init?.body ? JSON.parse(String(init.body)) : null;
    } catch {
      /* not JSON */
    }
    return localTripsRoute((init?.method ?? 'GET').toUpperCase(), m[1] ?? null, body);
  };
}
