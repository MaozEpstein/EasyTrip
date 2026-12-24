import { cleanDate, cleanItem, cleanTime, type BookingItem, type BookingKind } from './bookings';

/**
 * Turns what was pasted or dropped (a whole e-mail file, an HTML page, a calendar file, plain text) into readable text,
 * and pulls out the structured data that many confirmations carry (schema.org JSON-LD, iCalendar events).
 * Pure and deterministic: no network, no model.
 */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', zwnj: '', zwj: '', lrm: '', rlm: '', ndash: '–', mdash: '—', euro: '€', pound: '£', shekel: '₪' };
const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const safeChar = (n: number) => {
  try {
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  } catch {
    return '';
  }
};

/** Quoted-printable to text (UTF-8 by default). */
export function decodeQuotedPrintable(s: string, charset = 'utf-8'): string {
  const joined = s.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    const c = joined[i];
    if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...Buffer.from(c, 'utf8'));
  }
  return decodeBytes(Buffer.from(bytes), charset);
}

const decodeBytes = (b: Buffer, charset: string) => {
  try {
    return new TextDecoder(charset.replace(/^"|"$/g, '') || 'utf-8', { fatal: false }).decode(b);
  } catch {
    return b.toString('utf8');
  }
};

/** =?UTF-8?B?...?= and =?UTF-8?Q?...?= in a header. */
export function decodeHeader(v: string): string {
  return v.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, cs: string, enc: string, body: string) => {
    if (/^b$/i.test(enc)) return decodeBytes(Buffer.from(body, 'base64'), cs);
    return decodeQuotedPrintable(body.replace(/_/g, ' '), cs);
  }).replace(/\?=\s+=\?/g, '');
}

interface Part {
  headers: Record<string, string>;
  body: string;
}

const splitHeaders = (raw: string): Part => {
  const m = raw.match(/\r?\n\r?\n/);
  const head = m ? raw.slice(0, m.index) : raw;
  const body = m ? raw.slice(m.index! + m[0].length) : '';
  const headers: Record<string, string> = {};
  let last = '';
  for (const line of head.split(/\r?\n/)) {
    if (/^\s/.test(line) && last) headers[last] += ` ${line.trim()}`;
    else {
      const i = line.indexOf(':');
      if (i > 0) {
        last = line.slice(0, i).trim().toLowerCase();
        headers[last] = line.slice(i + 1).trim();
      }
    }
  }
  return { headers, body };
};

const param = (h: string | undefined, name: string) => h?.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, 'i'))?.slice(2, 4).find(Boolean) ?? null;

/** The readable body of a MIME part: decoded by its transfer encoding, and its nested parts. */
function walk(raw: string, out: { text: string[]; html: string[]; ics: string[] }, depth = 0) {
  if (depth > 6) return;
  const { headers, body } = splitHeaders(raw);
  const type = (headers['content-type'] ?? 'text/plain').toLowerCase();
  const enc = (headers['content-transfer-encoding'] ?? '7bit').toLowerCase().trim();
  const charset = param(headers['content-type'], 'charset') ?? 'utf-8';
  if (type.startsWith('multipart/')) {
    const boundary = param(headers['content-type'], 'boundary');
    if (!boundary) return;
    const parts = body.split(new RegExp(`--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?\\s*\\r?\\n?`));
    for (const p of parts.slice(1)) if (p.trim()) walk(p.replace(/^\r?\n/, ''), out, depth + 1);
    return;
  }
  if (/attachment/i.test(headers['content-disposition'] ?? '') && !/calendar|text\//i.test(type)) return;
  let text = body;
  if (enc === 'base64') text = decodeBytes(Buffer.from(body.replace(/\s+/g, ''), 'base64'), charset);
  else if (enc === 'quoted-printable') text = decodeQuotedPrintable(body, charset);
  if (type.startsWith('text/html')) out.html.push(text);
  else if (type.startsWith('text/calendar')) out.ics.push(text);
  else if (type.startsWith('text/plain')) out.text.push(text);
}

/** Visible text of HTML: scripts, styles and hidden blocks dropped, tables and breaks kept as lines. */
export function htmlToText(html: string): string {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|head|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px)?\s*[;"']|mso-hide\s*:\s*all|hidden(?:\s|>|=))[^>]*>[\s\S]*?<\/(?:div|span|p|td|table|tr)>/gi, ' ');
  s = s
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|tr|table|h[1-6]|li|ul|ol|section|article|blockquote)\s*>/gi, '\n')
    .replace(/<\/\s*t[dh]\s*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  return s
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\| ?(?=\n|$)/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l, i, a) => l || (a[i - 1] ?? '') !== '')
    .join('\n')
    .trim();
}

