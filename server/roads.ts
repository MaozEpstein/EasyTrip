import { knownRoad, rememberRoad, roadKey, travelPairs, type Road } from '../shared/plan';
import type { Trip } from '../shared/types';

/**
 * Real driving routes between two points, from the public OSRM demo server.
 * That server is for light use only (one request a second, no uptime promise): fine for local
 * development, and a product needs its own routing service. Everything here degrades to "unknown",
 * and the board then shows its straight-line estimate.
 */
const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const HOST = 'https://router.project-osrm.org';
const GAP_MS = 1100;

type Point = { lat: number; lng: number };
export type { Road };

const inFlight = new Map<string, Promise<Road | null>>();
/** Pairs with no route (an island, the sea) or a failed lookup: not asked again for a while. */
const failedUntil = new Map<string, number>();
let queue: Promise<unknown> = Promise.resolve();
let downUntil = 0;

const valid = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

async function ask(a: Point, b: Point): Promise<Road | null> {
  if (downUntil > Date.now()) return null;
  try {
    const url = `${HOST}/route/v1/driving/${a.lng.toFixed(5)},${a.lat.toFixed(5)};${b.lng.toFixed(5)},${b.lat.toFixed(5)}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) downUntil = Date.now() + 60_000;
      return null;
    }
    const route = (await res.json())?.routes?.[0];
    if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) return null;
    // The shape of the road, thinned out: enough to draw it, light enough to send.
    const coords: unknown[] = Array.isArray(route.geometry?.coordinates) ? route.geometry.coordinates : [];
    const step = Math.max(1, Math.ceil(coords.length / 300));
    const line = coords
      .filter((_, i) => i % step === 0 || i === coords.length - 1)
      .flatMap((c) => (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) ? [[+Number(c[0]).toFixed(5), +Number(c[1]).toFixed(5)] as [number, number]] : []));
    return { km: route.distance / 1000, minutes: route.duration / 60, ...(line.length > 1 && { line }) };
  } catch {
    downUntil = Date.now() + 60_000;
    return null;
  }
}

export function roadBetween(a: Point, b: Point): Promise<Road | null> {
  if (!valid(a) || !valid(b)) return Promise.resolve(null);
  const known = knownRoad(a, b);
  if (known) return Promise.resolve(known);
  const key = roadKey(a, b);
  if ((failedUntil.get(key) ?? 0) > Date.now()) return Promise.resolve(null);
  const running = inFlight.get(key);
  if (running) return running;
  const job = (queue = queue.then(async () => {
    const road = await ask(a, b);
    if (road) rememberRoad(a, b, road);
    else failedUntil.set(key, Date.now() + 10 * 60_000);
    await new Promise((r) => setTimeout(r, GAP_MS));
    return road;
  })) as Promise<Road | null>;
  inFlight.set(key, job);
  void job.finally(() => inFlight.delete(key));
  return job;
}

/**
 * Looks up the routes a trip shows, so the AI reads real travel times. Waits a bounded time:
 * whatever is not back by then stays an estimate for this turn and is ready for the next.
 */
export async function warmRoads(trip: Trip, waitMs = 6000): Promise<void> {
  const jobs = travelPairs(trip).slice(0, 40).map(([a, b]) => roadBetween(a, b));
  if (!jobs.length) return;
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, waitMs))]);
}
