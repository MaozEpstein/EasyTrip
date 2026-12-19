/**
 * "I closed a place": the user gives a link, an address or a name, and this turns it
 * into a point on the map with a readable name. One lookup per user action; when a
 * page cannot be read, the link itself and the geocoder still give a usable answer.
 */
import { haversineKm, type LatLng } from '../shared/geo';
import { linkIn } from '../shared/lodging';
import { enrichPlace, geocode, locate } from './enrich';
import { latinSpelling } from './gemini';

const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';

/** Only pages of known lodging sites are fetched; any other link is kept as a link and nothing more. */
const READABLE = /(^|\.)(booking\.com|airbnb\.[a-z.]+|abnb\.me|hotels\.com|expedia\.[a-z.]+|vrbo\.com|agoda\.com|tripadvisor\.[a-z.]+)$/i;
const NEAR_KM = 80;
/** Home-rental sites: a listing's name says nothing about where it is, so it is never looked up on the map. */
const RENTAL = /(^|\.)(airbnb\.[a-z.]+|abnb\.me|vrbo\.com)$/i;

export interface ResolvedLodging {
  name: string | null;
  url: string | null;
  site: string | null;
  lat: number | null;
  lng: number | null;
  /** The point is the street, not the building itself. */
  streetLevel: boolean;
  imageUrl: string | null;
  /** The address the page of the place gives. Home-rental sites tell it only to guests who booked. */
  address?: string | null;
  /** apartment for home-rental sites, otherwise unknown. */
  kind: 'apartment' | null;
}

const meta = (html: string, key: string) =>
  new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i').exec(html)?.[1] ??
  new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i').exec(html)?.[1] ??
  null;

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** "Hotel Belvedere, Bellagio – Updated 2027 Prices" → "Hotel Belvedere". */
const cleanTitle = (t: string) => decode(t).split(/\s+[|–—·]\s+|\s+-\s+|,\s/)[0].replace(/^★+\s*/, '').trim();

interface Page {
  name: string | null;
  imageUrl: string | null;
  coords: LatLng | null;
  address: string | null;
  /** The page of the place itself, where a short or shared link led to. */
  url: URL;
}

async function readPage(url: URL): Promise<Page> {
  let none: Page = { name: null, imageUrl: null, coords: null, address: null, url };
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(7000) });
    const final = new URL(res.url);
    if (!READABLE.test(final.hostname)) return none;
    if (/\/(rooms|hotel)\//i.test(final.pathname)) none = { ...none, url: final };
    if (res.status !== 200) return none;
    const html = (await res.text()).slice(0, 1_500_000);
    // Airbnb's title is "Rental unit in Vienna"; the name the host gave is in the description.
    const given = /airbnb/i.test(final.hostname) ? decode(meta(html, 'og:description') ?? '').trim() : '';
    const title = meta(html, 'og:title');
    const lat = Number(meta(html, 'place:location:latitude') ?? /"latitude"\s*:\s*"?(-?\d+\.\d+)/.exec(html)?.[1]);
    const lng = Number(meta(html, 'place:location:longitude') ?? /"longitude"\s*:\s*"?(-?\d+\.\d+)/.exec(html)?.[1]);
    const image = meta(html, 'og:image');
    const street = /"streetAddress"\s*:\s*"((?:[^"\\]|\\.){4,200})"/.exec(html)?.[1];
    let address: string | null = null;
    try {
      address = street && !RENTAL.test(final.hostname) ? decode(JSON.parse(`"${street}"`)).trim() || null : null;
    } catch {
      /* an address that cannot be read is no address */
    }
    return {
      url: none.url,
      address,
      name: given && given.length <= 80 ? given : title ? cleanTitle(title) || null : null,
      imageUrl: image && /^https:\/\//.test(image) ? decode(image) : null,
      coords: Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null,
    };
  } catch {
    return none;
  }
}

