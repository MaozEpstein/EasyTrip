// "What is around me" for the trip screen: places of one layer around a point, from OpenStreetMap (Overpass).
// The browser sends a point rounded to about half a kilometre and works out the true distances itself, so the
// traveller's exact position never reaches this server. Answers are kept for a few hours.
import { haversineKm } from '../shared/geo';
import { OSM_FILTER, itemsOf, type NearbyItem, type OsmElement } from '../shared/layers';

const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const MIRRORS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const KEEP_MS = 6 * 3600_000;
const MAX_ITEMS = 80;

const cache = new Map<string, { at: number; items: NearbyItem[] }>();

async function overpass(query: string): Promise<OsmElement[] | null> {
  for (const url of MIRRORS) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body: `data=${encodeURIComponent(query)}`, signal: AbortSignal.timeout(12_000) });
      if (!res.ok) continue;
      return ((await res.json()) as { elements?: OsmElement[] }).elements ?? [];
    } catch {
      /* the next mirror */
    }
  }
  return null;
}

export async function nearby(layer: Exclude<keyof typeof OSM_FILTER, never>, lat: number, lng: number, radiusM: number): Promise<NearbyItem[] | null> {
  const key = `${layer}|${lat.toFixed(3)}|${lng.toFixed(3)}|${radiusM}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.items;
  const f = OSM_FILTER[layer];
  const around = `(around:${radiusM},${lat.toFixed(5)},${lng.toFixed(5)})`;
  const els = await overpass(`[out:json][timeout:20];(nwr${f}${around};);out tags center 250;`);
  if (!els) return null;
  const items = itemsOf(layer, els)
    .sort((a, b) => haversineKm({ lat, lng }, a) - haversineKm({ lat, lng }, b))
    .slice(0, MAX_ITEMS);
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), items });
  return items;
}
