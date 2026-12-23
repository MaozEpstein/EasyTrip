/**
 * The weather of a trip, day by day and place by place, from Open-Meteo (free, no key).
 * Close to the trip it is a real forecast. Further away nobody can forecast, so the plan shows what the
 * season usually brings: the same dates at the same place over the last ten years. The two are never mixed up:
 * every figure says which of them it is. Only a point on the map and dates are sent, nothing about who travels.
 */
import { haversineKm } from './geo';
import { sunOn } from './light';
import { addDays } from './lodging';
import { backupsOf, sameBase } from './plan';
import { dayPlace, dayRestOf } from './shabbat';
import type { Category, Place, Trip } from './types';

export interface DayWeather {
  /** The date ("2027-05-03") or the month ("2027-05") the figures stand for. */
  slot: string;
  kind: 'forecast' | 'typical';
  /** When it was read. */
  at: number;
  tmax: number;
  tmin: number;
  /** Forecast: the chance of rain that day. Typical: the share of such days that had rain. 0–100. */
  rainChance: number;
  /** Forecast: the rain of the day. Typical: the rain of a rainy day. In mm. */
  rainMm: number;
  /** km/h, the strongest of the day. */
  wind: number;
  /** How high the point is, in metres: on a trip with mountains it explains most of the difference between days. */
  elevation?: number;

  // A forecast only.
  code?: number;
  feelsMax?: number;
  feelsMin?: number;
  rainHours?: number;
  snowCm?: number;
  gusts?: number;
  uv?: number;
  cloud?: number;
  humidity?: number;
  /** "06:12", the clock of the place. */
  sunrise?: string;
  sunset?: string;

  // The usual of the season only.
  /** A warm day of the season and a cold night of it: nine days in ten stay inside. */
  hot?: number;
  cold?: number;
  /** The share of such days that had snow, 0–100. */
  snowChance?: number;
  sunHours?: number;
  /** The years the figures were measured in. */
  years?: [number, number];
}

export interface HourWeather {
  hour: number;
  temp: number;
  feels: number;
  rainChance: number;
  rainMm: number;
  code: number;
  wind: number;
  humidity: number;
  uv: number;
  isDay: boolean;
}

export interface HoursOfDay {
  at: number;
  /** Set when these are not a forecast but the usual hours of the season, and the years they were measured in. */
  typical?: [number, number];
  hours: HourWeather[];
  /** Right now at the place, when the day asked for is today there. */
  now: { hour: number; temp: number; code: number; isDay: boolean } | null;
}

export interface WeatherPoint {
  lat: number;
  lng: number;
  name: string;
}

/** When the weather is asked for: an exact first day, or only a month. */
export type WeatherWhen = { start: string } | { month: string } | null;

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
/** How many days ahead a forecast is asked for. The service gives 16; one less, since "today" differs between clocks. */
export const FORECAST_DAYS = 14;
const YEARS = 10;
/** Around a date: the days before and after it that count as "the same time of year". Two weeks over ten years: neighbouring days of one place come out nearly alike, as a season should. */
const AROUND = 7;
const FORECAST_FRESH = 60 * 60_000;
const HOURS_FRESH = 30 * 60_000;

const days = new Map<string, DayWeather>();
const hours = new Map<string, HoursOfDay>();
const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const keyOf = (p: { lat: number; lng: number }, slot: string) => `${r2(p.lat)},${r2(p.lng)}|${slot}`;
const isDate = (s: string | null | undefined): s is string => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '');
const isMonth = (s: string | null | undefined): s is string => /^\d{4}-\d{2}$/.test(s ?? '');
const dayGap = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);

/** One month of the year at a place, as the last ten years had it. */
export interface MonthWeather {
  /** 1 to 12. */
  month: number;
  tmax: number;
  tmin: number;
  /** The share of the month's days that had rain, 0–100. */
  rainChance: number;
  snowChance: number;
}
export interface YearOfMonths {
  at: number;
  months: MonthWeather[];
  years: [number, number];
}
const yearsKept = new Map<string, YearOfMonths>();
const spotKey = (p: { lat: number; lng: number }) => `${r2(p.lat)},${r2(p.lng)}`;

export const exportWeather = () => ({ days: [...days.entries()], hours: [...hours.entries()], months: [...yearsKept.entries()] });
export function importWeather(kept: { days?: [string, DayWeather][]; hours?: [string, HoursOfDay][]; months?: [string, YearOfMonths][] } | null) {
  for (const [k, v] of kept?.days ?? []) if (!days.has(k)) days.set(k, v);
  for (const [k, v] of kept?.hours ?? []) if (!hours.has(k)) hours.set(k, v);
  for (const [k, v] of kept?.months ?? []) if (!yearsKept.has(k)) yearsKept.set(k, v);
}
export function forgetWeather() {
  days.clear();
  hours.clear();
  yearsKept.clear();
}

// ---------------------------------------------------------------------------------------------------------------------
// When and where
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The dates the weather is shown for. The trip's own dates come first. A trip with no date can still be looked at
 * for a date or a month the person picked in the weather window: that pick changes nothing in the trip.
 */
export function weatherWhen(trip: Trip, pick?: string | null): WeatherWhen {
  // The trip's real date only. A trip that knows just its weekday carries a stand-in date for the Shabbat arithmetic: that is no date to ask the weather for.
  const own = ownDate(trip, 1);
  if (own) return { start: own };
  if (isDate(pick)) return { start: pick };
  if (isMonth(pick)) return { month: pick };
  if (isMonth(trip.startMonth)) return { month: trip.startMonth };
  return null;
}

/** The real date of a day of the trip, when the trip has one. */
export const ownDate = (trip: Trip, dayNumber: number): string | null => (isDate(trip.startDate) ? addDays(trip.startDate, dayNumber - 1) : null);

