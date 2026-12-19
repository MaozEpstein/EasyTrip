import { useEffect } from 'react';
import { rememberRest, restNeeds, type RestNeed, type RestSpan } from '../../shared/shabbat';
import type { Trip } from '../../shared/types';
import { useApp } from '../store';

/** Asked for in this session, answered or not: each is asked once (a miss again after a minute). */
const asked = new Map<string, number>();

async function want(needs: RestNeed[]) {
  const fresh = needs.filter((n) => Date.now() - (asked.get(n.key) ?? 0) > 60_000);
  for (const n of fresh) asked.set(n.key, Date.now());
  await Promise.all(
    fresh.map(async (n) => {
      try {
        const q = new URLSearchParams({ lat: String(n.lat), lng: String(n.lng), start: n.start, end: n.end, out: String(n.out) });
        const res = await fetch(`/api/shabbat?${q}`);
        if (!res.ok) return;
        const { spans } = (await res.json()) as { spans: RestSpan[] | null };
        if (!spans) return;
        rememberRest(n, spans);
        asked.set(n.key, Infinity);
        useApp.setState((s) => ({ roadsTick: s.roadsTick + 1 })); // the board redraws with the times
      } catch {
        /* the plan simply carries no Shabbat times */
      }
    }),
  );
}

/** Keeps the Shabbat and holiday times of a trip in step with its dates and places. */
export function useRest(trip: Trip) {
  const needs = restNeeds(trip);
  const key = needs.map((n) => n.key).join('|');
  useEffect(() => {
    if (needs.length) void want(needs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
