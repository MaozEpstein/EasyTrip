/**
 * Enrichment layer: the language model only names a place and its area.
 * Real coordinates and a real photo come from here (Wikipedia + Photon/OSM),
 * so nothing on the map is a model hallucination.
 */
import { haversineKm, type LatLng } from '../shared/geo';
import type { PlaceDetails } from '../shared/types';

const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const MAX_KM_FROM_AREA = 250;

/** Per-host queue: public APIs throttle bursts, so requests go out paced, not all at once. */
function limiter(concurrency: number, gapMs: number) {
  let active = 0;
  let nextSlot = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= concurrency) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      const wait = nextSlot - Date.now();
      nextSlot = Math.max(Date.now(), nextSlot) + gapMs;
      if (wait > 0) await sleep(wait);
      return await task();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const limits = { wiki: limiter(2, 200), photon: limiter(1, 300), nominatim: limiter(1, 1100), voyage: limiter(2, 200) };

/** A source that stopped answering is left alone for a minute, so one outage does not stall every lookup. */
const downUntil: Partial<Record<keyof typeof limits, number>> = {};
/** When each source last failed to answer: "the map did not answer" must never be told as "there is no such place". */
const silentAt: Partial<Record<keyof typeof limits, number>> = {};

/** Waits until the sources a place is looked up in are worth asking again, up to a limit. */
export async function waitForSources(maxMs: number): Promise<void> {
  const until = Math.max(downUntil.wiki ?? 0, downUntil.nominatim ?? 0);
  const wait = Math.min(until - Date.now() + 200, maxMs);
  if (wait > 0) await sleep(wait);
}

async function getJson(host: keyof typeof limits, url: string): Promise<any | null> {
  const silent = () => {
    silentAt[host] = Date.now();
    return null;
  };
  let broken = 0;
  let slow = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((downUntil[host] ?? 0) > Date.now()) return silent();
    const retryAfter = await limits[host](async () => {
      if ((downUntil[host] ?? 0) > Date.now()) return { data: silent() };
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': UA, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) return { data: await res.json() };
        if (res.status !== 429 && res.status < 500) {
          console.warn(`[sources] ${host} answered ${res.status}`);
          return { data: null };
        }
        const wait = Number(res.headers.get('retry-after')) || 1;
        // Asked to slow down for a good while: nobody else in the queue knocks either. What is missing is filled in later.
        if (wait > 4) {
          console.warn(`[sources] ${host} asked to wait ${wait}s (status ${res.status})`);
          downUntil[host] = Date.now() + Math.min(wait, 90) * 1000;
          return { data: silent() };
        }
        return wait * 1000;
      } catch (e) {
        // No answer within the time limit. One slow moment is forgiven where nothing can stand in for the source;
        // after that it is down or refusing us, and nobody else queues behind it.
        if ((e as Error)?.name === 'TimeoutError') {
          if (host !== 'photon' && ++slow < 2) return 300;
          console.warn(`[sources] ${host} did not answer in time`);
          downUntil[host] = Date.now() + (host === 'photon' ? 60_000 : 20_000);
          return { data: silent() };
        }
        broken++;
        return 800; // network hiccup: retry
      }
    });
    if (typeof retryAfter === 'object') return retryAfter.data;
    await sleep(retryAfter * (attempt + 1));
  }
  // The connection itself failed three times in a row: leave the source alone for a minute, so every lookup does not wait on it again.
  if (broken === 3) {
    console.warn(`[sources] ${host}: the connection failed three times`);
    downUntil[host] = Date.now() + 60_000;
  }
  return silent();
}

const geocodeCache = new Map<string, Promise<(LatLng & { kind: string | null; spanKm: number | null }) | null>>();

/** One question to OpenStreetMap's own search, in its turn. null = no answer. */
export const askNominatim = (url: string): Promise<any | null> => getJson('nominatim', url);

