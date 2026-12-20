// Synagogues and Chabad houses inside a box, from OpenStreetMap.
// Countries we hold a file for (data/jewish, made by scripts/extract-jewish.py) answer from it, with no outside
// service at all. Everywhere else the public Overpass service is asked, and when it is down, the place search.
// Only the corners of the box ever leave the machine. Answers are kept for a day, per box rounded to 0.05°.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
// The public servers are shared and often busy: ask each in turn, and once more after a pause.
const MIRRORS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

export interface JewishSite {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: 'synagogue' | 'chabad';
}

interface Element {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** One region we hold a file for (made by scripts/jewish-world.mjs). The outline says where the file is the whole truth. */
interface Region {
  id: string;
  name: string;
  file: string;
  asOf: string;
  bbox: [number, number, number, number]; // south, west, north, east
  polygon: [number, number][][]; // rings of [lng, lat]
}
const FOLDER = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'jewish');
const MANIFEST = join(FOLDER, 'manifest.json');
let manifest: { stamp: number; regions: Region[] } = { stamp: -1, regions: [] };
const held = new Map<string, { stamp: number; sites: JewishSite[] }>();

/** The regions on disk. Read again whenever the queue adds one, so no restart is needed. */
function regions(): Region[] {
  if (!existsSync(MANIFEST)) return [];
  const stamp = statSync(MANIFEST).mtimeMs;
  if (stamp !== manifest.stamp) {
    try {
      manifest = { stamp, regions: (JSON.parse(readFileSync(MANIFEST, 'utf8')) as { regions: Region[] }).regions };
    } catch {
      /* being written right now: keep what we had */
    }
  }
  return manifest.regions;
}

function inRing(lat: number, lng: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const within = (r: Region, lat: number, lng: number) => lat >= r.bbox[0] && lat <= r.bbox[2] && lng >= r.bbox[1] && lng <= r.bbox[3] && r.polygon.some((ring) => inRing(lat, lng, ring));

function sitesOf(r: Region): JewishSite[] {
  const file = join(FOLDER, r.file);
  const stamp = statSync(file).mtimeMs;
  const hit = held.get(r.id);
  if (hit && hit.stamp === stamp) return hit.sites;
  const rows = JSON.parse(readFileSync(file, 'utf8')) as [number, number, string, string][];
  const sites = rows.map(([lat, lng, kind, name], i) => ({ id: `${r.id}${i}`, name: name || (kind === 'c' ? 'בית חב״ד' : 'בית כנסת'), lat, lng, kind: kind === 'c' ? ('chabad' as const) : ('synagogue' as const) }));
  held.set(r.id, { stamp, sites });
  return sites;
}

const CHABAD = /chabad|lubavitch|habad|חב["״']?ד|לובביץ/i;
const cache = new Map<string, { at: number; sites: JewishSite[]; partial: boolean }>();
const DAY = 24 * 3600_000;

/** Whether a place is a Chabad house, from what its mapmakers wrote about it. */
export function isChabad(tags: Record<string, string>): boolean {
  return [tags.name, tags['name:en'], tags['name:he'], tags.operator, tags.denomination, tags.brand, tags.description].some((v) => v && CHABAD.test(v.normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
}

export function toSites(elements: Element[]): JewishSite[] {
  const seen = new Set<string>();
  const sites: JewishSite[] = [];
  for (const e of elements) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    if (lat == null || lng == null) continue;
    const tags = e.tags ?? {};
    const chabad = isChabad(tags);
    const name = (tags['name:he'] ?? tags.name ?? tags['name:en'] ?? '').slice(0, 120) || (chabad ? 'בית חב״ד' : 'בית כנסת');
    const key = `${name}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sites.push({ id: `${e.type}${e.id}`, name, lat, lng, kind: chabad ? 'chabad' : 'synagogue' });
  }
  return sites.slice(0, 600);
}

interface Found {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  category?: string;
  type?: string;
  extratags?: Record<string, string>;
}

/** When Overpass does not answer: the place search knows only the best-known ones. A partial list, and it says so. */
async function fromSearch(s: number, w: number, n: number, e: number): Promise<JewishSite[] | null> {
  const found: JewishSite[] = [];
  let answered = false;
  for (const q of ['synagogue', 'chabad']) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${q}&viewbox=${w},${n},${e},${s}&bounded=1&limit=40&extratags=1`;
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
      if (!res.ok) continue;
      answered = true;
      for (const f of (await res.json()) as Found[]) {
        const tags = { ...(f.extratags ?? {}), name: f.name ?? '' };
        const worship = f.category === 'amenity' && f.type === 'place_of_worship';
        if (!worship && f.extratags?.religion !== 'jewish') continue;
        if (worship && f.extratags?.religion && f.extratags.religion !== 'jewish') continue;
        found.push(...toSites([{ type: 'node', id: f.place_id, lat: Number(f.lat), lon: Number(f.lon), tags }]));
      }
    } catch {
      /* the next query, or nothing */
    }
    await new Promise((r) => setTimeout(r, 1100));
  }
  if (!answered) return null;
  const seen = new Set<string>();
  return found.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

export async function jewishSites(box: { south: number; west: number; north: number; east: number }): Promise<{ sites: JewishSite[]; partial: boolean; asOf?: string } | null> {
  const mid = { lat: (box.south + box.north) / 2, lng: (box.west + box.east) / 2 };
  // The middle of the map decides whether a file answers. The neighbour's file joins in when the view crosses a border.
  const home = regions().find((r) => within(r, mid.lat, mid.lng));
  if (home) {
    const near = regions().filter((r) => r.id === home.id || (r.bbox[0] <= box.north && r.bbox[2] >= box.south && r.bbox[1] <= box.east && r.bbox[3] >= box.west));
    const sites = near.flatMap(sitesOf).filter((x) => x.lat >= box.south && x.lat <= box.north && x.lng >= box.west && x.lng <= box.east);
    return { sites, partial: false, asOf: home.asOf };
  }
  const r = (n: number) => Math.round(n * 20) / 20;
  const s = r(box.south) - 0.05, w = r(box.west) - 0.05, n = r(box.north) + 0.05, e = r(box.east) + 0.05;
  const key = [s, w, n, e].map((x) => x.toFixed(2)).join();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.partial ? 10 * 60_000 : DAY)) return { sites: hit.sites, partial: hit.partial };
  const query = `[out:json][timeout:20];(nwr["amenity"="place_of_worship"]["religion"="jewish"](${s},${w},${n},${e});nwr["building"="synagogue"](${s},${w},${n},${e}););out center tags 700;`;
  let attempted = 0;
  for (const url of [...MIRRORS, ...MIRRORS.slice(0, 1)]) {
    if (url === MIRRORS[0] && MIRRORS.indexOf(url) !== -1 && attempted++ > 0) await new Promise((r) => setTimeout(r, 3000));
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { elements?: Element[] };
      const sites = toSites(data.elements ?? []);
      cache.set(key, { at: Date.now(), sites, partial: false });
      return { sites, partial: false };
    } catch {
      /* try the next one */
    }
  }
  const sites = await fromSearch(s, w, n, e);
  if (!sites) return null;
  cache.set(key, { at: Date.now(), sites, partial: true });
  return { sites, partial: true };
}
