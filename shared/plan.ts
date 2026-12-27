import { frameMissing, rideOn } from './frame';
import { foodMarks, foodNeed, mayNotSuit, wantsVegan } from './food';
import { haversineKm } from './geo';
import { dayDate, dayRestOf, restAt, type DayRest } from './shabbat';
import { openCheck } from './hours';
import { weeklyClosing } from './weekly';
import { dayLight, leadOf, lightOf, seasonOf, yearLight, type Light } from './light';
import { byRoad, flightIssues, flightKnown } from './flights';
import { AIRPORTS, airportLabel, type Airport } from './airports';
import type { DayBase, Place, Stay, StageId, Trip } from './types';

/**
 * Everything here is derived from the trip: lodging slots, the status of each
 * stage, what is still open. Nothing is stored, so the board, the user's manual
 * edits and the AI can never disagree about where the plan stands.
 */

export const STAGES: { id: StageId; label: string }[] = [
  { id: 'flight', label: 'טיסה' },
  { id: 'frame', label: 'מסגרת' },
  { id: 'skeleton', label: 'שלד' },
  { id: 'lodging', label: 'לינה' },
  { id: 'attractions', label: 'אטרקציות' },
  { id: 'summary', label: 'סיכום' },
];

export type Progress = 'empty' | 'partial' | 'done' | 'review' | 'later';

const SAME_SPOT_KM = 3;

/**
 * Are these the same base? Decided by where they are, not by how they are spelled:
 * "בלאג׳יו", "בלאג'ו" and "Bellagio" are one place. Unlocated bases fall back to the name.
 */
export function sameBase(a: DayBase | null, b: DayBase | null): boolean {
  if (!a || !b) return a === b;
  if (a.lat != null && a.lng != null && b.lat != null && b.lng != null) {
    return haversineKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) <= SAME_SPOT_KM;
  }
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

/**
 * A base is the town and its surroundings. How far "surroundings" reach depends on how the
 * trip gets around: a car opens up the villages and countryside nearby, public transport less so.
 */
export function baseReachKm(trip: Trip, days: number[] = []): number {
  // One day with a car is enough to reach the villages around.
  const rides = days.map((d) => rideOn(trip, d));
  const t = rides.includes('car') ? 'car' : rides.length && rides.every((r) => r === 'public') ? 'public' : trip.preferences.transport;
  return t === 'car' ? 30 : t === 'public' ? 12 : 20;
}

/** Day trips from a base: stops farther than this probably belong to another base. */
const STOP_FAR_KM = 80;

const point = (b: DayBase | null) => (b?.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null);

export interface Travel {
  km: number;
  minutes: number;
  /** True when the figures come from a real road route, false when they are a straight-line estimate. */
  road: boolean;
  /** So far that people fly: the time counts the airports at both ends. */
  air?: true;
}

type Point = { lat: number; lng: number };
export interface Road {
  km: number;
  minutes: number;
  /** The shape of the road, as [lng, lat] points, for drawing it on the map. */
  line?: [number, number][];
}

/**
 * Road routes already looked up, by their two ends. Looking a route up is slow and happens outside
 * this module (server/roads.ts); whatever is known here replaces the straight-line estimate.
 */
const roads = new Map<string, Road>();
const spot = (p: Point) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
export const roadKey = (a: Point, b: Point) => `${spot(a)}>${spot(b)}`;
export function rememberRoad(a: Point, b: Point, road: Road) {
  roads.set(roadKey(a, b), road);
}
/** All roads known, to keep with a downloaded trip; and the way back in. */
export const exportRoads = (): [string, Road][] => [...roads.entries()];
export function importRoads(entries: [string, Road][]) {
  for (const [k, r] of entries) if (!roads.has(k)) roads.set(k, r);
}
export const knownRoad = (a: Point, b: Point) => roads.get(roadKey(a, b)) ?? roads.get(roadKey(b, a)) ?? null;
/** The road itself from a to b, as [lng, lat] points, when its shape was looked up. */
export function roadLine(a: Point, b: Point): [number, number][] | null {
  const there = roads.get(roadKey(a, b))?.line;
  if (there) return there;
  const back = roads.get(roadKey(b, a))?.line;
  return back ? [...back].reverse() : null;
}

/** Door to door between two points: the road route when it is known, a rough estimate until then. */
export function travelBetween(a: DayBase | null, b: DayBase | null, trip: Trip, day?: number): Travel | null {
  const from = point(a);
  const to = point(b);
  if (!from || !to) return null;
  const transit = (day ? rideOn(trip, day) : trip.preferences.transport) === 'public';
  const road = knownRoad(from, to);
  // Bangkok to Krabi, Buenos Aires to El Calafate: nobody spends 17 hours on a bus when there is a flight.
  // About 750 km/h in the air, half an hour of taxiing and climbing, three hours for the airports and the ways to them.
  const straight = haversineKm(from, to);
  if (straight >= (transit ? 450 : 800)) return { km: Math.round(straight), minutes: Math.round((straight / 750) * 60 + 30 + 180), road: false, air: true };
  // Trains and buses are not routed: their time stays an estimate, over the road distance when known.
  if (road && !transit) return { km: Math.round(road.km), minutes: Math.round(road.minutes), road: true };
  const km = road?.km ?? haversineKm(from, to) * 1.3;
  // A train between far cities is much faster than a bus between neighbours: the first 60 km at 55 km/h, the rest at 100,
  // and half an hour for the stations. Lisbon to Porto or Prague to Vienna come out at about four hours, door to door.
  const minutes = transit ? (Math.min(km, 60) / 55) * 60 + (Math.max(0, km - 60) / 100) * 60 + 30 : (km / 65) * 60 + 10;
  return { km: Math.round(km), minutes: Math.round(minutes), road: false };
}

/** Every pair of points whose travel time the board shows: between bases, from and to the airport, from an area to its base. */
export function travelPairs(trip: Trip): [Point, Point][] {
  const pairs: [Point, Point][] = [];
  const add = (a: DayBase | null, b: DayBase | null) => {
    const from = point(a);
    const to = point(b);
    if (from && to && roadKey(from, to) !== roadKey(to, from)) pairs.push([from, to]);
  };
  const stops = [trip.arrival, ...trip.days.map((d) => d.base), trip.departure].filter((b) => point(b));
  stops.forEach((b, i) => i > 0 && !sameBase(stops[i - 1], b) && add(stops[i - 1], b));
  // Each day's way: out of where the night was spent, through the stops, to where the next one is.
  for (const day of trip.days) {
    const { points } = dayPlan(trip, day.number);
    points.forEach((p, i) => i > 0 && haversineKm(points[i - 1], p) >= WALK_KM && pairs.push([points[i - 1], p]));
  }
  for (const stay of Object.values(trip.stays)) {
    if (stay.booked || stay.approximate || stay.status === 'rejected') continue;
    const base = trip.days.find((d) => d.number === stay.nights[0])?.base ?? null;
    add({ name: '', searchArea: '', lat: stay.lat, lng: stay.lng }, base);
  }
  return pairs;
}

/** Consecutive days in the same base: one leg of the skeleton. */
export interface BaseLeg {
  /** Its first day. */
  id: number;
  days: number[];
  base: DayBase | null;
  /** Nights slept here. The trip's last day ends with the way home, so it has no night. */
  nights: number;
  /** The way here from the previous leg, when both are on the map. */
  travel: Travel | null;
}

export function baseLegs(trip: Trip): BaseLeg[] {
  const legs: BaseLeg[] = [];
  for (const day of trip.days) {
    const last = legs[legs.length - 1];
    if (last && sameBase(last.base, day.base)) last.days.push(day.number);
    else legs.push({ id: day.number, days: [day.number], base: day.base, nights: 0, travel: last ? travelBetween(last.base, day.base, trip, day.number) : null });
  }
  for (const leg of legs) leg.nights = leg.days.filter((d) => d < trip.daysCount).length;
  return legs;
}

export interface SkeletonNote {
  /** The first day it is about. */
  day: number;
  text: string;
  /** A nearer airport the user may switch the arrival or departure to. */
  fix?: { kind: 'arrival' | 'departure'; airport: Airport; label: string };
}

const FAR_FROM_DESTINATION_KM = 400;

/**
 * Things worth a second look in the skeleton. They are remarks, never rules:
 * one night somewhere with children is a choice the user is free to make.
 */
