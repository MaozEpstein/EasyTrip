import type { Bounds, BudgetId, Currency, LodgingBrief, Stay, StayNeed, StayStyle, Trip } from './types';

/**
 * The lodging know-how that must be exact lives here, not in the model: which
 * booking sites fit which style of stay, and how to open each one already
 * filled in with the area, the dates and the travelers.
 *
 * Links carry no account, affiliate or tracking identifiers.
 */

/** Keeps a number range reading left to right inside Hebrew text ("100–200", not "200–100"). */
export const ltr = (s: string) => `\u2066${s}\u2069`;
/** Facts on one line. Each keeps its own direction, so "6 שעות" after a Latin name does not break apart. */
export const dots = (parts: (string | null | undefined | false)[]) => parts.filter((p): p is string => Boolean(p)).map((p) => `\u2068${p}\u2069`).join(' · ');

/** The budget frame offered in the lodging form: per night, per room, in euros. */
export const BUDGETS: { id: BudgetId; label: string; hint: string; min: number | null; max: number | null }[] = [
  { id: 'upto100', label: `עד ${ltr('100€')}`, hint: 'חסכוני', min: null, max: 100 },
  { id: '100to200', label: ltr('100–200€'), hint: 'נוח', min: 100, max: 200 },
  { id: '200to350', label: ltr('200–350€'), hint: 'מפנק', min: 200, max: 350 },
  { id: '350plus', label: `${ltr('350€')} ומעלה`, hint: 'יוקרה', min: 350, max: null },
  { id: 'any', label: 'בלי מגבלה', hint: 'הכול פתוח', min: null, max: null },
];

export const budgetOf = (id: BudgetId) => BUDGETS.find((b) => b.id === id) ?? BUDGETS[BUDGETS.length - 1];

/** `search` is how the must-have is worded inside a free-text hotel search. */
export const NEEDS: { id: StayNeed; label: string; search: string }[] = [
  { id: 'parking', label: 'חניה', search: 'parking' },
  { id: 'breakfast', label: 'ארוחת בוקר', search: 'breakfast' },
  { id: 'free_cancellation', label: 'ביטול חינם', search: 'free cancellation' },
  { id: 'pool', label: 'בריכה', search: 'pool' },
  { id: 'jacuzzi', label: 'ג׳קוזי', search: 'jacuzzi' },
  { id: 'spa', label: 'ספא', search: 'spa' },
  { id: 'kitchen', label: 'מטבח', search: 'kitchen' },
  { id: 'view', label: 'נוף', search: 'view' },
  { id: 'balcony', label: 'מרפסת', search: 'balcony' },
  { id: 'air_conditioning', label: 'מיזוג', search: 'air conditioning' },
  { id: 'wifi', label: 'Wi-Fi', search: 'free wifi' },
  { id: 'washing_machine', label: 'מכונת כביסה', search: 'washing machine' },
  { id: 'gym', label: 'חדר כושר', search: 'gym' },
  { id: 'pets', label: 'מתאים לחיות מחמד', search: 'pet friendly' },
  { id: 'accessible', label: 'נגישות', search: 'wheelchair accessible' },
];

// Must-haves that Booking.com can filter by. The rest guide the recommendation only.
const BOOKING_NEED: Partial<Record<StayNeed, string>> = {
  parking: 'hotelfacility=2',
  breakfast: 'mealplan=1',
  free_cancellation: 'fc=2',
  pool: 'hotelfacility=433',
  spa: 'hotelfacility=54',
  wifi: 'hotelfacility=107',
  gym: 'hotelfacility=11',
  pets: 'hotelfacility=4',
  air_conditioning: 'roomfacility=11',
};

/** The preferences that hold for a slot: its own when it has any, otherwise the trip's. */
export const briefFor = (trip: Trip, night: number): LodgingBrief | null => trip.slotBriefs[night] ?? trip.lodgingBrief;

export const CURRENCIES: { id: Currency; sign: string }[] = [
  { id: 'EUR', sign: '€' },
  { id: 'USD', sign: '$' },
  { id: 'ILS', sign: '₪' },
  { id: 'GBP', sign: '£' },
];

/** A sum with its sign. Whole units, but a small one keeps its decimal so that it never reads as nothing. */
export const formatPrice = (amount: number, currency: Currency) => {
  const sign = CURRENCIES.find((c) => c.id === currency)?.sign ?? String(currency ?? '');
  const n = Number.isFinite(amount) ? amount : 0;
  const text = Math.abs(n) >= 10 || Number.isInteger(n) ? Math.round(n).toLocaleString('en-US') : n > 0 && n < 0.1 ? '0.1' : (Math.round(n * 10) / 10).toLocaleString('en-US');
  return ltr(`${text}${sign}`);
};

