import { useEffect, useState } from 'react';
import { dayPlan, exportRoads, importRoads, travelPairs, type Road } from '../../shared/plan';
import type { Trip } from '../../shared/types';
import { downloadWeather } from './weather';
import { useApp } from '../store';
import { wantRoads } from './roads';

/**
 * "Download trip": what the phone needs to show a trip with no signal. The plan itself is already kept in the browser;
 * this adds the map (tiles of the places and their surroundings), the photos, the app's own files and the road shapes.
 * The service worker (public/sw.js) answers from this cache when the network does not.
 */
const OFFLINE = 'easytrip-offline-v1';
const SHELL = 'autoroute-shell-v2';
const META_KEY = 'easytrip-offline-meta';
const ROADS_URL = '/offline/roads.json';
const MAP = 'https://tiles.openfreemap.org';
const STYLES = ['liberty', 'positron', 'bright', 'dark'];

/** An average tile of the map and an average photo, for the estimate shown before the download. */
const TILE_KB = 180;
const PHOTO_KB = 70;
/** Letters: Latin, Greek, Cyrillic, Hebrew, Arabic, Thai, Georgian, and punctuation. */
const GLYPH_RANGES = [0, 256, 512, 768, 1024, 1280, 1536, 3584, 4096, 7680, 8192, 8448];

export interface OfflineMeta {
  at: number;
  bytes: number;
  tiles: number;
  photos: number;
  title: string;
  days: number[];
}

export const readMeta = (): OfflineMeta | null => {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as OfflineMeta | null;
  } catch {
    return null;
  }
};
const listeners = new Set<() => void>();
const writeMeta = (m: OfflineMeta | null) => {
  if (m) localStorage.setItem(META_KEY, JSON.stringify(m));
  else localStorage.removeItem(META_KEY);
  listeners.forEach((l) => l());
};

/** The saved download of this device, live. */
export function useOfflineMeta(): OfflineMeta | null {
  const [meta, setMeta] = useState(readMeta);
  useEffect(() => {
    const l = () => setMeta(readMeta());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return meta;
}

/** True while the device has no connection. */
export function useOffline(): boolean {
  const [off, setOff] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const a = () => setOff(false);
    const b = () => setOff(true);
    window.addEventListener('online', a);
    window.addEventListener('offline', b);
    return () => {
      window.removeEventListener('online', a);
      window.removeEventListener('offline', b);
    };
  }, []);
  return off;
}

// --- What is needed -------------------------------------------------------------

type Pt = { lat: number; lng: number };

export const tripDays = (trip: Trip) => trip.days.map((d) => d.number);