export function skeletonNotes(trip: Trip): SkeletonNote[] {
  const notes: SkeletonNote[] = [];
  const legs = baseLegs(trip).filter((l) => l.base);
  const hours = (m: number) => (m < 90 ? `כ-${Math.round(m / 5) * 5} דקות` : `כ-${(m / 60).toFixed(1).replace('.0', '')} שעות`);
  for (const leg of legs) {
    const b = leg.base!;
    const at = point(b);
    if (!at) {
      notes.push({ day: leg.id, text: `"${b.name}" לא אותר על המפה. כדאי לבדוק את השם.` });
      continue;
    }
    if (b.spanKm) {
      notes.push({ day: leg.id, text: `"${b.name}" הוא אזור רחב (כ-${Math.round(b.spanKm / 10) * 10} ק״מ מקצה לקצה) ולא יישוב. בחירה ביישוב מסוים בתוכו תדייק את זמני הנסיעה ואת חיפוש הלינה.` });
    }
    if (trip.destinationSpots.length) {
      const km = Math.min(...trip.destinationSpots.map((s) => haversineKm(s, at)));
      if (km > FAR_FROM_DESTINATION_KM) notes.push({ day: leg.id, text: `${b.name} נמצא כ-${Math.round(km / 10) * 10} ק״מ מהיעד של הטיול.` });
    }
    if (leg.travel && leg.travel.minutes > 240) {
      notes.push({ day: leg.id, text: leg.travel.air ? `ל${b.name} כדאי לטוס: ${leg.travel.km} ק״מ, ${hours(leg.travel.minutes)} כולל שדות התעופה. זה ייקח כחצי מיום ${leg.id}.` : `המעבר ל${b.name} ארוך: ${leg.travel.km} ק״מ, ${hours(leg.travel.minutes)}. הוא ייקח חלק גדול מיום ${leg.id}.` });
    }
    if (leg.nights === 1 && trip.travelers.children > 0 && legs.length > 1) {
      notes.push({ day: leg.id, text: `לילה אחד בלבד ב${b.name}: עם ילדים זה עוד אריזה ומעבר.` });
    }
  }
  // The airport the trip lands at or leaves from is far from the first or last base: say which airport is close.
  const ends: ['arrival' | 'departure', DayBase | null, DayBase | null][] = [['arrival', trip.arrival, legs[0]?.base ?? null], ['departure', trip.departure, legs[legs.length - 1]?.base ?? null]];
  for (const [kind, airport, base] of byRoad(trip) ? [] : ends) {
    const from = airport && point(airport);
    const to = base && point(base);
    if (!from || !to) continue;
    const far = haversineKm(from, to);
    if (far < 150) continue;
    const nearest = AIRPORTS.map((a) => ({ a, km: haversineKm(a, to) })).sort((x, y) => x.km - y.km)[0];
    if (!nearest || nearest.km > 120 || far - nearest.km < 100) continue;
    const leg = kind === 'arrival' ? legs[0] : legs[legs.length - 1];
    const day = kind === 'arrival' ? 1 : leg.days[leg.days.length - 1];
    notes.push({
      day,
      text: `${kind === 'arrival' ? 'שדה הנחיתה' : 'שדה ההמראה'} (${airport!.name}) רחוק כ-${Math.round(far / 10) * 10} ק״מ מ${base!.name}. ${airportLabel(nearest.a)} קרוב יותר (כ-${Math.round(nearest.km / 5) * 5} ק״מ).`,
      fix: { kind, airport: nearest.a, label: airportLabel(nearest.a) },
    });
  }
  // Shabbat and holidays: from candle lighting to the end there is no travelling, so those days share one base.
  for (const d of trip.days) {
    const eve = dayRestOf(trip, d.number)?.eve;
    if (!eve) continue;
    let last = d.number;
    while (last < trip.daysCount && dayRestOf(trip, last + 1)?.resting && (last === d.number || dayRestOf(trip, last)?.ends === null)) last++;
    if (last === d.number) continue;
    const bases = trip.days.filter((x) => x.number >= d.number && x.number <= last).map((x) => x.base);
    if (bases.some((b) => !sameBase(b, bases[0]))) notes.push({ day: d.number, text: `${eve.name ?? 'שבת'}: מכניסתו עד יציאתו אין נסיעה, אז ימים ${d.number}–${last} צריכים להיות באותו בסיס.` });
  }
  const moves = legs.length - 1;
  const nights = Math.max(1, trip.daysCount - 1);
  if (trip.preferences.pace === 'relaxed' && moves >= 2 && nights / legs.length < 2.5) {
    notes.push({ day: 1, text: `${moves} מעברים ב-${trip.daysCount} ימים: לא מעט לקצב רגוע.` });
  }
  return notes;
}

/** area = an area to search in was picked, but no specific place is closed yet. */
export type SlotStatus = 'open' | 'area' | 'closed' | 'review' | 'skipped' | 'no_base';

/** Consecutive nights in the same base are booked together: one decision, one slot. */
export interface LodgingSlot {
  /** Its first night. Night N is the night after day N. */
  id: number;
  nights: number[];
  base: DayBase | null;
  status: SlotStatus;
  /** Stays chosen for nights of this slot. */
  stays: Stay[];
}

/** Where the stops of a slot's days gather, when that is clearly not where the base's point stands. */
export interface StopsHub {
  days: number[];
  stops: number;
  lat: number;
  lng: number;
  /** How far the middle of the stops is from the base's point, and how much nearer to them it is on average. */
  fromBaseKm: number;
  nearerKm: number;
  /** Half the side of the box worth searching in. */
  radiusKm: number;
}

/**
 * Attractions before lodging: once days are filled, the stops themselves say where it is good to sleep.
 * A night serves the day that ends on it and the day that starts from it.
 */
export function stopsHub(trip: Trip, nights: number[], base: DayBase | null): StopsHub | null {
  const at = point(base);
  if (!at) return null;
  const days = [...new Set(nights.flatMap((n) => [n, n + 1]))].filter((n) => n <= trip.daysCount).sort((a, b) => a - b);
  // Only stops within the base's surroundings count: a day trip far away says nothing about where to sleep.
  const near = (n: number) => (trip.days.find((d) => d.number === n)?.stops ?? []).map((id) => trip.places[id]).filter((p) => p && !p.approximate && haversineKm(at, p) <= baseReachKm(trip, nights));
  const used = days.filter((n) => near(n).length);
  const stops = used.flatMap(near);
  if (stops.length < 3) return null;
  const mid = { lat: stops.reduce((n, p) => n + p.lat, 0) / stops.length, lng: stops.reduce((n, p) => n + p.lng, 0) / stops.length };
  const mean = (from: Point) => stops.reduce((n, p) => n + haversineKm(from, p), 0) / stops.length;
  const nearerKm = mean(at) - mean(mid);
  if (nearerKm < Math.max(0.7, mean(at) * 0.15)) return null;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return { days: used, stops: stops.length, ...mid, fromBaseKm: r1(haversineKm(at, mid)), nearerKm: r1(nearerKm), radiusKm: Math.min(4, Math.max(0.6, r1(mean(mid) * 0.5))) };
}

export function lodgingSlots(trip: Trip): LodgingSlot[] {
  const chosen = Object.values(trip.stays).filter((s) => s.status === 'in_trip');
  const slots: LodgingSlot[] = [];
  // A stay well beyond the base's surroundings probably belongs to an older version of the plan.
  const farStay = baseReachKm(trip) * 1.3;
  // The last day ends with the way home: nights run from 1 to days - 1.
  for (const day of trip.days.slice(0, -1)) {
    const last = slots[slots.length - 1];
    const prev = trip.days[day.number - 2];
    const joins = last && prev && !day.nightSeparate && day.nightSkipped === prev.nightSkipped && sameBase(day.base, prev.base);
    if (joins) last.nights.push(day.number);
    else slots.push({ id: day.number, nights: [day.number], base: day.base, status: 'open', stays: [] });
  }
  for (const slot of slots) {
    slot.stays = chosen.filter((s) => s.nights.some((n) => slot.nights.includes(n)));
    const covered = slot.nights.every((n) => slot.stays.some((s) => s.nights.includes(n)));
    const base = slot.base;
    const far =
      base?.lat != null &&
      base.lng != null &&
      slot.stays.some((s) => haversineKm(s, { lat: base.lat!, lng: base.lng! }) > farStay);
    // Closed means a real place for every night; an area alone is a decision about where to search.
    const booked = slot.nights.every((n) => slot.stays.some((s) => s.booked && s.nights.includes(n)));
    slot.status = trip.days[slot.id - 1].nightSkipped
      ? 'skipped'
      : covered
        ? far
          ? 'review'
          : booked
            ? 'closed'
            : 'area'
        : base
          ? 'open'
          : 'no_base';
  }
  return slots;
}

export const slotOfNight = (trip: Trip, night: number) => lodgingSlots(trip).find((s) => s.nights.includes(night)) ?? null;

/** Days whose stops sit far from the day's base. A day that starts at another base is judged by the nearer of the two. */
export function daysOffBase(trip: Trip): number[] {
  return trip.days
    .filter((d, i) => {
      const b = d.base;
      if (b?.lat == null || b.lng == null) return false;
      const before = i > 0 ? point(trip.days[i - 1].base) : null;
      return d.stops.some((id) => {
        const p = trip.places[id];
        return p && haversineKm(p, { lat: b.lat!, lng: b.lng! }) > STOP_FAR_KM && !(before && haversineKm(p, before) <= STOP_FAR_KM);
      });
    })
    .map((d) => d.number);
}

export function stageProgress(trip: Trip): Record<StageId, Progress> {
  const days = trip.days;
  const withBase = days.filter((d) => d.base).length;
  const slots = lodgingSlots(trip).filter((s) => s.status !== 'skipped');
  const closed = slots.filter((s) => s.status === 'closed').length;
  const withStops = days.filter((d) => d.stops.length).length;
  const part = (n: number, of: number): Progress => (of > 0 && n >= of ? 'done' : n > 0 ? 'partial' : 'empty');

  // Done only when every question of the frame has an answer, not just where and how long.
  const frame: Progress = !frameMissing(trip).length ? 'done' : trip.destination || trip.daysCount ? 'partial' : 'empty';
  const skeleton = part(withBase, days.length);
  const lodging: Progress = slots.some((s) => s.status === 'review')
    ? 'review'
    : slots.length === 0
      ? trip.daysCount === 1
        ? 'done'
        : 'empty'
      : part(closed, slots.length);
  const attractions: Progress = daysOffBase(trip).length ? 'review' : part(withStops, days.length);
  const all = [frame, skeleton, lodging, attractions];
  return {
    // Flights are never asked for, but once both are booked the step says so.
    flight: trip.flights.out.booked && trip.flights.back.booked && !flightIssues(trip).length ? 'done' : 'later',
    frame,
    skeleton,
    lodging,
    attractions,
    summary: all.every((p) => p === 'done') ? 'done' : all.some((p) => p !== 'empty') ? 'partial' : 'empty',
  };
}