/** What the closed places cost, per currency, and how many of them have no price written down. */
export function lodgingCost(trip: Trip): { totals: { currency: Currency; amount: number }[]; booked: number; unpriced: number } {
  const booked = Object.values(trip.stays).filter((s) => s.status === 'in_trip' && s.booked);
  const sums = new Map<Currency, number>();
  for (const s of booked) if (s.price) sums.set(s.price.currency, (sums.get(s.price.currency) ?? 0) + s.price.amount);
  return {
    totals: [...sums].map(([currency, amount]) => ({ currency, amount })),
    booked: booked.length,
    unpriced: booked.filter((s) => !s.price).length,
  };
}

/** What is known about where a closed place sits on the map, said plainly. */
export const bookedNote = (stay: Stay) =>
  stay.approximate
    ? 'לא אותר במדויק, ולכן מסומן באזור הבסיס. "הזז במפה" מאפשר לשים אותו במקום הנכון.'
    : stay.streetLevel
      ? 'מסומן על הרחוב. "הזז במפה" מאפשר לשים אותו על הבניין עצמו.'
      : 'מקום שסגרתם בעצמכם.';

export interface StayDates {
  checkIn: string;
  checkOut: string;
  nights: number;
}

export interface StayLink {
  site: string;
  /** What this link opens, in Hebrew. */
  label: string;
  url: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** Check-in and check-out for a stay: the evening of its first night to the morning after its last. */
export function stayDates(stay: Stay, trip: Trip): StayDates | null {
  if (!trip.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) || !stay.nights.length) return null;
  const first = Math.min(...stay.nights);
  const last = Math.max(...stay.nights);
  return {
    checkIn: addDays(trip.startDate, first - 1),
    checkOut: addDays(trip.startDate, last),
    nights: last - first + 1,
  };
}

// Booking.com property-type filter ids.
const BOOKING_TYPE: Record<StayStyle, string[]> = {
  hotel: ['204'],
  boutique: ['204'],
  apartment: ['201'],
  guesthouse: ['208', '216'],
  farm_stay: ['210'],
  hostel: ['203'],
  resort: ['206'],
  // Campsites are booked on the parks' own pages, not on Booking: no filter.
  camping: [],
};

/** `styles` widens the search from the stay's own style to several at once (none = every kind of place). */
function booking(stay: Stay, trip: Trip, dates: StayDates | null, styles: StayStyle[] = [stay.style]): string {
  const filters = [...new Set(styles.flatMap((s) => BOOKING_TYPE[s]))].map((id) => `ht_id=${id}`);
  const brief = trip.lodgingBrief;
  const budget = brief ? budgetOf(brief.budget) : null;
  // Boutique and upscale stays: 4–5 stars. Everything: guest score 8 and up.
  if ((styles.length === 1 && styles[0] === 'boutique') || (!budget && stay.budget === 'upscale')) filters.push('class=4', 'class=5');
  filters.push('review_score=80');
  if (budget && (budget.min !== null || budget.max !== null)) {
    filters.push(`price=EUR-${budget.min ?? 'min'}-${budget.max ?? 'max'}-1`);
  }
  for (const need of brief?.needs ?? []) {
    const f = BOOKING_NEED[need];
    if (f) filters.push(f);
  }
  const p = new URLSearchParams({
    ss: stay.searchArea,
    // A framed area has no name: its centre goes along, and the name stays as what the site falls back on.
    ...(stay.bounds && { dest_type: 'latlong', latitude: stay.lat.toFixed(5), longitude: stay.lng.toFixed(5) }),
    group_adults: String(trip.travelers.adults),
    group_children: String(trip.travelers.children),
    no_rooms: '1',
    nflt: filters.join(';'),
  });
  // Booking prices a room by each child's age.
  for (const age of trip.travelers.childAges) if (age != null) p.append('age', String(age));
  if (dates) {
    p.set('checkin', dates.checkIn);
    p.set('checkout', dates.checkOut);
  }
  if (budget) p.set('selected_currency', 'EUR');
  if (budget?.id === 'upto100' || (!budget && stay.budget === 'budget')) p.set('order', 'price');
  return `https://www.booking.com/searchresults.html?${p}`;
}

// Must-haves that Airbnb can filter by, as its amenity ids.
const AIRBNB_NEED: Partial<Record<StayNeed, string>> = {
  wifi: '4',
  air_conditioning: '5',
  pool: '7',
  kitchen: '8',
  parking: '9',
  gym: '15',
  breakfast: '16',
  jacuzzi: '25',
  washing_machine: '33',
};

/** How close Airbnb's map has to be for the box to fill it. */
function zoomOf(b: Bounds): number {
  const mid = Math.cos((((b.north + b.south) / 2) * Math.PI) / 180);
  const wide = Math.max(b.east - b.west, (b.north - b.south) / Math.max(0.2, mid), 0.002);
  return Math.min(17, Math.max(5, Math.log2((360 * 1.08) / wide)));
}

