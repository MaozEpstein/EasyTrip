import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { addDays } from '../../shared/lodging';
import type { Trip } from '../../shared/types';
import { FORECAST_DAYS, dayWeather, exportWeather, hoursOf, importWeather, loadHours, loadTypicalHours, loadWeather, typicalHoursOf, slotOf, weatherPoint, weatherWhen, type DayWeather, type HoursOfDay, type WeatherPoint, type WeatherWhen } from '../../shared/weather';
import { useApp } from '../store';
import { isoOf } from './today';

const KEY = 'easytrip.weather.v4';

// What was read last stays on the device, so the plan still shows it with no signal.
try {
  importWeather(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
} catch {
  /* nothing kept */
}
function keep() {
  try {
    const all = exportWeather();
    localStorage.setItem(KEY, JSON.stringify({ days: all.days.slice(-500), hours: all.hours.slice(-120) }));
  } catch {
    /* the storage is full: the weather is simply read again next time */
  }
}

interface WeatherUi {
  /** Grows whenever something new was read, so the screens that show weather draw again. */
  tick: number;
  /** The weather window, and the day it is open on. */
  open: { day: number } | null;
  /** A date or a month picked in the weather window for a trip that has no date. It changes nothing in the trip. */
  pick: string | null;
  /** The destination the pick was made for: another trip does not inherit it. */
  pickFor: string | null;
  loading: boolean;
  failed: boolean;
  show: (day: number) => void;
  close: () => void;
  setPick: (pick: string | null, forTrip: string) => void;
}

export const useWeatherUi = create<WeatherUi>((set) => ({
  tick: 0,
  open: null,
  pick: null,
  pickFor: null,
  loading: false,
  failed: false,
  show: (day) => set({ open: { day } }),
  close: () => set({ open: null }),
  setPick: (pick, forTrip) => set({ pick, pickFor: forTrip }),
}));

const tripName = (trip: Trip) => trip.destination ?? trip.title ?? '';

/** When this trip's weather is shown for: its own dates, else what was picked in the weather window. */
export function useWhen(trip: Trip): WeatherWhen {
  const pick = useWeatherUi((s) => (s.pickFor === tripName(trip) ? s.pick : null));
  return weatherWhen(trip, pick);
}

let running: Promise<void> | null = null;
let tries = 0;
let later: ReturnType<typeof setTimeout> | undefined;
/** Asked for again while a reading was under way: the trip or the dates may have changed since it began, so it is read once more after. */
let again: { force: boolean } | null = null;
export async function refreshWeather(force = false): Promise<void> {
  if (running) {
    again = { force: force || Boolean(again?.force) };
    return running;
  }
  if (force) tries = 0;
  running = (async () => {
    const { trip } = useApp.getState();
    const ui = useWeatherUi.getState();
    const when = weatherWhen(trip, ui.pickFor === tripName(trip) ? ui.pick : null);
    if (!when || !trip.days.length) return;
    const missing = trip.days.some((d) => weatherPoint(trip, d.number) && !dayWeather(trip, d.number, when));
    if (missing || force) useWeatherUi.setState({ loading: true, failed: false });
    const learned = await loadWeather(trip, when, isoOf(new Date()), force);
    if (learned) keep();
    const still = trip.days.some((d) => weatherPoint(trip, d.number) && !dayWeather(trip, d.number, when));
    useWeatherUi.setState((s) => ({ loading: false, failed: still, tick: learned ? s.tick + 1 : s.tick }));
    // Days still empty: the service was busy or turned the request away for a minute. Asked again by itself, twice at most.
    clearTimeout(later);
    if (still && tries < 2) {
      tries++;
      later = setTimeout(() => void refreshWeather(), tries === 1 ? 15_000 : 65_000);
    } else if (!still) tries = 0;
  })().finally(() => {
    running = null;
    if (again) {
      const next = again;
      again = null;
      void refreshWeather(next.force);
    }
  });
  return running;
}

/** Keeps the weather of a trip in step with its dates and places. Asked a moment after the last change, not on every one. */
export function useWeather(trip: Trip) {
  const when = useWhen(trip);
  const key = when ? trip.days.map((d) => { const p = weatherPoint(trip, d.number); return `${slotOf(when, d.number)}@${p ? `${p.lat},${p.lng}` : ''}`; }).join('|') : '';
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => void refreshWeather(), 700);
    return () => clearTimeout(t);
  }, [key]);
  // Back on the page after a while: the forecast may have moved.
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && void refreshWeather();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
}

/**
 * For "download the trip": the weather of every day and the hours of the chosen days are read now and kept on the
 * device, so the window still opens with no signal. A day close enough gets its forecast, the rest the usual of the season.
 */
export async function downloadWeather(trip: Trip, days: number[], onDay?: () => void): Promise<void> {
  await refreshWeather(true);
  const ui = useWeatherUi.getState();
  const when = weatherWhen(trip, ui.pickFor === tripName(trip) ? ui.pick : null);
  if (!when) return;
  const today = isoOf(new Date());
  for (const n of days) {
    const point = weatherPoint(trip, n);
    const slot = slotOf(when, n);
    if (point && slot) await (hasHours(slot) ? loadHours(point, slot, true) : loadTypicalHours(point, slot, today)).catch(() => null);
    onDay?.();
  }
  keep();
  useWeatherUi.setState((s) => ({ tick: s.tick + 1 }));
}

export interface DayView {
  when: WeatherWhen;
  slot: string | null;
  point: WeatherPoint | null;
  weather: DayWeather | null;
}

/** What a screen needs to show the weather of one day. */
export function useDayWeather(day: number): DayView {
  const trip = useApp((s) => s.trip);
  useWeatherUi((s) => s.tick);
  const when = useWhen(trip);
  return { when, slot: slotOf(when, day), point: weatherPoint(trip, day), weather: dayWeather(trip, day, when) };
}

/** A date close enough to have an hour-by-hour forecast. */
export const hasHours = (date: string | null): date is string => {
  if (!date || date.length !== 10) return false;
  const today = isoOf(new Date());
  return date >= today && date <= addDays(today, FORECAST_DAYS);
};

/**
 * The hours of one day at one place: what is kept first, then a fresh reading. `usual`: not a forecast but the usual
 * hours of the season, for a date too far to have one (or for a month).
 */
export function useHours(point: { lat: number; lng: number } | null, date: string | null, usual = false): { hours: HoursOfDay | null; loading: boolean; retry: () => void } {
  const ok = point !== null && (usual ? Boolean(date) : hasHours(date));
  const key = ok ? `${point.lat},${point.lng}|${date}|${usual}` : '';
  const kept = () => (ok && point && date ? (usual ? typicalHoursOf(point, date) : hoursOf(point, date)) : null);
  const [state, setState] = useState<{ key: string; hours: HoursOfDay | null; loading: boolean }>({ key: '', hours: null, loading: false });
  const [again, setAgain] = useState(0);
  const retry = () => setAgain((n) => n + 1);
  useEffect(() => {
    if (!ok || !point || !date) return;
    let live = true;
    setState({ key, hours: kept(), loading: true });
    void (usual ? loadTypicalHours(point, date, isoOf(new Date())) : loadHours(point, date, again > 0)).then((h) => {
      if (!live) return;
      if (h) keep();
      setState({ key, hours: h, loading: false });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, again]);
  return state.key === key && ok ? { hours: state.hours, loading: state.loading, retry } : { hours: kept(), loading: ok, retry };
}
