import { openCheck, weekHours } from './hours';
import { clock, dayPlan, entryCounts, type DayLeg, type DayPlan } from './plan';
import { dayDate } from './shabbat';
import type { Place, Trip } from './types';
import { weeklyClosing } from './weekly';

/**
 * A day laid on a clock: the same rough hours the day list shows, as blocks one after another.
 * Nothing here is a rule or an appointment: it is the day's own estimate, drawn.
 */

export interface TimelineStop {
  kind: 'stop';
  place: Place;
  index: number;
  /** Minutes from midnight. */
  s: number;
  e: number;
  /** The opening hours of this place on this day, when they are known. from null: only the closing is known. */
  open: { from: number | null; to: number } | null;
  /** What the hours say about this visit. 'closed' is red, 'late' amber. */
  problem: { level: 'closed' | 'late'; text: string } | null;
}
export type TimelineItem = TimelineStop | { kind: 'travel'; leg: DayLeg; s: number; e: number; from: string | null } | { kind: 'free'; s: number; e: number; until: 'evening' | 'sunset' | 'gap' } | { kind: 'lunch'; s: number; e: number };

export interface Timeline {
  items: TimelineItem[];
  from: number;
  until: number;
  sunset: number | null;
  sunrise: number | null;
  plan: DayPlan;
}

const minutesOf = (hhmm: string | null | undefined) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null);
const LUNCH = 45;

/** Looks at the hours the map knows against about when the stop is reached. */
function hoursOf(trip: Trip, day: number, p: Place, at: number): Pick<TimelineStop, 'open' | 'problem'> {
  const date = dayDate(trip, day);
  const weekday = date ? new Date(`${date}T12:00:00Z`).getUTCDay() : null;
  const stay = p.durationMinutes ?? 60;
  const shut = weekday === null ? null : weeklyClosing(p);
  if (shut && shut.day === weekday) return { open: null, problem: { level: 'closed', text: `סגור ${shut.text}` } };
  if (p.entry && entryCounts(trip, p)) {
    const last = minutesOf(p.entry.last);
    const closes = minutesOf(p.entry.closes);
    const to = closes ?? last;
    if (to === null) return { open: null, problem: null };
    const problem =
      last !== null && at > last ? { level: 'closed' as const, text: `הכניסה האחרונה ב-${clock(last)}` }
      : closes !== null && at + stay > closes + 10 ? { level: 'late' as const, text: `נסגר ב-${clock(closes)}` }
      : null;
    return { open: { from: null, to }, problem };
  }
  const raw = p.details?.hours;
  if (!raw) return { open: null, problem: null };
  const week = weekHours(raw);
  let open: TimelineStop['open'] = null;
  if (week) {
    const spans = week[weekday ?? 0];
    const sameEveryDay = week.every((d) => JSON.stringify(d) === JSON.stringify(week[0]));
    if (weekday !== null || sameEveryDay) {
      const span = spans.find((s) => at >= s.open && at < s.close) ?? spans.find((s) => s.open > at) ?? spans[spans.length - 1];
      if (span) open = { from: span.open, to: span.close };
    }
  }
  const c = openCheck(raw, weekday, at, stay);
  if (!c || c.ok) return { open, problem: null };
  if (c.why === 'closed') return { open, problem: { level: 'closed', text: 'סגור ביום הזה' } };
  if (c.why === 'before') return { open, problem: { level: 'late', text: `נפתח ב-${clock(c.from!)}` } };
  return { open, problem: { level: c.why === 'after' ? 'closed' : 'late', text: `נסגר ב-${clock(c.to!)}` } };
}