/** Free-text geocoding through Photon (OpenStreetMap data). `bias` prefers matches near a point. */
export function geocode(query: string, bias?: LatLng): Promise<(LatLng & { kind: string | null; spanKm: number | null }) | null> {
  const key = query.trim().toLowerCase() + (bias ? `|${bias.lat.toFixed(2)},${bias.lng.toFixed(2)}` : '');
  let hit = geocodeCache.get(key);
  if (!hit) {
    hit = (async () => {
      const data = await getJson(
        'photon',
        `https://photon.komoot.io/api/?limit=1&lang=en&q=${encodeURIComponent(query)}${bias ? `&lat=${bias.lat}&lon=${bias.lng}` : ''}`,
      );
      const c = data?.features?.[0]?.geometry?.coordinates;
      // kind: "house" for a building or a named place, "street" when only the street was matched.
      // spanKm: how far the matched thing stretches, corner to corner. A town is a few km, a region a hundred.
      const [west, north, east, south] = (data?.features?.[0]?.properties?.extent ?? []).map(Number);
      const spanKm = [west, north, east, south].every(Number.isFinite) ? haversineKm({ lat: south, lng: west }, { lat: north, lng: east }) : null;
      if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') return { lat: c[1], lng: c[0], kind: data.features[0].properties?.type ?? null, spanKm };
      // Photon found nothing or is not answering: OpenStreetMap's own search is slower (one request a second) but stands in.
      if (bias) return null;
      const alt = (await getJson('nominatim', `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=en&q=${encodeURIComponent(query)}`))?.[0];
      const lat = Number(alt?.lat);
      const lng = Number(alt?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const [s, n, w, e] = (alt.boundingbox ?? []).map(Number);
      const kind = ['house', 'building'].includes(alt.addresstype) ? 'house' : alt.addresstype === 'road' ? 'street' : typeof alt.addresstype === 'string' ? alt.addresstype : null;
      return { lat, lng, kind, spanKm: [s, n, w, e].every(Number.isFinite) ? haversineKm({ lat: s, lng: w }, { lat: n, lng: e }) : null };
    })();
    geocodeCache.set(key, hit);
    void hit.then((v) => v ?? geocodeCache.delete(key)); // don't remember misses
  }
  return hit;
}

/**
 * "Dolomites" or "Lake Como" as a base is a region, not a place to sleep in. The map knows how far
 * a name stretches; a wide one is marked, and the board remarks on it. The choice stays with the user.
 */
export async function wideSpan(searchArea: string): Promise<{ spanKm?: number }> {
  const hit = await geocode(searchArea).catch(() => null);
  if (!hit?.spanKm) return {};
  const limit = hit.kind === 'other' ? 30 : hit.kind === 'county' || hit.kind === 'state' || hit.kind === 'country' ? 60 : Infinity;
  return hit.spanKm > limit ? { spanKm: Math.round(hit.spanKm) } : {};
}

/** OpenStreetMap's name search, held inside a box around the area. Slower, but it cannot land on a namesake far away. */
async function searchNear(name: string, area: string, anchor: LatLng): Promise<(LatLng & { kind: string | null; spanKm: number | null }) | null> {
  const dLat = MAX_KM_FROM_AREA / 110.574;
  const dLng = MAX_KM_FROM_AREA / (111.32 * Math.max(0.2, Math.cos((anchor.lat * Math.PI) / 180)));
  const box = [anchor.lng - dLng, anchor.lat + dLat, anchor.lng + dLng, anchor.lat - dLat].map((n) => n.toFixed(4)).join(',');
  const hit = (await getJson('nominatim', `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=en&bounded=1&viewbox=${box}&q=${encodeURIComponent(name)}`))?.[0];
  const lat = Number(hit?.lat);
  const lng = Number(hit?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !titleMatches(name.split(',')[0], String(hit.name ?? ''), area)) return null;
  return { lat, lng, kind: typeof hit.addresstype === 'string' ? hit.addresstype : null, spanKm: null };
}

export interface Located extends LatLng {
  /** The place as booking sites know it, in English, when a source gave one. */
  label: string | null;
}

const locateCache = new Map<string, Promise<Located | null>>();

/**
 * Finds a place the user typed by hand, in Hebrew or any other language, optionally
 * near a known area. Hebrew Wikipedia knows Hebrew town names and their English
 * titles; OpenStreetMap's name search covers the rest. With an area to go by, the
 * candidate closest to it wins, so "Como" lands in Italy and not on a street elsewhere.
 */
export function locate(name: string, near: string | null): Promise<Located | null> {
  const key = `${name.trim().toLowerCase()}|${near?.trim().toLowerCase() ?? ''}`;
  let hit = locateCache.get(key);
  if (!hit) {
    hit = locateUncached(name.trim(), near?.trim() || null);
    locateCache.set(key, hit);
    void hit.then((v) => v ?? locateCache.delete(key));
  }
  return hit;
}

async function locateUncached(name: string, near: string | null): Promise<Located | null> {
  const anchor = near ? await locate(near, null) : null;
  const candidates: Located[] = [];

  if (/[\u0590-\u05ff]/.test(name)) {
    const data = await getJson(
      'wiki',
      `https://he.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=5&gsrsearch=${encodeURIComponent(name)}&prop=coordinates|langlinks&lllang=en&colimit=max&lllimit=max`,
    );
    const pages = Object.values(data?.query?.pages ?? {}) as any[];
    pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    for (const p of pages) {
      const c = p.coordinates?.[0];
      if (typeof c?.lat === 'number' && typeof c?.lon === 'number') {
        candidates.push({ lat: c.lat, lng: c.lon, label: p.langlinks?.[0]?.['*'] ?? null });
      }
    }
  }

  const osm = await getJson(
    'nominatim',
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&accept-language=en&q=${encodeURIComponent(name)}`,
  );
  for (const r of Array.isArray(osm) ? osm : []) {
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const parts = [r.name, r.address?.state ?? r.address?.region, r.address?.country].filter(Boolean);
    candidates.push({ lat, lng, label: parts.length ? [...new Set(parts)].join(', ') : null });
  }

  if (!candidates.length) {
    const plain = await geocode(near ? `${name}, ${near}` : name);
    return plain ? { lat: plain.lat, lng: plain.lng, label: null } : null;
  }
  if (!anchor) return candidates[0];
  const nearest = candidates
    .map((c) => ({ c, km: haversineKm(c, anchor) }))
    .sort((a, b) => a.km - b.km)[0];
  // Nothing in the area: the typed name is probably a place elsewhere, so trust the best match.
  return nearest.km <= 400 ? nearest.c : candidates[0];
}

interface WikiPage {
  title: string;
  coords: LatLng | null;
  imageUrl: string | null;
  url: string | null;
  /** Readers in an ordinary month: a sign of fame, not of quality. */
  readers: number | null;
}

/** What is asked about every article, so one request brings the point, the photo and the readers together. */
const PAGE_PROPS = { prop: 'coordinates|pageimages|info|pageviews', piprop: 'thumbnail', pithumbsize: '800', pilimit: 'max', colimit: 'max', pvipdays: '60', inprop: 'url', redirects: '1' };

/** Drawings an article opens with when it has no photo: a logo, a locator map, a coat of arms. Not a picture of the place. */
const NO_PHOTO = /\.svg|(^|[^a-z])(logo|coat[ _]of[ _]arms|flag[ _]of|locator|location[ _]map|bras[aã]o|wappen)([^a-z]|$)/i;

function wikiPage(p: any): WikiPage {
  const c = p.coordinates?.[0];
  const views = Object.values(p.pageviews ?? {}).filter((n): n is number => typeof n === 'number');
  return {
    title: String(p.title ?? ''),
    coords: c && typeof c.lat === 'number' && typeof c.lon === 'number' ? { lat: c.lat, lng: c.lon } : null,
    imageUrl: typeof p.thumbnail?.source === 'string' && !NO_PHOTO.test(decodeURIComponent(p.thumbnail.source.split('?')[0].split('/').pop() ?? '')) ? p.thumbnail.source : null,
    url: typeof p.fullurl === 'string' ? p.fullurl : null,
    readers: views.length >= 10 ? Math.round((views.reduce((a, b) => a + b, 0) / views.length) * 30) : null,
  };
}

/** Articles with a photo around a point, the best known first: for "beautiful places near me". One request. */
export async function sightsAround(at: LatLng, radiusM: number): Promise<{ title: string; lat: number; lng: number; imageUrl: string; url: string | null; readers: number | null }[] | null> {
  const data = await getJson('wiki', `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', generator: 'geosearch', ggscoord: `${at.lat}|${at.lng}`, ggsradius: String(Math.min(10_000, Math.max(100, radiusM))), ggslimit: '50', ggsnamespace: '0', ...PAGE_PROPS })}`);
  if (!data || data.error) return null;
  return (Object.values(data.query?.pages ?? {}) as any[])
    .map(wikiPage)
    .flatMap((p) => (p.coords && p.imageUrl ? [{ title: p.title, lat: p.coords.lat, lng: p.coords.lng, imageUrl: p.imageUrl, url: p.url, readers: p.readers }] : []))
    .sort((a, b) => (b.readers ?? 0) - (a.readers ?? 0));
}

const titled = new Map<string, WikiPage>();
/** Names that are no article's title: not asked again, since every request counts against the few a minute Wikipedia allows. */
const untitled = new Set<string>();
const titleKey = (s: string) => s.trim().toLowerCase();

/**
 * Looks many places up in one request, by the titles of their articles. Wikipedia allows only so many requests
 * a minute, and a trip is thirty places: what is found here needs no search of its own.
 */
export async function primePlaces(names: string[]): Promise<boolean> {
  // "National Museum, Prague" may be an article under that title, or under the name alone.
  const forms = names.flatMap((n) => [n.trim(), n.split(',')[0].trim()]);
  const wanted = [...new Set(forms)].filter((n) => n && !n.includes('|') && !titled.has(titleKey(n)) && !untitled.has(titleKey(n)));
  for (let i = 0; i < wanted.length; i += 50) {
    const batch = wanted.slice(i, i + 50);
    const query = { action: 'query', format: 'json', titles: batch.join('|'), ...PAGE_PROPS };
    const data = await getJson('wiki', `https://en.wikipedia.org/w/api.php?${new URLSearchParams(query)}`);
    if (!data || data.error) return false;
    // The readers of fifty articles come in two parts; the points and the photos are whole in the first.
    if (data.continue?.pvipcontinue) {
      const more = await getJson('wiki', `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ ...query, ...data.continue })}`);
      for (const [id, p] of Object.entries((more?.query?.pages ?? {}) as Record<string, any>)) if (p.pageviews && data.query?.pages?.[id]) data.query.pages[id].pageviews = p.pageviews;
    }
    const step = new Map<string, string>([...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])].map((r: { from: string; to: string }) => [r.from, r.to]));
    const byTitle = new Map((Object.values(data.query?.pages ?? {}) as any[]).filter((p) => p.missing === undefined).map((p) => [String(p.title), wikiPage(p)]));
    for (const name of batch) {
      let title = name;
      for (let hop = 0; hop < 4 && step.has(title); hop++) title = step.get(title)!;
      const page = byTitle.get(title);
      if (page?.coords) titled.set(titleKey(name), page);
      else untitled.add(titleKey(name));
    }
  }
  return true;
}