/** Full-width and Arabic-Indic digits to ASCII; direction marks and odd spaces out. */
export function normalizeText(s: string): string {
  return s
    .replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/：/g, ':')
    .replace(/．/g, '.')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[\u00a0\u2007\u202f\u2009\u2002\u2003]/g, ' ')
    .replace(/\r\n?/g, '\n');
}

export interface Prepared {
  /** What the reader (or a person) should see. */
  text: string;
  /** Raw JSON-LD blocks, calendar texts. */
  jsonld: unknown[];
  ics: string[];
  /** The subject and date of a mail, when it was one. */
  subject: string | null;
  sentOn: string | null;
}

const HEADER = /^(?:from|to|cc|subject|date|mime-version|received|return-path|message-id|content-type|delivered-to|reply-to|x-[\w-]+)\s*:/i;
/** A mail file starts with its header block: at least two header lines in a row, the first line among them. */
const looksLikeMail = (s: string) => {
  const lines = s.replace(/^\s+/, '').split(/\r?\n/);
  if (!HEADER.test(lines[0] ?? '')) return false;
  let n = 0;
  for (const l of lines) {
    if (HEADER.test(l)) n++;
    else if (/^\s/.test(l) && n) continue;
    else break;
  }
  return n >= 2 && /(?:^|\n)(?:from|subject|mime-version|message-id|received|return-path|content-type)\s*:/i.test(lines.slice(0, 40).join('\n'));
};