export interface OpenItem {
  stage: StageId;
  text: string;
  /** For lodging items: the slot to open. */
  night?: number;
}

/** The places kept aside for a day, in case one of its stops falls through. */
export const backupsOf = (trip: Trip, day: number): Place[] => Object.values(trip.places).filter((p) => p.status === 'suggested' && p.backupDay === day);

const range = (days: number[]) =>
  days.length === 1 ? `יום ${days[0]}` : days[days.length - 1] - days[0] === days.length - 1 ? `ימים ${days[0]}–${days[days.length - 1]}` : `ימים ${days.join(', ')}`;

/** What still has to be decided, in stage order: one line per kind of thing, not per day. */
export function openItems(trip: Trip): OpenItem[] {
  const items: OpenItem[] = [];
  // A trip with no flight details may well be a drive: nothing is asked then. Details without a booking are an open end.
  const unbooked = (['out', 'back'] as const).filter((k) => !trip.flights[k].booked);
  if (unbooked.length && (flightKnown(trip.flights.out) || flightKnown(trip.flights.back))) {
    items.push({ stage: 'flight', text: unbooked.length === 2 ? 'להזמין את הטיסות, ולסמן שהוזמנו' : `להזמין את הטיסה ${unbooked[0] === 'out' ? 'הלוך' : 'חזור'}, ולסמן שהוזמנה` });
  }
  for (const issue of flightIssues(trip)) items.push({ stage: 'flight', text: issue.text });
  const missing = frameMissing(trip);
  if (missing.length === 1) items.push({ stage: 'frame', text: missing[0].text });
  else if (missing.length) items.push({ stage: 'frame', text: `להשלים ${missing.length} שאלות: ${missing.map((m) => m.text).join(', ')}` });
  if (trip.daysCount && !trip.startDate && (trip.startMonth || trip.datesOpen)) {
    items.push({ stage: 'frame', text: trip.observance.shabbat || trip.observance.holidays ? 'לקבוע תאריך מדויק (בשביל מחירי לינה ושעות שבת)' : 'לקבוע תאריך מדויק (בשביל מחירי לינה)' });
  }
  const noBase = trip.days.filter((d) => !d.base).map((d) => d.number);
  if (noBase.length) items.push({ stage: 'skeleton', text: `לקבוע איפה נמצאים ב${range(noBase)}` });
  // Remarks on the skeleton are shown in its own stage; they are choices, not open tasks.
  for (const d of trip.days) if (d.base && d.base.lat == null && trip.days.find((x) => x.base?.name === d.base!.name) === d) items.push({ stage: 'skeleton', text: `"${d.base.name}" לא אותר על המפה` });
  for (const s of lodgingSlots(trip)) {
    const nights = s.nights.length === 1 ? `לילה ${s.nights[0]}` : `לילות ${s.nights[0]}–${s.nights[s.nights.length - 1]}`;
    if (s.status === 'open') items.push({ stage: 'lodging', night: s.id, text: `לסגור לינה ל${nights} ב${s.base!.name}` });
    if (s.status === 'area') items.push({ stage: 'lodging', night: s.id, text: `למצוא ולסגור מקום ל${nights} ב${s.stays.filter((x) => !x.booked).map((x) => x.name).join(' או ') || s.base!.name}` });
    if (s.status === 'review') items.push({ stage: 'lodging', night: s.id, text: `הלינה של ${nights} רחוקה מ${s.base?.name ?? 'האזור של היום'}` });
  }
  const empty = trip.days.filter((d) => !d.stops.length).map((d) => d.number);
  if (empty.length) items.push({ stage: 'attractions', text: `למלא במקומות את ${range(empty)}` });
  const off = daysOffBase(trip);
  if (off.length) items.push({ stage: 'attractions', text: `ב${range(off)} יש תחנות רחוקות מהבסיס` });
  return items;
}

// ---------------------------------------------------------------------------
// A day of the trip: where it starts and ends, the way between its stops, how full it is
// ---------------------------------------------------------------------------

/** Closer than this, people walk. */
const WALK_KM = 1.2;
/** Closer than this, the way is a ride inside one town or between neighbours. */
const TOWN_KM = 12;

export interface DayPoint extends Point {
  name: string;
  kind: 'stay' | 'base' | 'arrival' | 'departure';
}

export interface DayLeg extends Travel {
  mode: 'walk' | 'drive' | 'transit' | 'fly';
}

export interface DayPlan {
  day: number;
  /** Where the day sets out from and where it ends: the place slept in when one is closed, the base until then. */
  start: DayPoint | null;
  end: DayPoint | null;
  stops: Place[];
  /** From the start to the first stop; null without a start or without stops. */
  out: DayLeg | null;
  /** between[i] is the way from stop i to stop i+1. */
  between: DayLeg[];
  /** From the last stop to the end. */
  back: DayLeg | null;
  /** A day with no stops that still moves from one base to the next. */
  transfer: DayLeg | null;
  visitMinutes: number;
  travelMinutes: number;
  /** The whole way in order, for the map and for looking up roads. */
  points: Point[];
  /** Remarks worth a second look. Never rules. */
  notes: string[];
  /** Those of the notes that only state a fact of the day (when Shabbat comes in or goes out) and call for nothing. */
  facts: string[];
  /** Set when the stops go back and forth: the same stops in the order of the shortest way, and what it saves. */
  reorder: { ids: string[]; savesKm: number; why: 'way' | 'meal' | 'evening' | 'light' } | null;
  /** A soft frame of hours for the day: about when each thing happens, never an appointment. */
  schedule: DaySchedule | null;
  /** Sunrise and sunset of the day, once its date or month is known. */
  light: Light | null;
  /** Setting out at another hour solves what the notes say about sunrise or a last entry. */
  setOut: { time: string; why: string } | null;
  /** What Shabbat or a holiday does to this day, when its date and time are known. */
  rest: DayRest | null;
  /** The places of this day marked "if we manage", and when the day would end without them. */
  spare: string[];
  coreUntil: number | null;
  /** Which way the day goes from where it starts, and how far its farthest stop is. Only for a day that returns to its base. */
  direction: { text: string; minutes: number; mode: DayLeg['mode'] } | null;
  /** On a day that moves between places: the minutes each stop adds to the direct way. */
  detours: Record<string, number>;
}

/** Times are minutes from midnight, all of them rough. */
export interface DaySchedule {
  /** When the day sets out, and when it is back (or at the airport). */
  from: number;
  until: number;
  /** About when each stop is reached. */
  at: number[];
  /** The midday break comes after the stop with this index: time to eat, at a place or a sandwich on a bench. null when a food stop covers it or the day misses midday. */
  lunchAfter: number | null;
  /** Free time before a stop the day reaches too early: an evening place, or one that is for the sunset. */
  free: { before: number; minutes: number; until: 'evening' | 'sunset' }[];
  /** The latest the day should end by. */
  to: number;
  /** First day: when the flight lands. Last day: when to be at the airport (three hours before take-off). */
  landed: number | null;
  airportBy: number | null;
}

const MIDDAY_BREAK = 45;
/** When an evening place starts, and until when an evening out may run. */
const EVENING_FROM = 20 * 60;
const DINNER_FROM = 19 * 60;

/** Where a place joins a day (from 1): the spot that adds the least way, before the sunset stop and the evening. */
export function joinsAt(trip: Trip, day: number, place: Place): number {
  const stops = (trip.days.find((d) => d.number === day)?.stops ?? []).map((id) => trip.places[id]).filter(Boolean);
  const late = stops.findIndex((p) => p.evening || lightOf(p) === 'sunset');
  const last = place.evening || late < 0 ? stops.length : late;
  // The ways in and out count too: a stop on the road belongs before the sights it leads to.
  const { start, end } = dayPlan(trip, day);
  if (place.evening) return last + 1;
  let best = last;
  let least = Infinity;
  for (let i = last; i >= 0; i--) {
    const a = stops[i - 1] ?? start;
    const b = stops[i] ?? end;
    const added = (a ? haversineKm(a, place) : 0) + (b ? haversineKm(place, b) : 0) - (a && b ? haversineKm(a, b) : 0);
    if (added < least - 0.2) [best, least] = [i, added];
  }
  return best + 1;
}
const EVENING_UNTIL = 23.5 * 60;
/** "10:15": a time of day, rounded to the quarter hour. */
export const clock = (minutes: number) => {
  const m = Math.round(minutes / 15) * 15;
  return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
};
/** A time that is a fact and not a rough plan (candle lighting, the end of Shabbat): to the minute, never rounded. */
export const exactClock = (minutes: number) => `${Math.floor(minutes / 60) % 24}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`;
/** The latest time to be somewhere: rounded down, so following it is never late. */
export const clockBy = (minutes: number) => clock(Math.floor(minutes / 15) * 15);
const minutesOf = (hhmm: string | null) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);

/** The hours a day has: from the morning (or the landing) to the evening the pace allows (or the flight home). */
export function dayWindow(trip: Trip, dayNumber: number): { from: number; to: number; landed: number | null; airportBy: number | null } {
  const landed = dayNumber === 1 ? minutesOf(trip.landingTime) : null;
  const takeoff = dayNumber === trip.daysCount ? minutesOf(trip.takeoffTime) : null;
  // Out of the airport about an hour and a half after landing; otherwise at the hour chosen for this day, or at nine.
  const chosen = minutesOf(trip.days.find((d) => d.number === dayNumber)?.startTime ?? null);
  const from = landed !== null ? Math.max(7 * 60, landed + 90) : (chosen ?? 9 * 60);
  const airportBy = takeoff !== null ? takeoff - 180 : null;
  // A late flight does not make a short day: the day runs until it is time to be at the airport.
  const usual = 9 * 60 + dayCapacity(trip).minutes;
  // Landing towards evening still leaves the evening itself: a walk and a dinner, until about half past ten.
  let to = airportBy ?? (from > usual - 120 ? Math.max(usual, 22.5 * 60) : usual);
  // The evening before Shabbat or a holiday: be at the lodging the set number of hours before candle lighting.
  const eve = dayRestOf(trip, dayNumber)?.eve;
  if (eve) to = Math.min(to, eve.candle - trip.observance.arriveHoursBefore * 60);
  return { from, to, landed, airportBy };
}

