import { sameBase } from './plan';
import { DEFAULT_OBSERVANCE, cleanObservance } from './shabbat';
import { airportByCode, airportLabel, airportOfBase, findAirports } from './airports';
import { addDaysISO, blankFlights, cleanFlight, flightKnown } from './flights';
import { BUDGET_LEVELS, INTERESTS, PACES, PARTIES, TRANSPORTS } from './frame';
import type { TripFamily, AttractionsBrief, Budget, BudgetFigure, Command, CostKind, Currency, Day, DayBase, Expense, Insurance, LogisticsKind, Place, PlacePrice, Preferences, Stay, Travelers, Trip } from './types';

export const MAX_DAYS = 30;

/** Where trips start and end unless said otherwise. */
const DEFAULT_ORIGIN = 'תל אביב';
function defaultFlights() {
  const f = blankFlights();
  const home = airportByCode('TLV');
  const label = home ? airportLabel(home) : DEFAULT_ORIGIN;
  return { out: { ...f.out, fromName: label, fromCode: 'TLV' }, back: { ...f.back, toName: label, toCode: 'TLV' } };
}

export function emptyTrip(): Trip {
  return {
    destination: null,
    title: null,
    daysCount: 0,
    preferences: { party: null, pace: null, transport: null, carDays: null, interests: [], diet: 'any', budget: null },
    days: [],
    places: {},
    destinationSpots: [],
    origin: DEFAULT_ORIGIN,
    startDate: null,
    startMonth: null,
    datesOpen: false,
    travelers: { adults: 2, children: 0, childAges: [] },
    arrival: null,
    departure: null,
    landingTime: null,
    takeoffTime: null,
    searchArea: null,
    stays: {},
    lodgingBrief: null,
    attractionsBrief: null,
    slotBriefs: {},
    observance: { ...DEFAULT_OBSERVANCE },
    flights: defaultFlights(),
    logistics: [],
    insurance: null,
    diary: {},
    budget: { currency: 'ILS', ceiling: null, figures: {}, expenses: [] },
    stage: 'frame',
  };
}

const blankDay = (number: number): Day => ({ number, title: '', stops: [], base: null, nightSeparate: false, nightSkipped: false });

const known = <T extends string>(list: { id: T; label: string }[], value: unknown): T | null =>
  list.find((x) => x.id === value || x.label === value)?.id ?? null;

/** Preferences used to be free text; only values from the closed lists survive. */
function cleanPreferences(p: Partial<Record<keyof Preferences, unknown>> | undefined): Preferences {
  return {
    party: known(PARTIES, p?.party),
    pace: known(PACES, p?.pace),
    transport: known(TRANSPORTS, p?.transport),
    carDays: cleanCarDays(p?.carDays),
    interests: Array.isArray(p?.interests)
      ? [...new Set(p.interests.map((i) => known(INTERESTS, i)).filter((i) => i !== null))]
      : [],
    diet: (['any', 'kosher', 'vegan', 'either'] as const).find((d) => d === p?.diet) ?? 'any',
    budget: known(BUDGET_LEVELS, p?.budget),
  };
}

/** No day at all is the same as not having said: a trip without a car is simply on public transport. */
function cleanCarDays(v: unknown): number[] | null {
  const days = Array.isArray(v) ? [...new Set(v.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 60))].sort((a, b) => a - b) : [];
  return days.length ? days : null;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, Math.floor(n)));

/** Keeps one age per child: extra ages are dropped, missing ones stay unknown. */
const count = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function cleanTravelers(t: Partial<Travelers>): Travelers {
  const children = clamp(count(t.children, 0), 0, 20);
  const ages = (Array.isArray(t.childAges) ? t.childAges : []).map((a) => (typeof a === 'number' && Number.isFinite(a) ? clamp(a, 0, 17) : null));
  return {
    adults: clamp(count(t.adults, 2), 1, 20),
    children,
    childAges: Array.from({ length: children }, (_, i) => ages[i] ?? null),
  };
}

const PHOTO_URL = /^(https:\/\/|data:image\/|\/api\/photos\/[0-9a-f-]{36}\.jpg$)/;

/** Keeps only what the form can produce: the brief also arrives from saved trips and from the network. */
function cleanAttractionsBrief(b: unknown): AttractionsBrief | null {
  if (!b || typeof b !== 'object') return null;
  const x = b as Partial<AttractionsBrief>;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  return {
    stopsPerDay: ([2, 3, 4, 5] as const).find((n) => n === x.stopsPerDay) ?? 3,
    reach: ([30, 60, 90] as const).find((n) => n === x.reach) ?? null,
    walking: (['light', 'moderate', 'active'] as const).find((w) => w === x.walking) ?? 'moderate',
    food: x.food !== false,
    mustSee: (Array.isArray(x.mustSee) ? x.mustSee : []).map((m) => text(m, 60)).filter(Boolean).slice(0, 8),
    notes: text(x.notes, 200),
  };
}

/** The flights of a saved trip. Older ones have no date for the flight home, and long airport names. */
function savedFlights(trip: Trip): Trip['flights'] {
  const out = cleanFlight({ ...blankFlights().out, ...trip.flights?.out });
  const back = cleanFlight({ ...blankFlights().back, ...trip.flights?.back });
  const named = (code: string | null, name: string) => {
    const a = airportByCode(code);
    return a ? airportLabel(a) : name;
  };
  return {
    out: { ...out, toName: named(out.toCode, out.toName) },
    back: { ...back, fromName: named(back.fromCode, back.fromName), date: back.date ?? (flightKnown(back) && trip.startDate && trip.daysCount ? addDaysISO(trip.startDate, trip.daysCount - 1) : null) },
  };
}