/** One pasted or dropped document: a mail file, an HTML page, a calendar file, JSON, or plain text. */
export function prepareDocument(raw: string): Prepared {
  const input = raw.replace(/^\ufeff/, '');
  let subject: string | null = null;
  let sentOn: string | null = null;
  const out = { text: [] as string[], html: [] as string[], ics: [] as string[] };
  if (looksLikeMail(input)) {
    const { headers } = splitHeaders(input);
    subject = headers.subject ? decodeHeader(headers.subject) : null;
    sentOn = headers.date ? (new Date(headers.date).toString() === 'Invalid Date' ? null : new Date(headers.date).toISOString().slice(0, 10)) : null;
    walk(input, out);
    // A mail whose only body came out empty: keep the raw text so nothing is lost.
    if (![...out.text, ...out.html, ...out.ics].some((x) => x.trim())) out.text.push(input);
  } else if (/^\s*BEGIN:VCALENDAR/i.test(input)) out.ics.push(input);
  else if (/<\s*(html|body|table|div|p|br)\b/i.test(input)) out.html.push(input);
  else out.text.push(input);

  const jsonld: unknown[] = [];
  const grab = (html: string) => {
    for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        jsonld.push(JSON.parse(m[1].trim()));
      } catch {
        /* a broken block is ignored; the text is still read */
      }
    }
  };
  out.html.forEach(grab);
  if (!out.html.length) grab(input);
  if (/^\s*[{[]/.test(input) && !out.html.length) {
    try {
      jsonld.push(JSON.parse(input));
    } catch {
      /* plain text that starts with a bracket */
    }
  }

  const parts = [subject ? `Subject: ${subject}` : null, sentOn ? `Sent: ${sentOn}` : null, ...out.text, ...out.html.map(htmlToText), ...out.ics.map((i) => i)].filter((x): x is string => Boolean(x && x.trim()));
  // If the plain part and the html part say the same, the plain part is enough.
  const text = normalizeText(out.text.length && out.html.length && out.text.join('').length > 200 ? [subject ? `Subject: ${subject}` : '', sentOn ? `Sent: ${sentOn}` : '', ...out.text, ...out.ics].filter(Boolean).join('\n\n') : parts.join('\n\n')).trim();
  return { text, jsonld, ics: out.ics, subject, sentOn };
}

// ---------- structured data -> items ----------

const asArray = <T,>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);
const nameOf = (v: unknown): string | null => {
  if (!v) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'object') return str((v as Record<string, unknown>).name) ?? str((v as Record<string, unknown>).legalName);
  return null;
};
const addressOf = (v: unknown): string | null => {
  if (!v) return null;
  if (typeof v === 'string') return v;
  const o = v as Record<string, unknown>;
  return [o.streetAddress, o.postalCode, o.addressLocality, o.addressCountry && nameOf(o.addressCountry)].map(str).filter(Boolean).join(', ') || null;
};
/** "2027-06-14T07:10:00+03:00" -> the clock that is written in it, without converting zones: it is the local time. */
const splitIso = (v: unknown): { date: string | null; time: string | null } => {
  const s = str(v);
  if (!s) return { date: null, time: null };
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return { date: null, time: null };
  return { date: cleanDate(m[1]), time: m[2] && /T|\s/.test(s) ? cleanTime(m[2]) : null };
};
const flat = (node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] => {
  if (Array.isArray(node)) node.forEach((n) => flat(n, out));
  else if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    out.push(o);
    if (o['@graph']) flat(o['@graph'], out);
  }
  return out;
};
const typeOf = (o: Record<string, unknown>) => asArray(o['@type'] as string | string[]).map((t) => String(t).replace(/^.*[/#]/, ''));
const priceOf = (o: Record<string, unknown>) => {
  const amount = Number(o.totalPrice ?? o.price ?? (o.priceSpecification as Record<string, unknown> | undefined)?.price);
  const currency = str(o.priceCurrency ?? (o.priceSpecification as Record<string, unknown> | undefined)?.priceCurrency);
  return Number.isFinite(amount) && amount > 0 && currency ? { amount, currency } : null;
};

/** schema.org reservations to items. Flights, lodging, cars, trains, buses, events, tables. */
export function itemsFromJsonLd(blocks: unknown[], doc = 0): BookingItem[] {
  const items: BookingItem[] = [];
  for (const o of blocks.flatMap((b) => flat(b))) {
    const types = typeOf(o);
    const status = /Cancel/i.test(String(o.reservationStatus ?? '')) ? 'cancelled' : /Confirmed|Hold|Pending|Booked/i.test(String(o.reservationStatus ?? '')) ? 'confirmed' : 'unknown';
    const reference = str(o.reservationNumber) ?? str(o.confirmationNumber);
    const provider = nameOf(o.provider) ?? nameOf(o.reservedBy);
    const travellers = asArray(o.underName).length || null;
    const price = priceOf(o);
    const push = (raw: Record<string, unknown>) => {
      const it = cleanItem({ status, reference, provider, price, travellers, ...raw }, doc);
      if (it) items.push(it);
    };
    if (types.includes('FlightReservation')) {
      const f = (o.reservationFor ?? {}) as Record<string, unknown>;
      const dep = (f.departureAirport ?? {}) as Record<string, unknown>;
      const arr = (f.arrivalAirport ?? {}) as Record<string, unknown>;
      const airline = nameOf(f.airline);
      const code = str((f.airline as Record<string, unknown> | undefined)?.iataCode) ?? '';
      const number = `${code} ${str(f.flightNumber) ?? ''}`.trim();
      const start = splitIso(f.departureTime);
      const end = splitIso(f.arrivalTime);
      const days = start.date && end.date ? Math.round((Date.parse(end.date) - Date.parse(start.date)) / 86400000) : 0;
      push({
        kind: 'flight',
        title: `טיסה ${str(dep.iataCode) ?? nameOf(dep) ?? ''} → ${str(arr.iataCode) ?? nameOf(arr) ?? ''}`.replace(/\s+/g, ' '),
        start,
        end,
        from: nameOf(dep),
        to: nameOf(arr),
        flight: { airline, number: number || null, fromCode: str(dep.iataCode), toCode: str(arr.iataCode), fromName: nameOf(dep), toName: nameOf(arr), arrivesDaysLater: days >= 1 ? Math.min(2, days) : 0 },
      });
    } else if (types.includes('LodgingReservation')) {
      const l = (o.reservationFor ?? {}) as Record<string, unknown>;
      push({
        kind: 'lodging',
        title: nameOf(l) ?? 'לינה',
        start: { date: splitIso(o.checkinDate ?? o.checkinTime).date, time: splitIso(o.checkinTime).time },
        end: { date: splitIso(o.checkoutDate ?? o.checkoutTime).date, time: splitIso(o.checkoutTime).time },
        to: nameOf(l),
        address: addressOf(l.address),
      });
    } else if (types.includes('RentalCarReservation')) {
      const car = (o.reservationFor ?? {}) as Record<string, unknown>;
      const pu = (o.pickupLocation ?? {}) as Record<string, unknown>;
      const dr = (o.dropoffLocation ?? {}) as Record<string, unknown>;
      push({
        kind: 'car',
        title: `השכרת רכב ${nameOf(car.rentalCompany) ?? provider ?? ''}`.trim(),
        start: splitIso(o.pickupTime),
        end: splitIso(o.dropoffTime),
        from: addressOf(pu.address) ?? nameOf(pu),
        to: addressOf(dr.address) ?? nameOf(dr),
      });
    } else if (types.includes('TrainReservation') || types.includes('BusReservation')) {
      const t = (o.reservationFor ?? {}) as Record<string, unknown>;
      const dep = (t.departureStation ?? t.departureBusStop ?? {}) as Record<string, unknown>;
      const arr = (t.arrivalStation ?? t.arrivalBusStop ?? {}) as Record<string, unknown>;
      push({
        kind: types.includes('BusReservation') ? 'bus' : 'train',
        title: `${nameOf(dep) ?? ''} → ${nameOf(arr) ?? ''}`.trim(),
        start: splitIso(t.departureTime),
        end: splitIso(t.arrivalTime),
        from: nameOf(dep),
        to: nameOf(arr),
        notes: [str(t.trainNumber) && `רכבת ${str(t.trainNumber)}`, str((o.reservedTicket as Record<string, unknown> | undefined)?.ticketedSeat && ((o.reservedTicket as Record<string, unknown>).ticketedSeat as Record<string, unknown>).seatNumber) && `מושב ${((o.reservedTicket as Record<string, unknown>).ticketedSeat as Record<string, unknown>).seatNumber}`].filter(Boolean).join(' · ') || null,
      });
    } else if (types.includes('EventReservation')) {
      const e = (o.reservationFor ?? {}) as Record<string, unknown>;
      push({ kind: 'activity', title: nameOf(e) ?? 'אירוע', start: splitIso(e.startDate), end: splitIso(e.endDate), to: nameOf(e.location), address: addressOf((e.location as Record<string, unknown> | undefined)?.address) });
    } else if (types.includes('FoodEstablishmentReservation')) {
      const r = (o.reservationFor ?? {}) as Record<string, unknown>;
      push({ kind: 'restaurant', title: nameOf(r) ?? 'מסעדה', start: splitIso(o.startTime), end: { date: null, time: null }, to: nameOf(r), address: addressOf(r.address), travellers: Number(o.partySize) || travellers });
    }
  }
  return items;
}

// ---------- iCalendar ----------

/** Unfolds, then reads VEVENT blocks into plain records (property names upper-case, the value as written). */
export function parseIcs(ics: string): { props: Record<string, string>; params: Record<string, Record<string, string>> }[] {
  const lines = ics.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events: { props: Record<string, string>; params: Record<string, Record<string, string>> }[] = [];
  let cur: { props: Record<string, string>; params: Record<string, Record<string, string>> } | null = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) cur = { props: {}, params: {} };
    else if (/^END:VEVENT/i.test(line)) {
      if (cur) events.push(cur);
      cur = null;
    } else if (cur) {
      const i = line.indexOf(':');
      if (i < 1) continue;
      const [name, ...ps] = line.slice(0, i).split(';');
      const key = name.toUpperCase();
      cur.props[key] = line.slice(i + 1).replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
      cur.params[key] = Object.fromEntries(ps.map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.toUpperCase(), v]));
    }
  }
  return events;
}

