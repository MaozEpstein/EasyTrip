/**
 * Shabbat and holidays as a planning frame. The times come from a public calendar service (asked once per trip,
 * by the server) and are kept here, so the plan can read them the same way on the board and on the server.
 * Nothing here forbids anything: it measures, and the plan remarks.
 */
import { haversineKm } from './geo';
import { addDays } from './lodging';
import type { Observance, Trip } from './types';

export const DEFAULT_OBSERVANCE: Observance = { shabbat: true, holidays: true, arriveHoursBefore: 3, outMinutes: 30, walkKm: 4, manualCandle: null, manualEnds: null, startWeekday: null };

const cleanClock = (v: unknown): string | null => {
  const m = typeof v === 'string' ? v.trim().match(/^(\d{1,2}):(\d{2})$/) : null;
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
};

const clamp = (n: unknown, min: number, max: number, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback);

export function cleanObservance(o: Partial<Observance> | null | undefined): Observance {
  const d = DEFAULT_OBSERVANCE;
  return {
    shabbat: typeof o?.shabbat === 'boolean' ? o.shabbat : d.shabbat,
    holidays: typeof o?.holidays === 'boolean' ? o.holidays : d.holidays,
    arriveHoursBefore: Math.round(clamp(o?.arriveHoursBefore, 0, 8, d.arriveHoursBefore) * 4) / 4,
    outMinutes: Math.round(clamp(o?.outMinutes, 0, 120, d.outMinutes)),
    walkKm: Math.round(clamp(o?.walkKm, 0.5, 15, d.walkKm) * 2) / 2,
    manualCandle: cleanClock(o?.manualCandle),
    manualEnds: cleanClock(o?.manualEnds),
    startWeekday: typeof o?.startWeekday === 'number' && Number.isInteger(o.startWeekday) && o.startWeekday >= 0 && o.startWeekday <= 6 ? o.startWeekday : null,
  };
}

/** One stretch of rest: from candle lighting to the end, in the clock of the place (minutes from midnight on each date). */
export interface RestSpan {
  fromDate: string;
  fromMin: number;
  toDate: string;
  toMin: number;
  shabbat: boolean;
  yomTov: boolean;
  /** The holiday's name in Hebrew, when it is one. */
  name: string | null;
  /** Typed by hand and only half known: no candle lighting time, or no end time. */
  candleKnown?: boolean;
  endKnown?: boolean;
}

interface Entry {
  lat: number;
  lng: number;
  start: string;
  end: string;
  out: number;
  spans: RestSpan[];
}

const entries: Entry[] = [];
const keyOf = (e: { lat: number; lng: number; start: string; end: string; out: number }) => `${e.lat.toFixed(1)},${e.lng.toFixed(1)}|${e.start}|${e.end}|${e.out}`;

export interface RestNeed {
  lat: number;
  lng: number;
  start: string;
  end: string;
  out: number;
  key: string;
}

const hasDates = (trip: Trip) => Boolean(trip.startDate && /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) && trip.daysCount > 0);

/**
 * The day the trip starts on, for the weekday arithmetic. A real date when there is one; when only the weekday is
 * known, a stand-in date that falls on that weekday (never sent anywhere: the calendar service is asked for real dates only).
 */
function startOf(trip: Trip): string | null {
  if (trip.daysCount <= 0) return null;
  if (hasDates(trip)) return trip.startDate!;
  const w = trip.observance.startWeekday;
  return w === null ? null : addDays('2001-01-07', w); // 7 January 2001 was a Sunday
}

const minutesOfClock = (v: string | null) => (v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : null);

/** Shabbat from the weekday alone, with the hours the traveller typed where there are any: every Friday evening to Saturday of the trip. */
function manualSpans(trip: Trip): RestSpan[] {
  const o = trip.observance;
  const start = startOf(trip);
  if (!start || !o.shabbat) return [];
  const candle = minutesOfClock(o.manualCandle);
  const ends = minutesOfClock(o.manualEnds);
  const spans: RestSpan[] = [];
  for (let n = -1; n < trip.daysCount; n++) {
    const day = addDays(start, n);
    if (new Date(`${day}T12:00:00Z`).getUTCDay() !== 5) continue;
    spans.push({ fromDate: day, fromMin: candle ?? 24 * 60 - 1, toDate: addDays(day, 1), toMin: ends ?? 24 * 60 - 1, shabbat: true, yomTov: false, name: null, candleKnown: candle !== null, endKnown: ends !== null });
  }
  return spans;
}

/** What the board still has to ask the calendar for: one request per distinct place of the trip. */
export function restNeeds(trip: Trip): RestNeed[] {
  const o = trip.observance;
  if ((!o.shabbat && !o.holidays) || !hasDates(trip)) return [];
  const spots: { lat?: number | null; lng?: number | null }[] = [...trip.days.map((d) => d.base), trip.arrival, ...trip.destinationSpots].flatMap((p) => (p ? [p] : []));
  const seen = new Set<string>();
  const needs: RestNeed[] = [];
  const start = trip.startDate!;
  const end = addDays(start, trip.daysCount);
  for (const s of spots) {
    if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;
    const n = { lat: Math.round(s.lat * 10) / 10, lng: Math.round(s.lng * 10) / 10, start, end, out: o.outMinutes };
    const key = keyOf(n);
    if (seen.has(key) || entries.some((e) => keyOf(e) === key)) continue;
    seen.add(key);
    needs.push({ ...n, key });
    if (needs.length >= 4) break;
  }
  return needs;
}