/**
 * How much of a day is really there for stops. A landing at 23:30 leaves the first day none,
 * a take-off at 07:00 leaves the last day none; a landing at noon leaves about two thirds.
 */
export function dayRoom(trip: Trip, dayNumber: number): { minutes: number; share: number; none: 'landing' | 'takeoff' | 'eve' | null } {
  const w = dayWindow(trip, dayNumber);
  const full = dayCapacity(trip).minutes;
  const minutes = Math.max(0, w.to - w.from);
  const flight = w.airportBy !== null && w.airportBy < 11 * 60 ? 'takeoff' : w.landed !== null ? 'landing' : w.airportBy !== null ? 'takeoff' : null;
  const none = minutes >= 120 ? null : (flight ?? (dayRestOf(trip, dayNumber)?.eve ? 'eve' : null));
  return { minutes, share: Math.min(1, minutes / full), none };
}

/** How far a meal falls from the hours people eat at, in hours. */
const offMeal = (at: number) => {
  const gap = (a: number, b: number) => (at < a ? a - at : at > b ? at - b : 0);
  return Math.min(gap(11.5 * 60, 14.5 * 60), gap(18 * 60, 21.5 * 60), 180) / 60;
};

export function legBetween(a: Point, b: Point, trip: Trip, day: number, walkOnly = false): DayLeg {
  const straight = haversineKm(a, b);
  // On Shabbat and holidays there is no riding: every way is on foot.
  if (walkOnly || straight < WALK_KM) {
    const km = straight * 1.3;
    return { km: Math.round(km * 10) / 10, minutes: Math.max(1, Math.round((km / 4.5) * 60)), road: false, mode: 'walk' };
  }
  const at = (p: Point): DayBase => ({ name: '', searchArea: '', lat: p.lat, lng: p.lng });
  const t = travelBetween(at(a), at(b), trip, day)!;
  const transit = rideOn(trip, day) === 'public';
  if (straight >= TOWN_KM) return { ...t, mode: t.air ? 'fly' : transit ? 'transit' : 'drive' };
  // Inside a town the long-road formula is far off. These are rounded guesses, good to the quarter hour:
  // a bus or metro is a few minutes of getting to it and waiting, then about 17 km/h door to door.
  const km = knownRoad(a, b)?.km ?? straight * 1.3;
  const round5 = (m: number) => Math.max(5, Math.round(m / 5) * 5);
  if (transit) {
    const ride = 8 + km * 3.5;
    const walk = ((straight * 1.3) / 4.5) * 60;
    // When walking takes about as long as the ride, people walk.
    if (walk <= ride + 8) return { km: Math.round(straight * 13) / 10, minutes: round5(walk), road: false, mode: 'walk' };
    return { km: Math.round(km * 10) / 10, minutes: round5(ride), road: false, mode: 'transit' };
  }
  // By car: the road time when known, plus parking; else about 25 km/h through town.
  return t.road ? { ...t, km: Math.round(km * 10) / 10, minutes: round5(t.minutes + 5), mode: 'drive' } : { km: Math.round(km * 10) / 10, minutes: round5(5 + km * 2.4), road: false, mode: 'drive' };
}

/** How much a day holds before it is worth a remark, by the pace the user chose. */
export function dayCapacity(trip: Trip): { stops: number; minutes: number } {
  const pace = trip.preferences.pace;
  return {
    stops: trip.attractionsBrief?.stopsPerDay ?? (pace === 'relaxed' ? 3 : pace === 'packed' ? 6 : 4),
    minutes: pace === 'relaxed' ? 8 * 60 : pace === 'packed' ? 11 * 60 : 9.5 * 60,
  };
}

export const hoursText = (m: number) =>
  m < 55 ? `${Math.max(5, Math.round(m / 5) * 5)} דק׳` : m < 90 ? 'שעה' : `${(Math.round(m / 30) / 2).toString()} שעות`.replace(/^1 שעות/, 'שעה').replace(/^2 שעות/, 'שעתיים');

/** The way to a point from the nearer end of a day, when it is longer than the user is willing to go. null when it is within reach. */
export function farLeg(trip: Trip, homes: Point[], p: Point, day: number): DayLeg | null {
  if (!homes.length) return null;
  const near = homes.map((h) => legBetween(h, p, trip, day)).sort((a, b) => a.minutes - b.minutes)[0];
  // A day that travels from one place to another: a stop on the way is not far, however long the way is.
  if (homes.length > 1) {
    const direct = haversineKm(homes[0], homes[1]);
    const detour = haversineKm(homes[0], p) + haversineKm(p, homes[1]) - direct;
    if (direct > 20 && detour <= Math.max(15, direct * 0.25)) return null;
  }
  return near.mode !== 'walk' && near.minutes > (trip.attractionsBrief?.reach ?? 90) ? near : null;
}

/** The length of a way through points, as the crow flies. */
const wayKm = (way: Point[]) => way.slice(1).reduce((n, p, i) => n + haversineKm(way[i], p), 0);

/**
 * The order of stops that makes the shortest way from where a day starts to where it ends.
 * Every order is tried for a normal day; a very full one gets a good order rather than the best.
 */
export function shortestOrder<T extends Point>(start: Point | null, stops: T[], end: Point | null, extra?: (order: T[]) => number): T[] {
  if (stops.length < 2) return stops;
  const cost = (order: T[]) => wayKm([...(start ? [start] : []), ...order, ...(end ? [end] : [])]) + (extra?.(order) ?? 0);
  let best = stops;
  let bestKm = cost(stops);
  const consider = (order: T[]) => {
    const km = cost(order);
    // A tie keeps the order that was there.
    if (km < bestKm - 0.05) [best, bestKm] = [order, km];
  };
  if (stops.length <= 8) {
    const walk = (done: T[], left: T[]) => {
      if (!left.length) return consider(done);
      left.forEach((p, i) => walk([...done, p], [...left.slice(0, i), ...left.slice(i + 1)]));
    };
    walk([], stops);
    return best;
  }
  // Nearest stop first, then untangle crossings.
  const left = [...stops];
  const order: T[] = [];
  let at: Point | null = start;
  while (left.length) {
    const from: Point = at ?? left[0];
    const i = left.reduce((b, p, j) => (haversineKm(from, p) < haversineKm(from, left[b]) ? j : b), 0);
    at = left[i];
    order.push(...left.splice(i, 1));
  }
  consider(order);
  for (let improved = true; improved; ) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++)
      for (let j = i + 1; j < best.length; j++) {
        const before = bestKm;
        consider([...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)]);
        if (bestKm < before) improved = true;
      }
  }
  return best;
}

const NEXT_DOOR_KM = 0.25;

/**
 * A day per part of town. Places that were spread over several days of the same base are dealt
 * out again so that every day gathers the ones that stand together: each day keeps the number of
 * places it was given (unless it holds only meals), and stops that were on a day before stay where they are and draw their
 * neighbours to them. Returns the new day of every place, or null when the given spread is as good.
 */
