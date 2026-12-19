import { addDaysISO } from './flights';
import type { Trip } from './types';

/** What the fare has to include: the weight limit decides which fares are even comparable. */
export type Baggage = 'any' | 'backpack' | 'small' | 'large';
export const BAGGAGE: { id: Baggage; label: string; hint: string }[] = [
  { id: 'any', label: 'לא משנה לי', hint: 'המחיר הנמוך ביותר, בלי קשר לתיק' },
  { id: 'backpack', label: 'תיק גב', hint: 'תיק קטן מתחת למושב בלבד, בלי מזוודה' },
  { id: 'small', label: 'מזוודה קטנה', hint: 'מזוודת עלייה למטוס (כ-8–10 ק״ג)' },
  { id: 'large', label: 'מזוודה גדולה', hint: 'מזוודה לבטן המטוס (כ-20–23 ק״ג)' },
];
export const BAGGAGE_ENGLISH: Record<Baggage, string> = {
  any: 'no baggage requirement: show the cheapest fares whatever they include',
  backpack: 'a small under-seat backpack only (no cabin trolley, no checked bag)',
  small: 'one cabin trolley bag (about 8-10 kg), no checked bag',
  large: 'one checked bag of about 20-23 kg',
};

export interface FareSettings {
  baggage: Baggage;
  directOnly: boolean;
  /** Days earlier or later than the chosen dates that are worth a look. */
  flexDays: number;
  /** Instead of fixed dates: any departure inside a window, for a trip of a range of lengths. */
  useRange: boolean;
  rangeFrom: string | null;
  rangeTo: string | null;
  /** Days from departure to return. */
  minDays: number;
  maxDays: number;
}
export const DEFAULT_FARE_SETTINGS: FareSettings = { baggage: 'backpack', directOnly: true, flexDays: 1, useRange: false, rangeFrom: null, rangeTo: null, minDays: 5, maxDays: 7 };
export const MAX_RANGE_ROWS = 24;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** How many date pairs a window and a range of lengths make, before the cap. */
export function rangePairs(s: FareSettings): number {
  if (!s.rangeFrom || !s.rangeTo || s.rangeTo < s.rangeFrom) return 0;
  let n = 0;
  const span = dayDiff(s.rangeFrom, s.rangeTo);
  for (let len = s.minDays; len <= Math.max(s.minDays, s.maxDays); len++) n += Math.max(0, span - len + 1);
  return n;
}

export interface FareRoute {
  /** An airport code when one is known, otherwise the name as typed. */
  from: string;
  to: string;
  /** Null while no date is set: the search then looks for the cheap times itself. */
  out: string | null;
  back: string | null;
  adults: number;
  children: number;
}

/** The route, dates and travellers the flight stage already holds; null while something is missing. */
export function fareRoute(trip: Trip): FareRoute | null {
  const { out, back } = trip.flights;
  const from = out.fromCode ?? back.toCode ?? (trip.origin || out.fromName) ?? '';
  const to = out.toCode ?? back.fromCode ?? (trip.destination || out.toName) ?? '';
  if (!from || !to) return null;
  return { from, to, out: out.date, back: back.date, adults: Math.max(1, trip.travelers.adults), children: trip.travelers.children };
}

export interface FareLink {
  id: string;
  label: string;
  url: string;
}
export interface FareRow {
  out: string;
  back: string | null;
  shift: number;
  links: FareLink[];
}

/** Search pages for each date pair around the chosen dates. Direct-only is asked for in each address; the page shows whether it took. */
export const isCode = (v: string) => /^[A-Z]{3}$/.test(v);

export function fareRows(r: FareRoute, s: FareSettings): FareRow[] {
  const rows: FareRow[] = [];
  const dated = r.out !== null && isCode(r.from) && isCode(r.to);
  if (!dated && !(s.useRange && s.rangeFrom && s.rangeTo && isCode(r.from) && isCode(r.to))) {
    // No date (or no airport codes yet): one search per site, opened as far as it can be filled in.
    const q = `${s.directOnly ? 'Nonstop flights' : 'Flights'} from ${r.from} to ${r.to}${r.out ? ` on ${r.out}${r.back ? ` returning ${r.back}` : ''}` : ''}`;
    return [
      {
        out: r.out ?? '',
        back: r.back,
        shift: 0,
        links: [
          { id: 'google', label: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}` },
          { id: 'skyscanner', label: 'Skyscanner', url: 'https://www.skyscanner.net/flights' },
          { id: 'kayak', label: 'Kayak', url: 'https://www.kayak.com/flights' },
          { id: 'momondo', label: 'momondo', url: 'https://www.momondo.com/flights' },
        ],
      },
    ];
  }
  if (r.out === null && !(s.useRange && s.rangeFrom && s.rangeTo)) return rows;
  const base = r.out ?? s.rangeFrom!;
  const pairs: { out: string; back: string | null; shift: number }[] = [];
  if (s.useRange && s.rangeFrom && s.rangeTo) {
    // Every departure in the window, for every length: the return must also fall inside the window.
    for (let out = s.rangeFrom; out <= s.rangeTo && pairs.length < MAX_RANGE_ROWS; out = addDaysISO(out, 1)) {
      for (let len = s.minDays; len <= Math.max(s.minDays, s.maxDays); len++) {
        const back = addDaysISO(out, len);
        if (back <= s.rangeTo && pairs.length < MAX_RANGE_ROWS) pairs.push({ out, back, shift: len });
      }
    }
  } else {
    for (let shift = -s.flexDays; shift <= s.flexDays; shift++) pairs.push({ out: addDaysISO(base, shift), back: r.back ? addDaysISO(r.back, shift) : null, shift });
  }
  const yymmdd = (d: string) => d.replace(/-/g, '').slice(2);
  const pax = `${r.adults}adults${r.children ? `/${Array(r.children).fill('children').join('-')}` : ''}`;
  for (const { out, back, shift } of pairs) {
    const q = `${s.directOnly ? 'Nonstop flights' : 'Flights'} from ${r.from} to ${r.to} on ${out}${back ? ` returning ${back}` : ''} for ${r.adults} adults${r.children ? ` and ${r.children} children` : ''}`;
    const kayakStops = s.directOnly ? '?fs=stops=0' : '';
    rows.push({
      out,
      back,
      shift,
      links: [
        { id: 'google', label: 'Google Flights', url: `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}` },
        {
          id: 'skyscanner',
          label: 'Skyscanner',
          url: `https://www.skyscanner.net/transport/flights/${r.from.toLowerCase()}/${r.to.toLowerCase()}/${yymmdd(out)}/${back ? `${yymmdd(back)}/` : ''}?adultsv2=${r.adults}${r.children ? `&childrenv2=${Array(r.children).fill('8').join('|')}` : ''}${s.directOnly ? '&preferdirects=true' : ''}`,
        },
        { id: 'kayak', label: 'Kayak', url: `https://www.kayak.com/flights/${r.from}-${r.to}/${out}${back ? `/${back}` : ''}/${pax}${kayakStops}` },
        { id: 'momondo', label: 'momondo', url: `https://www.momondo.com/flight-search/${r.from}-${r.to}/${out}${back ? `/${back}` : ''}/${pax}${kayakStops}` },
      ],
    });
  }
  return rows;
}

/** One indication of a fare, as a web search found it. Never a quote. */
export interface FareHint {
  airline: string;
  dates: string;
  price: string;
  /** True when the page shows a "from" price or a typical range rather than a fare for these dates. */
  estimate: boolean;
  source: string;
  url: string | null;
}
export interface FareScoutResult {
  hints: FareHint[];
  summary: string;
}
