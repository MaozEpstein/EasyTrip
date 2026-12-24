// Versions of one trip side by side: the numbers that decide between them, and what differs.
import { KIND_ORDER, budgetOf, peopleOf, type RateTable } from './budget';
import { formatPrice } from './lodging';
import { roughEstimate } from './rough';
import { dayPlan, lodgingSlots } from './plan';
import { dayRestOf } from './shabbat';
import type { CostKind, Currency, Trip } from './types';

export interface VersionInput {
  label: string;
  trip: Trip;
}

export interface Comparison {
  labels: string[];
  currency: Currency;
  /** One row per matter; one ready-to-show text per version. */
  metrics: { id: string; title: string; values: string[]; /** Versions with the lowest figure, when the figures differ and can be compared. */ best?: number[] }[];
  /** Minutes on the road for each day, per version; null where the version has no such day. */
  driveByDay: (number | null)[][];
  /** Stops by how much they matter, per version. */
  stopMix: { must: number; normal: number; spare: number }[];
  /** What the estimate is made of, per version; null while it has no figure. */
  costParts: ({ kind: CostKind; amount: number }[] | null)[];
  /** Where each version goes: its stops in the order of the days, and where it sleeps. `shared`: the stop is in every version. */
  paths: { stops: { name: string; lat: number; lng: number; day: number; shared: boolean }[]; bases: { name: string; lat: number; lng: number; day: number }[] }[];
  /** The few sentences that say what stands out, from the numbers: the lowest of each thing worth comparing. */
  highlights: string[];
  /** True for a version whose cost is a rough estimate of the app (typical prices of the country), not figures somebody wrote. */
  rough: boolean[];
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
    // What nobody wrote is estimated from typical prices, and said so: the trip itself is not touched.
    const guess = roughEstimate(trip);
    const view = budgetOf({ ...guess.trip, budget: { ...guess.trip.budget, currency } }, rates);
    const slots = lodgingSlots(trip).filter((s) => s.status !== 'skipped');
    // Rest days (Shabbat, holidays): what the plan asks of them. null: the trip has no date.
    const rest = trip.startDate
      ? plans.filter((p) => dayRestOf(trip, p.n)?.resting).map((p) => ({ n: p.n, stops: p.plan.stops.length, minutes: p.plan.travelMinutes }))
      : null;
    const notes = plans.reduce((t, p) => t + p.plan.notes.length, 0);
    return { trip, stops, plans, busiest, total, view, slots, rough: guess.filled.length > 0, rest, notes };
  });
  const money = (e: (typeof each)[number]) => (e.view.counted === 0 ? (e.view.unturned.length ? 'אין שערי מטבע' : 'עוד אין מחירים') : `${e.rough ? '≈ ' : ''}${formatPrice(e.view.total, currency)}${!e.rough && e.view.partial ? ' (חלקי)' : ''}`);
  // The lowest of the figures that can be compared: only when there are two or more and they are not all the same.
  const lowest = (raw: (number | null)[]): number[] | undefined => {
    const known = raw.filter((x): x is number => x !== null);
    if (known.length < 2 || new Set(known).size < 2) return undefined;
    const min = Math.min(...known);
    return raw.flatMap((x, i) => (x === min ? [i] : []));
  };
  const hasStops = each.map((e) => e.stops.length > 0);
  // A rough estimate is comparable with another one; a partial sum is not comparable with anything.
  const priced = each.map((e) => (e.view.counted > 0 && (!e.view.partial || e.rough) ? e.view.total : null));
  const metrics: Comparison['metrics'] = [
    { id: 'days', title: 'ימים', values: each.map((e) => String(e.trip.daysCount)) },
    { id: 'people', title: 'נוסעים', values: each.map((e) => { const t = e.trip.travelers; const total = peopleOf(e.trip); return t.children > 0 ? `${total} (${t.adults} + ${t.children} ילדים)` : String(total); }) },
    { id: 'stops', title: 'תחנות', values: each.map((e, i) => (hasStops[i] ? String(e.stops.length) : 'עוד אין')) },
    { id: 'must', title: 'מזה "חובה"', values: each.map((e, i) => (hasStops[i] ? String(e.stops.filter((p) => p.priority === 'must').length) : '—')) },
    { id: 'spare', title: 'מזה "אם נספיק"', values: each.map((e, i) => (hasStops[i] ? String(e.stops.filter((p) => p.priority === 'spare').length) : '—')) },
    { id: 'drive', title: 'נסיעה בכל הטיול', values: each.map((e, i) => (hasStops[i] ? hours(e.total) : '—')), best: lowest(each.map((e, i) => (hasStops[i] ? e.total : null))) },
    { id: 'busiest', title: 'היום עם הכי הרבה נסיעה', values: each.map((e) => (e.busiest && e.busiest.m > 0 ? `יום ${e.busiest.n}: ${hours(e.busiest.m)}` : '—')), best: lowest(each.map((e, i) => (hasStops[i] && e.busiest ? e.busiest.m : null))) },
    { id: 'notes', title: 'הערות בתוכנית', values: each.map((e, i) => (hasStops[i] ? String(e.notes) : '—')), best: lowest(each.map((e, i) => (hasStops[i] ? e.notes : null))) },
    { id: 'rest', title: 'שבת וחגים', values: each.map((e) => (e.rest === null ? 'אין תאריך' : e.rest.length === 0 ? 'אין בתוכנית' : e.rest.map((r) => `יום ${r.n}: ${r.stops === 0 ? 'בלי תחנות' : r.stops === 1 ? 'תחנה אחת' : `${r.stops} תחנות`}${r.minutes >= 5 ? `, נסיעה ${hours(r.minutes)}` : ''}`).join(' · '))) },
    { id: 'bases', title: 'בסיסי לינה', values: each.map((e) => (e.slots.length ? String(new Set(e.slots.map((s) => s.base?.name ?? '?')).size) : '—')) },
    { id: 'cost', title: 'עלות משוערת', values: each.map(money) },  // not marked: groups of different sizes cannot be compared by their total
    { id: 'per', title: 'לאדם', values: each.map((e) => (e.view.counted === 0 ? '—' : formatPrice(e.view.perPerson, currency))), best: lowest(each.map((e, i) => (priced[i] === null ? null : e.view.perPerson))) },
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
  const most2 = Math.max(0, ...each.map((e) => e.trip.daysCount));
  const driveByDay = each.map((e) => Array.from({ length: most2 }, (_, i) => (e.plans.find((p) => p.n === i + 1)?.plan.travelMinutes ?? null)));
  const stopMix = each.map((e) => ({ must: e.stops.filter((p) => p.priority === 'must').length, spare: e.stops.filter((p) => p.priority === 'spare').length, normal: e.stops.filter((p) => p.priority !== 'must' && p.priority !== 'spare').length }));
  const costParts = each.map((e) => (e.view.counted === 0 ? null : KIND_ORDER.map((k) => ({ kind: k, amount: e.view.byKind[k].amount })).filter((x) => x.amount > 0)));
  const who = (ix: number[]) => ix.map((i) => labels[i]).join(' ו');
  const best = (id: string) => metrics.find((m) => m.id === id)!;
  const highlights: string[] = [];
  const low = (id: string, text: string) => {
    const m = best(id);
    if (m.best) highlights.push(`${text}: ${who(m.best)} (${m.values[m.best[0]]})`);
  };
  low('drive', 'הכי פחות נסיעה');
  low('notes', 'הכי פחות הערות בתוכנית');
  low('per', 'הכי זולה לאדם');
  const counts = each.map((e) => e.stops.length);
  if (counts.filter((x) => x > 0).length > 1 && new Set(counts.filter((x) => x > 0)).size > 1) {
    const top = Math.max(...counts);
    highlights.push(`הכי הרבה תחנות: ${who(counts.flatMap((x, i) => (x === top ? [i] : [])))} (${top})`);
  }
  const busy = each.map((e) => e.busiest?.m ?? 0);
  if (busy.filter((x) => x > 0).length > 1 && new Set(busy.filter((x) => x > 0)).size > 1) {
    const top = Math.max(...busy);
    const i = busy.indexOf(top);
    highlights.push(`היום הכי עמוס בנסיעה: ${labels[i]} (יום ${each[i].busiest!.n}, ${hours(top)})`);
  }
  const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const paths = each.map((e) => {
    const stops = e.trip.days.flatMap((d) => d.stops.map((id) => ({ d: d.number, p: e.trip.places[id] }))).filter((x) => x.p && finite(x.p.lat) && finite(x.p.lng)).map((x) => ({ name: x.p.name, lat: x.p.lat, lng: x.p.lng, day: x.d, shared: sets.every((set) => set.has(key(x.p.name))) }));
    let last = '';
    const bases = e.trip.days.flatMap((d) => (d.base && finite(d.base.lat) && finite(d.base.lng) && d.base.name !== last ? ((last = d.base.name), [{ name: d.base.name, lat: d.base.lat as number, lng: d.base.lng as number, day: d.number }]) : []));
    return { stops, bases };
  });
  return { labels, currency, paths, highlights, rough: each.map((e) => e.rough), metrics, driveByDay, stopMix, costParts, bases, stops, stopsInAll, days };
}
