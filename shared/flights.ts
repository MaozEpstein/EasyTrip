import { airportOfBase } from './airports';
import type { DayBase, FlightLeg, Flights, Trip } from './types';

export const blankLeg = (): FlightLeg => ({ date: null, fromName: '', fromCode: null, toName: '', toCode: null, departTime: null, arriveTime: null, arriveDayOffset: 0, airline: '', number: '', booked: false });
export const blankFlights = (): Flights => ({ out: blankLeg(), back: blankLeg() });

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const code = (v: unknown) => (typeof v === 'string' && /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : null);

/** Whatever came in, as a flight with only valid values. */
export function cleanFlight(f: Partial<FlightLeg>): FlightLeg {
  const day = typeof f.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && !Number.isNaN(Date.parse(f.date)) ? f.date : null;
  const off = f.arriveDayOffset === 1 || f.arriveDayOffset === 2 ? f.arriveDayOffset : 0;
  return {
    date: day,
    fromName: text(f.fromName, 80),
    fromCode: code(f.fromCode),
    toName: text(f.toName, 80),
    toCode: code(f.toCode),
    departTime: typeof f.departTime === 'string' && clock.test(f.departTime) ? f.departTime : null,
    arriveTime: typeof f.arriveTime === 'string' && clock.test(f.arriveTime) ? f.arriveTime : null,
    arriveDayOffset: off,
    airline: text(f.airline, 40),
    number: text(f.number, 12).toUpperCase(),
    booked: f.booked === true,
    ...(f.unverified === true && { unverified: true }),
  };
}

/** Something is known about the flight itself. A date alone is only the date of the trip. */
export const flightKnown = (f: FlightLeg) => Boolean(f.booked || f.number || f.departTime || f.arriveTime);

/** The trip sets out by road: it has a starting point, that point is no airport, and nothing is known about a flight. */
export function byRoad(trip: Trip): boolean {
  const ends = [trip.arrival, trip.departure].filter((b): b is DayBase => Boolean(b));
  const airport = (b: DayBase) => Boolean(airportOfBase(b)) || /תעופה|airport/i.test(`${b.name} ${b.searchArea}`);
  return ends.length > 0 && !ends.some(airport) && !trip.landingTime && !trip.takeoffTime && !flightKnown(trip.flights.out) && !flightKnown(trip.flights.back);
}

export const addDaysISO = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export interface FlightIssue {
  text: string;
  /** Offered fix: change the number of days of the trip. */
  fixDays?: number;
  /** Offered fix: start the trip on the day the flight lands. */
  fixStart?: string;
}

/** What does not fit between the flights and the trip. Remarks only: the traveller decides. */
export function flightIssues(trip: Trip): FlightIssue[] {
  const { out, back } = trip.flights;
  const issues: FlightIssue[] = [];
  if (out.date && out.arriveDayOffset > 0) {
    issues.push({ text: `הטיסה הלוך נוחתת אחרי חצות, כבר ב-${fmt(addDaysISO(out.date, out.arriveDayOffset))}. יום 1 של הטיול הוא יום הנחיתה, ויש צורך בלינה גם בלילה שלפניו אם מגיעים לפנות בוקר.` });
  }
  if (out.date && trip.startDate) {
    const lands = addDaysISO(out.date, out.arriveDayOffset);
    if (lands !== trip.startDate) issues.push({ text: `הטיסה הלוך נוחתת ב-${fmt(lands)}, אבל הטיול מתחיל ב-${fmt(trip.startDate)}.`, fixStart: lands });
  }
  if (back.date && trip.startDate && trip.daysCount > 0) {
    const last = addDaysISO(trip.startDate, trip.daysCount - 1);
    if (back.date !== last) {
      const days = Math.round((Date.parse(back.date) - Date.parse(trip.startDate)) / 86400_000) + 1;
      issues.push({
        text: days >= 1 ? `הטיסה חזרה ב-${fmt(back.date)}, אבל לפי הטיול היום האחרון הוא ${fmt(last)} (${trip.daysCount} ימים). לפי הטיסה זה ${days} ימים.` : `הטיסה חזרה ב-${fmt(back.date)} היא לפני תחילת הטיול.`,
        ...(days >= 1 && days <= 30 && { fixDays: days }),
      });
    }
  }
  return issues;
}

export const fmt = (iso: string) => iso.split('-').reverse().slice(0, 2).join('.');


export interface FlightSite {
  id: string;
  label: string;
  url: string;
  /** Filled with the route and dates (true) or only the site's front page (false). */
  filled: boolean;
}