const wikiCache = new Map<string, Promise<WikiPage[]>>();

function wikiSearch(query: string): Promise<WikiPage[]> {
  let hit = wikiCache.get(query);
  if (!hit) {
    hit = wikiSearchUncached(query);
    wikiCache.set(query, hit);
    void hit.then((v) => v.length || wikiCache.delete(query)); // don't remember misses
  }
  return hit;
}

const wikiSearchUncached = async (query: string) => (await wikiPages(query)) ?? [];

/** null when Wikipedia did not answer, which is not the same as having nothing. */
async function wikiPages(query: string): Promise<WikiPage[] | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: query,
    gsrlimit: '4',
    ...PAGE_PROPS,
  });
  const data = await getJson('wiki', `https://en.wikipedia.org/w/api.php?${params}`);
  // A refusal that comes as an ordinary answer ("too many requests") is no answer: never "nothing found".
  if (!data || data.error) return null;
  const pages: any[] = Object.values(data.query?.pages ?? {});
  return pages
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map(wikiPage);
}

export interface Enriched {
  lat: number;
  lng: number;
  imageUrl: string | null;
  sourceUrl: string | null;
  /** Title of the place's own English Wikipedia article, when that is what was found. */
  wikiTitle: string | null;
  readers?: number | null;
}

const hebrewCache = new Map<string, Promise<string | null>>();

