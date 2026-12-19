/**
 * Official sources, asked directly. For the United States the National Park Service publishes its alerts, fees and hours
 * as data: that answer is the park's own word, and it is used before any web search.
 */
const UA = 'EasyTrip-MVP/0.1 (trip planner; local development)';
const BASE = 'https://developer.nps.gov/api/v1';
/** A free personal key from nps.gov lifts the limit; without one the shared demo key answers a few requests an hour. */
const key = () => process.env.NPS_API_KEY?.trim() || 'DEMO_KEY';

export interface ParkStatus {
  park: string;
  url: string;
  alerts: { category: string; title: string; text: string; url: string }[];
  fees: { title: string; cost: string }[];
  hours: string | null;
}

const cache = new Map<string, { at: number; value: ParkStatus | null }>();
const TTL = 30 * 60_000;
let limitedUntil = 0;

async function nps(path: string): Promise<any | null> {
  if (Date.now() < limitedUntil) return null;
  try {
    const res = await fetch(`${BASE}${path}`, { headers: { 'User-Agent': UA, 'X-Api-Key': key() }, signal: AbortSignal.timeout(12_000) });
    if (res.status === 429) {
      limitedUntil = Date.now() + 10 * 60_000;
      console.warn('[sources] nps asked to wait (status 429)');
      return null;
    }
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** What the park service says now about a park: closures and alerts, the entrance fee and the opening hours. */
export async function parkStatus(name: string): Promise<ParkStatus | 'unavailable' | null> {
  const q = name.trim().toLowerCase();
  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const words = q.replace(/\b(national|park|monument|historic|historical|site|the|and|of|&)\b/g, ' ').split(/[^a-z]+/).filter((w) => w.length > 2);
  const found = await nps(`/parks?limit=30&q=${encodeURIComponent(words.join(' ') || name.trim())}`);
  if (!found) return 'unavailable';
  // The service searches the whole text of every park: only a park whose own name carries every word asked for counts.
  const nameOf = (p: any) => `${p.fullName} ${p.name}`.toLowerCase();
  const park = words.length ? (found.data ?? []).find((p: any) => words.every((w) => nameOf(p).includes(w))) : null;
  if (!park) {
    cache.set(q, { at: Date.now(), value: null });
    return null;
  }
  const alerts = await nps(`/alerts?limit=12&parkCode=${park.parkCode}`);
  if (!alerts) return 'unavailable';
  const value: ParkStatus = {
    park: park.fullName,
    url: park.url,
    alerts: (alerts.data ?? []).slice(0, 8).map((a: any) => ({ category: a.category, title: a.title, text: String(a.description ?? '').slice(0, 300), url: a.url })),
    fees: (park.entranceFees ?? []).slice(0, 3).map((f: any) => ({ title: f.title, cost: f.cost })),
    hours: park.operatingHours?.[0]?.description ? String(park.operatingHours[0].description).slice(0, 300) : null,
  };
  cache.set(q, { at: Date.now(), value });
  return value;
}
