import { flightKnown } from './flights';
import { addDays } from './lodging';
import { clock, dayPlan } from './plan';
import { dayRestOf } from './shabbat';
import { tripEnds } from './ends';
import { foodMarks, foodNeed } from './food';
import type { FlightLeg, Place, Trip } from './types';

/** What a day is about, in up to three names: its anchor and its must-do places first, "if we manage" never. */
export function dayHeadline(stops: Place[]): { names: string[]; more: number } {
  const rank = (p: Place) => (p.anchor ? 0 : p.priority === 'must' ? 1 : 2);
  const chosen = stops.filter((p) => p.priority !== 'spare');
  // A meal gives the day its name only when it is what the day is for, or when there is nothing else.
  const sights = chosen.filter((p) => p.category !== 'food' || p.anchor || p.priority === 'must');
  const core = sights.length ? sights : chosen;
  const top = [...core].sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  // Shown in the order of the day, not of importance.
  const names = core.filter((p) => top.includes(p)).map((p) => p.name);
  return { names, more: stops.length - names.length };
}

// ---------------------------------------------------------------------------
// The trip as a calendar file (.ics): flights, nights, the days and Shabbat times
// ---------------------------------------------------------------------------

export interface CalendarEvent {
  uid: string;
  summary: string;
  description?: string;
  location?: string;
  /** YYYY-MM-DD for a whole day, or a date with minutes from midnight for a time on the local clock of the place. */
  start: { date: string; minutes?: number };
  /** For whole days: the last day, inclusive. */
  end?: { date: string; minutes?: number };
}

const hhmm = (v: string | null) => (v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : null);

function flightEvent(leg: FlightLeg, kind: 'out' | 'back'): CalendarEvent | null {
  // A date alone is only the date of the trip: nothing to put in a calendar yet.
  if (!leg.date || !flightKnown(leg)) return null;
  const side = (code: string | null, name: string) => code ?? name;
  const route = leg.fromName || leg.toName ? `${side(leg.fromCode, leg.fromName)} → ${side(leg.toCode, leg.toName)}` : kind === 'out' ? 'הלוך' : 'חזור';
  const flight = [leg.airline, leg.number].filter(Boolean).join(' ');
  const depart = hhmm(leg.departTime);
  const arrive = hhmm(leg.arriveTime);
  return {
    uid: `flight-${kind}`,
    summary: `טיסה ${route}${flight ? ` · ${flight}` : ''}`,
    description: [leg.departTime && `המראה ${leg.departTime} (${leg.fromName})`, leg.arriveTime && `נחיתה ${leg.arriveTime} (${leg.toName})`, !leg.booked && 'עוד לא סומנה כסגורה'].filter(Boolean).join('\n'),
    location: leg.fromName || undefined,
    start: depart === null ? { date: leg.date } : { date: leg.date, minutes: depart },
    end: depart !== null && arrive !== null ? { date: addDays(leg.date, leg.arriveDayOffset), minutes: arrive } : undefined,
  };
}

/** Consecutive numbers as runs: [1,2,3,5] -> [[1,2,3],[5]]. */
const runs = (ns: number[]) =>
  [...ns].sort((a, b) => a - b).reduce<number[][]>((out, n) => {
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === n - 1) last.push(n);
    else out.push([n]);
    return out;
  }, []);

