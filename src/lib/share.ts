import { normalizeTrip } from '../../shared/reducer';
import type { Trip } from '../../shared/types';

/** Sharing a trip as a link (the whole plan travels inside the address) and keeping it as a backup file. */

const HASH = '#trip=';
/** Longer than this a link starts to fail in chat apps and old browsers: the file is the better way. */
export const LINK_SOFT_LIMIT = 24_000;
const MAX_IMPORT_CHARS = 8_000_000;

export interface SharedTrip {
  title: string;
  trip: Trip;
}

const b64 = {
  enc: (bytes: Uint8Array) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec: (text: string) => {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export const titleOf = (trip: Trip) => trip.title?.trim() || trip.destination?.trim() || 'טיול';

/** What goes into a link: the plan, without the private parts (insurance, diary) and without photos, which load again. */
export function forLink(trip: Trip): Trip {
  const places = Object.fromEntries(Object.entries(trip.places).map(([id, p]) => [id, { ...p, imageUrl: null }]));
  const stays = Object.fromEntries(Object.entries(trip.stays).map(([id, s]) => [id, { ...s, imageUrl: null }]));
  // Personal spending stays at home: the estimate travels, the expenses and the traveller's own ceiling do not.
  const { ceiling: _c, ceilingCurrency: _cc, ...budget } = trip.budget;
  return { ...trip, places, stays, insurance: null, diary: {}, budget: { ...budget, ceiling: null, expenses: [] } };
}

export async function makeLink(trip: Trip): Promise<string> {
  const json = JSON.stringify({ v: 1, title: titleOf(trip), trip: forLink(trip) });
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return `${location.origin}${location.pathname}${HASH}${b64.enc(packed)}`;
}

export const hasIncomingLink = () => location.hash.startsWith(HASH);
export const clearIncomingLink = () => history.replaceState(null, '', location.pathname + location.search);

export async function readLink(): Promise<SharedTrip | null> {
  if (!hasIncomingLink()) return null;
  try {
    const bytes = await pipe(b64.dec(location.hash.slice(HASH.length)), new DecompressionStream('deflate-raw'));
    return fromJson(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

/** Anything that comes from outside is data, never code: script-like links are emptied and odd keys dropped. */
function clean(value: unknown, depth = 0): unknown {
  if (depth > 40) return null;
  if (typeof value === 'string') return /^\s*(javascript|vbscript|data):/i.test(value) && !/^\s*data:image\/(png|jpe?g|webp|gif);base64,/i.test(value) ? '' : value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') out[k] = clean(v, depth + 1);
    return out;
  }
  return value;
}

/** A trip from a link or a file, or null when it is not one of ours. */
export function fromJson(text: string): SharedTrip | null {
  if (text.length > MAX_IMPORT_CHARS) return null;
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const trip = clean(raw?.trip) as Partial<Trip> | null;
  if (!trip || typeof trip !== 'object' || !Array.isArray(trip.days) || typeof trip.places !== 'object' || !trip.places) return null;
  const normal = normalizeTrip(trip as Trip);
  return { title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 120) : titleOf(normal), trip: normal };
}

export function downloadBackup(trip: Trip) {
  const body = JSON.stringify({ app: 'easytrip', v: 1, savedAt: new Date().toISOString(), title: titleOf(trip), trip }, null, 1);
  const name = titleOf(trip).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'trip';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  a.download = `${name}.easytrip.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