/**
 * The Hebrew name of a town or area, from the Hebrew Wikipedia article linked to its
 * English one. Models sometimes garble Hebrew transliterations; this one is written by people.
 */
export function hebrewName(wikiTitle: string): Promise<string | null> {
  let hit = hebrewCache.get(wikiTitle);
  if (!hit) {
    hit = (async () => {
      const params = new URLSearchParams({ action: 'query', format: 'json', titles: wikiTitle, prop: 'langlinks', lllang: 'he', redirects: '1' });
      const data = await getJson('wiki', `https://en.wikipedia.org/w/api.php?${params}`);
      const page = Object.values(data?.query?.pages ?? {})[0] as any;
      // No Hebrew article: Wikidata often still carries a Hebrew label for the place.
      const label = async () => {
        const q = new URLSearchParams({ action: 'wbgetentities', format: 'json', sites: 'enwiki', titles: wikiTitle, props: 'labels', languages: 'he' });
        const entities = (await getJson('wiki', `https://www.wikidata.org/w/api.php?${q}`))?.entities ?? {};
        return (Object.values(entities)[0] as any)?.labels?.he?.value;
      };
      const title = page?.langlinks?.[0]?.['*'] ?? (await label());
      // "קומו (עיר)" and "בלאג'ו, לומברדיה" are shown as the bare name.
      const name = typeof title === 'string' ? title.replace(/\s*\(.*?\)/g, '').split(',')[0].trim() : '';
      return name && name.length <= 40 ? name : null;
    })();
    hebrewCache.set(wikiTitle, hit);
    void hit.then((v) => v ?? hebrewCache.delete(wikiTitle));
  }
  return hit;
}

const tokens = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

const KIND_WORDS = new Set('restaurant restaurace ristorante restaurante cafe kavarna bar pub club hotel kosher villa lake lago lac see museum museo musee church chiesa cathedral basilica castle castello schloss palace palazzo park parco garden gardens giardini mount monte mont piazza square bridge ponte tower torre temple shrine market mercato beach waterfall falls pass passo valley val national saint san santa sankt the and del della dei delle des von'.split(' '));

/** Is this article really about the place we asked for (and not just a nearby search hit)? */
function titleMatches(lookupName: string, title: string, area = ''): boolean {
  const want = tokens(lookupName);
  const got = tokens(title.replace(/\(.*?\)/g, '').split(',')[0]);
  if (!want.length || !got.length) return false;
  // "Villa Monastero" is not "Villa Olmo": words that say what kind of place it is do not make a match.
  // Neither is the city's own name: "Prague Boats" is not "Prague Zoo".
  const around = new Set(tokens(area));
  const telling = (list: string[]) => list.filter((t) => !KIND_WORDS.has(t) && !around.has(t));
  const key = telling(want);
  if (!key.length || !telling(got).length) {
    const shared = want.filter((t) => got.includes(t)).length;
    return shared >= want.length / 2 || got.every((t) => want.includes(t));
  }
  const shared = key.filter((t) => got.includes(t)).length;
  return (shared > 0 && shared >= key.length / 2) || telling(got).every((t) => want.includes(t));
}

/**
 * A named place through Photon, accepted only when the map's own name for it answers to the name asked for.
 * The service always returns something: for a restaurant it does not know, the nearest big building of the city.
 */
async function geocodeNamed(name: string, area: string, query: string, bias?: LatLng): Promise<LatLng | null> {
  const data = await getJson('photon', `https://photon.komoot.io/api/?limit=6&lang=en&q=${encodeURIComponent(query)}${bias ? `&lat=${bias.lat}&lon=${bias.lng}` : ''}`);
  const short = name.split(',')[0];
  for (const f of data?.features ?? []) {
    const [lng, lat] = f.geometry?.coordinates ?? [];
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    if (titleMatches(short, String(f.properties?.name ?? ''), area)) return { lat, lng };
  }
  return null;
}

/**
 * The place, null when the sources answered and do not know it, or 'busy' when they did not answer.
 * `known` are points of the trip that are already on the map, so a well-known place needs no lookup of its area.
 */
export async function findPlace(lookupName: string, area: string, known: LatLng[] = []): Promise<Enriched | null | 'busy'> {
  const started = Date.now();
  for (const form of [lookupName, lookupName.split(',')[0]]) {
    const own = titled.get(titleKey(form));
    if (own?.coords && known.some((k) => haversineKm(own.coords!, k) <= 100)) return { ...own.coords, imageUrl: own.imageUrl, sourceUrl: own.url, wikiTitle: own.title, readers: own.readers };
  }
  const hit = await enrichPlace(lookupName, area);
  if (hit) return hit;
  return Math.max(silentAt.wiki ?? 0, silentAt.nominatim ?? 0) >= started ? 'busy' : null;
}