function cleanInsurance(i: Partial<Insurance> | null | undefined): Insurance | null {
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const next = { company: text(i?.company, 80), policy: text(i?.policy, 60), phone: text(i?.phone, 60), notes: text(i?.notes, 300) };
  return Object.values(next).some(Boolean) ? next : null;
}

const CATEGORIES = ['nature', 'city', 'culture', 'food', 'lodging'];

/** A place of a kind the board does not know would leave it without a pin to draw: it becomes a general stop. */
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A price as the form can write it: a sum, one of the four coins, and who wrote it. Anything else is no price. */
function cleanPlacePrice(v: unknown): PlacePrice | undefined {
  const x = v as Partial<PlacePrice> | null;
  const amount = sum(x?.amount);
  const currency = coin(x?.currency);
  if (!x || typeof x !== 'object' || amount === null || !currency) return undefined;
  return { amount, currency, per: x.per === 'all' ? 'all' : 'person', by: x.by === 'assistant' ? 'assistant' : 'user', ...(typeof x.source === 'string' && x.source.trim() && { source: x.source.trim().slice(0, 120) }), ...(typeof x.checked === 'string' && DATE.test(x.checked) && { checked: x.checked }) };
}

const knownPlaces = (places: Trip['places'] | undefined): Trip['places'] =>
  Object.fromEntries(
    Object.entries(places && typeof places === 'object' ? places : {})
      .filter(([, p]) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string')
      .map(([id, p]) => {
        const { price: raw, ...rest } = p;
        const card = CATEGORIES.includes(rest.category) ? rest : { ...rest, category: 'city' as const };
        const price = cleanPlacePrice(raw);
        return [id, price ? { ...card, price } : card];
      }),
  );

/** Stays keep a whole number of nights and a price that can be shown, or none. */
function cleanStays(stays: unknown): Trip['stays'] {
  if (!stays || typeof stays !== 'object' || Array.isArray(stays)) return {};
  const out: Trip['stays'] = {};
  for (const [id, s] of Object.entries(stays as Trip['stays'])) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string') continue;
    const { price: raw, ...rest } = s;
    const amount = sum(raw?.amount);
    const currency = coin(raw?.currency);
    const nights = Array.isArray(s.nights) ? [...new Set(s.nights.filter((n) => Number.isInteger(n) && n >= 1))].sort((a, b) => a - b) : [];
    out[id] = { ...rest, nights, ...(amount !== null && currency ? { price: { amount, currency } } : { price: null }) };
  }
  return out;
}

/** Trips saved before lodging existed lack the newer fields. */
/** The versions a trip belongs to: an id of plain characters, and two short names. Anything else is no family. */
export function cleanFamily(f: unknown): TripFamily | null {
  const v = f as Partial<TripFamily> | null;
  if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !/^[\w-]{1,40}$/.test(v.id)) return null;
  const name = cleanTitle(v.name, 80);
  const label = cleanTitle(v.label, 60);
  return name && label ? { id: v.id, name, label } : null;
}

export function normalizeTrip(trip: Trip): Trip {
  const base = emptyTrip();
  return {
    ...base,
    ...trip,
    arrival: shortAirport(trip.arrival ?? null),
    departure: shortAirport(trip.departure ?? null),
    // For a few hours on 17.12.2026 the diet was kept in the attractions form.
    preferences: cleanPreferences({ ...trip.preferences, diet: trip.preferences?.diet ?? (trip.attractionsBrief as { diet?: unknown } | null)?.diet }),
    destinationSpots: trip.destinationSpots ?? [],
    travelers: cleanTravelers(trip.travelers ?? {}),
    stays: cleanStays(trip.stays),
    places: knownPlaces(trip.places),
    startDate: trip.startDate ?? null,
    lodgingBrief: trip.lodgingBrief ? { ...trip.lodgingBrief, customNeeds: trip.lodgingBrief.customNeeds ?? [] } : null,
    slotBriefs: trip.slotBriefs ?? {},
    observance: cleanObservance(trip.observance),
    attractionsBrief: cleanAttractionsBrief(trip.attractionsBrief),
    flights: savedFlights(trip),
    logistics: Array.isArray(trip.logistics) ? trip.logistics.filter((l) => l && typeof l.id === 'string') : [],
    insurance: cleanInsurance(trip.insurance),
    diary: trip.diary && typeof trip.diary === 'object' ? trip.diary : {},
    family: cleanFamily(trip.family),
    budget: cleanBudget(trip.budget, typeof trip.daysCount === 'number' ? trip.daysCount : 0),
    days: onceEach((trip.days ?? []).map((d) => ({ ...blankDay(d.number), ...d }))),
    stage: trip.stage ?? (Object.keys(trip.places ?? {}).length ? 'attractions' : 'frame'),
  };
}

const MONEY: Currency[] = ['EUR', 'USD', 'ILS', 'GBP'];
const KINDS: CostKind[] = ['flights', 'lodging', 'sights', 'food', 'around', 'other'];
const FIGURES = ['flights', 'food', 'around', 'lodging'] as const;
const sum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000_000 ? Math.round(v * 100) / 100 || 0 : null);

/** A stop stands on one day only: a second mention is dropped. */
function onceEach(days: Day[]): Day[] {
  const seen = new Set<string>();
  return days.map((d) => ({ ...d, stops: (Array.isArray(d.stops) ? d.stops : []).filter((id) => typeof id === 'string' && !seen.has(id) && (seen.add(id), true)) }));
}

/** A name without the invisible and direction-switching characters, cut to its length by whole characters. */
const cleanTitle = (v: unknown, max: number) => (typeof v === 'string' ? Array.from(v.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim()).slice(0, max).join('').trim() : '');
const coin = (v: unknown): Currency | null => (MONEY.includes(v as Currency) ? (v as Currency) : null);

