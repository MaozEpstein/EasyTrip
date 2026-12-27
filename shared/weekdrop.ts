import { dayTimeline } from './timeline';
import type { Command, Trip } from './types';

/**
 * What dropping a stop on the weekly board means.
 * A stop has no appointment of its own: its hour comes from the order of the day, how long each visit takes and when the day sets out.
 * So a drop does what that allows: it moves the stop to another day or place in the order, and pulling the first stop of a day sooner or later moves the start of the day.
 */
export interface Drop {
  /** What to do; null when the drop changes nothing. */
  command: Command | null;
  /** In words, for the message after it and for the hint while dragging. */
  text: string;
}

const snap = (minutes: number, to = 15) => Math.round(minutes / to) * to;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const DEFAULT_START = 9 * 60;

/** `centre`: the clock minute the middle of the dragged block was dropped at, `delta`: how many minutes the block was pulled (sooner is negative). */
export function planDrop(trip: Trip, placeId: string, fromDay: number, toDay: number, centre: number, delta: number): Drop {
  const place = trip.places[placeId];
  const target = trip.days.find((d) => d.number === toDay);
  const source = trip.days.find((d) => d.number === fromDay);
  if (!place || !target || !source) return { command: null, text: '' };
  const tl = dayTimeline(trip, toDay);
  const middle = new Map<string, number>();
  if (tl) for (const it of tl.items) if (it.kind === 'stop') middle.set(it.place.id, (it.s + it.e) / 2);
  const others = target.stops.filter((id) => id !== placeId);
  // Pulled later, it is the bottom edge of the block that has to pass a neighbour's middle; pulled sooner, its top edge: a short pull is enough to change places with the next stop.
  const own = (dayTimeline(trip, fromDay)?.items ?? []).find((i) => i.kind === 'stop' && i.place.id === placeId);
  const half = own ? (own.e - own.s) / 2 : 0;
  const probe = toDay === fromDay && own ? centre + Math.sign(delta) * half : centre;
  const index = others.filter((id) => (middle.get(id) ?? Infinity) < probe).length;
  const order = [...others.slice(0, index), placeId, ...others.slice(index)];
  // A backup card is on no day yet: dropping it on its own day too puts it in.
  if (toDay !== fromDay || !source.stops.includes(placeId)) return { command: { type: 'assign', placeId, day: toDay, position: index + 1 }, text: `${place.name}: יום ${toDay}, מקום ${index + 1}` };
  if (order.some((id, i) => id !== source.stops[i])) return { command: { type: 'order_day', day: toDay, placeIds: order }, text: `${place.name}: מקום ${index + 1} ביום ${toDay}` };
  // Same place in the order: only the first stop can say something about the time, by moving the start of the day.
  if (index === 0 && tl) {
    if (Math.abs(delta) >= 8) {
      const start = Math.max(3 * 60, Math.min(16 * 60, snap(tl.from + delta)));
      if (start !== snap(tl.from)) return { command: { type: 'set_day_start', day: toDay, time: start === DEFAULT_START ? null : hhmm(start) }, text: `יום ${toDay} יוצא ב-${hhmm(start)}` };
    }
  }
  // A later stop pulled later leaves free time before it; pulled sooner it takes back the free time it had.
  if (index > 0 && Math.abs(delta) >= 8) {
    const gap = place.gapBefore ?? 0;
    const next = Math.max(0, Math.min(600, gap + snap(delta, 5)));
    if (next !== gap) return { command: { type: 'update_place', placeId, patch: { gapBefore: next || null } }, text: next ? `${place.name}: מרווח של ${next} דק׳ לפניה` : `${place.name}: בלי מרווח לפניה` };
  }
  return { command: null, text: '' };
}

/** How long a visit lasts after its bottom edge is pulled `delta` minutes (in quarters of an hour, not under a quarter). */
export const resizedDuration = (minutes: number, delta: number) => Math.max(15, Math.min(600, snap(minutes + delta)));

/**
 * Typing a start or an end for a stop. The end sets the visit's length. The start moves the stop by changing what is before it:
 * the first stop of a day moves the day's start, any other one lengthens or shortens the stop before it (everything after follows).
 */
export function planRetime(trip: Trip, day: number, placeId: string, which: 'start' | 'end', minutes: number): Drop {
  const tl = dayTimeline(trip, day);
  const stops = tl ? tl.items.filter((i): i is Extract<typeof i, { kind: 'stop' }> => i.kind === 'stop') : [];
  const at = stops.findIndex((s) => s.place.id === placeId);
  if (!tl || at < 0) return { command: null, text: '' };
  const stop = stops[at];
  if (which === 'end') {
    const dur = Math.max(15, Math.min(600, snap(minutes - stop.s, 5)));
    if (dur === stop.e - stop.s) return { command: null, text: '' };
    return { command: { type: 'update_place', placeId, patch: { durationMinutes: dur } }, text: `${stop.place.name}: עד ${hhmm(stop.s + dur)}` };
  }
  const delta = snap(minutes - stop.s, 5);
  if (delta === 0) return { command: null, text: '' };
  if (at === 0) {
    const start = Math.max(3 * 60, Math.min(16 * 60, tl.from + delta));
    return { command: { type: 'set_day_start', day, time: start === DEFAULT_START ? null : hhmm(start) }, text: `יום ${day} יוצא ב-${hhmm(start)}` };
  }
  const gap = stop.place.gapBefore ?? 0;
  // Later: free time before the stop. Sooner: first the free time it has is taken back.
  if (delta > 0 || gap > 0) {
    const next = Math.max(0, Math.min(600, gap + delta));
    if (next === gap) return { command: null, text: '' };
    return { command: { type: 'update_place', placeId, patch: { gapBefore: next || null } }, text: next ? `${stop.place.name}: מרווח של ${next} דק׳ לפניה` : `${stop.place.name}: בלי מרווח לפניה` };
  }
  const prev = stops[at - 1];
  const dur = prev.e - prev.s + delta;
  if (dur < 15) return { command: null, text: `אי אפשר להקדים עוד: ${prev.place.name} כבר קצרה, אפשר להזיז את התחנה בסדר` };
  if (dur > 600) return { command: null, text: 'ארוך מדי' };
  return { command: { type: 'update_place', placeId: prev.place.id, patch: { durationMinutes: dur } }, text: `${stop.place.name}: מתחילה ב-${hhmm(stop.s + delta)} (${prev.place.name} ${delta > 0 ? 'ארוכה' : 'קצרה'} ב-${Math.abs(delta)} דק׳)` };
}
