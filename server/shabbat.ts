/**
 * Candle-lighting and Shabbat-end times, from the Hebcal public calendar (free, no key).
 * Only the place and the dates of a trip are sent: nothing about who travels.
 */
import { zoneOf } from '../shared/zone';
import { rememberRest, restNeeds, spansFromCalendar, type RestNeed, type RestSpan } from '../shared/shabbat';
import type { Trip } from '../shared/types';

const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const asked = new Map<string, Promise<RestSpan[] | null>>();

/** Israel keeps one day of a holiday; elsewhere two. */
const inIsrael = (lat: number, lng: number) => lat >= 29.4 && lat <= 33.4 && lng >= 34.2 && lng <= 35.9;

export function restSpans(need: Omit<RestNeed, 'key'>): Promise<RestSpan[] | null> {
  const key = `${need.lat.toFixed(1)},${need.lng.toFixed(1)}|${need.start}|${need.end}|${need.out}`;
  let hit = asked.get(key);
  if (!hit) {
    hit = (async () => {
      let tzid: string;
      try {
        tzid = zoneOf(need.lat, need.lng);
      } catch {
        return null;
      }
      const params = new URLSearchParams({
        v: '1', cfg: 'json', maj: 'on', min: 'off', mod: 'off', nx: 'off', s: 'off', c: 'on', b: '18', m: String(need.out),
        geo: 'pos', latitude: String(need.lat), longitude: String(need.lng), tzid, start: need.start, end: need.end, i: inIsrael(need.lat, need.lng) ? 'on' : 'off',
      });
      try {
        const res = await fetch(`https://www.hebcal.com/hebcal?${params}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        const data = (await res.json()) as { items?: Parameters<typeof spansFromCalendar>[0] };
        return spansFromCalendar(data.items ?? []);
      } catch {
        return null;
      }
    })();
    asked.set(key, hit);
    void hit.then((v) => v ?? asked.delete(key)); // a miss is asked again next time
  }
  return hit;
}

/** Before the model reads the board: the times of this trip's Shabbatot and holidays are looked up, when its dates are known. */
export async function warmRest(trip: Trip, budgetMs = 3000): Promise<void> {
  const needs = restNeeds(trip);
  if (!needs.length) return;
  await Promise.race([
    Promise.all(
      needs.map(async (n) => {
        const spans = await restSpans(n);
        if (spans) rememberRest(n, spans);
      }),
    ),
    new Promise((r) => setTimeout(r, budgetMs)),
  ]);
}