/** "20270614T071000Z", "20270614T071000", "20270614" (a date only). Zones are not converted: a floating or TZID time is the local clock; a Z time is only used with its date as written. */
export function icsWhen(v: string | undefined, params?: Record<string, string>): { date: string | null; time: string | null; utc: boolean } {
  if (!v) return { date: null, time: null, utc: false };
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/);
  if (!m) return { date: null, time: null, utc: false };
  const date = cleanDate(`${m[1]}-${m[2]}-${m[3]}`);
  const dateOnly = params?.VALUE === 'DATE' || !m[4];
  return { date, time: dateOnly ? null : cleanTime(`${m[4]}:${m[5]}`), utc: Boolean(m[7]) };
}

const KIND_WORDS: [RegExp, BookingKind][] = [
  [/flight|טיסה|✈|\b[A-Z]{2}\s?\d{2,4}\b.*(?:→|->|to)/i, 'flight'],
  [/hotel|check-?in|stay|apartment|hostel|מלון|לינה|airbnb/i, 'lodging'],
  [/rental|car pick|הרכב|השכרת/i, 'car'],
  [/train|rail|רכבת|bahn|eurostar|trenitalia/i, 'train'],
  [/ferry|מעבורת/i, 'ferry'],
  [/bus\b|flixbus|אוטובוס/i, 'bus'],
  [/transfer|shuttle|taxi|הסעה/i, 'transfer'],
  [/restaurant|dinner|lunch|table|מסעדה|ארוחת/i, 'restaurant'],
  [/insurance|ביטוח/i, 'insurance'],
];

