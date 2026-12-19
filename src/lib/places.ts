import { haversineKm } from '../../shared/geo';
import { sameBase } from '../../shared/plan';
import type { DayBase, Place, Trip } from '../../shared/types';

/** The type a dragged place travels under, from a card or from a row of the itinerary. */
export const DRAG_TYPE = 'application/x-autoroute-place';

export interface BaseGroup {
  base: DayBase;
  days: number[];
}

/** The bases of the trip that are on the map, each with the days spent there. */
export function baseGroups(trip: Trip): BaseGroup[] {
  const groups: BaseGroup[] = [];
  for (const d of trip.days) {
    if (d.base?.lat == null || d.base.lng == null) continue;
    const group = groups.find((g) => sameBase(g.base, d.base));
    if (group) group.days.push(d.number);
    else groups.push({ base: d.base, days: [d.number] });
  }
  return groups;
}

/** The base a place belongs to: the nearest one. */
export function baseOfPlace(groups: BaseGroup[], place: { lat: number; lng: number }): { group: BaseGroup; km: number } | null {
  const ranked = groups.map((group) => ({ group, km: haversineKm(place, { lat: group.base.lat!, lng: group.base.lng! }) })).sort((a, b) => a.km - b.km);
  return ranked[0] ?? null;
}

export const daysLabel = (days: number[]) =>
  days.length === 1 ? `יום ${days[0]}` : days[days.length - 1] - days[0] === days.length - 1 ? `ימים ${days[0]}–${days[days.length - 1]}` : `ימים ${days.join(', ')}`;

/** Looks up a place the user typed. null when the map does not know it near that area. */
export async function findPlace(q: string, near: string | null): Promise<Pick<Place, 'lat' | 'lng' | 'imageUrl' | 'sourceUrl'> | null> {
  try {
    const res = await fetch(`/api/place/resolve?${new URLSearchParams({ q, ...(near && { near }) })}`);
    return res.ok ? ((await res.json()).hit ?? null) : null;
  } catch {
    return null;
  }
}