/** Every place of the chosen days that the map or a card shows: the way, the stops, the backups, the nights. */
function pointsOf(trip: Trip, days: number[]): Pt[] {
  const out: Pt[] = [];
  for (const n of days) for (const p of dayPlan(trip, n).points) out.push({ lat: p.lat, lng: p.lng });
  for (const p of Object.values(trip.places)) if (p.backupDay && days.includes(p.backupDay)) out.push({ lat: p.lat, lng: p.lng });
  return out.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

export function photosOf(trip: Trip, days: number[]): string[] {
  const ids = new Set<string>();
  for (const d of trip.days) if (days.includes(d.number)) d.stops.forEach((id) => ids.add(id));
  for (const p of Object.values(trip.places)) if (p.backupDay && days.includes(p.backupDay)) ids.add(p.id);
  return [...new Set([...ids].map((id) => trip.places[id]?.imageUrl).filter((u): u is string => !!u && /^https?:/.test(u)))];
}

const xOf = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
const yOf = (lat: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
/** How far around each place tiles are kept, by zoom: the world coarsely, the surroundings of each place in detail. */
const spread = (z: number) => (z <= 9 ? 0 : 1);
const MAX_ZOOM = 14;

/** The tiles [z, x, y] that cover the surroundings of the points. */
export function tilesFor(points: Pt[]): [number, number, number][] {
  const seen = new Set<string>();
  const out: [number, number, number][] = [];
  for (const p of points) {
    for (let z = 0; z <= MAX_ZOOM; z++) {
      const r = spread(z);
      const cx = xOf(p.lng, z);
      const cy = yOf(p.lat, z);
      const max = 2 ** z - 1;
      for (let x = Math.max(0, cx - r); x <= Math.min(max, cx + r); x++)
        for (let y = Math.max(0, cy - r); y <= Math.min(max, cy + r); y++) {
          const k = `${z}/${x}/${y}`;
          if (!seen.has(k)) {
            seen.add(k);
            out.push([z, x, y]);
          }
        }
    }
  }
  return out;
}

/** Before the download: roughly how much it is. */
export function estimate(trip: Trip, days: number[]): { tiles: number; photos: number; mb: number } {
  const tiles = tilesFor(pointsOf(trip, days)).length;
  const photos = photosOf(trip, days).length;
  return { tiles, photos, mb: Math.max(1, Math.round((tiles * TILE_KB + photos * PHOTO_KB + 3000) / 1024)) };
}

// --- The download ---------------------------------------------------------------

export interface Progress {
  phase: string;
  done: number;
  total: number;
}

const strip = (res: Response, body: ArrayBuffer) => new Response(body, { headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' } });

async function pool<T>(items: T[], size: number, work: (x: T) => Promise<void>, signal: AbortSignal, tick: () => void) {
  let next = 0;
  const run = async () => {
    while (next < items.length && !signal.aborted) {
      const item = items[next++];
      await work(item).catch(() => undefined);
      tick();
    }
  };
  await Promise.all(Array.from({ length: size }, run));
}

export async function downloadTrip(trip: Trip, days: number[], onProgress: (p: Progress) => void, signal: AbortSignal): Promise<OfflineMeta> {
  if (!('caches' in window)) throw new Error('הדפדפן הזה לא יודע לשמור מפה במכשיר');
  // Ask the browser not to clear this when it is short of room.
  void navigator.storage?.persist?.();
  const cache = await caches.open(OFFLINE);
  let bytes = 0;
  let tilesDone = 0;
  let photosDone = 0;
  const save = async (url: string, res: Response) => {
    const body = await res.arrayBuffer();
    bytes += body.byteLength;
    await cache.put(url, strip(res, body));
    return body;
  };

  // 1. The drawing rules, the list of tiles, the signs and the letters.
  onProgress({ phase: 'המפה', done: 0, total: 1 });
  const id = STYLES.includes(useApp.getState().mapStyle) ? useApp.getState().mapStyle : 'liberty';
  const styleUrl = `${MAP}/styles/${id}`;
  const styleRes = await fetch(styleUrl);
  if (!styleRes.ok) throw new Error('אין קליטה, אי אפשר להוריד עכשיו');
  const styleText = await styleRes.text();
  await cache.put(styleUrl, new Response(styleText, { headers: { 'content-type': 'application/json' } }));
  bytes += styleText.length;
  const style = JSON.parse(styleText) as { sprite?: string; glyphs?: string; sources: Record<string, { url?: string; tiles?: string[]; type: string }>; layers: { layout?: { 'text-font'?: string[] } }[] };

  const vector = Object.values(style.sources).find((s) => s.type === 'vector');
  let template: string | null = null;
  if (vector?.url) {
    const tj = await fetch(vector.url);
    const text = await tj.text();
    await cache.put(vector.url, new Response(text, { headers: { 'content-type': 'application/json' } }));
    bytes += text.length;
    template = (JSON.parse(text) as { tiles: string[] }).tiles[0];
  } else template = vector?.tiles?.[0] ?? null;
  const raster = Object.values(style.sources).find((s) => s.type === 'raster')?.tiles?.[0] ?? null;

  const extras: string[] = [];
  if (style.sprite) for (const f of ['.json', '.png', '@2x.json', '@2x.png']) extras.push(style.sprite + f);
  if (style.glyphs) {
    const fonts = new Set<string>();
    for (const l of style.layers) l.layout?.['text-font']?.forEach((f) => fonts.add(f));
    for (const f of fonts) for (const r of GLYPH_RANGES) extras.push(style.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', `${r}-${r + 255}`));
  }
  await pool(extras, 6, async (u) => {
    const res = await fetch(u);
    if (res.ok) await save(u, res);
  }, signal, () => undefined);

  // 2. The tiles around the places.
  const tiles = template ? tilesFor(pointsOf(trip, days)) : [];
  const jobs: string[] = [];
  for (const [z, x, y] of tiles) {
    if (template) jobs.push(template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
    if (raster && z <= 6) jobs.push(raster.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  }
  const photos = photosOf(trip, days);
  const total = jobs.length + photos.length + 3;
  const step = (phase: string) => () => {
    onProgress({ phase, done: tilesDone + photosDone, total });
  };
  await pool(jobs, 8, async (u) => {
    const res = await fetch(u);
    if (res.ok) await save(u, res);
    tilesDone++;
  }, signal, step('המפה'));

  // 3. The photos of the places.
  await pool(photos, 4, async (u) => {
    const res = await fetch(u, { referrerPolicy: 'no-referrer' });
    if (res.ok) await save(u, res);
    photosDone++;
  }, signal, step('תמונות'));
  if (signal.aborted) throw new DOMException('נעצר', 'AbortError');

  // 4. The app's own files: what the page loaded, plus the plug-in that writes Hebrew on the map.
  onProgress({ phase: 'האפליקציה', done: tilesDone + photosDone, total });
  const shell = await caches.open(SHELL);
  const own = new Set<string>(['/vendor/mapbox-gl-rtl-text.js']);
  for (const e of performance.getEntriesByType('resource')) {
    const u = new URL(e.name);
    if (u.origin === location.origin && /^\/(assets|vendor)\//.test(u.pathname)) own.add(u.pathname);
  }
  await Promise.all([...own].map((u) => shell.add(u).catch(() => undefined)));

  // 5. The shapes of the roads, so the day's lines are drawn the same way.
  onProgress({ phase: 'מסלולים', done: tilesDone + photosDone + 1, total });
  await wantRoads(travelPairs(trip)).catch(() => undefined);
  await cache.put(ROADS_URL, new Response(JSON.stringify(exportRoads()), { headers: { 'content-type': 'application/json' } }));

  // 6. The weather: every day of the trip, and hour by hour for the chosen days. Kept with the hour it was read at.
  onProgress({ phase: 'מזג אוויר', done: tilesDone + photosDone + 2, total });
  await downloadWeather(trip, days).catch(() => undefined);

  const meta: OfflineMeta = { at: Date.now(), bytes, tiles: tilesDone, photos: photosDone, title: trip.title || trip.destination || 'הטיול', days };
  writeMeta(meta);
  onProgress({ phase: 'מוכן', done: total, total });
  return meta;
}

/** Throws away the download (the plan itself stays). */
export async function clearDownload() {
  await caches.delete(OFFLINE);
  writeMeta(null);
}

/** At start: the roads of a downloaded trip are known again, so lines are drawn with no signal. */
export async function restoreRoads() {
  if (!('caches' in window) || !readMeta()) return;
  try {
    const hit = await (await caches.open(OFFLINE)).match(ROADS_URL);
    if (!hit) return;
    importRoads((await hit.json()) as [string, Road][]);
    useApp.setState((s) => ({ roadsTick: s.roadsTick + 1 }));
  } catch {
    /* the roads are redrawn as straight lines */
  }
}

/** How big the storage is on this device, when the browser tells. */
export async function storageLeftMb(): Promise<number | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e?.quota && e.usage != null ? Math.round((e.quota - e.usage) / 1048576) : null;
  } catch {
    return null;
  }
}
