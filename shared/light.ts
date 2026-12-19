/**
 * When the sun rises and sets on a day of the trip, in the clock of the place. Computed here (the usual
 * NOAA formulas, good to a minute or two), so no outside service is asked and nothing leaves the machine.
 */
import { zoneOf } from './zone';
import type { Place, Trip } from './types';

export interface Light {
  /** Minutes from midnight. */
  rise: number;
  set: number;
  /** false: only the month is known, and these are the hours of its middle. */
  exact: boolean;
}

const RAD = Math.PI / 180;
const memo = new Map<string, { rise: number; set: number } | null>();

/** Minutes the clock of a place is ahead of UTC at a moment. */
function clockAhead(zone: string, at: Date): number {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return Math.round((Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute) - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** Sunrise and sunset at a place on a date ("2027-01-10"). null where the sun does not rise or does not set that day. */
export function sunOn(lat: number, lng: number, date: string): { rise: number; set: number } | null {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}|${date}`;
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  const noon = Date.parse(`${date}T12:00:00Z`);
  let sun: { rise: number; set: number } | null = null;
  if (Number.isFinite(noon)) {
    const t = (noon / 86400_000 + 2440587.5 - 2451545) / 36525;
    const mean = 280.46646 + t * (36000.76983 + t * 0.0003032);
    const anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    const ecc = 0.016708634 - t * 0.000042037;
    const centre = Math.sin(anomaly * RAD) * (1.914602 - t * 0.004817) + Math.sin(2 * anomaly * RAD) * 0.019993 + Math.sin(3 * anomaly * RAD) * 0.000289;
    const omega = 125.04 - 1934.136 * t;
    const apparent = mean + centre - 0.00569 - 0.00478 * Math.sin(omega * RAD);
    const tilt = 23.439291 - 0.0130042 * t + 0.00256 * Math.cos(omega * RAD);
    const decl = Math.asin(Math.sin(tilt * RAD) * Math.sin(apparent * RAD));
    const y = Math.tan((tilt / 2) * RAD) ** 2;
    const eq = (4 / RAD) * (y * Math.sin(2 * mean * RAD) - 2 * ecc * Math.sin(anomaly * RAD) + 4 * ecc * y * Math.sin(anomaly * RAD) * Math.cos(2 * mean * RAD) - 0.5 * y * y * Math.sin(4 * mean * RAD) - 1.25 * ecc * ecc * Math.sin(2 * anomaly * RAD));
    const cos = Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) - Math.tan(lat * RAD) * Math.tan(decl);
    if (Math.abs(cos) <= 1) {
      const half = (Math.acos(cos) / RAD) * 4;
      const middle = 720 - 4 * lng - eq;
      try {
        const zone = zoneOf(lat, lng);
        const start = Date.parse(`${date}T00:00:00Z`);
        const local = (utc: number) => utc + clockAhead(zone, new Date(start + utc * 60_000));
        sun = { rise: local(middle - half), set: local(middle + half) };
      } catch {
        sun = null;
      }
    }
  }
  if (memo.size > 600) memo.clear();
  memo.set(key, sun);
  return sun;
}

/** The light of one day of the trip at a place. null while neither the date nor the month is known. */
export function dayLight(trip: Trip, dayNumber: number, at: { lat: number; lng: number } | null): Light | null {
  if (!at) return null;
  let date: string | null = null;
  if (trip.startDate) {
    const d = new Date(`${trip.startDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dayNumber - 1);
    if (Number.isFinite(d.getTime())) date = d.toISOString().slice(0, 10);
  } else if (trip.startMonth && /^\d{4}-\d{2}$/.test(trip.startMonth)) date = `${trip.startMonth}-15`;
  const sun = date ? sunOn(at.lat, at.lng, date) : null;
  return sun && { ...sun, exact: Boolean(trip.startDate) };
}

/** Over a whole year: the earliest and latest sunrise and sunset at a place. */
export function yearLight(at: { lat: number; lng: number }): { rise: [number, number]; set: [number, number] } | null {
  const all = Array.from({ length: 12 }, (_, m) => [8, 22].map((d) => sunOn(at.lat, at.lng, `2027-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`))).flat();
  if (all.some((s) => !s)) return null;
  const rise = all.map((s) => s!.rise);
  const set = all.map((s) => s!.set);
  return { rise: [Math.min(...rise), Math.max(...rise)], set: [Math.min(...set), Math.max(...set)] };
}

/** Which light a place needs. What nobody said is taken from its kind: nature is for daylight. */
export const lightOf = (p: Place): 'sunrise' | 'day' | 'sunset' | 'any' => (p.evening ? 'any' : (p.light ?? (p.category === 'nature' ? 'day' : 'any')));

/** How long before sunrise to be at a sunrise place. */
export const leadOf = (p: Place) => p.lightLead ?? 20;

/** The half of the year a trip falls in, at a place: winter hours or summer hours. null while the month is not known. */
export function seasonOf(trip: Trip, lat: number): 'winter' | 'summer' | null {
  const month = Number((trip.startDate ?? trip.startMonth ?? '').slice(5, 7));
  if (!month) return null;
  const cold = month >= 11 || month <= 3;
  return cold === lat >= 0 ? 'winter' : 'summer';
}
