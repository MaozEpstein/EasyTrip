/**
 * Booking confirmations (flights, lodging, cars, trains, tickets, tables) read into plain items.
 * Reading is done by structured data in the message when there is some, and by a language model otherwise.
 * Everything here is pure: the same text and the same trip always give the same answer.
 */

export type BookingKind = 'flight' | 'lodging' | 'car' | 'train' | 'bus' | 'ferry' | 'transfer' | 'activity' | 'restaurant' | 'insurance' | 'other';

export const BOOKING_KINDS: BookingKind[] = ['flight', 'lodging', 'car', 'train', 'bus', 'ferry', 'transfer', 'activity', 'restaurant', 'insurance', 'other'];

export type BookingStatus = 'confirmed' | 'cancelled' | 'changed' | 'unknown';

/** A moment on the clock of the place where it happens. Either part may be missing. */
export interface When {
  /** YYYY-MM-DD */
  date: string | null;
  /** HH:MM, 24 hours */
  time: string | null;
}

export interface BookingFlight {
  airline: string | null;
  /** "LY 381" as written */
  number: string | null;
  fromCode: string | null;
  toCode: string | null;
  fromName: string | null;
  toName: string | null;
  /** 0 = lands the same day, 1 = the next day */
  arrivesDaysLater: 0 | 1 | 2;
}

export interface BookingItem {
  kind: BookingKind;
  status: BookingStatus;
  /** A short name for the list: "טיסה ת״א → וינה", "Hotel Sacher", "השכרת רכב Hertz". */
  title: string;
  start: When;
  end: When;
  /** Where it begins (airport, station, pick-up), and where it ends or takes place (hotel, venue, drop-off). */
  from: string | null;
  to: string | null;
  address: string | null;
  /** Confirmation or booking number, as written. */
  reference: string | null;
  provider: string | null;
  flight: BookingFlight | null;
  travellers: number | null;
  price: { amount: number; currency: string } | null;
  /** Free text worth keeping on the day: room type, seat, meeting point, pick-up desk, cancellation terms. */
  notes: string | null;
  /** Which of the pasted documents it came from (from 0). */
  doc: number;
  /** A lodging found on the map (looked up by the server when it was read). */
  located?: { lat: number; lng: number; streetLevel: boolean; name: string | null; imageUrl: string | null; url: string | null } | null;
}

export interface Extraction {
  items: BookingItem[];
  /** Said to the user, never hidden: what was skipped, what was unclear. */
  warnings: string[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A real calendar date in ISO form, or null. */
export function cleanDate(v: unknown): string | null {
  if (typeof v !== 'string' || !ISO.test(v.trim())) return null;
  const s = v.trim();
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

/** "9:05", "09:05", "9.05", "9:05 PM", "21:05:00": to HH:MM, or null. */
export function cleanTime(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2];
  if (m[3]) {
    const pm = /p/i.test(m[3]);
    if (h < 1 || h > 12) return null;
    h = pm ? (h === 12 ? 12 : h + 12) : h === 12 ? 0 : h;
  }
  const out = `${String(h).padStart(2, '0')}:${min}`;
  return HHMM.test(out) ? out : null;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
};

const CURRENCIES: Record<string, string> = { '€': 'EUR', '$': 'USD', '₪': 'ILS', '£': 'GBP', 'nis': 'ILS', 'ils': 'ILS', 'eur': 'EUR', 'usd': 'USD', 'gbp': 'GBP', 'שח': 'ILS', 'ש״ח': 'ILS', 'ש"ח': 'ILS' };
/** Three letters or a symbol to an upper-case code; unknown stays as the three letters, or null. */
export function cleanCurrency(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const k = v.trim().toLowerCase();
  if (CURRENCIES[k]) return CURRENCIES[k];
  return /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : null;
}

const blankWhen = (): When => ({ date: null, time: null });

/** One raw object (from a model, or from structured data) to a clean item, or null when it is not a booking. */
export function cleanItem(raw: unknown, doc = 0): BookingItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind = BOOKING_KINDS.includes(r.kind as BookingKind) ? (r.kind as BookingKind) : null;
  if (!kind) return null;
  const when = (w: unknown): When => {
    const o = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>;
    return { date: cleanDate(o.date), time: cleanTime(o.time) };
  };
  const status: BookingStatus = ['confirmed', 'cancelled', 'changed'].includes(r.status as string) ? (r.status as BookingStatus) : 'unknown';
  const f = r.flight && typeof r.flight === 'object' ? (r.flight as Record<string, unknown>) : null;
  const code = (v: unknown) => (typeof v === 'string' && /^[A-Za-z]{3}$/.test(v.trim()) ? v.trim().toUpperCase() : null);
  const later = Number(f?.arrivesDaysLater);
  const flight =
    kind === 'flight' && f
      ? {
          airline: text(f.airline, 60),
          number: text(f.number, 12),
          fromCode: code(f.fromCode),
          toCode: code(f.toCode),
          fromName: text(f.fromName, 80),
          toName: text(f.toName, 80),
          arrivesDaysLater: (later === 1 || later === 2 ? later : 0) as 0 | 1 | 2,
        }
      : null;
  const p = r.price && typeof r.price === 'object' ? (r.price as Record<string, unknown>) : null;
  const amount = Number(p?.amount);
  const currency = cleanCurrency(p?.currency);
  const price = p && Number.isFinite(amount) && amount > 0 && amount < 1e7 && currency ? { amount: Math.round(amount * 100) / 100, currency } : null;
  const trav = Number(r.travellers);
  const title = text(r.title, 100);
  if (!title) return null;
  return {
    kind,
    status,
    title,
    start: when(r.start),
    end: when(r.end),
    from: text(r.from, 120),
    to: text(r.to, 160),
    address: text(r.address, 200),
    reference: text(r.reference, 40),
    provider: text(r.provider, 80),
    flight,
    travellers: Number.isInteger(trav) && trav >= 1 && trav <= 99 ? trav : null,
    price,
    notes: text(r.notes, 400),
    doc,
  };
}

/** Every number in a text, read the way 1,234.50 and 1.234,50 and 1 234 are all read. */
export function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of s.matchAll(/\d[\d.,\u00a0 ]*\d|\d/g)) {
    const t = m[0].replace(/[\u00a0 ]/g, '');
    const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
    const tail = last >= 0 ? t.length - last - 1 : 0;
    const n = last >= 0 && tail <= 2 ? Number(t.slice(0, last).replace(/[.,]/g, '') + '.' + t.slice(last + 1)) : Number(t.replace(/[.,]/g, ''));
    if (Number.isFinite(n)) out.push(n);
    // a plain "1.234" can be 1234 or 1.234: both are offered
    if (last >= 0 && tail === 3) out.push(Number(t.replace(/[.,]/g, '')));
  }
  return out;
}

