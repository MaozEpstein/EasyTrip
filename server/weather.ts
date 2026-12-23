/**
 * The weather of the trip's days, read before the model looks at the board: a forecast for the days close enough to
 * have one, the usual of the season for the rest. From Open-Meteo (free, no key): only places and dates are sent.
 */
import { loadWeather, weatherWhen } from '../shared/weather';
import type { Trip } from '../shared/types';

export async function warmWeather(trip: Trip, budgetMs = 2500): Promise<void> {
  const when = weatherWhen(trip);
  if (!when || !trip.days.length) return;
  await Promise.race([loadWeather(trip, when, new Date().toISOString().slice(0, 10)).catch(() => false), new Promise((r) => setTimeout(r, budgetMs))]);
}