/** Calendar events to items. A calendar event does not say what it is: the kind is guessed from its words, and falls back to "other". */
export function itemsFromIcs(ics: string[], doc = 0): BookingItem[] {
  const out: BookingItem[] = [];
  for (const text of ics) {
    for (const ev of parseIcs(text)) {
      const summary = ev.props.SUMMARY ?? '';
      const desc = ev.props.DESCRIPTION ?? '';
      const s = icsWhen(ev.props.DTSTART, ev.params.DTSTART);
      let e = icsWhen(ev.props.DTEND, ev.params.DTEND);
      // An all-day event ends the day AFTER its last day in iCalendar; a stay of one night starts on the 14th and "ends" on the 15th, which is the check-out day.
      if (!e.date && ev.props.DURATION) e = { date: null, time: null, utc: false };
      const kind = KIND_WORDS.find(([re]) => re.test(`${summary} ${desc}`))?.[1] ?? 'other';
      const cancelled = /CANCELLED/i.test(ev.props.STATUS ?? '');
      const it = cleanItem({ kind, status: cancelled ? 'cancelled' : 'confirmed', title: summary || 'אירוע מהיומן', start: { date: s.date, time: s.time }, end: { date: e.date, time: e.time }, to: ev.props.LOCATION ?? null, notes: desc.slice(0, 300) || null }, doc);
      if (it) out.push(it);
    }
  }
  return out;
}
