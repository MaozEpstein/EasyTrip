// A rough estimate of what a trip costs, from typical prices of the country, for the figures nobody has written.
// Only used where a comparison would otherwise say "no prices yet". It never writes into a trip: it works on a copy.
import { peopleOf } from './budget';
import { tripCountries } from './emergency';
import { rideOn } from './frame';
import { briefFor } from './lodging';
import type { BudgetFigure, Trip } from './types';

/** Typical prices in euros for a mid-level trip: food for one person a day, one room a night, a car a day, public transport for one person a day. */
interface Tier {
  food: number;
  room: number;
  car: number;
  transit: number;
}
const TIERS: Tier[] = [
  { food: 25, room: 55, car: 35, transit: 6 },
  { food: 38, room: 90, car: 45, transit: 9 },
  { food: 55, room: 150, car: 60, transit: 14 },
  { food: 75, room: 210, car: 80, transit: 20 },
];
const BY_TIER: Record<number, string> = {
  0: 'גאורגיה|ארמניה|אזרבייג׳ן|אלבניה|צפון מקדוניה|בוסניה והרצגובינה|סרביה|מולדובה|בולגריה|רומניה|מצרים|ירדן|מרוקו|הודו|נפאל|סרי לנקה|וייטנאם|קמבודיה|לאוס|אינדונזיה|הפיליפינים|אוזבקיסטן|קירגיזסטן|קזחסטן|מונגוליה|בוליביה|פרו|קולומביה|אקוודור|אתיופיה|רואנדה',
  1: 'הונגריה|סלובקיה|צ׳כיה|פולין|קרואטיה|מונטנגרו|אסטוניה|לטביה|ליטא|טורקיה|פורטוגל|יוון|קפריסין|מלטה|מקסיקו|ברזיל|ארגנטינה|צ׳ילה|אורוגוואי|תאילנד|מלזיה|סין|טאיוואן|דרום אפריקה|קניה|טנזניה|בוטסואנה|קוסטה ריקה|פנמה|קובה|הרפובליקה הדומיניקנית|מאוריציוס',
  2: 'אוסטריה|איטליה|ספרד|צרפת|גרמניה|בלגיה|הולנד|לוקסמבורג|סלובניה|אירלנד|בריטניה|ארצות הברית|קנדה|יפן|דרום קוריאה|הונג קונג|איחוד האמירויות|בחריין|אוסטרליה|ניו זילנד|סיישל',
  3: 'שווייץ|נורווגיה|איסלנד|דנמרק|שוודיה|פינלנד|סינגפור|האיים המלדיביים|ישראל',
};
const TIER_OF = new Map(Object.entries(BY_TIER).flatMap(([t, names]) => names.split('|').map((n) => [n, Number(t)] as const)));
const LEVEL = { budget: 0.7, mid: 1, upscale: 1.7 } as const;

const known = (name: unknown) => typeof name === 'string' && name !== 'any';
export const ROUGH_SOURCE = 'הערכה גסה של האפליקציה, לפי מחירים אופייניים במדינה';

/**
 * The trip with the figures it lacks filled in from typical prices: food, getting around and open nights.
 * A figure somebody wrote, and a night whose price range was chosen, stay as they are. Flights and entry fees are left out.
 * `filled` says which figures are an estimate; empty when the country is not known or nothing was missing.
 */
export function roughEstimate(trip: Trip): { trip: Trip; filled: ('food' | 'around' | 'lodging')[] } {
  const tiers = tripCountries(trip).flatMap((c) => (TIER_OF.has(c.name) ? [TIERS[TIER_OF.get(c.name)!]] : []));
  if (!tiers.length || trip.daysCount < 1) return { trip, filled: [] };
  // Several countries: the average of them.
  const avg = (k: keyof Tier) => tiers.reduce((t, x) => t + x[k], 0) / tiers.length;
  const level = LEVEL[trip.preferences.budget ?? 'mid'];
  const people = peopleOf(trip);
  const days = trip.daysCount;
  const figures: Partial<Record<'food' | 'around' | 'lodging', BudgetFigure>> = { ...trip.budget.figures };
  const filled: ('food' | 'around' | 'lodging')[] = [];
  const put = (key: 'food' | 'around' | 'lodging', amount: number) => {
    figures[key] = { amount: Math.round(amount), currency: 'EUR', by: 'assistant', source: ROUGH_SOURCE };
    filled.push(key);
  };
  if (!figures.food) put('food', avg('food') * level);
  if (!figures.around) {
    const car = Array.from({ length: days }, (_, i) => rideOn(trip, i + 1)).filter((r) => r === 'car').length;
    const carDays = trip.preferences.transport === 'mixed' && car === 0 ? Math.round(days / 2) : car;
    put('around', carDays * avg('car') + (days - carDays) * avg('transit') * people);
  }
  // Nights with a chosen range are priced by it; the figure is for the rest.
  const rangeChosen = days > 1 && Array.from({ length: days - 1 }, (_, i) => known(briefFor(trip, i + 1)?.budget)).every(Boolean);
  if (!figures.lodging && !rangeChosen) put('lodging', avg('room') * level);
  return { trip: { ...trip, budget: { ...trip.budget, figures } }, filled };
}
