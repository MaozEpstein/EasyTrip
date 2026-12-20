// "What is around me" for the trip screen: places of one layer around a point, from OpenStreetMap (Overpass).
// The browser sends a point rounded to about half a kilometre and works out the true distances itself, so the
// traveller's exact position never reaches this server. Answers are kept for a few hours.
import { haversineKm } from '../shared/geo';
import { KOSHER_LISTS } from '../shared/kosher';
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

/** A place on the community's checked list stands first, with its supervision and the day it was read; the map's own mark for the same place is dropped. */
function withKosherLists(tagged: NearbyItem[], lat: number, lng: number, radiusM: number): NearbyItem[] {
  const listed: NearbyItem[] = [];
  for (const list of KOSHER_LISTS)
    for (const e of list.places)
      if (haversineKm({ lat, lng }, e) * 1000 <= radiusM)
        listed.push({ id: `kosher:l${e.page}`, layer: 'kosher', name: e.name, lat: e.lat, lng: e.lng, note: `✔ ${e.kind} · ${e.supervision} · לפי ${list.source}, נקרא ב-${list.read}` });
  const rest = tagged.filter((t) => !KOSHER_LISTS.some((l) => l.places.some((e) => (e.called.test(t.name) && haversineKm(t, e) <= (e.reachKm ?? 0.3)))));
  return [...listed, ...rest];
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
    // The checked list needs no outside service, so it still answers when the map servers are down.
    if (!els && layer !== 'kosher') return null;
    items = itemsOf(layer, els ?? []);
    if (layer === 'kosher') items = withKosherLists(items, lat, lng, radiusM);
    items = items
      .sort((a, b) => haversineKm({ lat, lng }, a) - haversineKm({ lat, lng }, b))
      .slice(0, MAX_ITEMS);
  }
  if (!items) return null;
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), items });
  return items;
}