export async function enrichPlace(lookupName: string, area: string): Promise<Enriched | null> {
  // The name with its area finds the right one among namesakes; the name alone finds a well-known place
  // that the area's words would drown ("Seljalandsfoss South Coast, Iceland" leads to a river nearby).
  const anchor = await geocode(area);
  // An article under this very title, standing in the trip's area: no search needed.
  for (const form of [lookupName, lookupName.split(',')[0]]) {
    const own = titled.get(titleKey(form));
    if (own?.coords && anchor && haversineKm(own.coords, anchor) <= MAX_KM_FROM_AREA) return { ...own.coords, imageUrl: own.imageUrl, sourceUrl: own.url, wikiTitle: own.title, readers: own.readers };
  }
  const alone = await wikiSearch(lookupName);
  const settled = alone.some((p) => p.coords && p.imageUrl && titleMatches(lookupName, p.title, area) && anchor && haversineKm(p.coords, anchor) <= 60);
  const withArea = settled ? [] : await wikiSearch(`${lookupName} ${area}`);
  const found = [...withArea, ...alone.filter((p) => !withArea.some((q) => q.title === p.title))];
  const near = (c: LatLng) => !anchor || haversineKm(c, anchor) <= MAX_KM_FROM_AREA;
  // Articles about this place, exact title first ("Como" before "Lake Como").
  const exact = (title: string) => tokens(title.replace(/\(.*?\)/g, '').split(',')[0]).join(' ') === tokens(lookupName).join(' ');
  const pages = found
    .filter((p) => titleMatches(lookupName, p.title, area))
    .sort((a, b) => Number(exact(b.title)) - Number(exact(a.title)));

  // Best case: the place's own Wikipedia article, located where the place should be.
  // An article under a merely similar title has to stand close by: "King David" is also a name in the next country.
  const page = pages.find((p) => p.coords && near(p.coords) && (exact(p.title) || !anchor || haversineKm(p.coords, anchor) <= 100));
  if (page?.coords) return { ...page.coords, imageUrl: page.imageUrl, sourceUrl: page.url, wikiTitle: exact(page.title) ? page.title : null, readers: page.readers };

  // Otherwise geocode the name itself; keep the matching article's photo if there is one.
  // Take the first answer that lies where the place should be, not just the first answer: a namesake in another
  // country is an answer too. Then the map's own search, kept inside the area, before giving up.
  let coords: LatLng | null = null;
  const bare = lookupName.split(',')[0].trim();
  for (const attempt of [() => geocodeNamed(lookupName, area, `${bare}, ${area}`, anchor ?? undefined), () => geocodeNamed(lookupName, area, bare, anchor ?? undefined), () => (anchor ? searchNear(lookupName, area, anchor) : Promise.resolve(null))]) {
    const c = await attempt().catch(() => null);
    if (c && (!anchor || haversineKm(c, anchor) <= 150)) {
      coords = c;
      break;
    }
  }
  if (coords) {
    // A top search hit under another title (e.g. a local-language name) still counts
    // when it sits on the same spot.
    const first = found[0];
    const away = (p?: WikiPage) => (p?.coords ? haversineKm(p.coords, coords) : Infinity);
    // No photo is better than the photo of a neighbour, or of a namesake in another country.
    const samePlace = found.find((p) => away(p) <= 0.05) ?? (away(first) <= 0.15 ? first : undefined);
    const top = pages.find((p) => away(p) <= 3) ?? samePlace;
    return { ...coords, imageUrl: top?.imageUrl ?? null, sourceUrl: top?.url ?? null, wikiTitle: null };
  }
  return null;
}

/**
 * A photo for a place already on the board: asked again later when the first lookup found none, because
 * a source that was too busy then usually answers now. `answered` is false while it still does not.
 */
export async function placePhoto(name: string, area: string, at: LatLng, nature = false): Promise<{ answered: boolean; imageUrl: string | null; readers?: number | null }> {
  const away = (p: WikiPage) => (p.coords ? haversineKm(p.coords, at) : Infinity);
  const yes = (p: WikiPage) => ({ answered: true, imageUrl: p.imageUrl, readers: p.readers });
  // Wikipedia allows about ten requests a minute, and a long trip is a hundred places: each step here is one
  // request, and the likeliest comes first. The article under the very name:
  await primePlaces([name]);
  const byTitle = titledPhoto(name, at);
  if (byTitle) return yes(byTitle);
  // Out in nature, what stands at the point: a trailhead or a viewpoint has no article of its own, but the lake or
  // the peak it is for is right there ("Maroon Lake" is the article "Maroon Bells"). Not in a city, where what
  // stands near is another building.
  if (nature) {
    const data = await getJson('wiki', `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', generator: 'geosearch', ggscoord: `${at.lat}|${at.lng}`, ggsradius: '2500', ggslimit: '10', ...PAGE_PROPS })}`);
    if (!data || data.error) return { answered: false, imageUrl: null };
    const near = (Object.values(data.query?.pages ?? {}) as any[]).map(wikiPage).filter((p) => p.imageUrl && away(p) <= 2.5);
    // Of what stands there, only the one the name itself speaks of (the words before the comma, not the region's):
    // the best known thing nearby may be a power station beside the canyon, and no photo is better than a wrong one.
    const want = tokens(name.split(',')[0]).filter((t) => !KIND_WORDS.has(t));
    const pick = near.sort((x, y) => away(x) - away(y)).find((p) => tokens(p.title.replace(/\(.*?\)/g, '').split(',')[0]).some((t) => want.includes(t)));
    if (pick) return yes(pick);
  }
  const seen: WikiPage[] = [];
  // The area helps the search only in the letters the articles are written in.
  // eslint-disable-next-line no-control-regex -- the control range is the point: it means "plain characters only"
  for (const query of /^[\x00-\u024f]*$/.test(area) && area.trim() ? [name, `${name} ${area}`] : [name]) {
    const pages = await wikiPages(query);
    if (!pages) return { answered: false, imageUrl: null };
    seen.push(...pages);
    // The article has to stand where the place stands, so a namesake's photo is never shown.
    const own = pages.find((p) => p.imageUrl && titleMatches(name, p.title, area) && away(p) <= 3) ?? pages.find((p) => p.imageUrl && away(p) <= 0.05);
    if (own) return yes(own);
  }
  // A local name ("Pražský hrad") leads to an article with another title: the first answer, when it is right there.
  const first = seen[0];
  const there = first?.coords && haversineKm(first.coords, at) <= 0.15;
  return { answered: true, imageUrl: there ? first.imageUrl : null, readers: there ? first.readers : null };
}