/** "Innere Stadt, Vienna, Austria" the way Airbnb writes a place in its own addresses: "Innere-Stadt--Vienna--Austria". */
const airbnbPlace = (area: string) =>
  encodeURIComponent(area.split(',').map((part) => part.trim().replace(/[\s/]+/g, '-')).filter(Boolean).join('--')) || 'homes';

/** `box` is the place on the map to search in. Without it the search goes by the name alone. */
function airbnb(stay: Stay, trip: Trip, dates: StayDates | null, box: Bounds | null = stay.bounds ?? null): string {
  const p = new URLSearchParams({ adults: String(trip.travelers.adults) });
  // Airbnb counts under-twos separately, as infants.
  const infants = trip.travelers.childAges.filter((a) => a != null && a < 2).length;
  if (trip.travelers.children - infants) p.set('children', String(trip.travelers.children - infants));
  if (infants) p.set('infants', String(infants));
  if (dates) {
    p.set('checkin', dates.checkIn);
    p.set('checkout', dates.checkOut);
  }
  const brief = trip.lodgingBrief;
  const budget = brief ? budgetOf(brief.budget) : null;
  if (budget?.min != null) p.set('price_min', String(budget.min));
  if (budget?.max != null) p.set('price_max', String(budget.max));
  for (const need of brief?.needs ?? []) {
    if (AIRBNB_NEED[need]) p.append('amenities[]', AIRBNB_NEED[need]!);
    if (need === 'pets') p.set('pets', '1');
    if (need === 'free_cancellation') p.set('flexible_cancellation', 'true');
  }
  if (box) {
    // Searching inside the box itself: everything the site puts in its own address after its map was moved.
    const b = box;
    const zoom = zoomOf(b).toFixed(2);
    p.set('search_type', 'user_map_move');
    p.set('zoom', zoom);
    p.set('zoom_level', zoom);
    p.set('ne_lat', b.north.toFixed(5));
    p.set('ne_lng', b.east.toFixed(5));
    p.set('sw_lat', b.south.toFixed(5));
    p.set('sw_lng', b.west.toFixed(5));
    p.set('search_by_map', 'true');
  }
  return `https://www.airbnb.com/s/${airbnbPlace(stay.searchArea)}/homes?${p}`;
}

const GOOGLE_WORD: Record<StayStyle, string> = {
  hotel: 'hotels',
  boutique: 'boutique hotels',
  apartment: 'holiday apartments',
  guesthouse: 'bed and breakfast',
  farm_stay: 'farm stays',
  hostel: 'hostels',
  resort: 'resorts',
  camping: 'campgrounds',
};

/** The Shabbat needs of the lodging form, as a search engine reads them. A property's keys and floors are not something a search can find. */
const NEED_ENGLISH: Record<string, string> = { 'קרוב לבית כנסת': 'synagogue nearby', 'פלטה או מטבח': 'kitchen', 'מפתח רגיל, לא כרטיס': '', 'קומה נמוכה או מעלית שבת': '' };

/** Google's hotel search: a map of options with prices from many sites side by side. */
function google(stay: Stay, trip: Trip, styles: StayStyle[] = [stay.style]): string {
  // Google reads the must-haves as words, including the ones the user typed themselves.
  const brief = trip.lodgingBrief;
  const wanted = [
    ...NEEDS.filter((n) => brief?.needs.includes(n.id) && n.id !== 'free_cancellation').map((n) => n.search),
    // The search is in English: the app's own Shabbat needs are put into it, and other Hebrew words, which it cannot read, stay out.
    ...(brief?.customNeeds ?? []).map((n) => NEED_ENGLISH[n] ?? n).filter((n) => n && !/[\u0590-\u05ff]/.test(n)),
  ];
  const withNeeds = wanted.length ? ` with ${wanted.join(', ')}` : '';
  const p = new URLSearchParams({ q: `${styles.length === 1 ? GOOGLE_WORD[styles[0]] : 'places to stay'}${withNeeds} in ${stay.searchArea}` });
  return `https://www.google.com/travel/search?${p}`;
}