/** The date or the month a day of the trip falls on. */
export const slotOf = (when: WeatherWhen, dayNumber: number): string | null => (!when ? null : 'start' in when ? addDays(when.start, dayNumber - 1) : when.month);

/** Where a day is, for its weather: at the stop in the middle of its stops, else at its base. */
export function weatherPoint(trip: Trip, dayNumber: number): WeatherPoint | null {
  const day = trip.days.find((d) => d.number === dayNumber);
  const stops = (day?.stops ?? []).map((id) => trip.places[id]).filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat !== 0 || p.lng !== 0));
  const base = dayPlace(trip, dayNumber);
  const name = day?.base?.name || stops[0]?.area || trip.destination || '';
  if (stops.length) {
    const mid = { lat: stops.reduce((s, p) => s + p.lat, 0) / stops.length, lng: stops.reduce((s, p) => s + p.lng, 0) / stops.length };
    // Stops spread far apart have no "middle" worth asking about: the first of them stands for the day.
    const far = stops.some((p) => haversineKm(mid, p) > 40);
    // The stop nearest the middle, not the middle itself: between two valleys the middle is a ridge nobody visits.
    const at = far ? stops[0] : stops.reduce((best, p) => (haversineKm(mid, p) < haversineKm(mid, best) ? p : best), stops[0]);
    // A day out of town is named after where it is spent, not after where the night is: the weather is the mountain's, not the city's.
    const away = !base || haversineKm(at, base) > 12;
    const areas = new Map<string, number>();
    for (const p of far ? [stops[0]] : stops) if (p.area) areas.set(p.area, (areas.get(p.area) ?? 0) + 1);
    const area = [...areas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { lat: r2(at.lat), lng: r2(at.lng), name: away ? area || name : name };
  }
  return base ? { lat: r2(base.lat), lng: r2(base.lng), name } : null;
}

/** What is known about a day of the trip. null until it was read, or when the day has no date or no place. */
export function dayWeather(trip: Trip, dayNumber: number, when: WeatherWhen = weatherWhen(trip)): DayWeather | null {
  const slot = slotOf(when, dayNumber);
  const at = weatherPoint(trip, dayNumber);
  return slot && at ? (days.get(keyOf(at, slot)) ?? null) : null;
}

export const hoursOf = (at: { lat: number; lng: number }, date: string): HoursOfDay | null => hours.get(keyOf(at, date)) ?? null;

// ---------------------------------------------------------------------------------------------------------------------
// Reading it
// ---------------------------------------------------------------------------------------------------------------------

type Daily = Record<string, (number | string | null)[]> & { time: string[] };
interface Answer {
  elevation?: number;
  daily?: Daily;
  hourly?: Daily;
  current?: { time: string; temperature_2m: number; weather_code: number; is_day: number };
}

// The service turns away more than a few requests at once ("too many concurrent requests"), and an average over
// whichever years happened to get through is a different average each time. So they go a few at a time, and one that
// was turned away is asked again.
const AT_ONCE = 3;
let busy = 0;
const waiting: (() => void)[] = [];
async function turn<T>(job: () => Promise<T>): Promise<T> {
  if (busy >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  busy++;
  try {
    return await job();
  } finally {
    busy--;
    waiting.shift()?.();
  }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(url: string, params: Record<string, string>, timeoutMs = 12_000): Promise<Answer[] | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await pause(350 * attempt);
    const got = await turn(async () => {
      try {
        const res = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(timeoutMs) });
        if (res.status === 429 || res.status >= 500) return 'again' as const;
        if (!res.ok) return null;
        const data = (await res.json()) as Answer | Answer[];
        return Array.isArray(data) ? data : [data];
      } catch {
        return 'again' as const;
      }
    });
    if (got !== 'again') return got;
  }
  return null;
}

const coords = (points: { lat: number; lng: number }[]) => ({ latitude: points.map((p) => r2(p.lat)).join(','), longitude: points.map((p) => r2(p.lng)).join(','), timezone: 'auto' });
const num = (v: number | string | null | undefined, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const hhmm = (v: number | string | null | undefined) => (typeof v === 'string' && v.length >= 16 ? v.slice(11, 16) : undefined);

async function readForecast(points: WeatherPoint[], start: string, end: string): Promise<boolean> {
  const got = await ask(FORECAST, {
    ...coords(points),
    start_date: start,
    end_date: end,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,precipitation_probability_max,precipitation_hours,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset,cloud_cover_mean,relative_humidity_2m_mean',
  });
  if (!got || got.length !== points.length) return false;
  const at = Date.now();
  got.forEach((g, i) => {
    const d = g.daily;
    if (!d) return;
    d.time.forEach((date, j) => {
      if (typeof d.temperature_2m_max[j] !== 'number' || typeof d.temperature_2m_min[j] !== 'number') return;
      days.set(keyOf(points[i], date), {
        slot: date,
        kind: 'forecast',
        at,
        ...(typeof g.elevation === 'number' && { elevation: Math.round(g.elevation) }),
        tmax: num(d.temperature_2m_max[j]),
        tmin: num(d.temperature_2m_min[j]),
        code: num(d.weather_code[j]),
        feelsMax: num(d.apparent_temperature_max[j], num(d.temperature_2m_max[j])),
        feelsMin: num(d.apparent_temperature_min[j], num(d.temperature_2m_min[j])),
        rainChance: num(d.precipitation_probability_max[j]),
        rainMm: num(d.precipitation_sum[j]),
        rainHours: num(d.precipitation_hours[j]),
        snowCm: num(d.snowfall_sum[j]),
        wind: num(d.wind_speed_10m_max[j]),
        gusts: num(d.wind_gusts_10m_max[j]),
        uv: num(d.uv_index_max[j]),
        cloud: num(d.cloud_cover_mean?.[j]),
        humidity: num(d.relative_humidity_2m_mean?.[j]),
        sunrise: hhmm(d.sunrise[j]),
        sunset: hhmm(d.sunset[j]),
      });
    });
  });
  return true;
}

/** The same date in another year. 29 February lands on 1 March. */
function inYear(date: string, year: number): string {
  const d = new Date(Date.UTC(year, Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))));
  return d.toISOString().slice(0, 10);
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const centile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
};

