import { airportByCode, airportLabel, findAirports } from './airports';
import type { BookingItem } from './bookings';
import { dayDate } from './shabbat';
import type { Command, CostKind, Currency, DayBase, LogisticsKind, Stay, Trip } from './types';

/**
 * From the bookings that were read to the changes they would make on the trip, as a list the traveller goes over.
 * Nothing is applied here. Every proposal carries its own commands, so applying is just running the ticked ones.
 */

export interface Proposal {
  id: string;
  item: BookingItem;
  /** Where it will go, in words: "טיסת הלוך", "לינה בלילות 2–4", "הזמנות ופרטים, יום 3". */
  where: string;
  target: 'flight_out' | 'flight_back' | 'stay' | 'logistics' | 'remove' | 'dates';
  commands: Command[];
  /** An optional extra command set (the price as a paid expense), applied when the traveller asks for prices. */
  expense: Command[];
  warnings: string[];
  /** Ticked when the list opens. */
  on: boolean;
  /** Already in the trip: applying only refreshes it. */
  known: boolean;
}

const CURRENCIES: Currency[] = ['EUR', 'USD', 'ILS', 'GBP'];
const isCurrency = (c: string): c is Currency => (CURRENCIES as string[]).includes(c);

const dayNo = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

/** A short stable id from what identifies the booking, so reading the same confirmation again refreshes it. */
export function bookingId(i: BookingItem): string {
  const base = `${i.kind}|${(i.flight?.number ?? i.reference ?? i.title).toLowerCase().replace(/\s+/g, '')}|${i.start.date ?? ''}`;
  let h = 2166136261;
  for (let k = 0; k < base.length; k++) h = Math.imul(h ^ base.charCodeAt(k), 16777619);
  return `bk_${(h >>> 0).toString(36)}`;
}

const dm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : null);
const span = (i: BookingItem) => {
  const a = [dm(i.start.date), i.start.time].filter(Boolean).join(' ');
  const b = [dm(i.end.date), i.end.time].filter(Boolean).join(' ');
  return a && b ? `${a} → ${b}` : a || b || '';
};

/** The note kept with a booking in "הזמנות ופרטים": times, route, number, seller, remarks. */
export function detailOf(i: BookingItem): string {
  return [
    span(i),
    i.from && i.to ? `${i.from} → ${i.to}` : i.to ?? i.from,
    i.address && i.address !== i.to ? i.address : null,
    i.reference ? `מספר הזמנה: ${i.reference}` : null,
    i.provider,
    i.travellers ? `${i.travellers} ${i.travellers === 1 ? 'נוסע' : 'נוסעים'}` : null,
    i.status === 'cancelled' ? 'ההזמנה בוטלה' : i.status === 'changed' ? 'עודכנה (הפרטים האחרונים)' : null,
    i.notes,
  ]
    .filter(Boolean)
    .join('\n');
}

const LOGISTICS_KIND: Record<BookingItem['kind'], LogisticsKind> = { flight: 'flight', lodging: 'booking', car: 'car', train: 'transfer', bus: 'transfer', ferry: 'transfer', transfer: 'transfer', activity: 'booking', restaurant: 'booking', insurance: 'booking', other: 'booking' };
const COST_KIND: Partial<Record<BookingItem['kind'], CostKind>> = { flight: 'flights', lodging: 'lodging', car: 'around', train: 'around', bus: 'around', ferry: 'around', transfer: 'around', activity: 'sights', restaurant: 'food', insurance: 'other', other: 'other' };

const dayOf = (trip: Trip, date: string | null): number | null => {
  if (!date || !trip.startDate) return null;
  const n = dayNo(date, trip.startDate) + 1;
  return n >= 1 && n <= trip.daysCount ? n : null;
};

