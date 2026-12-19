import {
  BedDouble,
  BedSingle,
  Building2,
  Gem,
  Hotel,
  House,
  KeyRound,
  Landmark,
  Tractor,
  TreePalm,
  Tent,
  Trees,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { rideOn } from '../../shared/frame';
import { ltr } from '../../shared/lodging';
import type { DayPlan } from '../../shared/plan';
import type { Category, Place, Stay, StayBudget, StayStyle, Travelers, Trip } from '../../shared/types';

export const CATEGORY: Record<Category, { label: string; icon: LucideIcon; color: string; tint: string }> = {
  nature: { label: 'טבע', icon: Trees, color: '#2f8f58', tint: '#e6f4ec' },
  city: { label: 'עיר', icon: Building2, color: '#4f62d9', tint: '#eaedfc' },
  culture: { label: 'תרבות', icon: Landmark, color: '#a8641d', tint: '#f8eedf' },
  food: { label: 'אוכל', icon: UtensilsCrossed, color: '#cf4478', tint: '#fbe9f0' },
  lodging: { label: 'לינה', icon: BedDouble, color: '#7d55cc', tint: '#f0eafb' },
};

/** How much a day depends on a stop. Two colours that are not used for a day, a category or a warning. */
export const PRIORITY: Record<'must' | 'spare', { label: string; color: string; tint: string; line: string }> = {
  must: { label: 'חובה', color: '#15803d', tint: '#effaf2', line: '#a9dcb9' },
  spare: { label: 'אם נספיק', color: '#2b6cb0', tint: '#eff6fd', line: '#93bfe8' },
};

/** Lodging has one colour everywhere: pins, cards, night rows. */
export const STAY_COLOR = '#7d55cc';
export const STAY_TINT = '#f0eafb';

export const STAY_STYLE: Record<StayStyle, { label: string; icon: LucideIcon }> = {
  hotel: { label: 'מלון', icon: Hotel },
  boutique: { label: 'מלון בוטיק', icon: Gem },
  apartment: { label: 'דירה', icon: KeyRound },
  guesthouse: { label: 'צימר / B&B', icon: House },
  farm_stay: { label: 'אירוח כפרי', icon: Tractor },
  hostel: { label: 'הוסטל', icon: BedSingle },
  resort: { label: 'ריזורט', icon: TreePalm },
  camping: { label: 'קמפינג', icon: Tent },
};

export const STAY_BUDGET: Record<StayBudget, string> = { budget: 'חסכוני', mid: 'מחיר ביניים', upscale: 'יוקרתי' };

/** "לילה 2", "לילות 1–3", "לילות 1, 3". */
export function formatNights(nights: number[]): string {
  if (!nights.length) return 'בלי לילות';
  const n = [...nights].sort((a, b) => a - b);
  if (n.length === 1) return `לילה ${n[0]}`;
  const contiguous = n[n.length - 1] - n[0] === n.length - 1;
  return contiguous ? `לילות ${ltr(`${n[0]}–${n[n.length - 1]}`)}` : `לילות ${ltr(n.join(', '))}`;
}

const dayMonth = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "12 במאי – 14 במאי" from two YYYY-MM-DD dates. */
export function formatDateRange(from: string, to: string): string {
  const d = (s: string) => dayMonth.format(new Date(`${s}T00:00:00Z`));
  return from === to ? d(from) : `${d(from)} – ${d(to)}`;
}

/** The trip's own date range, when a start date is known. */
export function tripDates(trip: Trip): string | null {
  if (!trip.startDate) return null;
  const end = new Date(`${trip.startDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + Math.max(0, trip.daysCount - 1));
  return formatDateRange(trip.startDate, end.toISOString().slice(0, 10));
}

const monthYear = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** When the trip is, as the user answered it: exact dates, a rough month, or still open. */
export function formatWhen(trip: Trip): string | null {
  if (trip.startDate) return tripDates(trip);
  if (trip.startMonth) return monthYear.format(new Date(`${trip.startMonth}-01T00:00:00Z`));
  return trip.datesOpen ? 'תאריך פתוח' : null;
}

export function formatTravelers(t: Travelers): string {
  const adults = t.adults === 1 ? 'מבוגר אחד' : `${t.adults} מבוגרים`;
  const children = t.children === 0 ? '' : t.children === 1 ? ' + ילד' : ` + ${t.children} ילדים`;
  return adults + children;
}

/** The chosen stay for each night of the trip. */
export function stayByNight(stays: Record<string, Stay>): Map<number, Stay> {
  const map = new Map<number, Stay>();
  // A closed place is where the night is spent; until then, the first area being searched stands for it.
  for (const s of Object.values(stays)) if (s.status === 'in_trip') for (const n of s.nights) if (s.booked || !map.has(n)) map.set(n, s);
  return map;
}

// Days only. Kept away from the purple of lodging, the amber of Shabbat and warnings and the coral of "needs attention".
const DAY_COLORS = ['#0f766e', '#3b5bdb', '#b4511e', '#be3a76', '#0b84c6', '#5f7f1f', '#8a5a2b', '#475569'];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];

// Chapters of a long trip: a colour each, lighter in weight than the days' circles so the two never compete.
const CHAPTER_COLORS = ['#0e8a7d', '#7a5cc7', '#2f7fd1', '#e0663a', '#c98a12', '#c4477a', '#5f7f1f', '#475569'];
export const chapterColor = (index: number) => CHAPTER_COLORS[index % CHAPTER_COLORS.length];

export function formatDuration(minutes: number | null): string | null {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} דק׳`;
  const h = minutes / 60;
  if (h >= 8) return 'יום שלם';
  return Number.isInteger(h) ? (h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`) : `${h.toFixed(1)} שעות`;
}

/** How the day's route opens in Google Maps: on foot on Shabbat and when every way is a walk, by car with a car. Public transport there takes no stops on the way, so it is left to the user. */
export function mapsMode(trip: Trip, plan: DayPlan): 'walking' | 'driving' | null {
  if (plan.rest?.resting || plan.between.every((l) => l.mode === 'walk')) return 'walking';
  return rideOn(trip, plan.day) === 'car' ? 'driving' : null;
}

/** Opens the day's stops as a route in Google Maps. */
export function mapsUrl(stops: Place[], mode: 'walking' | 'driving' | null = null): string {
  // Five digits are about a metre; more would only make the address longer.
  const pt = (p: Place) => `${+p.lat.toFixed(5)},${+p.lng.toFixed(5)}`;
  if (stops.length === 1) return `https://www.google.com/maps/search/?api=1&query=${pt(stops[0])}`;
  const params = new URLSearchParams({
    api: '1',
    origin: pt(stops[0]),
    destination: pt(stops[stops.length - 1]),
  });
  const mid = stops.slice(1, -1).map(pt);
  if (mid.length) params.set('waypoints', mid.join('|'));
  if (mode) params.set('travelmode', mode);
  return `https://www.google.com/maps/dir/?${params}`;
}
