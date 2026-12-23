// What the trip costs, about: one list of lines, each saying where its figure comes from (a booking, the traveller,
// the assistant's one pass, or the app's own rough estimate), and what was really spent on the road.
// Nothing is invented silently: a part with no figure is listed as missing, and left out of the total.
//
// The one rule that holds it together: every cost is either planned (a line of the estimate) or paid (an expense marked
// paid), never both. The total is the planned costs still ahead plus what was paid.
import { byRoad } from './flights';
import { briefFor, formatPrice } from './lodging';
import { lodgingSlots } from './plan';
import type { BudgetFigure, CostKind, Currency, Expense, Trip } from './types';

/** How much of each currency one euro buys. null: not known now. */
export type RateTable = Record<Currency, number> | null;

export const KIND_LABEL: Record<CostKind, string> = { flights: 'טיסות', lodging: 'לינה', sights: 'אטרקציות', food: 'אוכל', around: 'התניידות', other: 'אחר' };
export const KIND_ORDER: CostKind[] = ['flights', 'lodging', 'sights', 'food', 'around', 'other'];
export const KIND_COLOR: Record<CostKind, string> = { flights: '#3b6fd4', lodging: '#7d55cc', sights: '#0e8a7d', food: '#d9773c', around: '#5c6b7a', other: '#b8a06a' };

/** Where a figure comes from. 'none': there is no figure, the line is listed as missing. */
export type LineOrigin = 'booked' | 'user' | 'assistant' | 'app' | 'none';

export interface CostLine {
  id: string;
  kind: CostKind;
  title: string;
  /** How the figure was worked out, or what is missing. */
  sub: string;
  /** In its own currency. null: not known. */
  cost: { amount: number; currency: Currency } | null;
  /** The same in the budget's currency. null: no figure, or no rate to turn it with. */
  inMain: number | null;
  origin: LineOrigin;
  source?: string;
  checked?: string;
  day?: number | null;
  /** What a click on the line edits. */
  edit?: { figure: 'flights' | 'food' | 'around' | 'lodging'; slot?: number } | { place: string } | { expense: string } | { stay: string };
  /** The figure as it is kept (per person, per night), for the edit field. */
  unit?: { amount: number; currency: Currency; label: string };
}

export interface BudgetView {
  currency: Currency;
  people: number;
  lines: CostLine[];
  /** planned: the lines still ahead. paid: what was spent. amount: both, in the budget's currency. */
  byKind: Record<CostKind, { amount: number; planned: number; paid: number; lines: CostLine[]; missing: number }>;
  /** Everything that has a figure and could be turned into the budget's currency: planned plus paid. */
  total: number;
  /** The planned part of the total. */
  planned: number;
  perPerson: number;
  /** How many figures are inside the total (lines and paid expenses). */
  counted: number;
  /** Lines with no figure at all. */
  missing: CostLine[];
  /** Lines that have a figure in another currency while no rate is at hand: left out of the total, and said so. */
  unturned: CostLine[];
  /** True while something that costs money is left out of the total: no price yet, or no rate. */
  partial: boolean;
  /** The ceiling in the budget's currency. null: none, or none that can be turned (see ceilingUnturned). */
  ceiling: number | null;
  /** The ceiling as the traveller wrote it, in its own currency. */
  ceilingOwn: { amount: number; currency: Currency } | null;
  ceilingUnturned: boolean;
  /** ceiling - total, in whole units as shown. Negative: over. null: no ceiling. */
  left: number | null;
  spent: { total: number; byKind: Record<CostKind, number>; byDay: Record<string, number>; list: (Expense & { inMain: number | null })[]; unturned: number };
}

export function turn(amount: number, from: Currency, to: Currency, rates: RateTable): number | null {
  if (from === to || amount === 0) return amount;
  if (!rates || !(rates[from] > 0) || !(rates[to] > 0) || !Number.isFinite(rates[from]) || !Number.isFinite(rates[to])) return null;
  const out = (amount / rates[from]) * rates[to];
  return Number.isFinite(out) ? out : null;
}

/** The middle of the nightly range the travellers chose, in euros. null: no range was chosen. */
const BAND: Record<string, number | null> = { upto100: 80, '100to200': 150, '200to350': 275, '350plus': 420, any: null };
const bandOf = (name: unknown): number | null => (typeof name === 'string' && Object.hasOwn(BAND, name) ? BAND[name] : null);

const count = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback);
export const peopleOf = (trip: Trip) => Math.max(1, count(trip.travelers?.adults, 2) + count(trip.travelers?.children, 0));
/** Two adults to a room, and no more than four people to one: a rough count, said as such where it is used. */
export const roomsOf = (trip: Trip) => Math.max(1, Math.ceil(Math.max(1, count(trip.travelers?.adults, 2)) / 2), Math.ceil(peopleOf(trip) / 4));

