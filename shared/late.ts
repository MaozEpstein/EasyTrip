import { openCheck } from './hours';
import { dayLight, lightOf } from './light';
import { clock, dayPlan, dayWindow, entryCounts, hoursText, legBetween, shortestOrder } from './plan';
import { dayDate } from './shabbat';
import type { Place, Trip } from './types';
import { weeklyClosing } from './weekly';

/**
 * "We are late": from this hour, from this spot, what of the rest of the day still fits.
 * A suggestion only: nothing here changes the trip. The traveller applies it, or leaves the day as it is.
 */

export interface LateKeep {
  id: string;
  name: string;
  /** About when the stop is reached. */
  arrive: number;
  priority: 'must' | 'normal' | 'spare';
  /** Minutes of waiting until it opens (or until its evening hour). */
  wait: number;
}

export interface LateDrop {
  id: string;
  name: string;
  priority: 'must' | 'normal' | 'spare';
  why: 'closed' | 'late';
  text: string;
}

export interface LateResult {
  /** The hour the calculation starts from, in minutes. */
  now: number;
  /** The stops still ahead, before any change. */
  remaining: number;
  keep: LateKeep[];
  dropped: LateDrop[];
  /** The whole day's order, if the suggestion is taken: done stops, then what fits, then what does not. */
  order: string[];
  reordered: boolean;
  /** Stops to turn into "if we manage": the ones that do not fit and were not marked must. */
  toSpare: string[];
  /** Marked must and still not fitting: only a warning, the choice stays with the traveller. */
  mustMissed: string[];
  /** When the day ends if the suggestion is taken, and the latest it should end by. */
  endsAt: number | null;
  dayEnd: number;
  /** What the day looks like with no change at all: how many stops miss. */
  withoutChange: { missed: number; endsAt: number | null };
  state: 'nothing_left' | 'on_track' | 'tight';
  summary: string;
}

const minutesOf = (hhmm: string | null | undefined) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);
const EVENING_FROM = 20 * 60;
const DINNER_FROM = 19 * 60;

type Spot = { lat: number; lng: number };

export interface LateInput {
  day: number;
  /** Minutes from midnight. */
  now: number;
  /** Stops already visited. */
  done: string[];
  /** Where the traveller is. Without it: the last visited stop, or where the day sets out from. */
  at?: Spot | null;
}