/** Flight segments that belong to one journey (the airport where one lands is the airport where the next leaves, within a day). */
function journeys(flights: BookingItem[]): BookingItem[][] {
  const sorted = [...flights].sort((a, b) => `${a.start.date}${a.start.time ?? ''}`.localeCompare(`${b.start.date}${b.start.time ?? ''}`));
  const out: BookingItem[][] = [];
  for (const f of sorted) {
    const last = out[out.length - 1]?.at(-1);
    const joins =
      last &&
      last.flight?.toCode &&
      last.flight.toCode === f.flight?.fromCode &&
      last.end.date &&
      f.start.date &&
      dayNo(f.start.date, last.end.date) <= 1 &&
      dayNo(f.start.date, last.end.date) >= 0;
    if (joins) out[out.length - 1].push(f);
    else out.push([f]);
  }
  return out;
}

export function planImport(trip: Trip, items: BookingItem[]): Proposal[] {
  const proposals: Proposal[] = [];
  const add = (p: Omit<Proposal, 'id'>) => proposals.push({ ...p, id: `p${proposals.length}` });
  const live = items.filter((i) => i.status !== 'cancelled');

  // ---- flights: first journey out, last journey back, the rest are arrangements ----
  const trips = journeys(live.filter((i) => i.kind === 'flight' && i.start.date));
  const first = trips[0];
  const lastJ = trips[trips.length - 1];
  const S = trip.startDate;
  const E = S ? dayDate(trip, trip.daysCount) : null;
  const near = (d: string | null, ref: string | null) => Boolean(d && ref && Math.abs(dayNo(d, ref)) <= 1);
  const asOut = (j: BookingItem[]) => (S ? near(j[0].start.date, S) || j[0].start.date! < S : j === first && (trips.length > 1 || !trip.flights.out.date));
  const asBack = (j: BookingItem[]) => (E ? near(j.at(-1)!.end.date ?? j[0].start.date, E) || j[0].start.date! > E : j === lastJ && trips.length > 1);
  for (const j of trips) {
    const head = j[0];
    const tail = j.at(-1)!;
    const leg: 'out' | 'back' | null = asOut(j) && !(j === lastJ && trips.length > 1 && asBack(j) && !asOut(j)) ? 'out' : asBack(j) ? 'back' : null;
    const numbers = j.map((f) => f.flight?.number).filter(Boolean).join(' + ');
    const warnings: string[] = [];
    if (j.length > 1) warnings.push(`${j.length} קטעי טיסה עם חיבור: נשמרו כנסיעה אחת מ-${head.flight?.fromCode ?? head.from} אל ${tail.flight?.toCode ?? tail.to}.`);
    if (!head.start.time) warnings.push('אין שעת המראה בהזמנה.');
    if (!leg) {
      for (const f of j)
        add({
          item: f,
          where: 'הזמנות ופרטים (טיסה בתוך הטיול)',
          target: 'logistics',
          commands: [{ type: 'set_logistics', item: { id: bookingId(f), kind: 'flight', title: f.title, detail: detailOf(f), day: dayOf(trip, f.start.date) } }],
          expense: expenseOf(trip, f),
          warnings: [],
          on: true,
          known: trip.logistics.some((l) => l.id === bookingId(f)),
        });
      continue;
    }
    const was = trip.flights[leg];
    const guess = (code: string | null | undefined, name: string | null | undefined) => airportByCode(code ?? null) ?? (name ? findAirports(name, 1)[0] ?? null : null);
    const from = guess(head.flight?.fromCode, head.flight?.fromName ?? head.from);
    const to = guess(tail.flight?.toCode, tail.flight?.toName ?? tail.to);
    const days = tail.end.date && head.start.date ? Math.min(2, Math.max(0, dayNo(tail.end.date, head.start.date))) : 0;
    const cmds: Command[] = [
      {
        type: 'set_flight',
        leg,
        patch: {
          ...(head.flight?.fromName || from ? { fromName: from ? airportLabel(from) : head.flight!.fromName!, fromCode: from?.code ?? head.flight?.fromCode ?? null } : {}),
          ...(tail.flight?.toName || to ? { toName: to ? airportLabel(to) : tail.flight!.toName!, toCode: to?.code ?? tail.flight?.toCode ?? null } : {}),
          date: head.start.date,
          ...(head.start.time && { departTime: head.start.time }),
          ...(tail.end.time && { arriveTime: tail.end.time, arriveDayOffset: days as 0 | 1 | 2 }),
          ...(head.flight?.airline && { airline: head.flight.airline }),
          ...(numbers && { number: numbers }),
          booked: true,
          unverified: true,
        },
      },
    ];
    const here = leg === 'out' ? to : from;
    if (here) {
      const base: DayBase = { name: airportLabel(here), searchArea: `${here.name} Airport`, lat: here.lat, lng: here.lng };
      cmds.push({ type: 'set_endpoints', ...(leg === 'out' ? { arrival: base } : { departure: base }) });
    }
    const differs = was.number && numbers && was.number.replace(/\s/g, '') !== numbers.replace(/\s/g, '');
    if (differs) warnings.push(`כבר רשומה כאן טיסה אחרת (${was.number}): היא תוחלף.`);
    add({
      item: head,
      where: leg === 'out' ? 'טיסת הלוך' : 'טיסת חזור',
      target: leg === 'out' ? 'flight_out' : 'flight_back',
      commands: cmds,
      expense: j.flatMap((f) => expenseOf(trip, f)),
      warnings,
      on: true,
      known: Boolean(was.number && numbers && was.number.replace(/\s/g, '') === numbers.replace(/\s/g, '')),
    });
  }

  // ---- the trip's dates, when it has none ----
  const out = proposals.find((p) => p.target === 'flight_out');
  const back = proposals.find((p) => p.target === 'flight_back');
  if (!trip.startDate && !trip.startMonth && out) {
    const arrive = out.item.end.date ?? out.item.start.date!;
    const leave = back?.item.start.date ?? null;
    const days = leave ? dayNo(leave, arrive) + 1 : null;
    add({
      item: out.item,
      where: 'תאריכי הטיול',
      target: 'dates',
      commands: [{ type: 'set_trip', startDate: arrive, ...(days && days >= 1 && days <= 60 ? { daysCount: days } : {}) }],
      expense: [],
      warnings: days ? [] : ['אין טיסת חזור, ולכן מספר הימים לא ישתנה.'],
      on: true,
      known: false,
    });
  }

  // ---- everything else ----
  const dated = (d: string | null) => d ?? null;
  for (const i of live.filter((x) => x.kind !== 'flight')) {
    const id = bookingId(i);
    const warnings: string[] = [];
    if (!i.start.date) warnings.push('אין תאריך בהזמנה: היא תישמר ברשימה הכללית ולא ביום מסוים.');
    if (i.kind === 'lodging' && i.start.date && i.end.date && trip.startDate) {
      const n1 = dayNo(i.start.date, trip.startDate) + 1;
      const n2 = dayNo(i.end.date, trip.startDate) + 1;
      const nights = Array.from({ length: Math.max(0, n2 - n1) }, (_, k) => n1 + k).filter((n) => n >= 1 && n < Math.max(2, trip.daysCount));
      const base = trip.days.find((d) => d.number === nights[0])?.base ?? null;
      const at = i.located ? { lat: i.located.lat, lng: i.located.lng } : base?.lat != null && base.lng != null ? { lat: base.lat, lng: base.lng } : null;
      if (nights.length && at) {
        const existing = Object.values(trip.stays).find((s) => s.booked && s.status === 'in_trip' && s.name.toLowerCase() === (i.to ?? i.title).toLowerCase());
        const stayId = existing?.id ?? `s_${id.slice(3)}`;
        const price = i.price && isCurrency(i.price.currency) ? { amount: Math.round(i.price.amount), currency: i.price.currency } : null;
        const stay: Stay = {
          id: stayId,
          name: i.located?.name ?? i.to ?? i.title,
          searchArea: base?.searchArea ?? i.to ?? i.title,
          style: 'hotel',
          budget: null,
          description: 'מקום שסגרתם בעצמכם.',
          nights,
          ...at,
          imageUrl: i.located?.imageUrl ?? null,
          status: 'suggested',
          booked: true,
          url: i.located?.url ?? null,
          approximate: !i.located,
          streetLevel: Boolean(i.located?.streetLevel),
          address: i.address,
          price: price ?? existing?.price ?? null,
        };
        if (!i.located) warnings.push('המקום לא נמצא במפה: הוא יסומן באזור הבסיס. אפשר לתקן כתובת בכרטיס הלינה.');
        if (nights.length < n2 - n1) warnings.push('חלק מהלילות מחוץ לטיול ולא נכללו.');
        add({
          item: i,
          where: `לינה, ${nights.length === 1 ? `לילה ${nights[0]}` : `לילות ${nights[0]}–${nights.at(-1)}`}`,
          target: 'stay',
          commands: [
            { type: 'show_stays', stays: [stay], replace: false },
            { type: 'choose_stay', stayId, nights },
          ],
          expense: [],
          warnings,
          on: true,
          known: Boolean(existing && existing.nights.join() === nights.join()),
        });
        continue;
      }
      warnings.push(nights.length ? 'המקום לא נמצא במפה ואין בסיס לאותם לילות: נשמר ברשימת ההזמנות.' : 'התאריכים מחוץ לימי הטיול: נשמר ברשימת ההזמנות.');
    }
    if (i.kind === 'lodging' && !trip.startDate) warnings.push('לטיול אין תאריך התחלה, ולכן אי אפשר לשבץ את הלילות. נשמר ברשימת ההזמנות.');
    const day = dayOf(trip, dated(i.start.date));
    if (i.start.date && trip.startDate && day === null) warnings.push('התאריך מחוץ לימי הטיול: נשמר ברשימה הכללית.');
    add({
      item: i,
      where: day ? `הזמנות ופרטים, יום ${day}` : 'הזמנות ופרטים (כללי)',
      target: 'logistics',
      commands: [{ type: 'set_logistics', item: { id, kind: LOGISTICS_KIND[i.kind], title: i.title, detail: detailOf(i), day } }],
      expense: expenseOf(trip, i),
      warnings,
      on: true,
      known: trip.logistics.some((l) => l.id === id),
    });
  }

  // ---- cancellations: they take a booking out only when it is in the trip ----
  for (const i of items.filter((x) => x.status === 'cancelled')) {
    const id = bookingId(i);
    const inTrip = trip.logistics.some((l) => l.id === id);
    add({
      item: i,
      where: inTrip ? 'יוסר מההזמנות והפרטים' : 'בוטלה: אין מה לשמור',
      target: 'remove',
      commands: inTrip ? [{ type: 'remove_logistics', id }] : [],
      expense: [],
      warnings: i.kind === 'flight' || i.kind === 'lodging' ? ['הטיסה או הלינה שכבר נכנסו לתכנון לא מוסרים אוטומטית: כדאי לבדוק ידנית.'] : [],
      on: inTrip,
      known: false,
    });
  }
  return proposals;
}

/** The price as a paid expense; only in the four currencies the trip's budget understands. */
function expenseOf(trip: Trip, i: BookingItem): Command[] {
  if (!i.price || !isCurrency(i.price.currency) || !COST_KIND[i.kind]) return [];
  return [{ type: 'set_expense', expense: { id: `${bookingId(i)}_x`, title: i.title.slice(0, 80), amount: i.price.amount, currency: i.price.currency, kind: COST_KIND[i.kind]!, day: dayOf(trip, i.start.date), paid: true } }];
}