function cleanFigure(f: unknown): BudgetFigure | null {
  const v = f as Partial<BudgetFigure> | null;
  const amount = sum(v?.amount);
  const currency = coin(v?.currency);
  if (!v || amount === null || !currency) return null;
  return { amount, currency, by: v.by === 'assistant' ? 'assistant' : 'user', ...(typeof v.source === 'string' && v.source.trim() && { source: v.source.trim().slice(0, 120) }), ...(typeof v.checked === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.checked) && { checked: v.checked }) };
}

function cleanExpense(e: unknown, days: number): Expense | null {
  const v = e as Partial<Expense> | null;
  const amount = sum(v?.amount);
  const currency = coin(v?.currency);
  const title = cleanTitle(v?.title, 80);
  if (!v || typeof v.id !== 'string' || !v.id || amount === null || !currency || !title) return null;
  const day = Number.isInteger(v.day) && v.day! >= 1 && v.day! <= days ? v.day! : null;
  return { id: v.id.slice(0, 60), title, amount, currency, kind: KINDS.includes(v.kind as CostKind) ? (v.kind as CostKind) : 'other', day, paid: v.paid === true };
}

function cleanBudget(b: unknown, days: number): Budget {
  const v = (b ?? {}) as Partial<Budget>;
  const figures: Budget['figures'] = {};
  for (const key of FIGURES) {
    const f = cleanFigure(v.figures?.[key]);
    if (f) figures[key] = f;
  }
  const nightly: Record<string, BudgetFigure> = {};
  for (const [k, raw] of Object.entries(v.nightly && typeof v.nightly === 'object' ? v.nightly : {})) {
    const n = Number(k);
    const f = cleanFigure(raw);
    if (f && Number.isInteger(n) && n >= 1 && n <= Math.max(days, 1) && Object.keys(nightly).length < 60) nightly[String(n)] = f;
  }
  const currency = coin(v.currency);
  const c = sum(v.ceiling);
  const ceiling = currency && c !== null && c >= 1 ? c : null;
  const seen = new Set<string>();
  return {
    currency: currency ?? 'ILS',
    ceiling,
    ...(ceiling !== null && { ceilingCurrency: coin(v.ceilingCurrency) ?? currency! }),
    figures,
    ...(Object.keys(nightly).length && { nightly }),
    // An id is kept once: the first of two with the same id stays.
    expenses: (Array.isArray(v.expenses) ? v.expenses : []).map((e) => cleanExpense(e, days)).filter((e): e is Expense => e !== null && !seen.has(e.id) && (seen.add(e.id), true)).slice(0, 500),
  };
}

/** Nights that can be slept on this trip: one after each day. */
export const nightsOf = (trip: Trip): number[] => Array.from({ length: trip.daysCount }, (_, i) => i + 1);

const cleanNights = (nights: number[], max: number) =>
  [...new Set(nights.map(Math.floor))].filter((n) => n >= 1 && n <= max).sort((a, b) => a - b);

/** Chosen stays keep only nights that still exist; one left with no nights goes back to the suggestions. */
function pruneStays(stays: Record<string, Stay>, max: number, taken?: { by: string; nights: number[] }) {
  const next: Record<string, Stay> = {};
  for (const s of Object.values(stays)) {
    if (s.status !== 'in_trip' || s.id === taken?.by) {
      next[s.id] = s;
      continue;
    }
    const nights = cleanNights(s.nights, max).filter((n) => !taken?.nights.includes(n));
    next[s.id] = nights.length ? { ...s, nights } : { ...s, status: 'suggested' };
  }
  return next;
}

function setStayStatus(stays: Record<string, Stay>, ids: string[], status: Stay['status']) {
  const next = { ...stays };
  for (const id of ids) if (next[id]) next[id] = { ...next[id], status };
  return next;
}

function setStatus(places: Record<string, Place>, ids: string[], status: Place['status']) {
  const next = { ...places };
  for (const id of ids) if (next[id]) next[id] = { ...next[id], status };
  return next;
}

function resizeDays(trip: Trip, count: number): Trip {
  const n = Math.max(0, Math.min(MAX_DAYS, Math.floor(count)));
  const kept = trip.days.slice(0, n);
  const dropped = trip.days.slice(n).flatMap((d) => d.stops);
  const days: Day[] = [...kept];
  for (let i = kept.length + 1; i <= n; i++) days.push(blankDay(i));
  return {
    ...trip,
    daysCount: n,
    days,
    // A backup of a day that is gone is an ordinary card again.
    places: Object.fromEntries(
      Object.entries(setStatus(trip.places, dropped, 'suggested')).map(([id, p]) => {
        if (!p.backupDay || p.backupDay <= n) return [id, p];
        const { backupDay: _gone, ...card } = p;
        return [id, card];
      }),
    ),
    // The last day ends with the way home: the nights are 1 to n-1.
    stays: pruneStays(trip.stays, Math.max(0, n - 1)),
    // Money tied to a day the trip no longer has belongs to the whole trip now.
    budget: { ...trip.budget, expenses: trip.budget.expenses.map((e) => (e.day !== null && e.day > n ? { ...e, day: null } : e)) },
  };
}

function withoutStops(days: Day[], ids: string[]): Day[] {
  const drop = new Set(ids);
  return days.map((d) =>
    d.stops.some((s) => drop.has(s)) ? { ...d, stops: d.stops.filter((s) => !drop.has(s)) } : d,
  );
}

/**
 * The flight home leaves on the last day. Its date follows the trip while it was in step with it, or had none;
 * a booked flight, or a date the traveller set apart, stays as it is.
 */