/** Everything of the trip that has a date. Empty when the trip has no exact start date. */
export function calendarEvents(trip: Trip): CalendarEvent[] {
  const start = trip.startDate;
  if (!start || !trip.daysCount) return [];
  const dateOf = (day: number) => addDays(start, day - 1);
  const events: CalendarEvent[] = [];

  for (const kind of ['out', 'back'] as const) {
    const e = flightEvent(trip.flights[kind], kind);
    if (e) events.push(e);
  }

  // With no flight details, the hour the trip lands and takes off is still worth having.
  const ends = tripEnds(trip);
  for (const [end, day, known] of [[ends.start, 1, flightKnown(trip.flights.out)], [ends.end, trip.daysCount, flightKnown(trip.flights.back)]] as const) {
    if (end?.time && !known) events.push({ uid: end.id.replace(':', '-'), summary: `${end.label}: ${end.name}`, location: end.name, start: { date: dateOf(day), minutes: hhmm(end.time)! } });
  }

  // A night is slept at a closed place when there is one; an area still being searched is not an appointment.
  for (const stay of Object.values(trip.stays)) {
    if (stay.status !== 'in_trip' || !stay.booked) continue;
    for (const run of runs(stay.nights.filter((n) => n >= 1 && n < trip.daysCount))) {
      events.push({
        uid: `stay-${stay.id}-${run[0]}`,
        summary: `לינה: ${stay.name}`,
        description: [stay.description, stay.url].filter(Boolean).join('\n'),
        location: stay.address?.trim() || stay.name,
        start: { date: dateOf(run[0]) },
        // The morning of leaving is part of the stay.
        end: { date: dateOf(run[run.length - 1] + 1) },
      });
    }
  }

  for (const day of trip.days) {
    const plan = dayPlan(trip, day.number);
    const head = dayHeadline(plan.stops);
    const lines = plan.stops.map((p, i) => {
      const at = plan.schedule?.at[i];
      const marks = foodMarks(p, foodNeed(trip)).filter((m) => m.kind !== 'unknown').map((m) => m.label);
      const tag = p.priority === 'must' ? ' (חובה)' : p.priority === 'spare' ? ' (אם נספיק)' : '';
      return `${at != null ? `${clock(at)} ` : ''}${p.name}${tag}${marks.length ? ` (${marks.join(', ')})` : ''}${p.note ? `: ${p.note}` : ''}`;
    });
    const todo = trip.logistics.filter((l) => l.day === day.number).map((l) => `${l.title}${l.detail ? `: ${l.detail}` : ''}`);
    events.push({
      uid: `day-${day.number}`,
      summary: `יום ${day.number}${day.base ? ` · ${day.base.name}` : ''}${head.names.length ? `: ${head.names.join(', ')}` : ''}`,
      description: [...lines, ...(todo.length ? ['', 'לוגיסטיקה:', ...todo] : []), '', 'השעות משוערות.'].join('\n'),
      location: day.base?.name,
      start: { date: dateOf(day.number) },
    });
    const rest = dayRestOf(trip, day.number);
    if (rest?.eve) events.push({ uid: `candle-${day.number}`, summary: `הדלקת נרות${rest.eve.name ? ` · ${rest.eve.name}` : ''}`, location: day.base?.name, start: { date: dateOf(day.number), minutes: rest.eve.candle } });
    if (rest?.ends != null) events.push({ uid: `rest-ends-${day.number}`, summary: `צאת ${rest.resting?.name ?? 'שבת'}`, location: day.base?.name, start: { date: dateOf(day.number), minutes: rest.ends } });
  }
  return events;
}

const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines of a calendar file hold at most 75 bytes; longer ones continue on the next line after a space. */
function fold(line: string): string {
  const bytes = (ch: string) => (ch.codePointAt(0)! < 0x80 ? 1 : ch.codePointAt(0)! < 0x800 ? 2 : ch.codePointAt(0)! < 0x10000 ? 3 : 4);
  let out = '';
  let used = 0;
  for (const ch of line) {
    const b = bytes(ch);
    if (used + b > 73) {
      out += '\r\n ';
      used = 1;
    }
    out += ch;
    used += b;
  }
  return out;
}

const compact = (date: string) => date.replace(/-/g, '');
const stamp = (at: { date: string; minutes?: number }) =>
  at.minutes === undefined ? compact(at.date) : `${compact(at.date)}T${String(Math.floor(at.minutes / 60) % 24).padStart(2, '0')}${String(Math.floor(at.minutes % 60)).padStart(2, '0')}00`;

/**
 * The calendar file itself. Times carry no time zone on purpose: a flight at 06:10 shows as 06:10
 * wherever the calendar is opened, which is the clock of the place the traveller will be at.
 */
export function calendarFile(trip: Trip, now: Date): string {
  const made = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const name = trip.title || trip.destination || 'טיול';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EasyTrip//Trip//HE', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escapeText(name)}`];
  for (const e of calendarEvents(trip)) {
    const wholeDay = e.start.minutes === undefined;
    lines.push('BEGIN:VEVENT', `UID:${e.uid}-${compact(trip.startDate!)}@autoroute`, `DTSTAMP:${made}`);
    if (wholeDay) {
      // The end of a whole-day event is the day after its last day.
      lines.push(`DTSTART;VALUE=DATE:${stamp(e.start)}`, `DTEND;VALUE=DATE:${compact(addDays(e.end?.date ?? e.start.date, 1))}`);
    } else {
      lines.push(`DTSTART:${stamp(e.start)}`);
      if (e.end) lines.push(`DTEND:${stamp(e.end)}`);
    }
    lines.push(`SUMMARY:${escapeText(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