/** "שורה אחת" / "3 שורות". */
export const rowsText = (n: number) => (n === 1 ? 'שורה אחת' : `${n} שורות`);

const originOf = (f: BudgetFigure): LineOrigin => (f.by === 'user' ? 'user' : 'assistant');

export function budgetOf(trip: Trip, rates: RateTable): BudgetView {
  const budget = trip.budget;
  const main = budget.currency;
  const people = peopleOf(trip);
  const rooms = roomsOf(trip);
  const lines: CostLine[] = [];
  const ids = new Set<string>();
  const add = (line: Omit<CostLine, 'inMain'>) => {
    // Two lines never share an id.
    const id = ids.has(line.id) ? `${line.id}#${ids.size}` : line.id;
    ids.add(id);
    lines.push({ ...line, id, inMain: line.cost ? turn(line.cost.amount, line.cost.currency, main, rates) : null });
  };
  const many = (n: number, one: string, more: string) => (n === 1 ? one : `${n} ${more}`);

  // Flights: only what the traveller (or the assistant) wrote. A trip by road has none, unless a figure was written anyway.
  {
    const f = budget.figures.flights;
    if (f || (!byRoad(trip) && trip.daysCount > 0)) add({ id: 'flights', kind: 'flights', title: 'הטיסות', sub: f ? (people === 1 ? 'לנוסע אחד' : `לכל ${people} הנוסעים יחד`) : 'מחיר הטיסות עוד לא נכתב', cost: f ? { amount: f.amount, currency: f.currency } : null, origin: f ? originOf(f) : 'none', source: f?.source, checked: f?.checked, edit: { figure: 'flights' }, ...(f && { unit: { amount: f.amount, currency: f.currency, label: 'לכולם יחד' } }) });
  }

  // Lodging: places that were closed, by their own price; the nights still open, by a nightly figure.
  const closed = Object.values(trip.stays)
    .filter((s) => s.status === 'in_trip' && s.booked)
    .sort((a, b) => Math.min(...a.nights, 1e9) - Math.min(...b.nights, 1e9));
  const paidNights = new Set<number>();
  for (const s of closed) {
    const nights = [...new Set(s.nights)];
    nights.forEach((n) => paidNights.add(n));
    const n = many(nights.length, 'לילה אחד', 'לילות');
    add({ id: `stay:${s.id}`, kind: 'lodging', title: s.name, sub: s.price ? n : `${n} · המחיר לא נכתב`, cost: s.price ? { amount: s.price.amount, currency: s.price.currency } : null, origin: s.price ? 'booked' : 'none', day: nights.length ? Math.min(...nights) : null, edit: { stay: s.id }, ...(s.price && { unit: { amount: s.price.amount, currency: s.price.currency, label: 'לכל השהות' } }) });
  }
  const slots = lodgingSlots(trip).filter((slot) => slot.status !== 'skipped');
  // Each stretch of open nights is its own line: its own nightly price when written, else the trip's, else its range.
  const groups = slots.map((slot) => ({ slot, open: slot.nights.filter((n) => !paidNights.has(n)) })).filter((g) => g.open.length);
  for (const { slot, open } of groups) {
    const f = budget.nightly?.[String(slot.nights[0])] ?? budget.figures.lodging;
    const band = bandOf(briefFor(trip, slot.nights[0])?.budget);
    const perNight = f ? f.amount : band;
    const currency = f ? f.currency : 'EUR';
    const where = slot.base?.name && groups.length > 1 ? ` ב${slot.base.name}` : '';
    const own = budget.nightly?.[String(slot.nights[0])];
    add({
      id: groups.length === 1 ? 'lodging-open' : `lodging-open:${slot.nights[0]}`,
      kind: 'lodging',
      title: `${many(open.length, 'לילה אחד', 'לילות')}${where} שעוד ${open.length === 1 ? 'לא נסגר' : 'לא נסגרו'}`,
      sub: perNight === null ? 'אין הערכה: לא נבחר טווח מחיר ללילה' : `בערך ${rooms === 1 ? 'חדר אחד' : `${rooms} חדרים`} · ${f ? 'לפי מחיר ללילה' : 'לפי טווח המחיר שבחרתם'}`,
      cost: perNight === null ? null : { amount: perNight * open.length * rooms, currency },
      origin: f ? originOf(f) : perNight === null ? 'none' : 'app',
      source: f?.source,
      checked: f?.checked,
      edit: { figure: 'lodging', ...(groups.length > 1 || own ? { slot: slot.nights[0] } : {}) },
      ...(perNight !== null && { unit: { amount: Math.round(perNight * 100) / 100, currency, label: 'לחדר ללילה' } }),
    });
  }

  // A stop paid for with one tap is counted as an expense, not twice.
  const paidStop = new Set(budget.expenses.filter((e) => e.paid && e.id.startsWith('paid:')).map((e) => e.id.slice(5)));

  // Sights: every stop of a day, by its entry price. Places to eat belong to the food.
  for (const d of trip.days) {
    for (const id of d.stops) {
      const p = trip.places[id];
      if (!p || p.category === 'food' || paidStop.has(p.id)) continue;
      const price = p.price;
      const spare = p.priority === 'spare' ? ' · אם נספיק' : '';
      add({
        id: `place:${p.id}`,
        kind: 'sights',
        title: p.name,
        sub: !price ? `יום ${d.number}${spare} · אין מחיר` : price.amount === 0 ? `יום ${d.number}${spare} · חינם` : `יום ${d.number}${spare} · ${price.per === 'all' ? (people === 1 ? 'מחיר כולל' : 'לכולם יחד') : people === 1 ? 'לאדם אחד' : `${people} × מחיר לאדם`}`,
        cost: price ? { amount: price.per === 'all' ? price.amount : price.amount * people, currency: price.currency } : null,
        origin: price ? (price.by === 'assistant' ? 'assistant' : 'user') : 'none',
        source: price?.source,
        checked: price?.checked,
        day: d.number,
        edit: { place: p.id },
        ...(price && { unit: { amount: price.amount, currency: price.currency, label: price.per === 'all' ? 'לכולם יחד' : 'לאדם' } }),
      });
    }
  }

  // Food: one figure, a person a day.
  if (trip.daysCount > 0) {
    const f = budget.figures.food;
    add({ id: 'food', kind: 'food', title: 'אוכל', sub: f ? `${people === 1 ? 'אדם אחד × ' : `${people} אנשים × `}${many(trip.daysCount, 'יום אחד', 'ימים')}` : 'אין עדיין הערכה לעלות יומית', cost: f ? { amount: f.amount * people * trip.daysCount, currency: f.currency } : null, origin: f ? originOf(f) : 'none', source: f?.source, checked: f?.checked, edit: { figure: 'food' }, ...(f && { unit: { amount: f.amount, currency: f.currency, label: 'לאדם ליום' } }) });
    const a = budget.figures.around;
    const car = trip.preferences.transport === 'car' || (byRoad(trip) && trip.preferences.transport !== 'public' && trip.preferences.transport !== 'mixed');
    add({ id: 'around', kind: 'around', title: car ? 'רכב, דלק וחניה' : 'התניידות', sub: a ? 'לכל הטיול' : 'אין עדיין הערכה', cost: a ? { amount: a.amount, currency: a.currency } : null, origin: a ? originOf(a) : 'none', source: a?.source, checked: a?.checked, edit: { figure: 'around' }, ...(a && { unit: { amount: a.amount, currency: a.currency, label: 'לכל הטיול' } }) });
  }

  // What the traveller planned to pay besides.
  for (const e of budget.expenses.filter((x) => !x.paid)) add({ id: `expense:${e.id}`, kind: e.kind, title: e.title, sub: e.day ? `יום ${e.day} · הוספתם בעצמכם` : 'הוספתם בעצמכם', cost: { amount: e.amount, currency: e.currency }, origin: 'user', day: e.day, edit: { expense: e.id }, unit: { amount: e.amount, currency: e.currency, label: '' } });

  // What was paid, by kind and by day.
  const paid = budget.expenses.filter((e) => e.paid).map((e) => ({ ...e, inMain: turn(e.amount, e.currency, main, rates) }));
  const spentKind = Object.fromEntries(KIND_ORDER.map((k) => [k, 0])) as Record<CostKind, number>;
  const byDay: Record<string, number> = {};
  for (const e of paid) {
    if (e.inMain === null) continue;
    spentKind[e.kind] += e.inMain;
    byDay[String(e.day ?? 0)] = (byDay[String(e.day ?? 0)] ?? 0) + e.inMain;
  }

  // Food and getting around are estimated as a pool: what was paid of that kind comes out of the pool, never on top of it.
  for (const k of ['food', 'around'] as const) {
    const pool = lines.find((l) => l.id === k);
    if (!pool || pool.inMain === null || !pool.cost || !(spentKind[k] > 0)) continue;
    const take = Math.min(pool.inMain, spentKind[k]);
    const rest = pool.inMain - take;
    pool.cost = { ...pool.cost, amount: pool.inMain > 0 ? pool.cost.amount * (rest / pool.inMain) : pool.cost.amount };
    pool.inMain = rest;
    pool.sub = `${pool.sub} · כבר שולם ${formatPrice(Math.round(take), main)}, והוא לא נספר פעמיים`;
  }

  const byKind = Object.fromEntries(KIND_ORDER.map((k) => [k, { amount: 0, planned: 0, paid: spentKind[k], lines: [] as CostLine[], missing: 0 }])) as BudgetView['byKind'];
  for (const line of lines) {
    const part = byKind[line.kind];
    part.lines.push(line);
    if (line.inMain !== null) part.planned += line.inMain;
    else if (!line.cost) part.missing++;
  }
  for (const k of KIND_ORDER) byKind[k].amount = byKind[k].planned + byKind[k].paid;
  const planned = KIND_ORDER.reduce((t, k) => t + byKind[k].planned, 0);
  const spentTotal = paid.reduce((t, e) => t + (e.inMain ?? 0), 0);
  const total = planned + spentTotal;

  const missing = lines.filter((l) => !l.cost);
  const unturned = lines.filter((l) => l.cost && l.inMain === null);
  const spentUnturned = paid.filter((e) => e.inMain === null).length;

  // The ceiling keeps the money it was written in.
  const own = budget.ceiling === null ? null : { amount: budget.ceiling, currency: budget.ceilingCurrency ?? main };
  const ceiling = own ? turn(own.amount, own.currency, main, rates) : null;

  return {
    currency: main,
    people,
    lines,
    byKind,
    total,
    planned,
    perPerson: total / people,
    counted: lines.filter((l) => l.inMain !== null).length + paid.filter((e) => e.inMain !== null).length,
    missing,
    unturned,
    partial: missing.length > 0 || unturned.length > 0 || spentUnturned > 0,
    ceiling,
    ceilingOwn: own,
    ceilingUnturned: own !== null && ceiling === null,
    left: ceiling === null ? null : Math.round(ceiling) - Math.round(total),
    spent: { total: spentTotal, byKind: spentKind, byDay, list: paid, unturned: spentUnturned },
  };
}

