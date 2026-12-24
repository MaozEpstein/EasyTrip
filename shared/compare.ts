// Versions of one trip side by side: the numbers that decide between them, and what differs.
import { budgetOf, peopleOf, type RateTable } from './budget';
import { formatPrice } from './lodging';
import { dayPlan, lodgingSlots } from './plan';
import type { Currency, Trip } from './types';

export interface VersionInput {
  label: string;
  trip: Trip;
}

export interface Comparison {
  labels: string[];
  currency: Currency;
  /** One row per matter; one ready-to-show text per version. */
  metrics: { title: string; values: string[] }[];
  /** Per version, where it sleeps: "בקוריאני · 4 לילות". */
  bases: string[][];
  /** Stops that are not in every version: which versions have each. */
  stops: { name: string; in: boolean[] }[];
  stopsInAll: number;
  /** Day by day: one text per version, null when that version has no such day. */
  days: { day: number; cells: ({ title: string; stops: number; base: string | null } | null)[] }[];
}

const key = (name: string) => name.toLowerCase().replace(/[\s"'׳״.,\-–]+/g, ' ').trim();
const hours = (minutes: number) => {
  const m = Math.round(minutes / 10) * 10;
  return m < 60 ? `${m} דק׳` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} ש׳`;
};

function stopsOf(trip: Trip) {
  const seen = new Set<string>();
  return trip.days.flatMap((d) => d.stops).filter((id) => trip.places[id] && !seen.has(id) && (seen.add(id), true)).map((id) => trip.places[id]);
}

export function compareVersions(inputs: VersionInput[], rates: RateTable, currency: Currency = 'ILS'): Comparison {
  const labels = inputs.map((v) => v.label);
  const each = inputs.map(({ trip }) => {
    const stops = stopsOf(trip);
    const plans = trip.days.map((d) => ({ n: d.number, plan: dayPlan(trip, d.number) }));
    const busiest = plans.reduce<{ n: number; m: number } | null>((best, p) => (p.plan.travelMinutes > (best?.m ?? 0) ? { n: p.n, m: p.plan.travelMinutes } : best), null);
    const total = plans.reduce((t, p) => t + p.plan.travelMinutes, 0);
    const view = budgetOf({ ...trip, budget: { ...trip.budget, currency } }, rates);
    const slots = lodgingSlots(trip).filter((s) => s.status !== 'skipped');
    return { trip, stops, busiest, total, view, slots };
  });
  const money = (e: (typeof each)[number]) => (e.view.counted === 0 ? 'עוד אין מחירים' : `${formatPrice(e.view.total, currency)}${e.view.partial ? ' (חלקי)' : ''}`);
  const metrics: Comparison['metrics'] = [
    { title: 'ימים', values: each.map((e) => String(e.trip.daysCount)) },
    { title: 'תחנות', values: each.map((e) => (e.stops.length ? String(e.stops.length) : 'עוד אין')) },
    { title: 'מזה "חובה"', values: each.map((e) => (e.stops.length ? String(e.stops.filter((p) => p.priority === 'must').length) : '—')) },
    { title: 'מזה "אם נספיק"', values: each.map((e) => (e.stops.length ? String(e.stops.filter((p) => p.priority === 'spare').length) : '—')) },
    { title: 'נסיעה בכל הטיול', values: each.map((e) => (e.stops.length ? hours(e.total) : '—')) },
    { title: 'היום עם הכי הרבה נסיעה', values: each.map((e) => (e.busiest && e.busiest.m > 0 ? `יום ${e.busiest.n}: ${hours(e.busiest.m)}` : '—')) },
    { title: 'בסיסי לינה', values: each.map((e) => (e.slots.length ? String(new Set(e.slots.map((s) => s.base?.name ?? '?')).size) : '—')) },
    { title: 'עלות משוערת', values: each.map(money) },
    { title: 'לאדם', values: each.map((e) => (e.view.counted === 0 || peopleOf(e.trip) < 1 ? '—' : formatPrice(e.view.perPerson, currency))) },
  ];
  const bases = each.map((e) => e.slots.filter((s) => s.base?.name).map((s) => `${s.base!.name} · ${s.nights.length === 1 ? 'לילה אחד' : `${s.nights.length} לילות`}`));

  // Stops by name: those in every version are only counted; the others are listed with where they are.
  const names = new Map<string, string>();
  const sets = each.map((e) => new Set(e.stops.map((p) => (names.set(key(p.name), names.get(key(p.name)) ?? p.name), key(p.name)))));
  const all = [...names.keys()];
  const stops = all.filter((k) => !sets.every((s) => s.has(k))).map((k) => ({ name: names.get(k)!, in: sets.map((s) => s.has(k)) })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const stopsInAll = all.length - stops.length;

  const most = Math.max(0, ...each.map((e) => e.trip.daysCount));
  const days = Array.from({ length: most }, (_, i) => ({
    day: i + 1,
    cells: each.map((e) => {
      const d = e.trip.days.find((x) => x.number === i + 1);
      return d ? { title: d.title || '', stops: d.stops.filter((id) => e.trip.places[id]).length, base: d.base?.name ?? null } : null;
    }),
  }));
  return { labels, currency, metrics, bases, stops, stopsInAll, days };
}
