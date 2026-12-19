import type { BudgetLevel, InterestId, PaceId, PartyId, TransportId, Trip } from './types';

/**
 * The trip frame: the closed lists behind its questions, and what is still
 * missing. The form on the board and the AI's tools share these values, so a
 * choice made in the chat lights the same chip the user would have tapped.
 */

export const PARTIES: { id: PartyId; label: string }[] = [
  { id: 'solo', label: 'לבד' },
  { id: 'couple', label: 'זוג' },
  { id: 'family', label: 'משפחה' },
  { id: 'friends', label: 'חברים' },
];

export const PACES: { id: PaceId; label: string; hint: string }[] = [
  { id: 'relaxed', label: 'רגוע', hint: '2–3 תחנות ביום' },
  { id: 'balanced', label: 'בינוני', hint: '3–4 תחנות ביום' },
  { id: 'packed', label: 'אינטנסיבי', hint: '5 תחנות ויותר' },
];

export const TRANSPORTS: { id: TransportId; label: string }[] = [
  { id: 'car', label: 'רכב שכור' },
  { id: 'public', label: 'תחבורה ציבורית' },
  { id: 'mixed', label: 'שילוב' },
];

export const INTERESTS: { id: InterestId; label: string }[] = [
  { id: 'nature', label: 'טבע ונופים' },
  { id: 'hiking', label: 'מסלולי הליכה' },
  { id: 'beach', label: 'חופים' },
  { id: 'city', label: 'ערים' },
  { id: 'culture', label: 'תרבות והיסטוריה' },
  { id: 'food', label: 'אוכל ויין' },
  { id: 'nightlife', label: 'חיי לילה' },
  { id: 'shopping', label: 'קניות' },
  { id: 'kids', label: 'אטרקציות לילדים' },
  { id: 'wellness', label: 'ספא ורוגע' },
];

export const BUDGET_LEVELS: { id: BudgetLevel; label: string }[] = [
  { id: 'budget', label: 'חסכוני' },
  { id: 'mid', label: 'ביניים' },
  { id: 'upscale', label: 'מפנק' },
];

export const labelOf = <T extends string>(list: { id: T; label: string }[], id: T | null) =>
  list.find((x) => x.id === id)?.label ?? null;

export type FrameField = 'destination' | 'days' | 'when' | 'party' | 'child_ages' | 'pace' | 'transport' | 'car_days' | 'interests';

/** The days with a car on a trip that mixes car and public transport. null while that was not said. */
export function carDaysOf(trip: Trip): number[] | null {
  if (trip.preferences.transport !== 'mixed') return null;
  const days = (trip.preferences.carDays ?? []).filter((d) => d <= trip.daysCount);
  return days.length ? days : null;
}

/** How one gets around on a day. null: not known, or a mix nobody has split between the days yet. */
export function rideOn(trip: Trip, day: number): 'car' | 'public' | null {
  const t = trip.preferences.transport;
  if (t !== 'mixed') return t;
  const days = carDaysOf(trip);
  return days && (days.includes(day) ? 'car' : 'public');
}

/** Days in a row with the car: each one is a rental of its own, from picking up to returning. */
export function carRuns(days: number[]): [number, number][] {
  const runs: [number, number][] = [];
  for (const d of days) {
    const last = runs[runs.length - 1];
    if (last && last[1] === d - 1) last[1] = d;
    else runs.push([d, d]);
  }
  return runs;
}

/** What the frame still lacks, in the order the form asks it. `hard` ones block the skeleton. */
export function frameMissing(trip: Trip): { field: FrameField; text: string; hard: boolean }[] {
  const t = trip.travelers;
  const missing: { field: FrameField; text: string; hard: boolean }[] = [];
  const add = (field: FrameField, text: string, hard = false) => missing.push({ field, text, hard });
  if (!trip.destination) add('destination', 'לבחור יעד', true);
  if (!trip.daysCount) add('days', 'לקבוע כמה ימים', true);
  if (!trip.startDate && !trip.startMonth && !trip.datesOpen) add('when', 'לבחור מתי נוסעים');
  if (!trip.preferences.party) add('party', 'לסמן מי נוסע');
  if (t.children > 0 && t.childAges.some((a) => a == null)) add('child_ages', 'להוסיף את גילאי הילדים');
  if (!trip.preferences.pace) add('pace', 'לבחור קצב');
  if (!trip.preferences.transport) add('transport', 'לבחור איך מתניידים');
  if (trip.preferences.transport === 'mixed' && trip.daysCount > 1 && !carDaysOf(trip)) add('car_days', 'לסמן באילו ימים יש רכב');
  if (!trip.preferences.interests.length) add('interests', 'לסמן מה מעניין אתכם');
  return missing;
}

/**
 * The separate places inside a destination text: "ליסבון ופורטו" or "Rome, Florence + Venice".
 * A single comma is a place and its region ("אגם קומו, איטליה"), so that stays one place.
 */
export function destinationParts(text: string): string[] {
  const list = /\s*(?:\+|&|\/|\s-\s|\sו(?=[\u0590-\u05ff])|\sand\s)\s*/i;
  const clean = (items: string[]) => items.map((p) => p.trim()).filter((p) => p.length >= 2);
  const byComma = clean(text.split(','));
  // "רומא, פירנצה וונציה" is a list too: the "and" sits in its last part.
  const commaList = byComma.length > 2 || (byComma.length === 2 && list.test(byComma[1]));
  const parts = (commaList ? byComma : [text.trim()]).flatMap((c) => clean(c.split(list)));
  return parts.length > 1 ? [...new Set(parts)].slice(0, 5) : [text.trim()];
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** A start date or month that has already passed is never valid. */
export const isPastDate = (date: string, today = todayIso()) => date < today;
export const isPastMonth = (month: string, today = todayIso()) => month < today.slice(0, 7);