export function rememberRest(need: Omit<RestNeed, 'key'>, spans: RestSpan[]) {
  if (entries.some((e) => keyOf(e) === keyOf(need))) return;
  entries.push({ lat: need.lat, lng: need.lng, start: need.start, end: need.end, out: need.out, spans });
  if (entries.length > 40) entries.shift();
}

/** The dated spans for a day at a place: from the entry nearest to the place, for this trip's dates. */
function spansAt(trip: Trip, at: { lat: number; lng: number } | null): RestSpan[] {
  if (!hasDates(trip)) return manualSpans(trip);
  const start = trip.startDate!;
  const end = addDays(start, trip.daysCount);
  const fit = entries.filter((e) => e.start === start && e.end === end && e.out === trip.observance.outMinutes);
  if (!fit.length) return manualSpans(trip);
  const best = at ? [...fit].sort((a, b) => haversineKm(a, at) - haversineKm(b, at))[0] : fit[0];
  const o = trip.observance;
  const fromCalendar = best.spans.filter((s) => (o.shabbat && s.shabbat) || (o.holidays && s.yomTov));
  // The calendar knows nothing for this place (the polar summer, say): the hours typed by hand stand in.
  return fromCalendar.length ? fromCalendar : manualSpans(trip);
}

export interface DayRest {
  /** Candle lighting this evening (minutes), and what it is: shabbat or a holiday. */
  eve: { candle: number; name: string | null } | null;
  /** The day is inside a rest: no travelling, walking only. */
  resting: { name: string | null; yomTov: boolean } | null;
  /** The rest ends this day, at this time (minutes). */
  ends: number | null;
}

/** The date of a day of the trip. */
export const dayDate = (trip: Trip, dayNumber: number): string | null => {
  const start = startOf(trip);
  return start ? addDays(start, dayNumber - 1) : null;
};

/** Where a day is, for the clock: its base, else the landing place, else the destination. */
export function dayPlace(trip: Trip, dayNumber: number): { lat: number; lng: number } | null {
  const cand = [trip.days.find((d) => d.number === dayNumber)?.base, dayNumber === 1 ? trip.arrival : null, trip.arrival, trip.destinationSpots[0]];
  for (const c of cand) if (c && typeof c.lat === 'number' && typeof c.lng === 'number') return { lat: c.lat, lng: c.lng };
  return null;
}

/** What Shabbat or a holiday does to a day, or null when it does nothing (or its time is not known yet). */
export function dayRestOf(trip: Trip, dayNumber: number): DayRest | null {
  const date = dayDate(trip, dayNumber);
  if (!date) return null;
  const spans = spansAt(trip, dayPlace(trip, dayNumber));
  let eve: DayRest['eve'] = null;
  let resting: DayRest['resting'] = null;
  let ends: number | null = null;
  for (const s of spans) {
    if (s.fromDate === date && s.candleKnown !== false) eve = { candle: s.fromMin, name: s.name };
    if (date > s.fromDate && date <= s.toDate) {
      resting = { name: s.name, yomTov: s.yomTov && !s.shabbat };
      if (date === s.toDate && s.endKnown !== false) ends = s.toMin;
    }
  }
  return eve || resting ? { eve, resting, ends } : null;
}

/** Is this moment of this day inside a rest? For flights. */
export function restAt(trip: Trip, dayNumber: number, minutes: number): boolean {
  const date = dayDate(trip, dayNumber);
  if (!date) return false;
  return spansAt(trip, dayPlace(trip, dayNumber)).some((s) => {
    const t = `${date}|${String(minutes).padStart(5, '0')}`;
    return t >= `${s.fromDate}|${String(s.fromMin).padStart(5, '0')}` && t < `${s.toDate}|${String(s.toMin).padStart(5, '0')}`;
  });
}

/** Turns the calendar service's answer into rest spans. Candle lighting opens one, the next havdalah closes it. */
export function spansFromCalendar(items: { title?: string; date?: string; category?: string; yomtov?: boolean; hebrew?: string }[]): RestSpan[] {
  const stamp = (d: string) => ({ date: d.slice(0, 10), min: d.length >= 16 ? Number(d.slice(11, 13)) * 60 + Number(d.slice(14, 16)) : 0 });
  const marks = items
    .filter((i) => (i.category === 'candles' || i.category === 'havdalah') && typeof i.date === 'string' && i.date.length >= 16)
    .sort((a, b) => Date.parse(a.date!) - Date.parse(b.date!));
  const holidays = items.filter((i) => i.category === 'holiday' && i.yomtov && typeof i.date === 'string');
  const spans: RestSpan[] = [];
  let open: ReturnType<typeof stamp> | null = null;
  for (const m of marks) {
    const at = stamp(m.date!);
    if (m.category === 'candles') {
      open ??= at;
    } else if (open) {
      const days: string[] = [];
      for (let d = open.date; d <= at.date; d = addDays(d, 1)) days.push(d);
      const yom = holidays.filter((h) => h.date!.slice(0, 10) >= open!.date && h.date!.slice(0, 10) <= at.date);
      // Saturday: the weekday of the dates in the span (UTC noon avoids any shift).
      const shabbat = days.some((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 6);
      spans.push({ fromDate: open.date, fromMin: open.min, toDate: at.date, toMin: at.min, shabbat, yomTov: yom.length > 0, name: yom[0]?.hebrew ?? null });
      open = null;
    }
  }
  return spans;
}