/** The stops of the trip that still have no price: what the assistant's one pass is asked to fill. */
export const unpriced = (trip: Trip) => trip.days.flatMap((d) => d.stops.map((id) => trip.places[id]).filter((p) => p && p.category !== 'food' && !p.price));

/** A short account for the assistant of what is known and what is missing, with the sums it needs to speak about the ceiling. */
export function budgetForAssistant(trip: Trip) {
  const view = budgetOf(trip, null);
  const part = (k: CostKind) => view.byKind[k].planned;
  const fillable = new Set(['food', 'around']);
  const figures = Object.fromEntries(Object.entries(trip.budget.figures).map(([k, f]) => [k, { amount: f.amount, currency: f.currency, set_by: f.by, ...(f.source && { source: f.source }), ...(f.checked && { checked: f.checked }) }]));
  return {
    shown_in: view.currency,
    people: view.people,
    ceiling: trip.budget.ceiling === null ? null : { amount: trip.budget.ceiling, currency: trip.budget.ceilingCurrency ?? view.currency },
    // Only what needs no rate: lines in the budget's own currency. The rest is left out and said so.
    total_so_far: Math.round(view.total),
    parts_so_far: Object.fromEntries(KIND_ORDER.map((k) => [k, Math.round(part(k) + view.byKind[k].paid)])),
    lines_not_counted: view.partial ? view.missing.length + view.unturned.length : 0,
    figures,
    planned_expenses: trip.budget.expenses.filter((e) => !e.paid).map((e) => `${e.title}: ${e.amount} ${e.currency}${e.day ? ` (day ${e.day})` : ''}`),
    stops_without_price: unpriced(trip).map((p) => ({ id: p.id, name: p.name })),
    stops_with_price: trip.days.flatMap((d) =>
      d.stops
        .map((id) => trip.places[id])
        .filter((p) => p?.price)
        .map((p) => ({ id: p.id, name: p.name, price: `${p.price!.amount} ${p.price!.currency} ${p.price!.per === 'all' ? 'for all' : 'per person'}`, set_by: p.price!.by, ...(p.price!.source && { source: p.price!.source }), ...(p.price!.checked && { checked: p.price!.checked }) })),
    ),
    // What the assistant may fill (food, getting around), and what only the traveller can write (flights, lodging).
    missing: view.missing.filter((l) => fillable.has(l.id)).map((l) => l.id),
    for_the_traveller_to_write: view.missing.filter((l) => l.kind === 'flights' || l.kind === 'lodging').map((l) => l.id),
  };
}