/** Booking keeps the property name in the address itself: /hotel/it/belvedere-bellagio.he.html */
function nameFromPath(url: URL): string | null {
  const slug = /\/hotel\/[a-z]{2}\/([^./]+)/i.exec(url.pathname)?.[1] ?? null;
  if (!slug) return null;
  return decodeURIComponent(slug).split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

/** Flat, floor and staircase parts of an address: the map knows the building, not the door. */
const UNIT = /^(?:(?:int|interno|apt|apartment|app|appartamento|flat|unit|suite|piso|piano|floor|étage|etage|scala|esc|stiege|top|door|porta|dto|esq|dcha|izq|r\/c)\b\.?\s*[\w-]*|\d+\s*(?:º|°|ª)?\s*(?:esq|dto|dcha|izq|piano|floor|étage|stock|og)?\.?|#\s*\w+)$/i;

/** The text as written, then without flat and floor parts, then the street line alone. */
function variants(text: string): string[] {
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  const noUnit = parts.filter((p, i) => i === 0 || !UNIT.test(p));
  const noPostcode = noUnit.map((p) => p.replace(/\b\d{4,5}(?:-\d{3})?\b/g, '').replace(/\b[A-Z]{2}\b$/, '').trim()).filter(Boolean);
  return [...new Set([text, noUnit.join(', '), noPostcode.join(', '), parts[0]])].filter(Boolean);
}

export async function resolveLodging(input: string, near: string | null, anchor: LatLng | null): Promise<ResolvedLodging> {
  const text = input.trim();
  let url: URL | null = null;
  const link = linkIn(text);
  if (link) {
    try {
      url = new URL(link);
    } catch {
      url = null;
    }
  }
  const close = (c: LatLng | null) => (c && (!anchor || haversineKm(c, anchor) <= NEAR_KM) ? c : null);
  /** A building or a named place wins; a match on the street alone is kept as second best. */
  const find = async (name: string): Promise<{ lat: number; lng: number; street: boolean } | null> => {
    let street: LatLng | null = null;
    for (const v of variants(name).slice(0, 3)) {
      // A text that names its town is searched as written; a bare street or name gets the base added.
      const queries = !near ? [v] : v.includes(',') ? [v, `${v}, ${near}`] : [`${v}, ${near}`];
      for (const q of queries) {
        const hit = await geocode(q, anchor ?? undefined);
        if (!hit || !close(hit)) continue;
        if (hit.kind !== 'street') return { lat: hit.lat, lng: hit.lng, street: false };
        street ??= hit;
      }
    }
    if (street) return { lat: street.lat, lng: street.lng, street: true };
    // The name search is the second source: it also answers when the first one is down.
    const loose =
      close(await locate(name, near).catch(() => null)) ??
      (near ? close(await locate(`${variants(name)[1] ?? name}, ${near}`, near).catch(() => null)) : null);
    return loose ? { lat: loose.lat, lng: loose.lng, street: false } : null;
  };

  if (!url) {
    let coords = await find(text);
    // Hebrew is not how maps abroad spell their streets: try once more in the local spelling.
    if (!coords && /[\u0590-\u05ff]/.test(text)) {
      const latin = await latinSpelling(text, near);
      if (latin) coords = await find(latin);
    }
    return { name: text, url: null, site: null, lat: coords?.lat ?? null, lng: coords?.lng ?? null, streetLevel: coords?.street ?? false, imageUrl: null, kind: null };
  }

  const known = READABLE.test(url.hostname);
  const page = known ? await readPage(url) : { name: null, imageUrl: null, coords: null, address: null, url };
  url = page.url;
  const host = url.hostname.replace(/^www\./, '');
  const name = page.name ?? nameFromPath(url);
  // The saved link carries no account, affiliate or tracking identifiers.
  if (known) url.search = '';
  else for (const key of [...url.searchParams.keys()]) if (/^(utm_|aid$|label$|sid$|gclid$|fbclid$|ref$|affiliate)/i.test(key)) url.searchParams.delete(key);
  url.hash = '';
  // The page knows where its place is, even when that is far from the base: the plan warns about the distance.
  const coords = page.coords ? { ...page.coords, street: false } : page.address ? ((await find(page.address)) ?? (name ? await find(name) : null)) : name && !RENTAL.test(url.hostname) ? await find(name) : null;
  return {
    name,
    url: url.toString(),
    site: host,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    streetLevel: coords?.street ?? false,
    imageUrl: page.imageUrl,
    address: page.address,
    kind: RENTAL.test(host) ? 'apartment' : null,
  };
}

export interface ResolvedPlace {
  lat: number;
  lng: number;
  imageUrl: string | null;
  sourceUrl: string | null;
}

/**
 * A place the user typed by hand: a sight, a restaurant, a viewpoint. Found on the map, with a
 * photo when the place has an article of its own. null when nothing near the area answers to the name.
 */
export async function resolvePlace(input: string, near: string | null): Promise<ResolvedPlace | null> {
  const text = input.trim();
  const hebrew = /[\u0590-\u05ff]/.test(text);
  // A namesake in another country is not the place: whatever is found has to sit in the trip's area.
  const anchor = near ? await locate(near, null).catch(() => null) : null;
  const here = <T extends LatLng>(c: T | null): T | null => (c && (!anchor || haversineKm(c, anchor) <= 300) ? c : null);
  const byName = async (name: string): Promise<ResolvedPlace | null> => {
    const rich = near ? here(await enrichPlace(name, near).catch(() => null)) : null;
    if (rich) return { lat: rich.lat, lng: rich.lng, imageUrl: rich.imageUrl, sourceUrl: rich.sourceUrl };
    const plain = here(await locate(name, near).catch(() => null));
    return plain && { lat: plain.lat, lng: plain.lng, imageUrl: null, sourceUrl: null };
  };
  if (!hebrew) return byName(text);
  // Hebrew: the Hebrew sources first; their English title then brings the photo. Otherwise the local spelling.
  const spot = here(await locate(text, near).catch(() => null));
  const english = spot?.label?.split(',')[0] ?? (await latinSpelling(text, near));
  const found = english ? await byName(english) : null;
  if (found && (!spot || haversineKm(found, spot) <= 30)) return found;
  return spot ? { lat: spot.lat, lng: spot.lng, imageUrl: null, sourceUrl: null } : found;
}
