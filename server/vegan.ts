// All-vegan restaurants around the bases of a trip, from OpenStreetMap: places whose mapmakers wrote "diet:vegan=only".
// The public Overpass service is asked, and when it is down the place search, which only knows those with "vegan" in
// the name (a partial list, and it says so). Only a point rounded to 0.01 degrees leaves the machine. Kept on disk for a month.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { haversineKm } from '../shared/geo';
import { foodNeed, wantsVegan } from '../shared/food';
import type { Trip } from '../shared/types';

const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const MIRRORS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'vegan.json');
const RADIUS_KM = 4;
const DAY = 24 * 3600_000;

export interface VeganPlace {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  cuisine?: string;
}
interface Entry {
  at: number;
  places: VeganPlace[];
  partial: boolean;
}

let store: Record<string, Entry> = {};
try {
  if (existsSync(FILE)) store = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Entry>;
} catch {
  /* a damaged file is only a lost cache */
}
const keep = (key: string, entry: Entry) => {
  store[key] = entry;
  try {
    writeFileSync(FILE, JSON.stringify(store));
  } catch {
    /* kept in memory */
  }
};
const fresh = (e: Entry | undefined) => Boolean(e && Date.now() - e.at < (e.partial ? DAY / 4 : 30 * DAY));
const keyOf = (p: { lat: number; lng: number }) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`;

const PLACE_KIND = /^(restaurant|cafe|fast_food|ice_cream|bar|pub|food_court|bakery|pastry|confectionery|deli)$/;

async function fromOverpass(key: string): Promise<VeganPlace[] | null> {
  const query = `[out:json][timeout:15];nwr(around:${RADIUS_KM * 1000},${key})["diet:vegan"="only"]["name"];out center tags 80;`;
  const ask = async (url: string) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(18_000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { remark?: string; elements?: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] };
    if (data.remark && !data.elements?.length) throw new Error('cut off');
    return (data.elements ?? []).flatMap((e): VeganPlace[] => {
      const lat = e.lat ?? e.center?.lat;
      const lng = e.lon ?? e.center?.lon;
      const t = e.tags ?? {};
      if (lat == null || lng == null || !PLACE_KIND.test(t.amenity ?? t.shop ?? '')) return [];
      const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
      return [{ name: t.name.slice(0, 80), lat, lng, ...(street && { address: street }), ...(t.cuisine && { cuisine: t.cuisine.slice(0, 60) }) }];
    });
  };
  // One service at a time: these are shared, volunteer-run servers.
  for (const url of MIRRORS) {
    try {
      return await ask(url);
    } catch {
      /* the next one */
    }
  }
  return null;
}

async function fromSearch(key: string): Promise<VeganPlace[] | null> {
  const [lat, lng] = key.split(',').map(Number);
  const dLat = RADIUS_KM / 111;
  const dLng = dLat / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=vegan&viewbox=${lng - dLng},${lat + dLat},${lng + dLng},${lat - dLat}&bounded=1&limit=40&extratags=1&addressdetails=1&accept-language=en`;
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return null;
    const rows = (await res.json()) as { name?: string; lat: string; lon: string; type?: string; extratags?: Record<string, string> | null; address?: Record<string, string> }[];
    return rows.flatMap((r): VeganPlace[] => {
      if (!r.name || r.extratags?.['diet:vegan'] !== 'only' || !PLACE_KIND.test(r.type ?? '')) return [];
      const street = [r.address?.road, r.address?.house_number].filter(Boolean).join(' ');
      return [{ name: r.name.slice(0, 80), lat: Number(r.lat), lng: Number(r.lon), ...(street && { address: street }) }];
    });
  } catch {
    return null;
  }
}

const running = new Map<string, Promise<void>>();
function load(key: string): Promise<void> {
  const now = running.get(key);
  if (now) return now;
  const job = (async () => {
    // The quick partial answer first, so a turn that cannot wait has something; the full one replaces it.
    const quick = store[key] ? null : await fromSearch(key);
    if (quick) keep(key, { at: Date.now(), places: quick, partial: true });
    const full = await fromOverpass(key);
    if (full) keep(key, { at: Date.now(), places: full, partial: false });
    else if (store[key]) store[key].at = Date.now();
  })().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

const basesOf = (trip: Trip) => [...new Set(trip.days.flatMap((d) => (d.base?.lat != null && d.base.lng != null ? [keyOf({ lat: d.base.lat, lng: d.base.lng })] : [])))].slice(0, 8);

/** Reads the lists of this trip's bases when its travellers eat vegan. Waits a moment, never longer: the rest arrives for the next turn. */
export async function warmVegan(trip: Trip, waitMs: number): Promise<void> {
  if (!wantsVegan(foodNeed(trip))) return;
  const missing = basesOf(trip).filter((k) => !fresh(store[k]));
  if (!missing.length) return;
  const all = (async () => {
    for (const k of missing) await load(k).catch(() => undefined);
  })();
  await Promise.race([all, new Promise((r) => setTimeout(r, waitMs))]);
}

/** The all-vegan places known around the bases of the trip, nearest first. */
export function veganAround(trip: Trip): { base: string; partial: boolean; places: VeganPlace[] }[] {
  const seen = new Set<string>();
  return trip.days.flatMap((d) => {
    if (d.base?.lat == null || d.base.lng == null) return [];
    const at = { lat: d.base.lat, lng: d.base.lng };
    const key = keyOf(at);
    if (seen.has(key) || !store[key]) return [];
    seen.add(key);
    const e = store[key];
    return [{ base: d.base.name, partial: e.partial, places: [...e.places].sort((a, b) => haversineKm(a, at) - haversineKm(b, at)).slice(0, 15) }];
  });
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The listed place a name means, when it is written as on the map ("Ao 26, Lisbon" is "Ao 26"). */
export function veganListed(trip: Trip, ...names: string[]): VeganPlace | undefined {
  const said = names.map((n) => plain(n)).filter(Boolean);
  return veganAround(trip)
    .flatMap((l) => l.places)
    .find((p) => {
      const own = plain(p.name);
      return own.length >= 3 && said.some((n) => n === own || n.startsWith(`${own} `));
    });
}
