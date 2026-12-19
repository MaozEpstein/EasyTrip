/**
 * What is on in a city on given dates: concerts, matches, shows, from a ticket service's own listing.
 * The key is the user's own and lives in .env. Only the city's point and the dates are sent; nothing about the trip or the traveller.
 */
const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const key = () => process.env.TICKETMASTER_API_KEY?.trim() || '';

export interface LiveEvent {
  name: string;
  kind: 'concert' | 'sport' | 'show' | 'festival' | 'other';
  date: string;
  time: string | null;
  venue: string | null;
  lat: number | null;
  lng: number | null;
  url: string | null;
}

const cache = new Map<string, { at: number; value: LiveEvent[] }>();
const TTL = 30 * 60_000;
let limitedUntil = 0;

const kindOf = (segment: unknown, genre: unknown): LiveEvent['kind'] => {
  const s = `${segment ?? ''} ${genre ?? ''}`.toLowerCase();
  if (s.includes('music')) return 'concert';
  if (s.includes('sport')) return 'sport';
  if (s.includes('arts') || s.includes('theat') || s.includes('comedy')) return 'show';
  if (s.includes('festival')) return 'festival';
  return 'other';
};

/** The raw answer of the service, reduced to what the planner needs. Exported for tests. */
export function readEvents(data: any): LiveEvent[] {
  const list: any[] = data?._embedded?.events ?? [];
  const seen = new Set<string>();
  const out: LiveEvent[] = [];
  for (const e of list) {
    const date = e?.dates?.start?.localDate;
    const name = typeof e?.name === 'string' ? e.name.trim() : '';
    if (!name || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const id = `${name.toLowerCase()}|${date}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const venue = e?._embedded?.venues?.[0];
    const lat = Number(venue?.location?.latitude);
    const lng = Number(venue?.location?.longitude);
    const time = typeof e?.dates?.start?.localTime === 'string' ? e.dates.start.localTime.slice(0, 5) : null;
    const url = typeof e?.url === 'string' && /^https:\/\//.test(e.url) ? e.url : null;
    out.push({
      name,
      kind: kindOf(e?.classifications?.[0]?.segment?.name, e?.classifications?.[0]?.genre?.name),
      date,
      time,
      venue: typeof venue?.name === 'string' ? venue.name : null,
      lat: Number.isFinite(lat) && lat !== 0 ? lat : null,
      lng: Number.isFinite(lng) && lng !== 0 ? lng : null,
      url,
    });
  }
  return out;
}

/** 'no_key': none was registered. 'unavailable': the service did not answer. */
export async function liveEvents(lat: number, lng: number, from: string, to: string): Promise<LiveEvent[] | 'no_key' | 'unavailable'> {
  const k = key();
  if (!k) return 'no_key';
  if (Date.now() < limitedUntil) return 'unavailable';
  const id = `${lat.toFixed(2)},${lng.toFixed(2)}|${from}|${to}`;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  try {
    const q = new URLSearchParams({ apikey: k, latlong: `${lat.toFixed(3)},${lng.toFixed(3)}`, radius: '40', unit: 'km', startDateTime: `${from}T00:00:00Z`, endDateTime: `${to}T23:59:59Z`, size: '40', sort: 'relevance,desc' });
    const res = await fetch(`https://app.ticketmaster.com/discovery/v2/events.json?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12_000) });
    if (res.status === 429) {
      limitedUntil = Date.now() + 5 * 60_000;
      return 'unavailable';
    }
    if (!res.ok) return 'unavailable';
    const value = readEvents(await res.json()).slice(0, 15);
    cache.set(id, { at: Date.now(), value });
    return value;
  } catch {
    return 'unavailable';
  }
}