/** Search pages that take the route and the dates in the address. No account, no tracking code, no referrer. */
export function flightSites(trip: Trip): FlightSite[] {
  const { out, back } = trip.flights;
  const from = out.fromCode ?? back.toCode;
  const to = out.toCode ?? back.fromCode;
  const date = out.date;
  const ret = back.date;
  const adults = Math.max(1, trip.travelers.adults);
  const kids = trip.travelers.children;
  const sites: FlightSite[] = [];
  if (from && to && date) {
    const yymmdd = (d: string) => d.replace(/-/g, '').slice(2);
    const q = `Flights from ${from} to ${to} on ${date}${ret ? ` through ${ret}` : ''}`;
    const pax = `${adults}adults${kids ? `/${Array(kids).fill('children').join('-')}` : ''}`;
    sites.push({ id: 'google', label: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`, filled: true });
    sites.push({ id: 'skyscanner', label: 'Skyscanner', url: `https://www.skyscanner.net/transport/flights/${from.toLowerCase()}/${to.toLowerCase()}/${yymmdd(date)}/${ret ? `${yymmdd(ret)}/` : ''}?adultsv2=${adults}${kids ? `&childrenv2=${Array(kids).fill('8').join('|')}` : ''}`, filled: true });
    sites.push({ id: 'kayak', label: 'Kayak', url: `https://www.kayak.com/flights/${from}-${to}/${date}${ret ? `/${ret}` : ''}/${pax}`, filled: true });
    sites.push({ id: 'momondo', label: 'momondo', url: `https://www.momondo.com/flight-search/${from}-${to}/${date}${ret ? `/${ret}` : ''}/${pax}`, filled: true });
  } else {
    const q = `Flights${trip.origin ? ` from ${trip.origin}` : ''} to ${trip.destination ?? ''}${date ? ` on ${date}` : ''}`.trim();
    sites.push({ id: 'google', label: 'Google Flights', url: trip.destination ? `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}` : 'https://www.google.com/travel/flights', filled: false });
    sites.push({ id: 'skyscanner', label: 'Skyscanner', url: 'https://www.skyscanner.net/flights', filled: false });
    sites.push({ id: 'kayak', label: 'Kayak', url: 'https://www.kayak.com/flights', filled: false });
    sites.push({ id: 'momondo', label: 'momondo', url: 'https://www.momondo.com/flights', filled: false });
  }
  return sites;
}

/** More places to look for a fare, as front pages: they take no route in the address, or not reliably. */
export const MORE_FINDERS: { label: string; url: string; note: string }[] = [
  { label: 'Kiwi.com', url: 'https://www.kiwi.com', note: 'כולל חיבורים בין חברות שונות' },
  { label: 'Booking.com טיסות', url: 'https://www.booking.com/flights', note: 'טיסה ולינה באותו אתר' },
  { label: 'Expedia', url: 'https://www.expedia.com/Flights', note: 'השוואה בינלאומית רחבה' },
  { label: 'Trip.com', url: 'https://www.trip.com/flights', note: 'מחירים טובים לפעמים ליעדים רחוקים' },
  { label: 'eDreams', url: 'https://www.edreams.com', note: 'סוכנות אונליין אירופית' },
  { label: 'Gotogate', url: 'https://www.gotogate.com', note: 'סוכנות אונליין, כולל מחירי לואו־קוסט' },
  { label: 'איסתא', url: 'https://www.issta.co.il', note: 'סוכנות ישראלית, בעברית ובשקלים' },
];

/** For "I do not know where to fly yet": a map or a list of the cheapest places from home. */
export const EXPLORE_SITES: { label: string; url: string; note: string }[] = [
  { label: 'Google Flights Explore', url: 'https://www.google.com/travel/explore', note: 'מפה עם המחירים לכל יעד, לפי חודש' },
  { label: 'Kayak Explore', url: 'https://www.kayak.com/explore', note: 'יעדים לפי תקציב וסוג טיול' },
];

/** Airlines' own sites: their front pages. */
export const AIRLINE_SITES: { label: string; url: string }[] = [
  { label: 'אל על', url: 'https://www.elal.com' },
  { label: 'ישראייר', url: 'https://www.israir.co.il' },
  { label: 'ארקיע', url: 'https://www.arkia.co.il' },
  { label: 'Wizz Air', url: 'https://wizzair.com' },
  { label: 'Ryanair', url: 'https://www.ryanair.com' },
  { label: 'easyJet', url: 'https://www.easyjet.com' },
];

/** More airlines, for the window of flight links. */
export const MORE_AIRLINES: { label: string; url: string }[] = [
  { label: 'Aegean', url: 'https://www.aegeanair.com' },
  { label: 'Turkish Airlines', url: 'https://www.turkishairlines.com' },
  { label: 'Lufthansa', url: 'https://www.lufthansa.com' },
  { label: 'Austrian', url: 'https://www.austrian.com' },
  { label: 'LOT', url: 'https://www.lot.com' },
];

