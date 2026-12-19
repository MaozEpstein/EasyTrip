import type { Bounds, DayBase, Stay } from '../../shared/types';

export type Outline = { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };

const cache = new Map<string, Promise<Outline | null>>();

/** The boundary of an area as the map knows it; kept for the session, never stored with the trip. */
export function fetchOutline(stay: Stay): Promise<Outline | null> {
  let hit = cache.get(stay.searchArea);
  if (!hit) {
    const query = new URLSearchParams({ q: stay.searchArea, lat: String(stay.lat), lng: String(stay.lng) });
    hit = fetch(`/api/area/outline?${query}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => (body?.geometry as Outline | undefined) ?? null)
      .catch(() => null);
    cache.set(stay.searchArea, hit);
  }
  return hit;
}

/**
 * The box to search lodging in. A frame the user drew is taken as it is; a quarter known by its boundary
 * or its point alone gets at least some 1.3 km each way, or a search in it would come back nearly empty.
 */
export function searchBox(stay: Stay, outline: Outline | null | undefined): Bounds {
  const b = extentOf(stay, outline);
  if (stay.bounds) return b;
  const least = 0.012;
  const lat = (b.north + b.south) / 2;
  const lng = (b.east + b.west) / 2;
  const dLat = Math.max(least, (b.north - b.south) / 2);
  const dLng = Math.max(least / Math.max(0.2, Math.cos((lat * Math.PI) / 180)), (b.east - b.west) / 2);
  return { north: lat + dLat, south: lat - dLat, east: lng + dLng, west: lng - dLng };
}

/** The box of a base as a whole, when no area in it was chosen: the town and what is near it, some 6 km each way. */
export function baseBox(base: DayBase): Bounds | null {
  if (base.lat == null || base.lng == null) return null;
  const km = Math.max(6, Math.min(20, (base.spanKm ?? 0) / 2));
  const dLat = km / 110.574;
  const dLng = km / (111.32 * Math.max(0.2, Math.cos((base.lat * Math.PI) / 180)));
  return { north: base.lat + dLat, south: base.lat - dLat, east: base.lng + dLng, west: base.lng - dLng };
}

/** The box an area takes up: the frame the user drew, the boundary the map knows, or about a kilometre around its point. */
export function extentOf(stay: Stay, outline: Outline | null | undefined): Bounds {
  if (stay.bounds) return stay.bounds;
  const points: number[][] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') points.push(v as number[]);
    else if (Array.isArray(v)) v.forEach(walk);
  };
  walk(outline?.coordinates);
  if (points.length) {
    return {
      north: Math.max(...points.map((p) => p[1])),
      south: Math.min(...points.map((p) => p[1])),
      east: Math.max(...points.map((p) => p[0])),
      west: Math.min(...points.map((p) => p[0])),
    };
  }
  const dLat = 0.008;
  const dLng = dLat / Math.max(0.2, Math.cos((stay.lat * Math.PI) / 180));
  return { north: stay.lat + dLat, south: stay.lat - dLat, east: stay.lng + dLng, west: stay.lng - dLng };
}