function followLastDay(was: Trip, now: Trip): Trip {
  if (!now.startDate || !now.daysCount || (now.startDate === was.startDate && now.daysCount === was.daysCount)) return now;
  const b = now.flights.back;
  const lastOf = (t: Trip) => (t.startDate && t.daysCount ? addDaysISO(t.startDate, t.daysCount - 1) : null);
  if (b.date && (b.booked || b.date !== lastOf(was))) return now;
  return { ...now, flights: { ...now.flights, back: { ...b, date: lastOf(now) } } };
}

/** A known airport goes by its short name, "פראג (PRG)", and not by the long one a map or a model gives it. */
const shortAirport = (b: DayBase | null): DayBase | null => {
  const a = airportOfBase(b);
  return a && b ? { ...b, name: airportLabel(a) } : b;
};

/** Pure: applies a trip-changing command. Transient commands return the trip unchanged. */
export function applyCommand(trip: Trip, cmd: Command): Trip {
  return followLastDay(trip, reduce(trip, cmd));
}

function reduce(trip: Trip, cmd: Command): Trip {
  switch (cmd.type) {
    case 'set_trip': {
      let next: Trip = {
        ...trip,
        destination: cmd.destination === undefined ? trip.destination : cmd.destination.trim() || null,
        // A new destination drops the old map spots unless new ones come with it.
        destinationSpots:
          cmd.destinationSpots ??
          (cmd.destination !== undefined && cmd.destination.trim() !== (trip.destination ?? '') ? [] : trip.destinationSpots),
        origin: cmd.origin === undefined ? trip.origin : cmd.origin || null,
        title: cmd.title === undefined ? trip.title : cmd.title || null,
        preferences: cleanPreferences({ ...trip.preferences, ...cmd.preferences }),
        travelers: cleanTravelers({ ...trip.travelers, ...cmd.travelers }),
      };
      // "When" has one answer: the latest of an exact day, a rough month, or "not decided".
      if (cmd.startDate !== undefined) {
        next = { ...next, startDate: cmd.startDate, ...(cmd.startDate && { startMonth: null, datesOpen: false }) };
      }
      // The flight there follows the date of the trip while it was in step with it (or had no date yet).
      if (cmd.startDate && cmd.startDate !== trip.startDate) {
        const o = trip.flights.out;
        const inStep = !o.date || (!o.booked && trip.startDate !== null && o.date === addDaysISO(trip.startDate, -o.arriveDayOffset));
        if (inStep) next = { ...next, flights: { ...next.flights, out: { ...o, date: addDaysISO(cmd.startDate, -o.arriveDayOffset) } } };
      }
      // The place the trip leaves from, as the flights name it.
      if (cmd.origin !== undefined && (cmd.origin || null) !== trip.origin) {
        const was = trip.origin ?? '';
        const now = cmd.origin ?? '';
        const o = trip.flights.out;
        const b = trip.flights.back;
        // A leg follows the frame's origin while it still shows the old one (by name, or by the airport that name stands for).
        const showsOld = (name: string, code: string | null) => name === '' || name === was || (!!code && !!was && !!airportByCode(code) && airportByCode(code)!.he.split('|').includes(was));
        const hit = now ? findAirports(now, 1)[0] : undefined;
        const found = hit && hit.he.split('|')[0] === now ? hit : null;
        const side = found ? { name: airportLabel(found), code: found.code } : { name: now, code: null };
        next = {
          ...next,
          flights: {
            out: showsOld(o.fromName, o.fromCode) ? { ...o, fromName: side.name, fromCode: side.code } : o,
            back: showsOld(b.toName, b.toCode) ? { ...b, toName: side.name, toCode: side.code } : b,
          },
        };
      }
      if (cmd.startMonth !== undefined) {
        next = { ...next, startMonth: cmd.startMonth, ...(cmd.startMonth && { startDate: null, datesOpen: false }) };
      }
      if (cmd.datesOpen !== undefined) {
        next = { ...next, datesOpen: cmd.datesOpen, ...(cmd.datesOpen && { startDate: null, startMonth: null }) };
      }
      if (cmd.daysCount !== undefined && cmd.daysCount !== trip.daysCount) {
        next = resizeDays(next, cmd.daysCount);
      }
      if (cmd.dayTitles?.length) {
        const maxDay = Math.max(...cmd.dayTitles.map((t) => t.day));
        if (maxDay > next.daysCount) next = resizeDays(next, maxDay);
        const titles = new Map(cmd.dayTitles.map((t) => [t.day, t.title]));
        next = {
          ...next,
          days: next.days.map((d) => (titles.has(d.number) ? { ...d, title: titles.get(d.number)! } : d)),
        };
      }
      return next;
    }

    case 'show_suggestions': {
      const places: Record<string, Place> = {};
      for (const p of Object.values(trip.places)) {
        if (cmd.replace && p.status === 'suggested' && !p.backupDay) continue;
        places[p.id] = p;
      }
      // A card for a place that is already here keeps the price someone wrote on it.
      for (const p of cmd.places) places[p.id] = { ...p, status: 'suggested', ...(!p.price && trip.places[p.id]?.price && { price: trip.places[p.id].price }) };
      return { ...trip, places };
    }

    case 'assign': {
      if (!trip.places[cmd.placeId]) return trip;
      const dayNumber = Math.max(1, Math.min(MAX_DAYS, Math.floor(cmd.day)));
      let next = dayNumber > trip.daysCount ? resizeDays(trip, dayNumber) : trip;
      const days = withoutStops(next.days, [cmd.placeId]).map((d) => {
        if (d.number !== dayNumber) return d;
        const stops = [...d.stops];
        const at =
          cmd.position === undefined
            ? stops.length
            : Math.max(0, Math.min(stops.length, Math.floor(cmd.position) - 1));
        stops.splice(at, 0, cmd.placeId);
        return { ...d, stops };
      });
      const { backupDay: was, ...chosen } = next.places[cmd.placeId];
      next = { ...next, days, places: { ...next.places, [cmd.placeId]: { ...chosen, status: 'in_trip', ...(was && { backupWas: was }) } } };
      return next;
    }

    case 'order_day': {
      const day = trip.days.find((d) => d.number === cmd.day);
      const same = day && day.stops.length === cmd.placeIds.length && new Set(cmd.placeIds).size === day.stops.length && cmd.placeIds.every((id) => day.stops.includes(id));
      if (!same) return trip;
      return { ...trip, days: trip.days.map((d) => (d === day ? { ...d, stops: [...cmd.placeIds] } : d)) };
    }

    case 'swap_days': {
      const a = trip.days.find((d) => d.number === cmd.a);
      const b = trip.days.find((d) => d.number === cmd.b);
      if (!a || !b || a === b) return trip;
      const plan = (d: typeof a) => ({ stops: d.stops, title: d.title, startTime: d.startTime ?? null });
      return { ...trip, days: trip.days.map((d) => (d === a ? { ...d, ...plan(b) } : d === b ? { ...d, ...plan(a) } : d)) };
    }

    case 'unassign': {
      const places = setStatus(trip.places, cmd.placeIds, 'suggested');
      for (const id of cmd.placeIds) {
        const was = places[id]?.backupWas;
        if (!was) continue;
        const { backupWas: _was, ...p } = places[id];
        places[id] = was <= trip.daysCount ? { ...p, backupDay: was } : p;
      }
      return { ...trip, days: withoutStops(trip.days, cmd.placeIds), places };
    }

    case 'dismiss':
      if (cmd.withdraw) {
        const gone = new Set(cmd.placeIds);
        return { ...trip, days: withoutStops(trip.days, cmd.placeIds), places: Object.fromEntries(Object.entries(trip.places).filter(([id]) => !gone.has(id))) };
      }
      return {
        ...trip,
        days: withoutStops(trip.days, cmd.placeIds),
        places: setStatus(trip.places, cmd.placeIds, 'rejected'),
      };

    case 'set_stage':
      return { ...trip, stage: cmd.stage };

    case 'set_bases': {
      if (!cmd.bases.length) return trip;
      const maxDay = Math.min(MAX_DAYS, Math.max(...cmd.bases.map((b) => Math.floor(b.day))));
      const next = maxDay > trip.daysCount ? resizeDays(trip, maxDay) : trip;
      const bases = new Map(cmd.bases.map((b) => [Math.floor(b.day), b.base]));
      // One place, one name: a base on the spot of a base that stays in the plan takes its spelling.
      const kept = next.days.filter((d) => !bases.has(d.number)).flatMap((d) => (d.base ? [d.base] : []));
      const canonical = (b: DayBase | null) => (b && kept.find((k) => sameBase(k, b))) || b;
      return { ...next, days: next.days.map((d) => (bases.has(d.number) ? { ...d, base: canonical(bases.get(d.number)!) } : d)) };
    }

    case 'set_search_area': {
      const ok = Array.isArray(cmd.shape) && cmd.shape.length >= 3 && cmd.shape.length <= 60 && cmd.shape.every((c) => Array.isArray(c) && c.length === 2 && c.every((n) => Number.isFinite(n)));
      return { ...trip, searchArea: ok ? cmd.shape!.map(([lng, lat]) => [lng, lat]) : null };
    }

    case 'set_flight_times': {
      const clean = (v: string | null | undefined, now: string | null) => (v === undefined ? now : v !== null && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
      const landingTime = clean(cmd.landing, trip.landingTime);
      const takeoffTime = clean(cmd.takeoff, trip.takeoffTime);
      // The flight cards show the same two times.
      return {
        ...trip,
        landingTime,
        takeoffTime,
        flights: {
          out: cmd.landing === undefined ? trip.flights.out : { ...trip.flights.out, arriveTime: landingTime },
          back: cmd.takeoff === undefined ? trip.flights.back : { ...trip.flights.back, departTime: takeoffTime },
        },
      };
    }

    case 'set_flight': {
      const leg = cleanFlight({ ...trip.flights[cmd.leg], ...cmd.patch, ...(cmd.patch.unverified === undefined && { unverified: false }) });
      const next = { ...trip, flights: { ...trip.flights, [cmd.leg]: leg } };
      // The flight is the stronger fact: what the plan is built on follows it.
      if ('arriveTime' in cmd.patch && cmd.leg === 'out') next.landingTime = leg.arriveTime;
      if ('departTime' in cmd.patch && cmd.leg === 'back') next.takeoffTime = leg.departTime;
      if (cmd.leg === 'out' && ('date' in cmd.patch || 'arriveDayOffset' in cmd.patch) && leg.date) {
        // Day 1 is the day the flight lands.
        const landed = new Date(`${leg.date}T12:00:00Z`);
        landed.setUTCDate(landed.getUTCDate() + leg.arriveDayOffset);
        next.startDate = landed.toISOString().slice(0, 10);
        next.startMonth = null;
        next.datesOpen = false;
      }
      return next;
    }

    case 'set_endpoints': {
      // The airports the plan lands at and leaves from are the airports of the flights.
      const arrival = cmd.arrival === undefined ? undefined : shortAirport(cmd.arrival);
      const departure = cmd.departure === undefined ? undefined : shortAirport(cmd.departure);
      const land = arrival === undefined ? null : { name: arrival?.name ?? '', code: airportOfBase(arrival)?.code ?? null };
      const leave = departure === undefined ? null : { name: departure?.name ?? '', code: airportOfBase(departure)?.code ?? null };
      return {
        ...trip,
        arrival: arrival === undefined ? trip.arrival : arrival,
        departure: departure === undefined ? trip.departure : departure,
        flights: {
          out: land ? { ...trip.flights.out, toName: land.name, toCode: land.code } : trip.flights.out,
          back: leave ? { ...trip.flights.back, fromName: leave.name, fromCode: leave.code } : trip.flights.back,
        },
      };
    }

    case 'set_day_start': {
      const time = cmd.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(cmd.time) ? cmd.time : null;
      return { ...trip, days: trip.days.map((d) => (d.number === cmd.day ? { ...d, startTime: time } : d)) };
    }

    case 'set_night':
      return {
        ...trip,
        days: trip.days.map((d) =>
          d.number === cmd.day
            ? { ...d, nightSeparate: cmd.separate ?? d.nightSeparate, nightSkipped: cmd.skipped ?? d.nightSkipped }
            : d,
        ),
      };

    case 'set_lodging_brief':
      return { ...trip, lodgingBrief: cmd.brief };

    case 'set_slot_brief': {
      const slotBriefs = { ...trip.slotBriefs };
      if (cmd.brief) slotBriefs[cmd.night] = cmd.brief;
      else delete slotBriefs[cmd.night];
      return { ...trip, slotBriefs };
    }

    case 'show_stays': {
      const stays: Record<string, Stay> = {};
      for (const s of Object.values(trip.stays)) {
        if (cmd.replace && s.status === 'suggested') continue;
        stays[s.id] = s;
      }
      for (const s of cmd.stays) stays[s.id] = { ...s, status: 'suggested' };
      return { ...trip, stays };
    }

    case 'choose_stay': {
      const stay = trip.stays[cmd.stayId];
      const nights = cleanNights(cmd.nights, MAX_DAYS);
      if (!stay || !nights.length) return trip;
      const last = nights[nights.length - 1];
      const next = last > trip.daysCount ? resizeDays(trip, last) : trip;
      // A place that is closed owns its nights. Areas to search in share them: several can be picked for the same nights.
      const stays = stay.booked ? pruneStays(next.stays, next.daysCount, { by: stay.id, nights }) : { ...next.stays };
      stays[stay.id] = { ...stay, nights, status: 'in_trip' };
      return { ...next, stays };
    }

    case 'update_stay': {
      const stay = trip.stays[cmd.stayId];
      if (!stay) return trip;
      const p = cmd.patch;
      const next: Stay = { ...stay };
      if (typeof p.name === 'string' && p.name.trim()) next.name = p.name.trim().slice(0, 120);
      if (p.imageUrl === null || (typeof p.imageUrl === 'string' && PHOTO_URL.test(p.imageUrl))) next.imageUrl = p.imageUrl;
      if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        next.lat = p.lat!;
        next.lng = p.lng!;
      }
      if (typeof p.approximate === 'boolean') next.approximate = p.approximate;
      if (typeof p.streetLevel === 'boolean') next.streetLevel = p.streetLevel;
      if (p.url === null || (typeof p.url === 'string' && /^https:\/\//.test(p.url))) next.url = p.url;
      if (p.address === null) next.address = null;
      else if (typeof p.address === 'string') next.address = p.address.trim().slice(0, 240) || null;
      if (p.price === null) next.price = null;
      else if (p.price && Number.isFinite(p.price.amount) && p.price.amount >= 0 && p.price.amount <= 10_000_000 && ['EUR', 'USD', 'ILS', 'GBP'].includes(p.price.currency)) {
        next.price = { amount: Math.round(p.price.amount), currency: p.price.currency };
      }
      return { ...trip, stays: { ...trip.stays, [stay.id]: next } };
    }

    case 'unchoose_stay':
      return { ...trip, stays: setStayStatus(trip.stays, cmd.stayIds, 'suggested') };

    case 'dismiss_stay':
      if (cmd.withdraw) return { ...trip, stays: Object.fromEntries(Object.entries(trip.stays).filter(([id]) => !cmd.stayIds.includes(id))) };
      return { ...trip, stays: setStayStatus(trip.stays, cmd.stayIds, 'rejected') };

    case 'restore':
      return {
        ...trip,
        stays: setStayStatus(
          trip.stays,
          Object.values(trip.stays)
            .filter((s) => s.status === 'rejected')
            .map((s) => s.id),
          'suggested',
        ),
        places: setStatus(
          trip.places,
          Object.values(trip.places)
            .filter((p) => p.status === 'rejected')
            .map((p) => p.id),
          'suggested',
        ),
      };

    case 'set_attractions_brief':
      return { ...trip, attractionsBrief: cleanAttractionsBrief(cmd.brief) };

    case 'set_chapters': {
      const next = { ...trip };
      delete next.chapterPlan;
      if (cmd.reset) return next;
      const key = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase().slice(0, 130) : '');
      const plan = { ...(trip.chapterPlan ?? {}) };
      if (cmd.mode === 'always' || cmd.mode === 'never') plan.mode = cmd.mode;
      else if (cmd.mode === 'auto') delete plan.mode;
      if (cmd.starts === null) delete plan.starts;
      else if (Array.isArray(cmd.starts)) plan.starts = [...new Set(cmd.starts.map(key).filter(Boolean))].slice(0, 40);
      if (cmd.names && typeof cmd.names === 'object') {
        const names = { ...(plan.names ?? {}) };
        for (const [k, v] of Object.entries(cmd.names).slice(0, 40)) {
          if (!key(k)) continue;
          if (typeof v === 'string' && v.trim()) names[key(k)] = v.trim().slice(0, 40);
          else delete names[key(k)];
        }
        if (Object.keys(names).length) plan.names = names;
        else delete plan.names;
      }
      if (Object.keys(plan).length) next.chapterPlan = plan;
      return next;
    }

    case 'update_place': {
      const place = trip.places[cmd.placeId];
      if (!place) return trip;
      const p = cmd.patch;
      const next: Place = { ...place };
      if (typeof p.name === 'string' && p.name.trim()) next.name = p.name.trim().slice(0, 120);
      if (p.imageUrl === null || (typeof p.imageUrl === 'string' && PHOTO_URL.test(p.imageUrl))) next.imageUrl = p.imageUrl;
      if (p.durationMinutes === null) next.durationMinutes = null;
      else if (Number.isFinite(p.durationMinutes) && p.durationMinutes! >= 10 && p.durationMinutes! <= 1440) next.durationMinutes = Math.round(p.durationMinutes!);
      if (p.priority === 'must' || p.priority === 'spare') next.priority = p.priority;
      else if (p.priority === 'normal') delete next.priority;
      if (p.evening === true) next.evening = true;
      else if (p.evening === false) delete next.evening;
      if (p.light === 'sunrise' || p.light === 'day' || p.light === 'sunset' || p.light === 'any') next.light = p.light;
      if (p.gapBefore === null || p.gapBefore === 0) delete next.gapBefore;
      else if (Number.isFinite(p.gapBefore) && p.gapBefore! > 0 && p.gapBefore! <= 600) next.gapBefore = Math.round(p.gapBefore!);
      if (p.lightLead === null) delete next.lightLead;
      else if (Number.isFinite(p.lightLead) && p.lightLead! >= 0 && p.lightLead! <= 300) next.lightLead = Math.round(p.lightLead!);
      if (p.entry === null) delete next.entry;
      else if (p.entry && typeof p.entry === 'object') {
        const hour = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
        const entry = { last: hour(p.entry.last), closes: hour(p.entry.closes) };
        const season = p.entry.season === 'winter' || p.entry.season === 'summer' ? p.entry.season : null;
        const source = typeof p.entry.source === 'string' && p.entry.source.trim() ? p.entry.source.trim().slice(0, 300) : null;
        if (entry.last || entry.closes) next.entry = { ...entry, season, source, confirmed: p.entry.confirmed === true };
        else delete next.entry;
      }
      if (p.noPhoto === true) next.noPhoto = true;
      if (next.imageUrl) delete next.noPhoto;
      if (Number.isFinite(p.readers) && p.readers! >= 0) next.readers = Math.round(p.readers!);
      if (typeof p.note === 'string') {
        const line = p.note.trim().slice(0, 300);
        if (line) next.note = line;
        else delete next.note;
      }
      if (p.details && typeof p.details === 'object') {
        const d = p.details;
        const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
        const site = text(d.website, 300);
        next.details = {
          hours: text(d.hours, 240),
          website: site && /^https?:\/\/[^\s"'<>]+$/i.test(site) ? site : null,
          fee: typeof d.fee === 'boolean' ? d.fee : null,
          wheelchair: d.wheelchair === 'yes' || d.wheelchair === 'limited' || d.wheelchair === 'no' ? d.wheelchair : null,
          ...(d.vegan !== undefined && { vegan: d.vegan === 'only' || d.vegan === 'yes' || d.vegan === 'no' ? d.vegan : null }),
          ...(d.checked === true && { checked: true }),
        };
      }
      if (p.eats && typeof p.eats === 'object') {
        const eats = { ...(p.eats.kosher === true && { kosher: true }), ...((p.eats.vegan === 'only' || p.eats.vegan === 'options') && { vegan: p.eats.vegan }) };
        if (Object.keys(eats).length) next.eats = eats;
        else delete next.eats;
      }
      const places = { ...trip.places };
      if (typeof p.anchor === 'boolean') {
        next.anchor = p.anchor;
        // One main thing per day: marking a stop takes the mark off the others of its day.
        const mates = p.anchor ? (trip.days.find((d) => d.stops.includes(place.id))?.stops ?? []) : [];
        for (const id of mates) if (id !== place.id && places[id]?.anchor) places[id] = { ...places[id], anchor: false };
      }
      if (p.backupDay === null) delete next.backupDay;
      else if (typeof p.backupDay === 'number' && trip.days.some((d) => d.number === p.backupDay)) {
        next.backupDay = p.backupDay;
        next.status = 'suggested';
        delete next.priority;
        delete next.anchor;
        return { ...trip, days: withoutStops(trip.days, [place.id]), places: { ...places, [place.id]: next } };
      }
      return { ...trip, places: { ...places, [place.id]: next } };
    }

    case 'set_logistics': {
      const i = cmd.item;
      const title = typeof i.title === 'string' ? i.title.trim().slice(0, 120) : '';
      if (!i.id || !title) return trip;
      const kinds = ['flight', 'transfer', 'car', 'booking', 'contact', 'other'];
      const link = typeof i.link === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(i.link.trim()) ? i.link.trim().slice(0, 500) : null;
      const item = {
        id: i.id,
        kind: (kinds.includes(i.kind) ? i.kind : 'other') as LogisticsKind,
        title,
        detail: typeof i.detail === 'string' ? i.detail.trim().slice(0, 600) : '',
        link,
        day: typeof i.day === 'number' && i.day >= 1 && i.day <= trip.daysCount ? Math.floor(i.day) : null,
      };
      const has = trip.logistics.some((l) => l.id === item.id);
      return { ...trip, logistics: has ? trip.logistics.map((l) => (l.id === item.id ? item : l)) : [...trip.logistics, item].slice(0, 60) };
    }

    case 'remove_logistics':
      return { ...trip, logistics: trip.logistics.filter((l) => l.id !== cmd.id) };

    case 'set_insurance':
      return { ...trip, insurance: cleanInsurance({ ...trip.insurance, ...cmd.patch }) };

    case 'set_budget': {
      const budget = { ...trip.budget };
      if (coin(cmd.currency)) budget.currency = cmd.currency!;
      if (cmd.ceiling === null) {
        budget.ceiling = null;
        delete budget.ceilingCurrency;
      } else {
        const c = sum(cmd.ceiling);
        if (c !== null && c >= 1) {
          budget.ceiling = c;
          budget.ceilingCurrency = coin(cmd.ceilingCurrency) ?? budget.currency;
        }
      }
      // Nothing changed: no new trip, so nothing is added to the history.
      return JSON.stringify(budget) === JSON.stringify(trip.budget) ? trip : { ...trip, budget };
    }

    case 'set_family': {
      const family = cleanFamily(cmd.family);
      return JSON.stringify(family) === JSON.stringify(trip.family ?? null) ? trip : { ...trip, family };
    }

    case 'set_budget_figure': {
      if (!FIGURES.includes(cmd.key)) return trip;
      if (cmd.key === 'lodging' && cmd.slot !== undefined) {
        const key = String(cmd.slot);
        const nightly = { ...(trip.budget.nightly ?? {}) };
        if (cmd.figure === null) {
          if (!nightly[key]) return trip;
          delete nightly[key];
        } else {
          const figure = cleanFigure({ amount: cmd.figure?.amount, currency: cmd.figure?.currency, by: 'user' });
          if (!figure || !Number.isInteger(cmd.slot) || cmd.slot < 1 || cmd.slot > trip.daysCount) return trip;
          nightly[key] = figure;
        }
        const { nightly: _old, ...rest } = trip.budget;
        return { ...trip, budget: { ...rest, ...(Object.keys(nightly).length && { nightly }) } };
      }
      const figures = { ...trip.budget.figures };
      if (cmd.figure === null) {
        if (!figures[cmd.key]) return trip;
        delete figures[cmd.key];
      } else {
        // A figure that cannot be kept (too large, no such coin) changes nothing: what was there stays.
        const figure = cleanFigure({ amount: cmd.figure?.amount, currency: cmd.figure?.currency, by: 'user' });
        if (!figure) return trip;
        figures[cmd.key] = figure;
      }
      return { ...trip, budget: { ...trip.budget, figures } };
    }

    case 'set_place_price': {
      if (!Object.hasOwn(trip.places, cmd.placeId)) return trip;
      const place = trip.places[cmd.placeId];
      const next: Place = { ...place };
      if (cmd.price === null) {
        if (!place.price) return trip;
        delete next.price;
      } else {
        const amount = sum(cmd.price?.amount);
        const currency = coin(cmd.price?.currency);
        if (amount === null || !currency) return trip;
        next.price = { amount, currency, per: cmd.price.per === 'all' ? 'all' : 'person', by: 'user' };
      }
      return { ...trip, places: { ...trip.places, [cmd.placeId]: next } };
    }

    case 'fill_prices': {
      const checked = DATE.test(cmd.checked) ? cmd.checked : undefined;
      // A date of its own for one price; null: no date (a price from memory was checked nowhere).
      const when = (c: unknown) => (c === null ? undefined : typeof c === 'string' && DATE.test(c) ? c : checked);
      const places = { ...trip.places };
      let changed = false;
      for (const p of Array.isArray(cmd.places) ? cmd.places : []) {
        if (!p || typeof p !== 'object' || !Object.hasOwn(places, p.placeId)) continue;
        const place = places[p.placeId];
        const amount = sum(p.amount);
        const currency = coin(p.currency);
        // What the traveller typed is theirs.
        if (amount === null || !currency || place.price?.by === 'user') continue;
        const day = when(p.checked);
        places[p.placeId] = { ...place, price: { amount, currency, per: p.per === 'all' ? 'all' : 'person', by: 'assistant', ...(typeof p.source === 'string' && p.source.trim() && { source: p.source.trim().slice(0, 120) }), ...(day && { checked: day }) } };
        changed = true;
      }
      const figures = { ...trip.budget.figures };
      for (const key of FIGURES) {
        const f = cmd.figures?.[key];
        if (!f || figures[key]?.by === 'user') continue;
        const figure = cleanFigure({ ...f, by: 'assistant', checked: when(f.checked) });
        if (figure) {
          figures[key] = figure;
          changed = true;
        }
      }
      return changed ? { ...trip, places, budget: { ...trip.budget, figures } } : trip;
    }

    case 'set_expense': {
      const expense = cleanExpense(cmd.expense, trip.daysCount);
      if (!expense) return trip;
      const there = trip.budget.expenses.find((e) => e.id === expense.id);
      if (!there && trip.budget.expenses.length >= 500) return trip;
      if (there && JSON.stringify(there) === JSON.stringify(expense)) return trip;
      return { ...trip, budget: { ...trip.budget, expenses: there ? trip.budget.expenses.map((e) => (e.id === expense.id ? expense : e)) : [...trip.budget.expenses, expense] } };
    }

    case 'remove_expense':
      if (!trip.budget.expenses.some((e) => e.id === cmd.id)) return trip;
      return { ...trip, budget: { ...trip.budget, expenses: trip.budget.expenses.filter((e) => e.id !== cmd.id) } };

    case 'set_diary': {
      if (!Number.isInteger(cmd.day) || cmd.day < 1 || cmd.day > trip.daysCount) return trip;
      const diary = { ...trip.diary };
      const text = typeof cmd.text === 'string' ? cmd.text.trim().slice(0, 4000) : '';
      if (text) diary[String(cmd.day)] = text;
      else delete diary[String(cmd.day)];
      return { ...trip, diary };
    }

    case 'set_observance':
      return { ...trip, observance: cleanObservance({ ...trip.observance, ...cmd.patch }) };

    case 'reset':
      return emptyTrip();

    case 'focus_map':
    case 'skeleton_options':
    case 'lodging_form':
    case 'attractions_form':
    case 'quick_replies':
      return trip;
  }
}
