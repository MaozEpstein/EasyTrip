import type { Hospital, LocalAddress, Stay, Trip } from '../../shared/types';

/** What the pages of the PDF ask the map about. `undefined` = not asked yet, null = no answer or nothing found. */
export interface Nearby {
  hospitals: Record<string, Hospital | null>;
  addresses: Record<string, LocalAddress | null>;
}

const asked = new Map<string, Promise<unknown>>();
function ask<T>(url: string): Promise<T | null> {
  let hit = asked.get(url) as Promise<T | null> | undefined;
  if (!hit) {
    hit = fetch(url, { signal: AbortSignal.timeout(45_000) }).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);
    asked.set(url, hit);
    void hit.then((v) => v ?? asked.delete(url));
  }
  return hit;
}
const point = (p: { lat: number; lng: number }) => `lat=${p.lat.toFixed(5)}&lng=${p.lng.toFixed(5)}`;

/** A stop this far from every town the trip sleeps in gets a hospital of its own: on a road trip the day's far point is where help is needed. */
const REMOTE_KM = 60;
const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  return Math.hypot((b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), (b.lat - a.lat) * r) * 6371;
};

/**
 * The points a trip needs a hospital for, in the order of the days: the towns it sleeps in, each once,
 * and the stops of a day that are far from all of them (Monument Valley on the way from Moab to Page).
 */
export function basesOf(trip: Trip): { name: string; lat: number; lng: number }[] {
  const towns = trip.days.flatMap(({ base }) => (base?.lat != null && base.lng != null ? [{ name: base.name, lat: base.lat, lng: base.lng }] : []));
  const out: { name: string; lat: number; lng: number }[] = [];
  for (const day of trip.days) {
    for (const id of day.stops) {
      const p = trip.places[id];
      if (!p || p.approximate || [...towns, ...out].some((t) => kmBetween(t, p) < REMOTE_KM)) continue;
      const name = `${p.area || p.name} (בדרך, יום ${day.number})`;
      if (!out.some((o) => o.name === name)) out.push({ name, lat: p.lat, lng: p.lng });
    }
    const b = day.base;
    if (b?.lat != null && b.lng != null && !out.some((o) => o.name === b.name)) out.push({ name: b.name, lat: b.lat, lng: b.lng });
  }
  return out;
}

/** Home-rental sites move the point of a flat on purpose, so its house number cannot be read off the map. */
export const blurred = (s: Stay) => Boolean(s.url && /^https:\/\/([\w-]+\.)*(airbnb\.[a-z.]+|abnb\.me|vrbo\.com)\//i.test(s.url)) && !s.address;
const onMap = (s: Stay) => !s.approximate && !blurred(s);

/** One question after the other: the service behind them takes one a second. */
export async function loadNearby(trip: Trip, want: { hospitals: boolean; addresses: boolean }, onPart: (part: Partial<Nearby>) => void, signal: AbortSignal) {
  if (want.addresses) {
    for (const s of Object.values(trip.stays)) {
      if (signal.aborted) return;
      if (s.status !== 'in_trip' || !s.booked || !onMap(s)) continue;
      const got = await ask<{ address: LocalAddress | null }>(`/api/place/address?${point(s)}`);
      onPart({ addresses: { [s.id]: got?.address ?? null } });
    }
  }
  if (want.hospitals) {
    for (const b of basesOf(trip)) {
      if (signal.aborted) return;
      const got = await ask<{ hospital: Hospital | null }>(`/api/hospital?${point(b)}`);
      onPart({ hospitals: { [b.name]: got?.hospital ?? null } });
    }
  }
}

/** The address to show a driver, and under it the way the user wrote it. null = leave a line to write on. */
export function printedAddress(s: Stay, found: LocalAddress | null | undefined): { main: string; under: string | null } | null {
  const typed = s.address?.trim() || null;
  const local = found && onMap(s) ? found : null;
  // A town or a council with no street leads nobody to the door.
  if (!local?.full || !local.street) return typed ? { main: typed, under: null } : null;
  if (!typed) return { main: (s.streetLevel ? local.street : local.full) ?? local.full, under: null };
  // The map may know the house next door: its number is printed only when the user wrote the same one.
  const same = local.number && !s.streetLevel ? typed.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(local.number.toLowerCase()) : false;
  if (same) return { main: local.full, under: local.full === typed ? null : typed };
  // The street as its signs say it helps only where they are written in other letters.
  const foreign = local.street && /[^\p{Script=Latin}\p{Script=Common}\p{M}]/u.test(local.street);
  return { main: typed, under: foreign ? local.street : null };
}