/** Search links for a stay, best-fitting site first. `extent` is the box of its area on the map. */
export function stayLinks(stay: Stay, trip: Trip, extent: Bounds | null = null): StayLink[] {
  const dates = stayDates(stay, trip);
  const budget = trip.lodgingBrief ? budgetOf(trip.lodgingBrief.budget) : null;
  const filtered = budget && budget.id !== 'any' ? `מסונן לסגנון, ל-${budget.label} ולציון 8+` : 'מסונן לסגנון ולציון 8+';
  const b: StayLink = { site: 'Booking.com', label: filtered, url: booking(stay, trip, dates) };
  const a: StayLink = { site: 'Airbnb', label: 'דירות ובתים מאנשים פרטיים', url: airbnb(stay, trip, dates, stay.bounds ?? extent) };
  const g: StayLink = { site: 'Google Hotels', label: 'השוואת מחירים. את התאריכים בוחרים שם', url: google(stay, trip) };
  switch (stay.style) {
    case 'apartment':
      return [a, b, g];
    case 'guesthouse':
    case 'farm_stay':
      return [b, a, g];
    default:
      return [b, g];
  }
}

/**
 * Searching on the sites themselves: one link per site for an area and its nights,
 * already filtered by everything the user set in the lodging preferences.
 * `extent` is the box of the chosen area on the map.
 */
export function siteLinks(searchArea: string, nights: number[], whole: Trip, suggestedStyle?: StayStyle, area?: Stay | null, extent: Bounds | null = null): StayLink[] {
  const trip: Trip = { ...whole, lodgingBrief: briefFor(whole, Math.min(...nights)) };
  // The user's own styles decide; without any, the style recommended for the area does.
  const own = trip.lodgingBrief?.styles ?? [];
  const styles = own.length ? own : suggestedStyle ? [suggestedStyle] : [];
  const probe: Stay = { id: 'search', name: searchArea, searchArea, style: styles[0] ?? 'hotel', budget: null, description: '', nights, lat: area?.lat ?? 0, lng: area?.lng ?? 0, imageUrl: null, status: 'suggested', bounds: area?.bounds ?? null };
  const dates = stayDates(probe, trip);
  return [
    { site: 'Booking.com', label: 'מלונות, דירות וצימרים', url: booking(probe, trip, dates, styles) },
    { site: 'Airbnb', label: area?.bounds ? 'המפה נפתחת על האזור שסימנתם' : extent ? `המפה נפתחת על ${area?.name ?? 'האזור'}` : 'דירות ובתים מאנשים פרטיים', url: airbnb(probe, trip, dates, area?.bounds ?? extent) },
    { site: 'Google Hotels', label: 'השוואת מחירים. את התאריכים בוחרים שם', url: google(probe, trip, styles) },
  ];
}

/**
 * Searching in several areas at once. The sites take one destination per search, so:
 * Booking gets one link per area, Airbnb one box that covers them all, Google one query naming them.
 * `extents` is the box of each area, in the same order.
 */
export function multiAreaLinks(areas: Stay[], extents: Bounds[], baseArea: string, nights: number[], whole: Trip): StayLink[] {
  const trip: Trip = { ...whole, lodgingBrief: briefFor(whole, Math.min(...nights)) };
  const styles = trip.lodgingBrief?.styles ?? [];
  const probe = (searchArea: string, from?: Stay, bounds?: Bounds): Stay => ({
    id: 'search', name: searchArea, searchArea, style: styles[0] ?? 'hotel', budget: null, description: '', nights,
    lat: from?.lat ?? 0, lng: from?.lng ?? 0, imageUrl: null, status: 'suggested', bounds: bounds ?? from?.bounds ?? null,
  });
  const dates = stayDates(probe(baseArea), trip);
  const union: Bounds = {
    north: Math.max(...extents.map((e) => e.north)),
    south: Math.min(...extents.map((e) => e.south)),
    east: Math.max(...extents.map((e) => e.east)),
    west: Math.min(...extents.map((e) => e.west)),
  };
  // "Brera or Navigli, Milan, Italy": the areas by their own names, then what they share.
  const named = [...new Set(areas.filter((a) => !a.bounds).map((a) => a.searchArea.split(',')[0].trim()))];
  const googleArea = named.length ? `${named.join(' or ')}, ${baseArea}` : baseArea;
  return [
    ...areas.map((a) => ({ site: 'Booking.com', label: a.name, url: booking(probe(a.searchArea, a), trip, dates, styles) })),
    { site: 'Airbnb', label: 'שטח אחד שמכסה את כל האזורים', url: airbnb(probe(baseArea, undefined, union), trip, dates) },
    { site: 'Google Hotels', label: 'כל האזורים יחד. את התאריכים בוחרים שם', url: google(probe(googleArea), trip, styles) },
  ];
}
/**
 * The link inside what was pasted: alone, inside a "look at this flat" message, or without its https.
 * null when there is none, so an address or a name stays what it is.
 */
export function linkIn(text: string): string | null {
  const found = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0] ?? /(?:^|\s)((?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"']*|www\.(?:[a-z0-9-]+\.)+[a-z]{2,})/i.exec(text)?.[1];
  const link = found?.replace(/[.,;:!?)\]]+$/, '');
  return link ? `https://${link.replace(/^https?:\/\//i, '')}` : null;
}