export function groupByArea(trip: Trip, moved: { placeId: string; day: number }[]): { placeId: string; day: number }[] | null {
  const baseKey = (n: number) => {
    const at = point(trip.days.find((d) => d.number === n)?.base ?? null);
    return at ? `${at.lat.toFixed(1)},${at.lng.toFixed(1)}` : 'none';
  };
  const spread = (list: { placeId: string; day: number }[]) => {
    // How far the places of each day stand from the middle of their day.
    const days = new Map<number, Point[]>();
    for (const m of list) days.set(m.day, [...(days.get(m.day) ?? []), trip.places[m.placeId]]);
    let km = 0;
    for (const [n, own] of days) {
      const all = [...own, ...fixedOf(n)];
      const mid = middle(all);
      km += all.reduce((sum, p) => sum + haversineKm(mid, p), 0);
    }
    // Two places a few steps apart (a castle and the cathedral inside it) belong to one day: splitting them means coming back.
    return km + splits(list) * 2;
  };
  const splits = (list: { placeId: string; day: number }[]) => {
    const spots = [...new Set(list.map((m) => m.day))].flatMap((n) => [...list.filter((m) => m.day === n).map((m) => trip.places[m.placeId]), ...fixedOf(n)].map((p) => ({ n, p })));
    return spots.reduce((sum, a, i) => sum + spots.slice(i + 1).filter((b) => a.n !== b.n && haversineKm(a.p, b.p) <= NEXT_DOOR_KM).length, 0);
  };
  const movedIds = new Set(moved.map((m) => m.placeId));
  const fixedOf = (n: number): Point[] => (trip.days.find((d) => d.number === n)?.stops ?? []).filter((id) => !movedIds.has(id)).map((id) => trip.places[id]).filter(Boolean);
  const middle = (ps: Point[]): Point => ({ lat: ps.reduce((n, p) => n + p.lat, 0) / ps.length, lng: ps.reduce((n, p) => n + p.lng, 0) / ps.length });

  const result: { placeId: string; day: number }[] = [];
  const groups = new Map<string, { placeId: string; day: number }[]>();
  for (const m of moved) if (trip.places[m.placeId]) groups.set(baseKey(m.day), [...(groups.get(baseKey(m.day)) ?? []), m]);
  for (const group of groups.values()) {
    const days = [...new Set(group.map((m) => m.day))].sort((a, b) => a - b);
    if (days.length < 2) {
      result.push(...group);
      continue;
    }
    const room = new Map(days.map((n) => [n, group.filter((m) => m.day === n).length]));
    const places = group.map((m) => trip.places[m.placeId]);
    // Where each day stands: around the stops it already has, else around places far from one another.
    const centres = new Map<number, Point>();
    for (const n of days) if (fixedOf(n).length) centres.set(n, middle(fixedOf(n)));
    for (const n of days) {
      if (centres.has(n)) continue;
      const taken = [...centres.values()];
      const far = places.reduce((best, p) => {
        const d = (q: Point) => (taken.length ? Math.min(...taken.map((c) => haversineKm(c, q))) : -haversineKm(middle(places), q) * -1);
        return d(p) > d(best) ? p : best;
      }, places[0]);
      centres.set(n, { lat: far.lat, lng: far.lng });
    }
    let dealt = new Map<string, number>();
    for (let round = 0; round < 12; round++) {
      const left = new Map(room);
      const next = new Map<string, number>();
      const open = [...places];
      while (open.length) {
        // The place that loses most by not getting its nearest day chooses first.
        const free = days.filter((n) => left.get(n)! > 0);
        const ranked = open.map((p) => {
          const by = free.map((n) => ({ n, km: haversineKm(centres.get(n)!, p) })).sort((a, b) => a.km - b.km);
          return { p, to: by[0].n, regret: (by[1]?.km ?? by[0].km + 1e6) - by[0].km };
        });
        const pick = ranked.reduce((a, b) => (b.regret > a.regret ? b : a));
        next.set(pick.p.id, pick.to);
        left.set(pick.to, left.get(pick.to)! - 1);
        open.splice(open.indexOf(pick.p), 1);
      }
      const same = [...next].every(([id, n]) => dealt.get(id) === n);
      dealt = next;
      if (same) break;
      for (const n of days) {
        const own = [...places.filter((p) => dealt.get(p.id) === n), ...fixedOf(n)];
        if (own.length) centres.set(n, middle(own));
      }
    }
    // Polish: the swap of two places between days that gains the most, again and again. Both the dealt spread and the given one are tried.
    const polish = (from: { placeId: string; day: number }[]) => {
      let now = from;
      for (let rounds = 0; rounds < 20; rounds++) {
        let best = now;
        let km = spread(now) - 0.01;
        for (let a = 0; a < now.length; a++)
          for (let b = a + 1; b < now.length; b++) {
            if (now[a].day === now[b].day) continue;
            const tried = now.map((m, k) => (k === a ? { ...m, day: now[b].day } : k === b ? { ...m, day: now[a].day } : m));
            const is = spread(tried);
            if (is < km) (best = tried), (km = is);
          }
        if (best === now) break;
        now = best;
      }
      return now;
    };
    const tries = [polish(group), polish(group.map((m) => ({ placeId: m.placeId, day: dealt.get(m.placeId) ?? m.day })))];
    const regrouped = spread(tries[0]) <= spread(tries[1]) + 0.2 ? tries[0] : tries[1];
    // Days without stops of their own are alike: the parts of town are visited in the order the model named its days.
    const together = splits(regrouped) < splits(group) && spread(regrouped) < spread(group);
    let chosen = together || spread(regrouped) < spread(group) * 0.9 ? regrouped : group;
    // A day of meals alone, next to a day with three sights or more: the sight that fits it best moves over.
    const onDay = (list: typeof chosen, n: number): Place[] => [...list.filter((m) => m.day === n).map((m) => trip.places[m.placeId]), ...(trip.days.find((d) => d.number === n)?.stops ?? []).filter((id) => !movedIds.has(id)).map((id) => trip.places[id]).filter(Boolean)];
    const sights = (list: typeof chosen, n: number) => onDay(list, n).filter((p) => p.category !== 'food').length;
    for (const n of days) {
      if (sights(chosen, n) || dayRoom(trip, n).minutes < 180) continue;
      const options = chosen
        .filter((m) => m.day !== n && !trip.places[m.placeId].evening && trip.places[m.placeId].category !== 'food' && sights(chosen, m.day) >= 3)
        .map((m) => chosen.map((x) => (x === m ? { ...x, day: n } : x)));
      if (options.length) chosen = options.reduce((a, b) => (spread(b) < spread(a) ? b : a));
    }
    result.push(...chosen);
  }
  return result.some((r, i) => r.day !== moved.filter((m) => trip.places[m.placeId])[i]?.day) ? result : null;
}

/** The best order of a day's stops is costly to find and asked for on every draw. */
const orderMemo = new Map<string, string[]>();

/** Hours that are only for winter say nothing about a summer trip. While the month is not known they count. */
export function entryCounts(trip: Trip, p: Place): boolean {
  const season = p.entry?.season ? seasonOf(trip, p.lat) : null;
  return !season || season === p.entry!.season;
}

/** How many days one turn fills: more than that takes minutes and comes out thin. */
const PART_DAYS = 8;

/**
 * The next part of a long trip to fill: whole stays, from the first empty day on, up to eight days.
 * Empty when what is left is short enough to be filled at once.
 */
export function nextPart(trip: Trip): number[] {
  const open = trip.days.filter((d) => !d.stops.length && !dayRoom(trip, d.number).none);
  if (open.length <= PART_DAYS) return [];
  const part: number[] = [];
  for (let i = 0; i < open.length; ) {
    let j = i + 1;
    while (j < open.length && open[j].base?.name === open[i].base?.name && open[j].number === open[j - 1].number + 1) j++;
    if (part.length && part.length + (j - i) > PART_DAYS) break;
    part.push(...open.slice(i, j).map((d) => d.number));
    i = j;
  }
  return part.slice(0, PART_DAYS);
}

/** A night before more than this much driving needs this much sleep: the rule of the road, shown as a remark. */
export const SLEEP_BEFORE_DRIVE = { driveOver: 90, sleep: 450, windDown: 30, getUp: 45 };

