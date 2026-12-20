import { useEffect } from 'react';
import { knownRoad, rememberRoad, roadKey, travelPairs, type Road } from '../../shared/plan';
import type { Trip } from '../../shared/types';
import { useApp } from '../store';

type Point = { lat: number; lng: number };

/** Pairs already asked for in this session, answered or not: each is asked once. */
const asked = new Set<string>();

/** Fetches the road routes not known yet; the board redraws with them when they arrive. */
export async function wantRoads(pairs: [Point, Point][]) {
  const missing = pairs.filter(([a, b]) => !knownRoad(a, b) && !asked.has(roadKey(a, b)));
  if (!missing.length) return;
  for (const [a, b] of missing) asked.add(roadKey(a, b));
  useApp.setState((s) => ({ roadsPending: s.roadsPending + 1 }));
  // Small batches: the lookups are paced one a second, and each batch redraws the board as it lands.
  for (let i = 0; i < missing.length; i += 4) {
    const batch = missing.slice(i, i + 4);
    try {
      const res = await fetch('/api/roads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pairs: batch }) });
      if (!res.ok) continue;
      const { roads } = (await res.json()) as { roads: (Road | null)[] };
      let found = false;
      roads.forEach((road, n) => {
        if (!road || !batch[n]) return;
        rememberRoad(batch[n][0], batch[n][1], road);
        found = true;
      });
      if (found) useApp.setState((s) => ({ roadsTick: s.roadsTick + 1 }));
    } catch {
      /* the estimate stays on the board */
    }
  }
  useApp.setState((s) => ({ roadsPending: s.roadsPending - 1 }));
}

/** Keeps road routes in step with a trip (or a preview of one). */
export function useRoads(trip: Trip) {
  const pairs = travelPairs(trip);
  const key = pairs.map(([a, b]) => roadKey(a, b)).join('|');
  useEffect(() => {
    void wantRoads(pairs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