/** The digits of a string with every separator removed: how a time or a number is looked up in a text. */
const squash = (s: string) => s.toLowerCase().replace(/[\s\u200e\u200f\u00a0]+/g, '');

/**
 * Hours, flight numbers and booking numbers are kept only when the document itself carries them:
 * a plausible hour that nobody wrote is worse than none. Returns what was removed, for the warnings.
 */
export function checkAgainstSource(item: BookingItem, source: string): { item: BookingItem; removed: string[] } {
  const removed: string[] = [];
  const flat = squash(source);
  const has = (needle: string) => flat.includes(squash(needle));
  const timeIn = (t: string) => {
    const [h, m] = t.split(':');
    const hh = String(Number(h));
    const twelve = Number(h) % 12 === 0 ? 12 : Number(h) % 12;
    const pats = [`${h}h${m}`, `${hh}h${m}`, `${h}:${m}`, `${hh}:${m}`, `${h}.${m}`, `${hh}.${m}`, `${h}${m}`, `${twelve}:${m}`];
    return pats.some((p) => flat.includes(p)) || new RegExp(`(^|[^0-9])${twelve}:${m}`).test(source);
  };
  const next: BookingItem = { ...item, start: { ...item.start }, end: { ...item.end }, flight: item.flight ? { ...item.flight } : null };
  for (const w of ['start', 'end'] as const) {
    const t = next[w].time;
    if (t && !timeIn(t)) {
      removed.push(`${w === 'start' ? 'שעת התחלה' : 'שעת סיום'} ${t}`);
      next[w].time = null;
    }
  }
  if (next.reference && !has(next.reference)) {
    removed.push(`מספר הזמנה ${next.reference}`);
    next.reference = null;
  }
  if (next.flight?.number) {
    // The airline code may itself hold a digit (W6, U2, 6H): only the number after it has to be in the text.
    const compact = next.flight.number.replace(/[\s-]+/g, '');
    const part = (/^[A-Za-z0-9]{2}\d/.test(compact) ? compact.slice(2) : compact).replace(/\D/g, '');
    if (part && !new RegExp(`(^|[^0-9])0*${Number(part)}([^0-9]|$)`).test(source)) {
      removed.push(`מספר טיסה ${next.flight.number}`);
      next.flight.number = null;
    }
  }
  if (next.price && !numbersIn(source).some((n) => Math.abs(n - next.price!.amount) < 0.011 || Math.round(n) === Math.round(next.price!.amount))) {
    removed.push('מחיר');
    next.price = null;
  }
  return { item: next, removed };
}

/** The key two documents share when they speak of the same booking. */
export function sameBookingKey(i: BookingItem): string {
  const ref = i.reference ? squash(i.reference) : '';
  if (i.kind === 'flight' && i.flight?.number) return `flight|${squash(i.flight.number)}|${i.start.date ?? ''}`;
  if (ref) return `${i.kind}|${ref}|${i.start.date ?? ''}|${squash(i.title).slice(0, 12)}`;
  return `${i.kind}|${squash(i.title)}|${i.start.date ?? ''}|${i.start.time ?? ''}`;
}

/** Same booking pasted twice (the confirmation and its reminder), or changed since: the later document wins, and a change or a cancellation is kept. */
export function dedupe(items: BookingItem[]): { items: BookingItem[]; merged: number } {
  const byKey = new Map<string, BookingItem>();
  let merged = 0;
  for (const it of items) {
    const key = sameBookingKey(it);
    const had = byKey.get(key);
    if (!had) {
      byKey.set(key, it);
      continue;
    }
    merged++;
    // A cancellation is never overwritten by a confirmation that came earlier in the pile; otherwise the later one wins and keeps what the earlier knew.
    const keep = had.status === 'cancelled' && it.status !== 'cancelled' ? had : it;
    const other = keep === it ? had : it;
    byKey.set(key, {
      ...keep,
      reference: keep.reference ?? other.reference,
      provider: keep.provider ?? other.provider,
      address: keep.address ?? other.address,
      price: keep.price ?? other.price,
      notes: keep.notes ?? other.notes,
      travellers: keep.travellers ?? other.travellers,
      start: { date: keep.start.date ?? other.start.date, time: keep.start.time ?? other.start.time },
      end: { date: keep.end.date ?? other.end.date, time: keep.end.time ?? other.end.time },
    });
  }
  return { items: [...byKey.values()], merged };
}

export { blankWhen };