export function dayPlan(trip: Trip, dayNumber: number, alone = false): DayPlan {
  const day = trip.days.find((d) => d.number === dayNumber);
  const empty: DayPlan = { day: dayNumber, start: null, end: null, stops: [], out: null, between: [], back: null, transfer: null, visitMinutes: 0, travelMinutes: 0, points: [], notes: [], facts: [], reorder: null, light: null, setOut: null, schedule: null, rest: null, spare: [], coreUntil: null, direction: null, detours: {} };
  if (!day) return empty;
  const baseOf = (n: number) => trip.days.find((d) => d.number === n)?.base ?? null;
  // Where night n is spent: the closed place when it is on the map, the base until then.
  const nightAt = (n: number): DayPoint | null => {
    const stay = Object.values(trip.stays).find((s) => s.status === 'in_trip' && s.booked && !s.approximate && s.nights.includes(n));
    if (stay) return { name: stay.name, lat: stay.lat, lng: stay.lng, kind: 'stay' };
    const at = point(baseOf(n));
    return at ? { name: baseOf(n)!.name, ...at, kind: 'base' } : null;
  };
  const endpoint = (b: DayBase | null, kind: 'arrival' | 'departure'): DayPoint | null => {
    const at = point(b);
    return at ? { name: b!.name, ...at, kind } : null;
  };
  const last = dayNumber === trip.daysCount;
  const start = dayNumber === 1 ? (endpoint(trip.arrival, 'arrival') ?? nightAt(1)) : nightAt(dayNumber - 1);
  // The last day ends with the way home; without a known airport it simply ends at its last stop.
  // The last day ends with the way home. Without a known airport it ends where its own base is.
  const ownBase = point(baseOf(dayNumber));
  const end = last ? (endpoint(trip.departure, 'departure') ?? (ownBase && trip.daysCount > 1 ? { name: baseOf(dayNumber)!.name, ...ownBase, kind: 'base' as const } : null)) : nightAt(dayNumber);
  const stops = day.stops.map((id) => trip.places[id]).filter(Boolean);

  const rest = dayRestOf(trip, dayNumber);
  const walkDay = Boolean(rest?.resting);
  // Saturday night: an evening out comes after Shabbat has ended, so the way to it and back is driven like any other.
  const afterRest = (p: Place) => walkDay && rest?.ends != null && Boolean(p.evening);
  const walkTo = (p: Place) => walkDay && !afterRest(p);
  const out = start && stops.length ? legBetween(start, stops[0], trip, dayNumber, walkTo(stops[0])) : null;
  const between = stops.slice(1).map((p, i) => legBetween(stops[i], p, trip, dayNumber, walkTo(p)));
  const back = end && stops.length ? legBetween(stops[stops.length - 1], end, trip, dayNumber, walkTo(stops[stops.length - 1])) : null;
  const transfer = !stops.length && start && end && haversineKm(start, end) >= WALK_KM ? legBetween(start, end, trip, dayNumber, walkDay) : null;
  const legs = [out, ...between, back, transfer].filter((l): l is DayLeg => Boolean(l));
  const visitMinutes = stops.reduce((n, p) => n + (p.durationMinutes ?? 0), 0);
  const travelMinutes = legs.reduce((n, l) => n + l.minutes, 0);
  const points: Point[] = [...(start ? [start] : []), ...stops, ...(end ? [end] : [])].map(({ lat, lng }) => ({ lat, lng }));

  const notes: string[] = [];
  const cap = dayCapacity(trip);
  const homes = [start, end].filter((p): p is DayPoint => Boolean(p));
  for (const p of stops) {
    // On Shabbat the reach is the walk from the lodging, not the road.
    if (walkTo(p)) {
      const lodging = start ?? end;
      const away = lodging ? haversineKm(lodging, p) : 0;
      if (away > trip.observance.walkKm) notes.push(`${p.name} רחוק מהלינה (כ-${away.toFixed(1).replace('.0', '')} ק״מ באוויר), ובשבת אין נסיעה. מעבר ל-${trip.observance.walkKm} ק״מ ההליכה היא הלוך וחזור.`);
      continue;
    }
    // A stop on a moving day is judged by the nearer of its two ends.
    const near = farLeg(trip, homes, p, dayNumber);
    if (near) {
      const other = trip.days
        .filter((d) => d.number !== dayNumber && point(d.base) && haversineKm(point(d.base)!, p) < haversineKm(homes[0], p) * 0.4)
        .map((d) => d)[0];
      notes.push(
        other
          ? `${p.name} רחוק מכאן (כ-${hoursText(near.minutes)} לכל כיוון) וקרוב יותר ל${other.base!.name}, הבסיס של יום ${other.number}.`
          : `${p.name} רחוק: כ-${hoursText(near.minutes)} ${near.mode === 'fly' ? 'בטיסה' : near.mode === 'drive' ? 'נסיעה' : 'בתחבורה ציבורית'} לכל כיוון.`,
      );
    }
  }
  // An evening out is not touring time: it does not make the day itself too long.
  // An event from the afternoon on closes the day, like an evening out.
  const nightOut = (p: Place) => Boolean(p.evening) || (minutesOf(p.event?.start ?? null) ?? 0) >= 15 * 60;
  const total = visitMinutes + travelMinutes - stops.filter(nightOut).reduce((n, p) => n + (p.durationMinutes ?? 0), 0);
  const timed = stops.length > 0 && stops.every((p) => p.durationMinutes);
  // The soft frame of hours: about when each stop is reached, with a break around midday.
  const window = dayWindow(trip, dayNumber);
  // The evening is open only on a day that does not end at an airport or with candle lighting.
  const eveningFrom = window.airportBy === null && !rest?.eve ? Math.max(EVENING_FROM, rest?.ends != null ? rest.ends + 30 : 0) : null;
  if (eveningFrom !== null && stops.some(nightOut)) window.to = Math.max(window.to, EVENING_UNTIL);
  const visit = (p: Place) => p.durationMinutes ?? 60;
  const eats = stops.some((p) => p.category === 'food');
  // The light of the day where it happens: a moving day may start at one base and watch the sunset at the next.
  const lightAt = (p: Point) => dayLight(trip, dayNumber, p);
  const light = lightAt(stops[0] ?? end ?? start ?? { lat: NaN, lng: NaN });
  /** The earliest a stop begins: evening places wait for the evening, a sunset place so that the sun sets towards its end. */
  const holdFor = (p: Place): { from: number; until: 'evening' | 'sunset' } | null => {
    // An event has its own hour: the stop waits for half an hour before it begins.
    const begins = minutesOf(p.event?.start ?? null);
    if (begins !== null) return { from: begins - 30, until: 'evening' };
    // Dinner is earlier than a night out: around seven, unless Shabbat ends later than that.
    if (nightOut(p)) return eveningFrom !== null ? { from: p.category === 'food' && rest?.ends == null ? Math.min(eveningFrom, DINNER_FROM) : eveningFrom, until: 'evening' } : null;
    // Without a date or a month: the earliest sunset of the year, so that the evening is not planned for the afternoon.
    const set = lightOf(p) === 'sunset' ? (lightAt(p)?.set ?? (trip.startDate || trip.startMonth ? undefined : yearLight(p)?.set[0])) : undefined;
    return set !== undefined ? { from: set - Math.max(15, Math.min(visit(p) - 15, 90)), until: 'sunset' } : null;
  };
  const run = (from: number): DaySchedule => {
    let t = from + (out?.minutes ?? 0);
    const at: number[] = [];
    let lunchAfter: number | null = null;
    const free: DaySchedule['free'] = [];
    stops.forEach((p, i) => {
      // Free time the traveller asked for before this stop.
      if (p.gapBefore) t += p.gapBefore;
      const hold = holdFor(p);
      if (hold && t < hold.from) {
        if (hold.from - t >= 30) free.push({ before: i, minutes: hold.from - t, until: hold.until });
        t = hold.from;
      }
      at.push(t);
      t += visit(p);
      // Around noon; a little earlier when a long drive would push the meal well into the afternoon.
      const noon = t >= 12.25 * 60 || (t >= 11 * 60 && t + (between[i]?.minutes ?? 0) > 13.75 * 60);
      if (!eats && lunchAfter === null && from < 12.5 * 60 && noon && i < stops.length - 1) {
        lunchAfter = i;
        t += MIDDAY_BREAK;
      }
      t += between[i]?.minutes ?? 0;
    });
    return { from, until: t + (back?.minutes ?? 0), at, lunchAfter, free, to: window.to, landed: window.landed, airportBy: window.airportBy };
  };
  const schedule = stops.length ? run(window.from) : null;
  const late = schedule ? schedule.until - window.to : 0;
  const room = dayRoom(trip, dayNumber);
  const facts: string[] = [];
  const alert = (text: string) => void notes.push(text);
  const fact = (text: string) => void (notes.push(text), facts.push(text));
  // Places to eat that nothing says suit these travellers: said once for the day, the choice stays theirs.
  const need = foodNeed(trip);
  const doubtful = stops.filter((p) => mayNotSuit(p, need));
  if (doubtful.length) {
    const what = need === 'kosher' ? 'כשר' : need === 'vegan' ? 'טבעוני' : 'כשר או טבעוני';
    alert(`${doubtful.map((p) => p.name).join(', ')}: אין סימון שאפשר לאכול שם ${what}. אפשר לבקר, ולאכול במקום מסומן.`);
  }
  // Many meals in a day: said once, the choice stays theirs.
  const meals = stops.filter((p) => p.category === 'food');
  if (meals.filter((p) => !p.evening).length >= 3 || meals.length >= 4) alert(`${meals.length} מקומות אוכל ביום אחד (${meals.map((p) => p.name).join(', ')}). בדרך כלל ארוחה אחת או שתיים: אפשר להשאיר אחד כחלופה.`);
  else if (schedule && meals.length === 2) {
    const [a, b] = meals.map((p) => schedule.at[stops.indexOf(p)]);
    if (a != null && b != null && Math.abs(b - a) < 150 && !meals.some((p) => p.evening)) alert(`${meals[0].name} ו${meals[1].name} קרובים בשעות (${clock(Math.min(a, b))} ו-${clock(Math.max(a, b))}): שתי ארוחות במרחק קצר. כדאי להשאיר אחת.`);
  }
  const claimed = wantsVegan(need) ? stops.filter((p) => foodMarks(p, need).some((m) => m.unsure)) : [];
  if (claimed.length) alert(`${claimed.map((p) => p.name).join(', ')}: כתוב שהמקום טבעוני, ואין לזה אישור במפה. לוודא לפני שמגיעים.`);
  // Shabbat and holidays: what the day allows, said in plain words. The choice stays with the traveller.
  const holy = (name: string | null) => name ?? 'שבת';
  // An event has a date and an hour of its own: said when the day does not meet them, the choice stays theirs.
  const dated = dayDate(trip, dayNumber);
  stops.forEach((p, i) => {
    const ev = p.event;
    if (!ev) return;
    if (ev.date && dated && (ev.date !== dated && !(ev.endDate && dated > ev.date && dated <= ev.endDate))) alert(`${p.name}: האירוע ב-${ev.date.split('-').reverse().slice(0, 2).join('.')}, והיום הזה הוא ${dated.split('-').reverse().slice(0, 2).join('.')}. כדאי להעביר אותו ליום שלו.`);
    const begins = minutesOf(ev.start);
    if (begins !== null && schedule && schedule.at[i] > begins + 10) alert(`${p.name} מתחיל ב-${ev.start}, ולפי היום הזה מגיעים אליו רק בסביבות ${clock(schedule.at[i])}. כדאי לקצר את מה שלפניו.`);
    if (rest?.resting) alert(`${p.name} נופל על ${rest.resting.yomTov ? 'חג' : holy(rest.resting.name)}. כדאי לבדוק אם אפשר להגיע.`);
    if (!ev.date) alert(`${p.name}: פסטיבל שנתי, התאריך השנה לא ידוע. לבדוק באתר שלו לפני שמתכננים סביבו.`);
  });
  if (rest?.eve) {
    const by = rest.eve.candle - trip.observance.arriveHoursBefore * 60;
    const hours = trip.observance.arriveHoursBefore;
    const lateBy = schedule ? schedule.until - by : 0;
    (lateBy > 15 ? alert : fact)(
      `כניסת ${holy(rest.eve.name)} ב-${exactClock(rest.eve.candle)}: כדאי להיות בלינה עד ${clockBy(by)} (${hours === 1 ? 'שעה' : hours === 2 ? 'שעתיים' : `${hours} שעות`} לפני).` +
        (lateBy > 15 ? ` לפי היום הזה מגיעים רק בסביבות ${clock(schedule!.until)}.` : ''),
    );
  }
  if (rest?.resting) {
    fact(`${rest.resting.yomTov ? 'חג' : holy(rest.resting.name)}: בלי נסיעות. הליכה בלבד, עד ${trip.observance.walkKm} ק״מ מהלינה.`);
    // A place the map says has an entrance fee: no paying on the day itself. Said once, the choice is theirs.
    const paid = stops.filter((p) => p.details?.fee === true);
    if (paid.length) {
      notes.push(`${paid.map((p) => p.name).join(', ')} בתשלום לפי OpenStreetMap, ובשבת לא משלמים במקום. כדאי לבדוק אם אפשר לקנות כרטיס מראש, או להעביר ליום אחר.`);
    }
    if (start && end && haversineKm(start, end) >= SAME_SPOT_KM * 5) notes.push('בשבת אין מעבר בין בסיסים: ליל שבת ומוצאי שבת צריכים להיות באותו מקום.');
    if (rest.ends !== null) {
      fact(
        rest.ends >= 21 * 60 + 30
          ? `השבת יוצאת ב-${exactClock(rest.ends)}: מאוחר לתכנון, הערב נשאר חופשי אלא אם תרצו להוסיף משהו.`
          : `השבת יוצאת ב-${exactClock(rest.ends)}: אפשר לתכנן משהו אחר כך, בערך עד שעתיים.`,
      );
    }
  }
  if (dayNumber === 1 && minutesOf(trip.landingTime) !== null && restAt(trip, 1, minutesOf(trip.landingTime)!)) notes.push(`הנחיתה ב-${trip.landingTime} נופלת בשבת או בחג.`);
  if (dayNumber === trip.daysCount && minutesOf(trip.takeoffTime) !== null && restAt(trip, dayNumber, minutesOf(trip.takeoffTime)!)) notes.push(`ההמראה ב-${trip.takeoffTime} נופלת בשבת או בחג.`);
  // A night landing or a dawn take-off: the day is the flight, said whether or not it has stops.
  if (room.none === 'eve') notes.push(`אחרי כניסת ${holy(rest?.eve?.name ?? null)} אין זמן לתחנות: היום נגמר ב-${clock(window.to)}.`);
  else if (room.none === 'landing') notes.push(`נוחתים ב-${trip.landingTime}: היום הזה הוא הגעה ולינה בלבד, אין בו זמן לתחנות.`);
  else if (room.none === 'takeoff') notes.push(`ההמראה ב-${trip.takeoffTime}: צריך להיות בשדה כבר ב-${clock(((window.airportBy ?? 0) + 1440) % 1440)}, אז ביום הזה אין זמן לתחנות.`);
  else if (schedule && window.airportBy !== null) {
    if (late > 15) alert(`ההמראה ב-${trip.takeoffTime}, אז כדאי להיות בשדה עד ${clock(window.airportBy)}. לפי היום הזה מגיעים רק בסביבות ${clock(schedule.until)}.`);
    else if (late < -150) notes.push(`ההמראה רק ב-${trip.takeoffTime}: צריך להיות בשדה ב-${clock(window.airportBy)}, והיום נגמר כבר בסביבות ${clock(schedule.until)}. יש זמן לעוד תחנה.`);
  } else if (schedule && window.landed !== null && late > 30) notes.push(`נוחתים ב-${trip.landingTime}, אז היום מתחיל רק בסביבות ${clock(window.from)} ונגמר בסביבות ${clock(schedule.until)}.`);
  else if (timed && total > cap.minutes) notes.push(`יום ארוך: כ-${hoursText(total)} עם הנסיעות. לקצב שבחרתם מתאימות עד כ-${hoursText(cap.minutes)}.`);
  // Stops are not alike: a square takes minutes and a lake half a day. Their number matters only while their length is unknown.
  else if (!timed && stops.length > cap.stops) notes.push(`${stops.length} תחנות ביום אחד, יותר מ-${cap.stops} שמתאימות לקצב שבחרתם.`);
  const staying = start && end && haversineKm(start, end) < SAME_SPOT_KM * 5 && dayNumber !== 1 && window.airportBy === null;
  // A day that is over by early afternoon: said by its hours, not by how many stops it has.
  // Hours of nothing between the last daytime stop and the evening out.
  const gap = schedule?.free.find((f) => f.until === 'evening' && f.minutes >= 180);
  // At a relaxed pace the free hours are the plan.
  if (gap && (trip.preferences.pace !== 'relaxed' || gap.minutes >= 300)) notes.push(`כ-${hoursText(gap.minutes)} פנויות לפני ${stops[gap.before].name}. יש מקום לעוד תחנה, אם רוצים.`);
  if (timed && staying && schedule && window.landed === null && schedule.until <= window.to - 210) notes.push(`היום נגמר כבר בסביבות ${clock(schedule.until)}. יש מקום לעוד תחנה, אם רוצים.`);
  // Stops that go back and forth: another order of the same stops makes a clearly shorter way.
  // A meal also has its hour: an order that puts lunch at nine in the morning pays for it as if it were a detour.
  const nowKm = wayKm(points);
  const mealWeight = Math.max(1.5, nowKm * 0.12);
  const mealCost = (order: Place[]) => {
    if (!eats) return 0;
    let t = window.from + (start ? haversineKm(start, order[0]) * 4 : 0);
    let off = 0;
    order.forEach((p, i) => {
      if (p.category === 'food') off += offMeal(t);
      t += visit(p) + (order[i + 1] ? 5 + haversineKm(p, order[i + 1]) * 4 : 0);
    });
    return off * mealWeight;
  };
  const key = `${window.from}|${start?.lat},${start?.lng}|${end?.lat},${end?.lng}|${stops.map((p) => `${p.id}:${p.lat},${p.lng}:${p.durationMinutes}:${p.category}:${p.evening ? 1 : 0}${lightOf(p)}`).join()}|${eveningFrom === null ? 0 : 1}`;
  let betterIds = stops.length > 1 ? orderMemo.get(key) : stops.map((p) => p.id);
  if (!betterIds) {
    // Evening places close the day: the rest is put in order on the way to the first of them.
    const night = eveningFrom !== null ? stops.filter(nightOut) : [];
    // So do the sunrise at its start and the sunset before the evening. A dinner put after the sunset stays there.
    const dawn = stops.filter((p) => lightOf(p) === 'sunrise');
    const dusk = stops.filter((p) => lightOf(p) === 'sunset');
    const firstDusk = stops.findIndex((p) => lightOf(p) === 'sunset');
    const after = firstDusk < 0 ? [] : stops.slice(firstDusk).filter((p) => !night.includes(p) && !dusk.includes(p) && !dawn.includes(p) && (p.category === 'food' || p.category === 'city'));
    const daytime = stops.filter((p) => ![night, dawn, dusk, after].some((group) => group.includes(p)));
    const opens = dawn[dawn.length - 1] ?? start;
    betterIds = [...dawn, ...(daytime.length ? shortestOrder(opens, daytime, dusk[0] ?? after[0] ?? night[0] ?? end, mealCost) : []), ...dusk, ...after, ...night].map((p) => p.id);
    if (orderMemo.size > 300) orderMemo.clear();
    orderMemo.set(key, betterIds);
  }
  const better = betterIds.map((id) => stops.find((p) => p.id === id)!);
  const changed = betterIds.some((id, i) => id !== stops[i].id);
  const savesKm = nowKm - wayKm([...(start ? [start] : []), ...better, ...(end ? [end] : [])]);
  const mealGain = (mealCost(stops) - mealCost(better)) / mealWeight;
  const firstNight = eveningFrom === null ? -1 : stops.findIndex(nightOut);
  const nightTooSoon = firstNight >= 0 && stops.slice(firstNight).some((p) => !nightOut(p));
  // A sunrise that is not first, or a daylight stop after the sunset place.
  const lightWrong = stops.some((p, i) => (lightOf(p) === 'sunrise' && stops.slice(0, i).some((q) => lightOf(q) !== 'sunrise')) || (lightOf(p) === 'sunset' && stops.slice(i + 1).some((q) => lightOf(q) === 'day' || lightOf(q) === 'sunrise')));
  const why = nightTooSoon ? ('evening' as const) : lightWrong ? ('light' as const) : savesKm >= Math.max(1, nowKm * 0.15) ? ('way' as const) : mealGain >= 1.5 && savesKm > -Math.max(2, nowKm * 0.3) ? ('meal' as const) : null;
  const reorder = changed && why ? { ids: betterIds, savesKm: Math.round(savesKm * 10) / 10, why } : null;

  // "If we manage": what the day looks like without them, said only when the whole day is too much.
  const spare = stops.filter((p) => p.priority === 'spare');
  let coreUntil: number | null = null;
  if (spare.length && schedule && spare.length < stops.length) {
    const core = stops.filter((p) => p.priority !== 'spare');
    let t = window.from + (start ? legBetween(start, core[0], trip, dayNumber, walkTo(core[0])).minutes : 0);
    core.forEach((p, i) => {
      t = Math.max(t, holdFor(p)?.from ?? 0);
      t += visit(p);
      if (core[i + 1]) t += legBetween(p, core[i + 1], trip, dayNumber, walkTo(core[i + 1])).minutes;
    });
    coreUntil = t + (end ? legBetween(core[core.length - 1], end, trip, dayNumber, walkTo(core[core.length - 1])).minutes : 0);
    // Before an evening place the spare stops only fill free time: the day ends when it ends.
    if (schedule.until - coreUntil >= 15 && (late > 15 || (timed && total > cap.minutes))) notes.push(`עם הכול היום נגמר בסביבות ${clock(schedule.until)}. בלי ${spare.map((p) => p.name).join(', ')} (אם נספיק) הוא נגמר בסביבות ${clock(coreUntil)}.`);
  }
  // The light: what is for the sunrise or the sunset is there in time, and nature is seen by day.
  const setOuts: { index: number; by: number; why: string }[] = [];
  const sunClock = (m: number, l: Light) => (l.exact ? `ב-${exactClock(m)}` : `בסביבות ${clock(m)}`);
  if (schedule) {
    let asked = false;
    stops.forEach((p, i) => {
      const kind = lightOf(p);
      if (kind === 'any') return;
      const at = schedule.at[i];
      const done = at + visit(p);
      const l = lightAt(p);
      if (!l) {
        // Without a date or a month: the range of the year, said once, and only what is true all year counts as a remark.
        const year = trip.startDate || trip.startMonth ? null : yearLight(p);
        if (!year) return;
        if (kind === 'day') {
          if (done > year.set[1] + 30) alert(`${p.name} נגמר בסביבות ${clock(done)}, אחרי השקיעה בכל עונה. עדיף באור יום.`);
        } else if (!asked) {
          asked = true;
          const [a, b] = kind === 'sunrise' ? year.rise : year.set;
          fact(`${kind === 'sunrise' ? 'הזריחה' : 'השקיעה'} כאן בין ${clock(a)} ל-${clock(b)}, לפי העונה. אחרי שתקבעו תאריך או חודש, נבדוק שהיום מסתדר איתה.`);
        }
        return;
      }
      if (kind === 'sunrise') {
        const by = l.rise - leadOf(p);
        if (at > by + 10) {
          alert(`הזריחה ${sunClock(l.rise, l)}. ל${p.name} כדאי להגיע עד ${clockBy(by)}, ולפי היום הזה מגיעים בסביבות ${clock(at)}.`);
          setOuts.push({ index: i, by, why: 'כדי להספיק לזריחה' });
        } else if (i === 0 && by - at >= 45) {
          fact(`הזריחה ${sunClock(l.rise, l)}: אפשר לצאת מאוחר יותר ולהגיע ל${p.name} עד ${clockBy(by)}.`);
          setOuts.push({ index: i, by, why: 'ועדיין להספיק לזריחה' });
        }
      } else if (kind === 'sunset') {
        if (at > l.set - 10) {
          alert(`השקיעה ${sunClock(l.set, l)}, ולפי היום הזה מגיעים ל${p.name} בסביבות ${clock(at)}.`);
          setOuts.push({ index: i, by: l.set - 30, why: 'כדי להספיק לשקיעה' });
        }
      } else if (done > l.set + 30) {
        alert(`${p.name} נגמר בסביבות ${clock(done)}, והשקיעה ${sunClock(l.set, l)}. עדיף באור יום.`);
        setOuts.push({ index: i, by: l.set - visit(p), why: 'כדי לסיים באור יום' });
      } else if (at < l.rise - 20) alert(`ל${p.name} מגיעים בסביבות ${clock(at)}, לפני הזריחה (${sunClock(l.rise, l)}).`);
    });
    // Until when one can go in, as the user or a page said.
    if (!walkDay) stops.forEach((p, i) => {
      if (!p.entry || !entryCounts(trip, p)) return;
      const at = schedule.at[i];
      const last = minutesOf(p.entry.last);
      const closes = minutesOf(p.entry.closes);
      const tail = p.entry.confirmed ? '' : ' השעה לא אומתה, כדאי לבדוק.';
      const season = p.entry.season === 'winter' ? ' בחורף' : p.entry.season === 'summer' ? ' בקיץ' : '';
      if (last !== null && at > last) {
        alert(`${p.name}: כניסה אחרונה${season} ב-${exactClock(last)}, ולפי היום הזה מגיעים בסביבות ${clock(at)}.${tail}`);
        setOuts.push({ index: i, by: last - 15, why: 'כדי להיכנס בזמן' });
      } else if (closes !== null && at + visit(p) > closes + 10) {
        alert(`${p.name} נסגר${season} ב-${exactClock(closes)}, ולפי היום הזה נשארים שם עד ${clock(at + visit(p))}.${tail}`);
        setOuts.push({ index: i, by: closes - visit(p), why: 'כדי לסיים לפני הסגירה' });
      } else if (last !== null && last - at < 30) alert(`${p.name}: כניסה אחרונה${season} ב-${exactClock(last)}, ומגיעים בסביבות ${clock(at)}. אין הרבה מרווח.${tail}`);
    });
  }
  // One hour to set out that answers all of them, offered only when it really does.
  let setOut: DayPlan['setOut'] = null;
  if (schedule && setOuts.length && window.landed === null && !walkDay) {
    const shift = Math.max(...setOuts.map((s) => schedule.at[s.index] - s.by));
    const from = Math.floor((schedule.from - shift) / 15) * 15;
    if (from !== schedule.from && from >= 3 * 60 + 30 && from < 14 * 60) {
      const then = run(from);
      const solved = setOuts.every((s) => then.at[s.index] <= s.by + 10);
      // Leaving later must not cost the last entry of another stop.
      const fits = from < schedule.from || stops.every((p, i) => !p.entry || !entryCounts(trip, p) || ((minutesOf(p.entry.last) ?? 1440) >= then.at[i] && (minutesOf(p.entry.closes) ?? 1440) + 10 >= then.at[i] + visit(p)));
      if (solved && fits) setOut = { time: exactClock(from).padStart(5, '0'), why: setOuts.sort((a, b) => schedule.at[b.index] - b.by - (schedule.at[a.index] - a.by))[0].why };
    }
  }
  // Opening hours the map knows, against about when the stop is reached. Said as a remark: the hours may be old.
  if (schedule && !walkDay) {
    const date = dayDate(trip, dayNumber);
    const weekday = date ? new Date(`${date}T12:00:00Z`).getUTCDay() : null;
    stops.forEach((p, i) => {
      const raw = p.details?.hours;
      const shut = weekday === null ? null : weeklyClosing(p);
      if (shut && shut.day === weekday) return void alert(`${p.name} סגור ${shut.text}, והיום הזה נופל על יום כזה. כדאי להעביר ליום אחר, ולאמת באתר המקום.`);
      // Hours someone looked up for the place itself say more than the map's.
      if (!raw || (p.entry && entryCounts(trip, p))) return;
      const at = schedule.at[i];
      const check = openCheck(raw, weekday, at, p.durationMinutes ?? 60);
      if (!check || check.ok) return;
      const when = clock(at);
      const text =
        check.why === 'closed' ? `${p.name} סגור ביום הזה לפי OpenStreetMap.`
        : check.why === 'after' ? `${p.name} נסגר ב-${clock(check.to!)} לפי OpenStreetMap, ולפי היום הזה מגיעים בסביבות ${when}.`
        : check.why === 'before' ? `${p.name} נפתח רק ב-${clock(check.from!)} לפי OpenStreetMap, ולפי היום הזה מגיעים בסביבות ${when}.`
        : `${p.name} נסגר ב-${clock(check.to!)} לפי OpenStreetMap, ואין בו מספיק זמן מ-${when}.`;
      notes.push(`${text} השעות מהמפה ויכולות להיות ישנות: כדאי לאמת.`);
    });
  }
  // Sleep before a day of driving: tonight has to leave room for it.
  if (!alone && schedule && dayNumber < trip.daysCount) {
    const next = dayPlan(trip, dayNumber + 1, true);
    const legs = [next.out, ...next.between, next.back, next.transfer].filter((l): l is DayLeg => !!l && l.mode === 'drive');
    const driving = legs.reduce((n, l) => n + l.minutes, 0);
    const leaves = next.schedule?.from ?? null;
    if (driving > SLEEP_BEFORE_DRIVE.driveOver && leaves !== null) {
      const R = SLEEP_BEFORE_DRIVE;
      const sleep = leaves + 1440 - R.getUp - (schedule.until + R.windDown);
      if (sleep < R.sleep) {
        const by = leaves + 1440 - R.getUp - R.sleep - R.windDown;
        const later = schedule.until + R.windDown + R.sleep + R.getUp - 1440;
        notes.push(`מחר נוהגים כ-${hoursText(driving)} ויוצאים ב-${clock(leaves)}: נשארות רק ${Math.floor(Math.max(0, sleep) / 60)}:${String(Math.floor(Math.max(0, sleep) % 60 / 15) * 15).padStart(2, '0')} שעות לשינה, ולפני נהיגה צריך לפחות ${hoursText(R.sleep)}. לסיים היום עד ${clock(((by % 1440) + 1440) % 1440)}, או לצאת מחר רק ב-${clock(Math.ceil(later / 15) * 15)}.`);
      }
    }
  }
  // Which way the day goes and how far, for a day that starts and ends in the same place.
  let direction: DayPlan['direction'] = null;
  const detours: Record<string, number> = {};
  if (stops.length && start && end) {
    if (haversineKm(start, end) < SAME_SPOT_KM * 5) {
      const far = stops.reduce((b, p) => (haversineKm(start, p) > haversineKm(start, b) ? p : b), stops[0]);
      if (haversineKm(start, far) >= 8) {
        const mid = { lat: stops.reduce((n, p) => n + p.lat, 0) / stops.length, lng: stops.reduce((n, p) => n + p.lng, 0) / stops.length };
        const dy = mid.lat - start.lat;
        const dx = (mid.lng - start.lng) * Math.cos((start.lat * Math.PI) / 180);
        const sector = Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 / 45) % 8;
        const leg = legBetween(start, far, trip, dayNumber, walkDay);
        direction = { text: ['צפון', 'צפון-מזרח', 'מזרח', 'דרום-מזרח', 'דרום', 'דרום-מערב', 'מערב', 'צפון-מערב'][sector], minutes: leg.minutes, mode: leg.mode };
      }
    } else if (haversineKm(start, end) >= 30 && !walkDay) {
      const direct = legBetween(start, end, trip, dayNumber, false).minutes;
      for (const p of stops) {
        const extra = legBetween(start, p, trip, dayNumber, false).minutes + legBetween(p, end, trip, dayNumber, false).minutes - direct;
        if (extra >= 10) detours[p.id] = Math.round(extra / 5) * 5;
      }
    }
  }
  return { day: dayNumber, start, end, stops, out, between, back, transfer, visitMinutes, travelMinutes, points, notes, facts, reorder, schedule, light, setOut, rest, spare: spare.map((p) => p.id), coreUntil, direction, detours };
}
