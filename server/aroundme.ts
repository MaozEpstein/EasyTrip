// "What is around me" for the trip screen: places of one layer around a point, from OpenStreetMap (Overpass).
// The browser sends a point rounded to about half a kilometre and works out the true distances itself, so the
// traveller's exact position never reaches this server. Answers are kept for a few hours.
import { haversineKm } from '../shared/geo';
import { OSM_FILTER, itemsOf, type NearbyItem, type OsmElement } from '../shared/layers';
import { sightsAround } from './enrich';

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

/** Beautiful places: articles with a photo (the best known first) and the viewpoints the map knows by name. */
async function sights(lat: number, lng: number, radiusM: number): Promise<NearbyItem[] | null> {
  const [wiki, osm] = await Promise.all([
    sightsAround({ lat, lng }, radiusM),
    overpass(`[out:json][timeout:20];(nwr["tourism"~"^(viewpoint|attraction)$"]["name"](around:${radiusM},${lat.toFixed(5)},${lng.toFixed(5)}););out tags center 150;`),
  ]);
  // Neither answered: say so, rather than "nothing here".
  if (!wiki && !osm) return null;
  const items: NearbyItem[] = (wiki ?? []).slice(0, 30).map((p) => ({ id: `sights:w${p.title}`, layer: 'sights', name: p.title, lat: p.lat, lng: p.lng, note: 'לפי ויקיפדיה', image: p.imageUrl }));
  for (const e of osm ?? []) {
    const t = e.tags ?? {};
    const at = { lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon };
    if (typeof at.lat !== 'number' || typeof at.lng !== 'number') continue;
    const name = (t['name:he'] || t.name || '').trim();
    const key = name.toLowerCase();
    // The same place known to both: the article, with its photo, stays.
    if (items.some((i) => haversineKm(i, at as { lat: number; lng: number }) < 0.08 || i.name.toLowerCase() === key)) continue;
    items.push({ id: `sights:o${e.type[0]}${e.id}`, layer: 'sights', name: name.slice(0, 80), lat: at.lat, lng: at.lng, note: t.tourism === 'viewpoint' ? 'נקודת תצפית' : 'אטרקציה', image: null });
  }
  return items.slice(0, 50);
}

export async function nearby(layer: keyof typeof OSM_FILTER | 'sights', lat: number, lng: number, radiusM: number): Promise<NearbyItem[] | null> {
  const key = `${layer}|${lat.toFixed(3)}|${lng.toFixed(3)}|${radiusM}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.items;
  let items: NearbyItem[] | null;
  if (layer === 'sights') items = await sights(lat, lng, radiusM);
  else {
    const around = `(around:${radiusM},${lat.toFixed(5)},${lng.toFixed(5)})`;
    const els = await overpass(`[out:json][timeout:20];(${OSM_FILTER[layer].map((f) => `nwr${f}${around};`).join('')});out tags center ${layer === 'bus' || layer === 'parking' ? 600 : 300};`);
    if (!els) return null;
    items = itemsOf(layer, els)
      .sort((a, b) => haversineKm({ lat, lng }, a) - haversineKm({ lat, lng }, b))
      .slice(0, MAX_ITEMS);
  }
  if (!items) return null;
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), items });
  return items;
}