const titledPhoto = (name: string, at: LatLng) =>
  [name.trim(), name.split(',')[0].trim()].map((n) => titled.get(titleKey(n))).find((p) => p?.imageUrl && p.coords && haversineKm(p.coords, at) <= 5);

/**
 * Photos for many places in one go: every name is asked as an article's title, fifty to a request. A place that is
 * not in the answer has no article under its own name, and is looked for alone.
 */
export async function placePhotos(list: { id: string; name: string; lat: number; lng: number }[]): Promise<{ found: Record<string, { imageUrl: string; readers: number | null }>; complete: boolean }> {
  // Not complete: the source stopped answering midway, and the rest is worth asking again in a minute.
  const complete = await primePlaces(list.map((p) => p.name));
  const found: Record<string, { imageUrl: string; readers: number | null }> = {};
  for (const p of list) {
    const page = titledPhoto(p.name, p);
    if (page?.imageUrl) found[p.id] = { imageUrl: page.imageUrl, readers: page.readers };
  }
  return { found, complete };
}

const outlineCache = new Map<string, Promise<unknown | null>>();

/**
 * The boundary of a neighbourhood, quarter or village as OpenStreetMap draws it, simplified.
 * null when the map knows the place only as a point, or when what it found is somewhere else.
 */
export function areaOutline(query: string, anchor: LatLng | null): Promise<unknown | null> {
  const key = query.trim().toLowerCase();
  let hit = outlineCache.get(key);
  if (!hit) {
    hit = (async () => {
      const data = await getJson(
        'nominatim',
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=4&polygon_geojson=1&polygon_threshold=0.00005&accept-language=en&q=${encodeURIComponent(query)}`,
      );
      for (const r of Array.isArray(data) ? data : []) {
        const g = r.geojson;
        if (g?.type !== 'Polygon' && g?.type !== 'MultiPolygon') continue;
        const [south, north, west, east] = (r.boundingbox ?? []).map(Number);
        if (![south, north, west, east].every(Number.isFinite)) continue;
        // A quarter or a village, not a province; and the one near the base, not a namesake.
        if (haversineKm({ lat: south, lng: west }, { lat: north, lng: east }) > 25) continue;
        if (anchor && haversineKm({ lat: (south + north) / 2, lng: (west + east) / 2 }, anchor) > 60) continue;
        return g;
      }
      return null;
    })();
    outlineCache.set(key, hit);
    void hit.then((v) => v ?? outlineCache.delete(key));
  }
  return hit;
}

// ---------------------------------------------------------------------------
// Sources beyond Wikipedia: a travel guide for ideas, and the map's own facts about a place.
// ---------------------------------------------------------------------------

export interface Guide {
  title: string;
  url: string;
  sections: { name: string; text: string }[];
  /** Guides of the city's own districts, when it has them: each can be read the same way. */
  districts: string[];
  /** The places the guide lists one by one, with what it says of each. */
  listings: Listing[];
  /** What the guide says about yearly festivals, events and spectator sports. */
  events?: string;
}

/** One place as a guide lists it: a name and, when the writers gave them, where it is, its hours, its price and its site. */
export interface Listing {
  kind: string;
  name: string;
  alt: string | null;
  lat: number | null;
  lng: number | null;
  hours: string | null;
  price: string | null;
  site: string | null;
  guide: string;
  url: string;
}

/** Every listing read so far, across guides: a place suggested later is matched against them. */
const listed: Listing[] = [];
const plainName = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(the|of|and|de|la|le|el|di|du)\b/g, ' ').replace(/[^a-z0-9\u0590-\u05ff]+/g, ' ').trim();
const plainText = (s: string) => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+\s+([^\]]*)\]/g, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/<[^>]+>/g, '').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Reads the listing templates of a guide's source text: {{see|name=…|lat=…|hours=…}}. */
export function parseListings(wikitext: string, guide: string, url: string): Listing[] {
  const out: Listing[] = [];
  const open = /\{\{\s*(see|do|eat|drink|buy|listing)\s*\|/gi;
  let m: RegExpExecArray | null;
  while ((m = open.exec(wikitext))) {
    // The end of this template: braces and links inside it are counted, not cut.
    let depth = 1;
    let i = open.lastIndex;
    const parts: string[] = [];
    let from = i;
    let square = 0;
    for (; i < wikitext.length && depth > 0; i++) {
      const two = wikitext.substr(i, 2);
      if (two === '{{') { depth++; i++; }
      else if (two === '}}') { depth--; if (depth === 0) parts.push(wikitext.slice(from, i)); i++; }
      else if (two === '[[') { square++; i++; }
      else if (two === ']]') { square = Math.max(0, square - 1); i++; }
      else if (wikitext[i] === '|' && depth === 1 && square === 0) { parts.push(wikitext.slice(from, i)); from = i + 1; }
    }
    open.lastIndex = i;
    const f: Record<string, string> = {};
    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq > 0) f[part.slice(0, eq).trim().toLowerCase()] = plainText(part.slice(eq + 1));
    }
    if (!f.name) continue;
    const lat = Number(f.lat);
    const lng = Number(f.long);
    const here = f.lat && f.long && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    out.push({
      kind: m[1].toLowerCase(),
      name: f.name.slice(0, 120),
      alt: f.alt ? f.alt.slice(0, 120) : null,
      lat: here ? lat : null,
      lng: here ? lng : null,
      hours: f.hours ? f.hours.slice(0, 160) : null,
      price: f.price ? f.price.slice(0, 160) : null,
      site: /^https?:\/\/[^\s]+$/.test(f.url ?? '') ? f.url : null,
      guide,
      url,
    });
  }
  return out;
}

/**
 * The guide's listing of a place found on the map: the same name within a short walk, or one name inside the other
 * when the two points nearly touch. A listing without a point is taken only by its full name, and only near the guide's own places.
 */
export function listingFor(names: string[], at: LatLng): Listing | null {
  const wanted = names.map(plainName).filter((n) => n.length >= 4);
  if (!wanted.length) return null;
  let best: { l: Listing; score: number } | null = null;
  for (const l of listed) {
    const own = [l.name, l.alt ?? ''].map(plainName).filter((n) => n.length >= 4);
    const same = own.some((o) => wanted.includes(o));
    const within = own.some((o) => wanted.some((w) => (o.includes(w) || w.includes(o)) && Math.min(o.length, w.length) >= 6));
    if (!same && !within) continue;
    if (l.lat !== null && l.lng !== null) {
      const km = haversineKm(at, { lat: l.lat, lng: l.lng });
      if (km > (same ? 2 : 0.4)) continue;
      const score = (same ? 10 : 5) - km;
      if (!best || score > best.score) best = { l, score };
    } else if (same && listed.some((o) => o.guide === l.guide && o.lat !== null && haversineKm(at, { lat: o.lat, lng: o.lng! }) <= 40)) {
      if (!best || best.score < 1) best = { l, score: 1 };
    }
  }
  return best?.l ?? null;
}

/** A listed place the map does not know by name: the guide's own point for it, when the name is the same and it is near the area. */
export function listingPoint(names: string[], near: LatLng[]): Listing | null {
  const wanted = names.map(plainName).filter((n) => n.length >= 6);
  return listed.find((l) => l.lat !== null && [l.name, l.alt ?? ''].map(plainName).some((o) => wanted.includes(o)) && near.some((k) => haversineKm(k, { lat: l.lat!, lng: l.lng! }) <= 60)) ?? null;
}

/** How much of each part of a guide is passed on. The whole article of a big city is a small book. */
const GUIDE_PARTS: Record<string, number> = {
  Understand: 700,
  Districts: 1500,
  Regions: 1000,
  Cities: 900,
  'Other destinations': 900,
  'Get around': 700,
  See: 3800,
  Do: 2600,
  Eat: 1300,
};

const guideCache = new Map<string, Promise<Guide | null>>();

/**
 * The Wikivoyage guide of a city, region or district: what travellers go there to see, do and eat,
 * written by people. Ideas and local knowledge for the planner; the map still decides where things are.
 */
export function travelGuide(place: string): Promise<Guide | null> {
  const key = place.trim().toLowerCase();
  let hit = guideCache.get(key);
  if (!hit) {
    hit = travelGuideUncached(place.trim());
    guideCache.set(key, hit);
    void hit.then((v) => v ?? guideCache.delete(key));
  }
  return hit;
}

async function travelGuideUncached(place: string): Promise<Guide | null> {
  const api = 'https://en.wikivoyage.org/w/api.php?format=json&action=query';
  const read = async (title: string) => {
    const data = await getJson('voyage', `${api}&prop=extracts|info|revisions&rvprop=content&rvslots=main&inprop=url&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}`);
    const page = Object.values(data?.query?.pages ?? {})[0] as any;
    return typeof page?.extract === 'string' && page.extract.length > 200 ? page : null;
  };
  let page = await read(place);
  if (!page) {
    // Not a guide's title as written ("Lake Como, Italy"): the guide's own search finds the nearest one.
    const found = await getJson('voyage', `${api}&list=search&srlimit=1&srsearch=${encodeURIComponent(place)}`);
    const title = found?.query?.search?.[0]?.title;
    if (typeof title === 'string') page = await read(title);
  }
  if (!page) return null;

  // Top-level parts of the article: "== See ==" and what follows it.
  const text: string = '\n== Understand ==\n' + page.extract;
  const sections: Guide['sections'] = [];
  const marks = [...text.matchAll(/\n== ([^=\n]+) ==\n/g)];
  marks.forEach((m, n) => {
    const name = m[1].trim();
    const limit = GUIDE_PARTS[name];
    if (!limit) return;
    let body = text.slice(m.index! + m[0].length, marks[n + 1]?.index ?? text.length);
    // The opening of the article and of "Understand" are one thing; history lessons are left out.
    if (name === 'Understand') body = body.split(/\n=== /)[0];
    body = body.replace(/\n=+ ([^=\n]+) =+\n/g, '\n[$1]\n').replace(/\n{2,}/g, '\n').trim();
    if (!body) return;
    const before = sections.find((s) => s.name === name);
    if (before) before.text = `${before.text}\n${body}`.slice(0, limit);
    else sections.push({ name, text: body.length > limit ? `${body.slice(0, limit)}…` : body });
  });
  if (!sections.length) return null;

  const title = String(page.title);
  let districts: string[] = [];
  if (!title.includes('/')) {
    const sub = await getJson('voyage', `${api}&list=prefixsearch&pslimit=30&pssearch=${encodeURIComponent(`${title}/`)}`);
    districts = (sub?.query?.prefixsearch ?? []).map((p: { title: string }) => p.title).filter((t: unknown) => typeof t === 'string' && t.startsWith(`${title}/`));
  }
  const url = typeof page.fullurl === 'string' ? page.fullurl : `https://en.wikivoyage.org/wiki/${encodeURIComponent(title)}`;
  // The same page in its source form, asked for in the same request: there each place is a filled form, with its point, hours and price.
  const source = page.revisions?.[0]?.slots?.main?.['*'];
  const listings = typeof source === 'string' ? parseListings(source, title, url) : [];
  for (let i = listed.length - 1; i >= 0; i--) if (listed[i].guide === title) listed.splice(i, 1);
  listed.push(...listings);
  // Festivals and events sit under "Do" as a part of their own, or as a top-level part.
  const evs: string[] = [];
  for (const m of text.matchAll(/\n(={2,4}) (Festivals and events|Festivals|Events|Spectator sports|Sports and events|Holidays and festivals) \1\n/gi)) {
    const rest = text.slice(m.index! + m[0].length);
    const end = rest.search(new RegExp(`\\n={2,${m[1].length}} [^=\\n]+ ={2,${m[1].length}}\\n`));
    const body = (end < 0 ? rest : rest.slice(0, end)).replace(/\n=+ ([^=\n]+) =+\n/g, '\n[$1]\n').replace(/\n{2,}/g, '\n').trim();
    if (body) evs.push(body);
  }
  const events = evs.join('\n').slice(0, 1800) || undefined;
  return { title, url, sections, districts, listings, events };
}


const detailsCache = new Map<string, Promise<PlaceDetails | null>>();

/** "Vegan Love - The Vegan Burger Bar" is on the map as "Vegan Love": the name without its slogan or its kind. */
function shorterNames(name: string): string[] {
  const head = name.split(/\s+[-–—|:]\s+|\s*[(,]/)[0].trim();
  const bare = head.replace(/\b(restaurant|ristorante|restaurante|restauracja|restaurace|étterem|bistro|caf[eé]|kávézó|bar)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return [...new Set([head, bare])].filter((n) => n.length >= 4 && n !== name.trim());
}

/**
 * What OpenStreetMap's volunteers wrote down about a place: opening hours, its own website, whether it
 * charges, wheelchair access. Often missing, sometimes out of date: shown as such, never as a promise.
 * null when the map did not answer; an object with nulls when it answered and knows nothing.
 */
export function placeDetails(name: string, at: LatLng): Promise<PlaceDetails | null> {
  const key = `${name.trim().toLowerCase()}|${at.lat.toFixed(3)},${at.lng.toFixed(3)}`;
  let hit = detailsCache.get(key);
  if (!hit) {
    hit = (async () => {
      const d = 0.03;
      const ask = (q: string) =>
        getJson('nominatim', `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=4&extratags=1&accept-language=en&bounded=1&viewbox=${at.lng - d},${at.lat + d},${at.lng + d},${at.lat - d}&q=${encodeURIComponent(q)}`);
      let data = await ask(name);
      if (!Array.isArray(data)) return null;
      // What a kitchen serves must come from the place itself, not from a namesake a few streets away.
      const near = (r: any) => Number.isFinite(Number(r?.lat)) && haversineKm(at, { lat: Number(r.lat), lng: Number(r.lon) }) <= 0.15;
      for (const q of shorterNames(name)) {
        if (data.some(near)) break;
        const more = await ask(q);
        if (Array.isArray(more) && more.some(near)) data = more.filter(near);
      }
      const diet = (data as any[]).filter(near).map((r: any) => r?.extratags?.['diet:vegan']).find((v: unknown) => v === 'only' || v === 'yes' || v === 'limited' || v === 'no');
      const vegan: PlaceDetails['vegan'] = diet === 'limited' ? 'yes' : (diet ?? null);
      const tagged = (data as any[])
        .map((r: any) => (r?.extratags && typeof r.extratags === 'object' ? (r.extratags as Record<string, unknown>) : {}))
        .map((x) => {
          const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
          const site = text(x.website ?? x['contact:website'] ?? x.url, 300);
          return {
            hours: text(x.opening_hours, 240),
            website: site && /^https?:\/\/[^\s"'<>]+$/i.test(site) ? site : null,
            fee: x.fee === 'yes' ? true : x.fee === 'no' ? false : null,
            wheelchair: x.wheelchair === 'yes' || x.wheelchair === 'limited' || x.wheelchair === 'no' ? x.wheelchair : null,
            checked: true,
          } as PlaceDetails;
        });
      // The match that knows the most about the place wins: the same museum is often on the map twice (the building and the institution).
      const known = (t: PlaceDetails) => Number(Boolean(t.hours)) * 2 + Number(Boolean(t.website)) + Number(t.fee !== null) + Number(Boolean(t.wheelchair));
      return { ...(tagged.sort((a, b) => known(b) - known(a))[0] ?? { hours: null, website: null, fee: null, wheelchair: null, checked: true }), vegan };
    })();
    detailsCache.set(key, hit);
    void hit.then((v) => v ?? detailsCache.delete(key));
  }
  return hit;
}