export function dayTimeline(trip: Trip, dayNumber: number): Timeline | null {
  const plan = dayPlan(trip, dayNumber);
  const sc = plan.schedule;
  if (!sc || !plan.stops.length) return null;
  const items: TimelineItem[] = [];
  let t = sc.from;
  const travel = (leg: DayLeg | null, from: string | null) => {
    if (!leg || leg.minutes < 1) return;
    items.push({ kind: 'travel', leg, s: t, e: t + leg.minutes, from });
    t += leg.minutes;
  };
  travel(plan.out, plan.start?.name ?? null);
  plan.stops.forEach((p, i) => {
    const at = sc.at[i];
    // Time before the stop that nothing fills: it waits for the evening or the sunset, or the day simply has room.
    if (at - t >= 20) items.push({ kind: 'free', s: t, e: at, until: sc.free.find((f) => f.before === i)?.until ?? 'gap' });
    const visit = p.durationMinutes ?? 60;
    items.push({ kind: 'stop', place: p, index: i, s: at, e: at + visit, ...hoursOf(trip, dayNumber, p, at) });
    t = at + visit;
    if (sc.lunchAfter === i) {
      items.push({ kind: 'lunch', s: t, e: t + LUNCH });
      t += LUNCH;
    }
    if (i < plan.stops.length - 1) travel(plan.between[i] ?? null, p.name);
  });
  travel(plan.back, plan.stops[plan.stops.length - 1]?.name ?? null);
  return { items, from: sc.from, until: Math.max(t, sc.until), sunset: plan.light?.set ?? null, sunrise: plan.light?.rise ?? null, plan };
}

/** Pixels for the minutes: blocks are never thinner than `min`, and what follows moves down so nothing overlaps. */
export interface Placed {
  item: TimelineItem;
  top: number;
  height: number;
}
export function layoutTimeline(tl: Timeline, perHour: number, min: number): { placed: Placed[]; total: number; y: (minutes: number) => number } {
  const placed: Placed[] = [];
  // Piecewise map from the clock to the page: (minutes, y) knots.
  const knots: [number, number][] = [[tl.from, 0]];
  let y = 0;
  let t = tl.from;
  for (const item of tl.items) {
    if (item.s > t) {
      y += ((item.s - t) / 60) * perHour;
      knots.push([item.s, y]);
    }
    const natural = ((item.e - item.s) / 60) * perHour;
    const need = item.kind === 'stop' ? Math.max(natural, min) : item.kind === 'travel' ? Math.max(natural, 18) : natural;
    placed.push({ item, top: y, height: need });
    y += need;
    knots.push([Math.max(item.e, item.s), y]);
    t = Math.max(t, item.e);
  }
  const at = (m: number) => {
    if (m <= knots[0][0]) return knots[0][1] - ((knots[0][0] - m) / 60) * perHour;
    for (let i = 1; i < knots.length; i++) {
      const [m0, y0] = knots[i - 1];
      const [m1, y1] = knots[i];
      if (m <= m1) return m1 === m0 ? y1 : y0 + ((m - m0) / (m1 - m0)) * (y1 - y0);
    }
    const [mL, yL] = knots[knots.length - 1];
    return yL + ((m - mL) / 60) * perHour;
  };
  return { placed, total: y, y: at };
}

/**
 * The days of a trip split into calendar weeks, Sunday to Saturday: a trip that starts on a Tuesday has a first week of Tuesday to Saturday,
 * and Sunday opens the next. A trip without dates has no weekdays, so its days go seven to a part, in equal parts.
 */
export function calendarWeeks(trip: Trip): number[][] {
  const numbers = trip.days.map((d) => d.number);
  if (numbers.length && numbers.every((n) => dayDate(trip, n))) {
    const weeks: number[][] = [];
    for (const n of numbers) {
      const weekday = new Date(`${dayDate(trip, n)}T00:00:00Z`).getUTCDay();
      if (!weeks.length || weekday === 0) weeks.push([]);
      weeks[weeks.length - 1].push(n);
    }
    return weeks;
  }
  const parts = Math.max(1, Math.ceil(numbers.length / 7));
  const size = Math.ceil(numbers.length / parts);
  return Array.from({ length: parts }, (_, k) => numbers.slice(k * size, k * size + size)).filter((w) => w.length);
}
