import { dayDate } from '../../shared/shabbat';
import type { Trip } from '../../shared/types';

export const isoOf = (d: Date) => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** The day of the trip that is today, when the trip has dates and today is inside it. */
export const todayOf = (trip: Trip, now: Date = new Date()): number | null => {
  const t = isoOf(now);
  for (let n = 1; n <= trip.daysCount; n++) if (dayDate(trip, n) === t) return n;
  return null;
};