export function lateReplan(trip: Trip, input: LateInput): LateResult {
  const { day, now } = input;
  const plan = dayPlan(trip, day);
  const rest = plan.rest;
  const walkDay = Boolean(rest?.resting);
  const all = plan.stops;
  const doneSet = new Set(input.done);
  const doneStops = all.filter((p) => doneSet.has(p.id));
  const ahead = all.filter((p) => !doneSet.has(p.id));
  const lastDone = doneStops[doneStops.length - 1] ?? null;
  const from: Spot | null = input.at ?? lastDone ?? plan.start;

  const w = dayWindow(trip, day);
  const nightOut = (p: Place) => Boolean(p.evening) || (minutesOf(p.event?.start) ?? 0) >= 15 * 60;
  let dayEnd = w.to;
  if (w.airportBy === null && !rest?.eve && ahead.some(nightOut)) dayEnd = Math.max(dayEnd, 23.5 * 60);

  const date = dayDate(trip, day);
  const weekday = date ? new Date(`${date}T12:00:00Z`).getUTCDay() : null;
  const visit = (p: Place) => p.durationMinutes ?? 60;
  const prio = (p: Place): 'must' | 'normal' | 'spare' => (p.priority === 'must' ? 'must' : p.priority === 'spare' ? 'spare' : 'normal');
  const walkTo = (p: Place) => walkDay && !(rest?.ends != null && p.evening);

  /** The earliest a stop begins: its event, its evening, the sunset it is for. */
  const holdFor = (p: Place): number | null => {
    const begins = minutesOf(p.event?.start);
    if (begins !== null) return begins - 30;
    if (nightOut(p)) {
      if (w.airportBy !== null || rest?.eve) return null;
      const free = Math.max(EVENING_FROM, rest?.ends != null ? rest.ends + 30 : 0);
      return p.category === 'food' && rest?.ends == null ? Math.min(free, DINNER_FROM) : free;
    }
    if (lightOf(p) === 'sunset') {
      const set = dayLight(trip, day, p)?.set;
      return set !== undefined ? set - Math.max(15, Math.min(visit(p) - 15, 90)) : null;
    }
    return null;
  };

  /** Arriving at `at` for the stay: fine, wait until it opens, or too late. */
  const judge = (p: Place, at: number): { ok: true; at: number } | { ok: false; text: string } => {
    const shut = weekday === null ? null : weeklyClosing(p);
    if (shut && shut.day === weekday) return { ok: false, text: `${p.name} סגור ${shut.text}, והיום הוא יום כזה.` };
    if (walkDay) return { ok: true, at };
    const stay = visit(p);
    if (p.entry && entryCounts(trip, p)) {
      const last = minutesOf(p.entry.last);
      const closes = minutesOf(p.entry.closes);
      if (last !== null && at > last) return { ok: false, text: `${p.name}: הכניסה האחרונה ב-${clock(last)}, ולפי החישוב מגיעים בסביבות ${clock(at)}.` };
      if (closes !== null && at + stay > closes + 10) return { ok: false, text: `${p.name} נסגר ב-${clock(closes)}, ולפי החישוב מגיעים בסביבות ${clock(at)}.` };
      return { ok: true, at };
    }
    const raw = p.details?.hours;
    if (!raw) return { ok: true, at };
    const c = openCheck(raw, weekday, at, stay);
    if (!c || c.ok) return { ok: true, at };
    if (c.why === 'before') return { ok: true, at: c.from! };
    if (c.why === 'closed') return { ok: false, text: `${p.name} סגור ביום הזה לפי OpenStreetMap.` };
    return { ok: false, text: `${p.name} נסגר ב-${clock(c.to!)} לפי OpenStreetMap, ולפי החישוב מגיעים בסביבות ${clock(at)}.` };
  };

  interface Sim {
    keep: LateKeep[];
    dropped: LateDrop[];
    endsAt: number | null;
  }
  /** Goes through the stops in order, skipping those that cannot be reached in time. */
  const simulate = (order: Place[]): Sim => {
    let t = now;
    let pos: Spot | null = from;
    const keep: LateKeep[] = [];
    const dropped: LateDrop[] = [];
    for (const p of order) {
      const leg = pos ? legBetween(pos, p, trip, day, walkTo(p)) : null;
      let at = t + (leg?.minutes ?? 0);
      const hold = holdFor(p);
      if (hold !== null && at < hold) at = hold;
      const verdict = judge(p, at);
      if (!verdict.ok) {
        dropped.push({ id: p.id, name: p.name, priority: prio(p), why: 'closed', text: verdict.text });
        continue;
      }
      at = verdict.at;
      if (at + visit(p) > dayEnd + 15) {
        dropped.push({ id: p.id, name: p.name, priority: prio(p), why: 'late', text: `${p.name}: לא נשאר זמן. מגיעים בסביבות ${clock(at)} והיום צריך להיגמר עד ${clock(dayEnd)}.` });
        continue;
      }
      keep.push({ id: p.id, name: p.name, arrive: at, priority: prio(p), wait: Math.max(0, at - (t + (leg?.minutes ?? 0))) });
      t = at + visit(p);
      pos = p;
    }
    const back = pos && plan.end && keep.length ? legBetween(pos, plan.end, trip, day, walkDay).minutes : 0;
    return { keep, dropped, endsAt: keep.length ? t + back : null };
  };

  /** Must stops are placed first, then the ordinary ones, then those "if we manage": each joins only if nothing already placed misses. */
  const fit = (order: Place[]): Sim => {
    const taken = new Set<string>();
    const dropped: LateDrop[] = [];
    const rank = (p: Place) => (p.priority === 'must' ? 0 : p.priority === 'spare' ? 2 : 1);
    for (const layer of [0, 1, 2]) {
      for (const s of order.filter((p) => rank(p) === layer)) {
        const sim = simulate(order.filter((p) => taken.has(p.id) || p.id === s.id));
        if (sim.dropped.length === 0) taken.add(s.id);
        else dropped.push(sim.dropped.find((d) => d.id === s.id) ?? { id: s.id, name: s.name, priority: prio(s), why: 'late', text: `${s.name}: לא נכנס בלי לפגוע בתחנות אחרות.` });
      }
    }
    const final = simulate(order.filter((p) => taken.has(p.id)));
    return { keep: final.keep, dropped: order.map((p) => dropped.find((d) => d.id === p.id)).filter((d): d is LateDrop => Boolean(d)), endsAt: final.endsAt };
  };

  // The same stops in the order they are in now, and in the order of the shortest way.
  const fixed = ahead.filter((p) => nightOut(p) || lightOf(p) === 'sunset' || p.event?.start);
  const flexible = ahead.filter((p) => !fixed.includes(p));
  const shorter = flexible.length > 1 ? shortestOrder(from, flexible, fixed[0] ?? plan.end) : flexible;
  const candidateB = [...shorter, ...fixed];
  const sameOrder = candidateB.every((p, i) => p.id === ahead[i].id);

  const A = fit(ahead);
  const B = sameOrder ? A : fit(candidateB);
  const missA = A.dropped.length;
  const mustA = A.dropped.filter((d) => d.priority === 'must').length;
  const missB = B.dropped.length;
  const mustB = B.dropped.filter((d) => d.priority === 'must').length;
  // Meals keep their hours: an order that moves lunch to the morning is not better.
  const mealOk = (s: Sim) => s.keep.every((k) => all.find((p) => p.id === k.id)?.category !== 'food' || all.find((p) => p.id === k.id)?.evening || (k.arrive >= 11 * 60 && k.arrive <= 15.5 * 60) || k.arrive >= 17.5 * 60);
  const betterB = !sameOrder && (mealOk(B) || !mealOk(A)) && (mustB < mustA || (mustB === mustA && (missB < missA || (missB === missA && (B.endsAt ?? 0) <= (A.endsAt ?? 0) - 10))));
  const chosen = betterB ? B : A;

  // What nothing changing would look like: the stops in the present order, none skipped by choice.
  const plain = simulate(ahead);
  const withoutChange = { missed: plain.dropped.length, endsAt: plain.endsAt };

  const keptIds = chosen.keep.map((k) => k.id);
  const droppedIds = ahead.filter((p) => !keptIds.includes(p.id)).map((p) => p.id);
  const order = [...doneStops.map((p) => p.id), ...keptIds, ...droppedIds];
  // Stops not in the day's present stop list cannot be here, but any left over keep their place at the end.
  for (const p of all) if (!order.includes(p.id)) order.push(p.id);
  const reordered = order.some((id, i) => id !== all[i]?.id);

  const toSpare = chosen.dropped.filter((d) => d.priority === 'normal').map((d) => d.id);
  const mustMissed = chosen.dropped.filter((d) => d.priority === 'must').map((d) => d.id);

  let state: LateResult['state'] = 'on_track';
  let summary: string;
  if (!ahead.length) {
    state = 'nothing_left';
    summary = 'כל תחנות היום כבר מאחוריכם.';
  } else if (!chosen.dropped.some((d) => d.priority !== 'spare') && !reordered && withoutChange.missed === 0) {
    summary = `הכול עדיין נכנס. היום מסתיים בסביבות ${clock(chosen.endsAt ?? now)}.`;
  } else if (!chosen.dropped.some((d) => d.priority !== 'spare') && withoutChange.missed === 0) {
    summary = `הכול נכנס, ובסדר אחר הדרך קצרה יותר. היום מסתיים בסביבות ${clock(chosen.endsAt ?? now)}.`;
  } else {
    state = 'tight';
    const miss = chosen.dropped.filter((d) => d.priority !== 'spare').length;
    summary = miss
      ? `לא הכול נכנס: ${miss === 1 ? 'תחנה אחת לא נכנסת' : miss + ' תחנות לא נכנסות'} ליום. עד סוף היום יש ${hoursText(Math.max(0, dayEnd - now))}.`
      : `הכול נכנס אם עוברים לסדר הקצר יותר. בלי שינוי ${withoutChange.missed === 1 ? 'תחנה אחת לא תיכנס' : withoutChange.missed + ' תחנות לא ייכנסו'}.`;
  }
  return { now, remaining: ahead.length, keep: chosen.keep, dropped: chosen.dropped, order, reordered, toSpare, mustMissed, endsAt: chosen.endsAt, dayEnd, withoutChange, state, summary };
}