/**
 * What the season usually brings at these points between two dates: the same stretch of the year, in each of the
 * last ten years that have it whole. `slots` are the dates to work out, or one month.
 */
async function readTypical(points: WeatherPoint[], start: string, end: string, slots: string[], today: string): Promise<boolean> {
  const month = slots.length === 1 && isMonth(slots[0]);
  const from = month ? start : addDays(start, -AROUND);
  const to = month ? end : addDays(end, AROUND);
  // The records run a few days behind: the newest year used is the last one whose stretch is over by a week ago.
  const latest = addDays(today, -7);
  const span = dayGap(from, to);
  let year = Number(latest.slice(0, 4));
  while (addDays(inYear(from, year), span) > latest) year--;
  const asked = await Promise.all(
    Array.from({ length: YEARS }, (_, k) => {
      const s = inYear(from, year - k);
      return ask(ARCHIVE, { ...coords(points), start_date: s, end_date: addDays(s, span), daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max,sunshine_duration' }, 20_000).then((got) => (got && got.length === points.length ? { start: s, got } : null));
    }),
  );
  const read = asked.filter((a) => a !== null);
  // Nearly all the years, or nothing: an average of half of them would differ from the next reading of the same days.
  if (read.length < YEARS - 1) return false;
  const at = Date.now();
  const years: [number, number] = [year - YEARS + 1, year];
  points.forEach((p, i) => {
    for (const slot of slots) {
      const tmax: number[] = [];
      const tmin: number[] = [];
      const rain: number[] = [];
      const snow: number[] = [];
      const wind: number[] = [];
      const sun: number[] = [];
      for (const y of read) {
        const d = y.got[i].daily;
        if (!d) continue;
        // In a year's answer, the day that matches the slot sits as far from its start as the slot sits from `from`.
        const mid = month ? 0 : dayGap(from, slot);
        const lo = month ? 0 : mid - AROUND;
        const hi = month ? d.time.length - 1 : mid + AROUND;
        for (let j = Math.max(0, lo); j <= Math.min(d.time.length - 1, hi); j++) {
          if (typeof d.temperature_2m_max[j] !== 'number' || typeof d.temperature_2m_min[j] !== 'number') continue;
          tmax.push(num(d.temperature_2m_max[j]));
          tmin.push(num(d.temperature_2m_min[j]));
          rain.push(num(d.precipitation_sum[j]));
          snow.push(num(d.snowfall_sum[j]));
          wind.push(num(d.wind_speed_10m_max[j]));
          sun.push(num(d.sunshine_duration?.[j]) / 3600);
        }
      }
      if (tmax.length < 10) continue;
      const wet = rain.filter((r) => r >= 1);
      days.set(keyOf(p, slot), {
        slot,
        kind: 'typical',
        at,
        ...(typeof read[0].got[i].elevation === 'number' && { elevation: Math.round(read[0].got[i].elevation!) }),
        tmax: r1(mean(tmax)),
        tmin: r1(mean(tmin)),
        hot: r1(centile(tmax, 0.9)),
        cold: r1(centile(tmin, 0.1)),
        rainChance: Math.round((wet.length / rain.length) * 100),
        rainMm: wet.length ? r1(mean(wet)) : 0,
        snowChance: Math.round((snow.filter((s) => s >= 1).length / snow.length) * 100),
        wind: Math.round(mean(wind)),
        sunHours: r1(mean(sun)),
        years,
      });
    }
  });
  return true;
}

/** A server that runs for weeks does not keep every trip it ever saw. */
function trim() {
  for (const k of days.keys()) {
    if (days.size <= 4000) break;
    days.delete(k);
  }
}

const unique = (points: WeatherPoint[]) => [...new Map(points.map((p) => [`${p.lat},${p.lng}`, p])).values()];

/**
 * Reads whatever the trip's days still lack: a forecast for the days close enough to have one, and the usual of the
 * season for the rest. `today` is the date on the device. Returns true when something new was learned.
 */
export async function loadWeather(trip: Trip, when: WeatherWhen, today: string, force = false): Promise<boolean> {
  if (!when) return false;
  const horizon = addDays(today, FORECAST_DAYS);
  const near: { at: WeatherPoint; slot: string }[] = [];
  const far: { at: WeatherPoint; slot: string }[] = [];
  for (const d of trip.days) {
    const slot = slotOf(when, d.number);
    const at = weatherPoint(trip, d.number);
    if (!slot || !at) continue;
    const known = days.get(keyOf(at, slot));
    if (isDate(slot) && slot >= today && slot <= horizon) {
      if (force || !known || known.kind !== 'forecast' || Date.now() - known.at > FORECAST_FRESH) near.push({ at, slot });
    } else if (!known || (known.kind === 'forecast' && slot > today)) far.push({ at, slot });
  }
  const jobs: Promise<boolean>[] = [];
  if (near.length) {
    const slots = near.map((n) => n.slot).sort();
    jobs.push(readForecast(unique(near.map((n) => n.at)), slots[0], slots[slots.length - 1]));
  }
  if (far.length) {
    const slots = [...new Set(far.map((n) => n.slot))].sort();
    if ('month' in when) {
      const [y, m] = when.month.split('-').map(Number);
      jobs.push(readTypical(unique(far.map((n) => n.at)), `${when.month}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10), [when.month], today));
    } else jobs.push(readTypical(unique(far.map((n) => n.at)), slots[0], slots[slots.length - 1], slots, today));
  }
  const learned = (await Promise.all(jobs)).some(Boolean);
  trim();
  return learned;
}

/** Hour by hour, for one day at one place. Only for a day close enough to have a forecast. */
export async function loadHours(at: { lat: number; lng: number }, date: string, force = false): Promise<HoursOfDay | null> {
  const key = keyOf(at, date);
  const known = hours.get(key);
  if (known && !force && Date.now() - known.at < HOURS_FRESH) return known;
  const got = await ask(FORECAST, {
    ...coords([at]),
    start_date: date,
    end_date: date,
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,relative_humidity_2m,uv_index,is_day',
    current: 'temperature_2m,weather_code,is_day',
  });
  const h = got?.[0]?.hourly;
  if (!h) return known ?? null;
  const list: HourWeather[] = [];
  h.time.forEach((t, j) => {
    if (typeof h.temperature_2m[j] !== 'number') return;
    list.push({
      hour: Number(t.slice(11, 13)),
      temp: num(h.temperature_2m[j]),
      feels: num(h.apparent_temperature[j], num(h.temperature_2m[j])),
      rainChance: num(h.precipitation_probability[j]),
      rainMm: num(h.precipitation[j]),
      code: num(h.weather_code[j]),
      wind: num(h.wind_speed_10m[j]),
      humidity: num(h.relative_humidity_2m[j]),
      uv: num(h.uv_index?.[j]),
      isDay: num(h.is_day[j], 1) === 1,
    });
  });
  if (!list.length) return known ?? null;
  const c = got![0].current;
  const out: HoursOfDay = { at: Date.now(), hours: list, now: c && c.time.slice(0, 10) === date ? { hour: Number(c.time.slice(11, 13)), temp: c.temperature_2m, code: c.weather_code, isDay: c.is_day === 1 } : null };
  if (hours.size > 160) hours.delete(hours.keys().next().value!);
  hours.set(key, out);
  return out;
}

/**
 * The usual course of a day at this time of year, hour by hour: each hour of the days around the date, over the last
 * ten years. For planning: how cold the morning is, when the day peaks, how often an afternoon is wet. `slot` is a date
 * or a month (its middle is taken).
 */
export async function loadTypicalHours(at: { lat: number; lng: number }, slot: string, today: string): Promise<HoursOfDay | null> {
  const key = `${keyOf(at, slot)}|usual`;
  const known = hours.get(key);
  if (known) return known;
  const HALF = 5;
  const from = addDays(isMonth(slot) ? `${slot}-15` : slot, -HALF);
  const latest = addDays(today, -7);
  let year = Number(latest.slice(0, 4));
  while (addDays(inYear(from, year), HALF * 2) > latest) year--;
  const asked = await Promise.all(
    Array.from({ length: YEARS }, (_, k) => {
      const s = inYear(from, year - k);
      return ask(ARCHIVE, { ...coords([at]), start_date: s, end_date: addDays(s, HALF * 2), hourly: 'temperature_2m,apparent_temperature,precipitation,snowfall,cloud_cover,wind_speed_10m,relative_humidity_2m,is_day' }, 20_000);
    }),
  );
  const read = asked.map((a) => a?.[0]?.hourly).filter((h) => h !== undefined);
  if (read.length < YEARS - 1) return null;
  const list: HourWeather[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const temp: number[] = [];
    const feels: number[] = [];
    const rain: number[] = [];
    const snow: number[] = [];
    const cloud: number[] = [];
    const wind: number[] = [];
    const humid: number[] = [];
    const light: number[] = [];
    for (const h of read) {
      h.time.forEach((t, j) => {
        if (Number(t.slice(11, 13)) !== hour || typeof h.temperature_2m[j] !== 'number') return;
        temp.push(num(h.temperature_2m[j]));
        feels.push(num(h.apparent_temperature[j], num(h.temperature_2m[j])));
        rain.push(num(h.precipitation[j]));
        snow.push(num(h.snowfall?.[j]));
        cloud.push(num(h.cloud_cover?.[j]));
        wind.push(num(h.wind_speed_10m[j]));
        humid.push(num(h.relative_humidity_2m[j]));
        light.push(num(h.is_day?.[j], 1));
      });
    }
    if (temp.length < 10) continue;
    const wet = rain.filter((r) => r >= 0.1);
    const chance = Math.round((wet.length / rain.length) * 100);
    const snowy = snow.filter((s) => s > 0).length > wet.length / 2;
    const sky = mean(cloud);
    // The sign of an hour that is usually so: wet when it rained in a third of the years' hours, else by the cloud.
    const code = chance >= 55 ? (snowy ? 73 : 63) : chance >= 33 ? (snowy ? 71 : 80) : sky >= 70 ? 3 : sky >= 40 ? 2 : sky >= 18 ? 1 : 0;
    list.push({ hour, temp: r1(mean(temp)), feels: r1(mean(feels)), rainChance: chance, rainMm: wet.length ? r1(mean(wet)) : 0, code, wind: Math.round(mean(wind)), humidity: Math.round(mean(humid)), uv: 0, isDay: mean(light) >= 0.5 });
  }
  if (list.length < 12) return null;
  const out: HoursOfDay = { at: Date.now(), hours: list, now: null, typical: [year - YEARS + 1, year] };
  if (hours.size > 160) hours.delete(hours.keys().next().value!);
  hours.set(key, out);
  return out;
}

export const monthsOf = (at: { lat: number; lng: number }): YearOfMonths | null => yearsKept.get(spotKey(at)) ?? null;

/** The twelve months of a place, each as the last ten whole years had it: for choosing when to go. */
export async function loadMonths(at: { lat: number; lng: number }, today: string): Promise<YearOfMonths | null> {
  const known = monthsOf(at);
  if (known) return known;
  // The last year that is whole and already in the records.
  const last = Number(addDays(today, -10).slice(0, 4)) - 1;
  const asked = await Promise.all(
    Array.from({ length: YEARS }, (_, k) => ask(ARCHIVE, { ...coords([at]), start_date: `${last - k}-01-01`, end_date: `${last - k}-12-31`, daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum' }, 25_000)),
  );
  const read = asked.map((a) => a?.[0]?.daily).filter((d) => d !== undefined);
  if (read.length < YEARS - 1) return null;
  const months: MonthWeather[] = [];
  for (let month = 1; month <= 12; month++) {
    const tmax: number[] = [];
    const tmin: number[] = [];
    const rain: number[] = [];
    const snow: number[] = [];
    for (const d of read)
      d.time.forEach((t, j) => {
        if (Number(t.slice(5, 7)) !== month || typeof d.temperature_2m_max[j] !== 'number' || typeof d.temperature_2m_min[j] !== 'number') return;
        tmax.push(num(d.temperature_2m_max[j]));
        tmin.push(num(d.temperature_2m_min[j]));
        rain.push(num(d.precipitation_sum[j]));
        snow.push(num(d.snowfall_sum[j]));
      });
    if (tmax.length < 100) return null;
    months.push({ month, tmax: r1(mean(tmax)), tmin: r1(mean(tmin)), rainChance: Math.round((rain.filter((r) => r >= 1).length / rain.length) * 100), snowChance: Math.round((snow.filter((s) => s >= 1).length / snow.length) * 100) });
  }
  const out: YearOfMonths = { at: Date.now(), months, years: [last - YEARS + 1, last] };
  if (yearsKept.size > 60) yearsKept.delete(yearsKept.keys().next().value!);
  yearsKept.set(spotKey(at), out);
  return out;
}

/**
 * How comfortable a month is for being out all day, 0–1: warm enough and not too hot, and mostly dry. For a trip to the
 * beach the comfortable warmth is higher. A rough guide to point at the easy months, never a verdict on the others.
 */
export function monthComfort(m: MonthWeather, beach = false): number {
  const [lo, hi] = beach ? [25, 33] : [17, 27];
  const off = m.tmax < lo ? lo - m.tmax : m.tmax > hi ? m.tmax - hi : 0;
  return Math.max(0, 1 - off / 10) * (1 - (m.rainChance / 100) * 0.8);
}

/** The months worth pointing at: the comfortable ones, or when none is, nothing at all. */
export function easyMonths(months: MonthWeather[], beach = false): number[] {
  return months.filter((m) => monthComfort(m, beach) >= 0.66).map((m) => m.month);
}

/** The sign of a month, by the same words as a day of the season. */
export const monthLook = (m: MonthWeather): Look => dayLook({ slot: '', kind: 'typical', at: 0, wind: 0, rainMm: 0, tmax: m.tmax, tmin: m.tmin, rainChance: m.rainChance, snowChance: m.snowChance });

/** Weather out of the ordinary in a day's forecast: what would make one check the official warnings. Empty: nothing unusual. */
export function severeSigns(w: DayWeather): string[] {
  if (w.kind !== 'forecast') return [];
  const signs: string[] = [];
  if ((w.code ?? 0) >= 95) signs.push('סופות רעמים');
  if ((w.gusts ?? 0) >= 75) signs.push(`משבי רוח עד ${Math.round(w.gusts!)} קמ״ש`);
  if (w.rainMm >= 30) signs.push(`גשם כבד, כ-${Math.round(w.rainMm)} מ״מ`);
  if ((w.snowCm ?? 0) >= 10) signs.push(`שלג כבד, כ-${Math.round(w.snowCm!)} ס״מ`);
  if ((w.feelsMax ?? w.tmax) >= 38) signs.push(`חום קיצוני, מרגיש כמו ${deg(w.feelsMax ?? w.tmax)}`);
  if ((w.feelsMin ?? w.tmin) <= -15) signs.push(`קור קיצוני, מרגיש כמו ${deg(w.feelsMin ?? w.tmin)}`);
  return signs;
}

export interface OfficialAlert {
  /** As the service names it: "Winter Storm Warning". */
  event: string;
  headline: string;
  /** Dates, "2027-06-14". */
  from: string;
  until: string;
}
const alertsKept = new Map<string, { at: number; alerts: OfficialAlert[] }>();

/**
 * The warnings in force at a point, read from the country's own weather service. Only where such a service answers
 * software directly: today that is the United States (the National Weather Service). null: not asked or no answer.
 */
export async function loadOfficialAlerts(at: { lat: number; lng: number }): Promise<{ at: number; alerts: OfficialAlert[] } | null> {
  const key = spotKey(at);
  const known = alertsKept.get(key);
  if (known && Date.now() - known.at < 20 * 60_000) return known;
  try {
    const res = await fetch(`https://api.weather.gov/alerts/active?point=${r2(at.lat)},${r2(at.lng)}`, { headers: { Accept: 'application/geo+json' }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return known ?? null;
    const data = (await res.json()) as { features?: { properties?: { event?: string; headline?: string; onset?: string; effective?: string; ends?: string | null; expires?: string } }[] };
    const alerts = (data.features ?? []).flatMap((f) => {
      const p = f.properties;
      const from = (p?.onset ?? p?.effective ?? '').slice(0, 10);
      return p?.event && from ? [{ event: p.event, headline: p.headline ?? p.event, from, until: (p.ends ?? p.expires ?? from).slice(0, 10) }] : [];
    });
    const out = { at: Date.now(), alerts };
    if (alertsKept.size > 60) alertsKept.delete(alertsKept.keys().next().value!);
    alertsKept.set(key, out);
    return out;
  } catch {
    return known ?? null;
  }
}

export const typicalHoursOf = (at: { lat: number; lng: number }, slot: string): HoursOfDay | null => hours.get(`${keyOf(at, slot)}|usual`) ?? null;

// ---------------------------------------------------------------------------------------------------------------------
// Saying it
// ---------------------------------------------------------------------------------------------------------------------

export type Mood = 'sun' | 'fair' | 'cloud' | 'fog' | 'rain' | 'storm' | 'snow' | 'night';
export interface Look {
  emoji: string;
  text: string;
  mood: Mood;
}

const CODES: Record<number, Look> = {
  0: { emoji: '☀️', text: 'בהיר', mood: 'sun' },
  1: { emoji: '🌤️', text: 'בהיר ברובו', mood: 'sun' },
  2: { emoji: '⛅', text: 'מעונן חלקית', mood: 'fair' },
  3: { emoji: '☁️', text: 'מעונן', mood: 'cloud' },
  45: { emoji: '🌫️', text: 'ערפל', mood: 'fog' },
  48: { emoji: '🌫️', text: 'ערפל וכפור', mood: 'fog' },
  51: { emoji: '🌦️', text: 'טפטוף קל', mood: 'rain' },
  53: { emoji: '🌦️', text: 'טפטוף', mood: 'rain' },
  55: { emoji: '🌧️', text: 'טפטוף חזק', mood: 'rain' },
  56: { emoji: '🌧️', text: 'טפטוף קפוא', mood: 'rain' },
  57: { emoji: '🌧️', text: 'טפטוף קפוא', mood: 'rain' },
  61: { emoji: '🌦️', text: 'גשם קל', mood: 'rain' },
  63: { emoji: '🌧️', text: 'גשם', mood: 'rain' },
  65: { emoji: '🌧️', text: 'גשם חזק', mood: 'rain' },
  66: { emoji: '🌧️', text: 'גשם קפוא', mood: 'rain' },
  67: { emoji: '🌧️', text: 'גשם קפוא חזק', mood: 'rain' },
  71: { emoji: '🌨️', text: 'שלג קל', mood: 'snow' },
  73: { emoji: '🌨️', text: 'שלג', mood: 'snow' },
  75: { emoji: '❄️', text: 'שלג כבד', mood: 'snow' },
  77: { emoji: '🌨️', text: 'גרגירי שלג', mood: 'snow' },
  80: { emoji: '🌦️', text: 'ממטרים קלים', mood: 'rain' },
  81: { emoji: '🌧️', text: 'ממטרים', mood: 'rain' },
  82: { emoji: '⛈️', text: 'ממטרים עזים', mood: 'storm' },
  85: { emoji: '🌨️', text: 'ממטרי שלג', mood: 'snow' },
  86: { emoji: '❄️', text: 'ממטרי שלג כבדים', mood: 'snow' },
  95: { emoji: '⛈️', text: 'סופת רעמים', mood: 'storm' },
  96: { emoji: '⛈️', text: 'סופת רעמים עם ברד', mood: 'storm' },
  99: { emoji: '⛈️', text: 'סופת רעמים עם ברד', mood: 'storm' },
};

/** The sign and the word of a weather code. At night a clear sky is a moon. */
export function lookOf(code: number, isDay = true): Look {
  const look = CODES[code] ?? CODES[3];
  if (!isDay && code <= 1) return { emoji: '🌙', text: look.text, mood: 'night' };
  if (!isDay && code === 2) return { emoji: '☁️', text: look.text, mood: 'night' };
  return look;
}

/** How the temperature feels, in a word. */
export const warmth = (tmax: number) => (tmax >= 34 ? 'חם מאוד' : tmax >= 28 ? 'חם' : tmax >= 20 ? 'נעים' : tmax >= 13 ? 'קריר' : tmax >= 5 ? 'קר' : 'קר מאוד');

/** The sign and the sentence of a day: the forecast as it is, or the season in a few words. */
export function dayLook(w: DayWeather): Look {
  if (w.kind === 'forecast') {
    const look = lookOf(w.code ?? 3);
    return { ...look, text: `${look.text}, ${warmth(w.tmax)}` };
  }
  const feel = warmth(w.tmax);
  if ((w.snowChance ?? 0) >= 35) return { emoji: '🌨️', text: `${feel}, שלג בחלק גדול מהימים`, mood: 'snow' };
  if (w.rainChance >= 55) return { emoji: '🌧️', text: `${feel}, גשם ברוב הימים`, mood: 'rain' };
  if (w.rainChance >= 30) return { emoji: '🌦️', text: `${feel}, גשם בחלק מהימים`, mood: 'fair' };
  if (w.rainChance >= 12) return { emoji: '🌤️', text: `${feel}, לרוב יבש`, mood: 'sun' };
  return { emoji: '☀️', text: `${feel}, יבש ושמשי`, mood: 'sun' };
}

export const deg = (n: number) => `${Math.round(n) === 0 ? 0 : Math.round(n)}°`;
export const uvWord = (uv: number) => (uv >= 11 ? 'קיצוני' : uv >= 8 ? 'גבוה מאוד' : uv >= 6 ? 'גבוה' : uv >= 3 ? 'בינוני' : 'נמוך');
export const windWord = (kmh: number) => (kmh >= 62 ? 'סוער' : kmh >= 39 ? 'רוח חזקה' : kmh >= 20 ? 'רוח מורגשת' : 'רוח קלה');
const clockOf = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`;

/** Sunrise and sunset of a day: as the forecast gives them, else worked out for the date (the middle of a month). */
export function sunTimes(w: DayWeather, at: { lat: number; lng: number }): { rise: string; set: string } | null {
  if (w.sunrise && w.sunset) return { rise: w.sunrise, set: w.sunset };
  const sun = sunOn(at.lat, at.lng, isMonth(w.slot) ? `${w.slot}-15` : w.slot);
  return sun && { rise: clockOf(sun.rise), set: clockOf(sun.set) };
}

/** A day that has a real chance of being rained on, not a passing drizzle. */
export const isWet = (w: DayWeather) => w.kind === 'forecast' && w.rainChance >= 60 && (w.rainMm >= 3 || (w.rainHours ?? 0) >= 3);

// ---------------------------------------------------------------------------------------------------------------------
// What to do about it: recommendations, never rules
// ---------------------------------------------------------------------------------------------------------------------

const OUTSIDE: Record<Category, number> = { nature: 1, city: 0.6, culture: 0, food: 0, lodging: 0 };
const outside = (p: Place) => (p.light === 'sunrise' || p.light === 'sunset' ? 1 : p.evening ? 0.2 : OUTSIDE[p.category]);
const stopsOf = (trip: Trip, dayNumber: number) => (trip.days.find((d) => d.number === dayNumber)?.stops ?? []).map((id) => trip.places[id]).filter(Boolean);

/** How much of a day is spent under the sky, 0–1, by the time of its visits. An estimate: a city walk is partly indoors. */
export function outdoorShare(trip: Trip, dayNumber: number): number {
  const stops = stopsOf(trip, dayNumber).filter((p) => p.priority !== 'spare');
  if (!stops.length) return 0;
  const minutes = (p: Place) => p.durationMinutes ?? 60;
  return stops.reduce((s, p) => s + outside(p) * minutes(p), 0) / stops.reduce((s, p) => s + minutes(p), 0);
}

export interface WeatherTip {
  id: string;
  tone: 'warn' | 'good' | 'info';
  emoji: string;
  text: string;
  /** Swapping the plan of this day with that day's would put the outdoor day under a drier sky. */
  swapWith?: number;
}

/** A day whose plan cannot simply move: the flight days, Shabbat and holidays, and a day with a dated event. */
const fixedDay = (trip: Trip, n: number) => n === 1 || n === trip.daysCount || dayRestOf(trip, n) !== null || stopsOf(trip, n).some((p) => p.event?.date);

/** The day whose plan would better take this day's rain: same base, drier, and less of it outdoors. */
function drierDay(trip: Trip, dayNumber: number, when: WeatherWhen): number | null {
  const day = trip.days.find((d) => d.number === dayNumber);
  if (!day || fixedDay(trip, dayNumber)) return null;
  const mine = outdoorShare(trip, dayNumber);
  const options = trip.days
    .filter((d) => d.number !== dayNumber && sameBase(d.base, day.base) && !fixedDay(trip, d.number))
    .map((d) => ({ n: d.number, w: dayWeather(trip, d.number, when), share: outdoorShare(trip, d.number), stops: d.stops.length }))
    .filter((o) => o.stops > 0 && o.w?.kind === 'forecast' && o.w.rainChance <= 35 && o.w.rainMm < 1.5 && o.share <= mine - 0.3);
  options.sort((a, b) => a.share - b.share || Math.abs(a.n - dayNumber) - Math.abs(b.n - dayNumber));
  return options[0]?.n ?? null;
}

/** What the weather of a day suggests about its plan. Worded as advice: the choice stays with the traveller. */
export function weatherTips(trip: Trip, dayNumber: number, when: WeatherWhen = weatherWhen(trip)): WeatherTip[] {
  const w = dayWeather(trip, dayNumber, when);
  if (!w) return [];
  const tips: WeatherTip[] = [];
  const stops = stopsOf(trip, dayNumber);
  const share = outdoorShare(trip, dayNumber);
  const mostlyOut = share >= 0.5;
  const someOut = share >= 0.25;
  const car = trip.preferences.transport === 'car' || trip.preferences.transport === 'mixed';

  if (w.kind === 'forecast') {
    if (isWet(w) && someOut) {
      const other = mostlyOut ? drierDay(trip, dayNumber, when) : null;
      const inside = backupsOf(trip, dayNumber).filter((p) => outside(p) === 0 && p.category !== 'food');
      const rain = `צפוי גשם (${Math.round(w.rainChance)}%, כ-${Math.round(w.rainMm)} מ״מ)`;
      if (other !== null) tips.push({ id: 'rain-swap', tone: 'warn', emoji: '🔁', text: `${rain}, ורוב היום הזה בחוץ. ביום ${other} יבש יותר והתוכנית שלו מקורה יותר: אפשר להחליף בין שני הימים.`, swapWith: other });
      else if (inside.length) tips.push({ id: 'rain-backup', tone: 'warn', emoji: '☔', text: `${rain}, וחלק גדול מהיום בחוץ. יש ליום הזה רזרבה מקורה: ${inside.slice(0, 2).map((p) => p.name).join(', ')}.` });
      else tips.push({ id: 'rain', tone: 'warn', emoji: '☔', text: `${rain}, ו${mostlyOut ? 'רוב היום' : 'חלק מהיום'} בחוץ. כדאי להכין חלופה מקורה, או לקחת מטרייה ומעיל גשם.` });
    } else if (w.rainChance >= 40 && w.rainMm >= 0.5 && someOut) tips.push({ id: 'rain-light', tone: 'info', emoji: '🌂', text: `אפשרות לגשם (${Math.round(w.rainChance)}%): כדאי שתהיה מטרייה בתיק.` });
    if ((w.snowCm ?? 0) >= 1) tips.push({ id: 'snow', tone: 'warn', emoji: '❄️', text: `צפוי שלג (כ-${Math.round(w.snowCm!)} ס״מ).${car ? ' לפני נסיעה כדאי לבדוק את מצב הכבישים ואם צריך שרשראות.' : ''} מסלולי הליכה עלולים להיות סגורים.` });
    if ((w.feelsMax ?? w.tmax) >= 33 && someOut) tips.push({ id: 'heat', tone: 'warn', emoji: '🥵', text: `חום כבד (מרגיש כמו ${deg(w.feelsMax ?? w.tmax)}). כדאי להתחיל מוקדם, לנוח בצל בצהריים ולקחת הרבה מים.` });
    if ((w.feelsMin ?? w.tmin) <= -5 || w.tmax <= 0) tips.push({ id: 'cold', tone: 'info', emoji: '🥶', text: `קר מאוד (עד ${deg(w.feelsMin ?? w.tmin)}). שכבות, כובע וכפפות.` });
    if ((w.gusts ?? 0) >= 60 && someOut) tips.push({ id: 'wind', tone: 'warn', emoji: '💨', text: `משבי רוח חזקים (עד ${Math.round(w.gusts!)} קמ״ש). תצפיות גבוהות, רכבלים ושיט עלולים להיסגר.` });
    if ((w.uv ?? 0) >= 8 && someOut) tips.push({ id: 'uv', tone: 'info', emoji: '🧴', text: `קרינה ${uvWord(w.uv!)}: קרם הגנה, כובע ומשקפי שמש.` });
    const forLight = stops.find((p) => p.light === 'sunrise' || p.light === 'sunset');
    if (forLight && (w.cloud ?? 0) >= 80) tips.push({ id: 'cloud', tone: 'info', emoji: '☁️', text: `עננות כבדה: ייתכן שלא יראו את ה${forLight.light === 'sunrise' ? 'זריחה' : 'שקיעה'} ב${forLight.name}.` });
    if (!tips.length && mostlyOut && w.rainChance <= 20 && w.tmax >= 14 && w.tmax <= 29) tips.push({ id: 'good', tone: 'good', emoji: '👌', text: 'יום טוב להיות בחוץ: יבש ונעים.' });
  } else {
    if (w.rainChance >= 50 && someOut) tips.push({ id: 'season-rain', tone: 'info', emoji: '☔', text: 'בעונה הזאת יורד גשם ברוב הימים, והיום הזה בעיקרו בחוץ. כדאי שתהיה לו חלופה מקורה.' });
    if ((w.hot ?? w.tmax) >= 34 && someOut) tips.push({ id: 'season-heat', tone: 'info', emoji: '🥵', text: `בעונה הזאת יש ימים של ${deg(w.hot ?? w.tmax)} ויותר. ליום בחוץ כדאי לתכנן התחלה מוקדמת ומנוחה בצהריים.` });
    if ((w.snowChance ?? 0) >= 25) tips.push({ id: 'season-snow', tone: 'info', emoji: '❄️', text: `שלג יורד כאן בעונה הזאת בערך ביום אחד מתוך ${Math.max(2, Math.round(100 / w.snowChance!))}.${car ? ' כדאי לבדוק מראש צמיגי חורף ושרשראות.' : ''}` });
    if ((w.cold ?? w.tmin) <= -5) tips.push({ id: 'season-cold', tone: 'info', emoji: '🥶', text: `הלילות והבקרים קרים מאוד (עד ${deg(w.cold ?? w.tmin)}). שכבות חמות.` });
  }
  return tips;
}

/** In the hours still ahead: when the rain starts, for "rain from 15:00". null when none is expected. */
export function rainAhead(h: HoursOfDay, fromHour: number): { from: number; until: number } | null {
  const wet = (x: HourWeather) => x.rainChance >= 55 && x.rainMm >= 0.2;
  const first = h.hours.find((x) => x.hour >= fromHour && wet(x));
  if (!first) return null;
  let until = first.hour;
  for (const x of h.hours) if (x.hour > until && x.hour === until + 1 && wet(x)) until = x.hour;
  return { from: first.hour, until: until + 1 };
}

/** The weather of the whole trip in a few figures, for the packing list. null when none of it is known. */
export function tripWeather(trip: Trip): { coldest: number; warmest: number; rainy: boolean; snowy: boolean; strongSun: boolean } | null {
  const all = trip.days.map((d) => dayWeather(trip, d.number)).filter((w) => w !== null);
  if (!all.length) return null;
  return {
    coldest: Math.min(...all.map((w) => w.cold ?? w.feelsMin ?? w.tmin)),
    warmest: Math.max(...all.map((w) => w.hot ?? w.tmax)),
    rainy: all.some((w) => (w.kind === 'forecast' ? w.rainChance >= 50 && w.rainMm >= 1 : w.rainChance >= 30)),
    snowy: all.some((w) => (w.snowCm ?? 0) >= 1 || (w.snowChance ?? 0) >= 20),
    strongSun: all.some((w) => (w.uv ?? 0) >= 7 || (w.sunHours ?? 0) >= 10),
  };
}

/** One day's weather in a line of plain English, for the assistant. */
export function weatherForAssistant(trip: Trip, dayNumber: number): Record<string, unknown> | null {
  const w = dayWeather(trip, dayNumber);
  if (!w) return null;
  if (w.kind === 'forecast')
    return {
      kind: 'forecast',
      sky: lookOf(w.code ?? 3).text,
      high_c: Math.round(w.tmax),
      low_c: Math.round(w.tmin),
      rain_chance_percent: Math.round(w.rainChance),
      rain_mm: r1(w.rainMm),
      ...((w.snowCm ?? 0) >= 1 && { snow_cm: Math.round(w.snowCm!) }),
      wind_gusts_kmh: Math.round(w.gusts ?? w.wind),
      share_of_day_outdoors: r1(outdoorShare(trip, dayNumber)),
    };
  return {
    kind: 'usual for the season, not a forecast',
    measured_in_years: w.years ? `${w.years[0]}-${w.years[1]}` : undefined,
    usual_high_c: Math.round(w.tmax),
    usual_low_c: Math.round(w.tmin),
    share_of_days_with_rain_percent: w.rainChance,
    ...((w.snowChance ?? 0) >= 10 && { share_of_days_with_snow_percent: w.snowChance }),
  };
}
