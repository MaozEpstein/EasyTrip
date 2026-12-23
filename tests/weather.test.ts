// The weather of a trip: a forecast for close days, the usual of the season for far ones, and what it advises.
// The weather service is stood in for, so the tests ask nothing of the network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { addDays } from '../shared/lodging';
import { applyCommand, normalizeTrip } from '../shared/reducer';
import type { Trip } from '../shared/types';
import { dayLook, dayWeather, forgetWeather, loadWeather, outdoorShare, rainAhead, weatherTips, weatherWhen, type HoursOfDay } from '../shared/weather';

const example = () => normalizeTrip((JSON.parse(readFileSync(new URL('../examples/budapest-friends-packed.json', import.meta.url), 'utf8')) as { trip: Trip }).trip);
const TODAY = '2027-05-01';

/** A stand-in for Open-Meteo: `rain` says which dates of the forecast are wet. */
function standIn(rain: (date: string) => boolean, calls: string[] = []) {
  globalThis.fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.hostname);
    const q = url.searchParams;
    const points = q.get('latitude')!.split(',').length;
    const start = q.get('start_date')!;
    const n = Math.round((Date.parse(q.get('end_date')!) - Date.parse(start)) / 86400_000) + 1;
    const time = Array.from({ length: n }, (_, i) => addDays(start, i));
    const fill = (v: (d: string) => number | string) => time.map(v);
    const daily = url.hostname.startsWith('archive')
      ? { time, temperature_2m_max: fill(() => 22), temperature_2m_min: fill(() => 11), precipitation_sum: fill((d) => (Number(d.slice(8)) % 4 === 0 ? 5 : 0)), snowfall_sum: fill(() => 0), wind_speed_10m_max: fill(() => 14), sunshine_duration: fill(() => 8 * 3600) }
      : {
          time,
          weather_code: fill((d) => (rain(d) ? 63 : 1)),
          temperature_2m_max: fill(() => 21),
          temperature_2m_min: fill(() => 12),
          apparent_temperature_max: fill(() => 20),
          apparent_temperature_min: fill(() => 10),
          precipitation_sum: fill((d) => (rain(d) ? 9 : 0)),
          precipitation_probability_max: fill((d) => (rain(d) ? 85 : 5)),
          precipitation_hours: fill((d) => (rain(d) ? 6 : 0)),
          snowfall_sum: fill(() => 0),
          wind_speed_10m_max: fill(() => 12),
          wind_gusts_10m_max: fill(() => 25),
          uv_index_max: fill(() => 5),
          sunrise: fill((d) => `${d}T05:20`),
          sunset: fill((d) => `${d}T19:55`),
          cloud_cover_mean: fill(() => 40),
          relative_humidity_2m_mean: fill(() => 60),
        };
    const one = { daily };
    return new Response(JSON.stringify(points > 1 ? Array.from({ length: points }, () => one) : one), { status: 200 });
  }) as typeof fetch;
}

test('a trip close to today gets a real forecast for each of its days', async () => {
  forgetWeather();
  const trip = example(); // 3 to 6 May 2027
  standIn(() => false);
  assert.equal(await loadWeather(trip, weatherWhen(trip), TODAY), true);
  for (const d of trip.days) {
    const w = dayWeather(trip, d.number);
    assert.equal(w?.kind, 'forecast');
    assert.equal(w?.slot, addDays('2027-05-03', d.number - 1));
    assert.equal(w?.sunset, '19:55');
  }
});

test('a trip far from today gets the usual of the season, from past years only, and says so', async () => {
  forgetWeather();
  const trip = example();
  const calls: string[] = [];
  standIn(() => false, calls);
  await loadWeather(trip, weatherWhen(trip), '2026-12-23');
  assert.ok(calls.length > 0 && calls.every((h) => h.startsWith('archive')), 'no forecast is asked for a day months away');
  const w = dayWeather(trip, 1)!;
  assert.equal(w.kind, 'typical');
  assert.deepEqual(w.years, [2017, 2026]);
  assert.equal(w.tmax, 22);
  assert.ok(w.rainChance > 10 && w.rainChance < 40);
  assert.match(dayLook(w).text, /גשם בחלק מהימים|לרוב יבש/);
});

test('a trip with no date shows nothing until a month or a date is picked, and the pick is not the trip', async () => {
  forgetWeather();
  const trip = { ...example(), startDate: null, flights: { ...example().flights, out: { ...example().flights.out, date: null }, back: { ...example().flights.back, date: null } } };
  assert.equal(weatherWhen(trip), null);
  const when = weatherWhen(trip, '2027-08');
  assert.deepEqual(when, { month: '2027-08' });
  standIn(() => false);
  await loadWeather(trip, when, '2026-12-23');
  assert.equal(dayWeather(trip, 2, when)?.kind, 'typical');
  assert.equal(dayWeather(trip, 2, when)?.slot, '2027-08');
  assert.equal(dayWeather(trip, 2), null, 'the trip itself still has no date');
  assert.deepEqual(weatherWhen(trip, '2027-08-10'), { start: '2027-08-10' });
});

test('rain on an outdoor day offers a swap with a drier, more indoor day of the same base, and the swap moves the plans', async () => {
  forgetWeather();
  let trip = example();
  // Make day 2 a day outdoors and day 3 a day indoors, whatever the example holds.
  const places = { ...trip.places };
  for (const id of trip.days[1].stops) places[id] = { ...places[id], category: 'nature', evening: false, priority: undefined };
  for (const id of trip.days[2].stops) places[id] = { ...places[id], category: 'culture', evening: false, light: undefined };
  trip = { ...trip, places };
  assert.ok(outdoorShare(trip, 2) > 0.9 && outdoorShare(trip, 3) === 0);
  standIn((d) => d === '2027-05-04'); // day 2
  await loadWeather(trip, weatherWhen(trip), TODAY);
  const tip = weatherTips(trip, 2).find((t) => t.swapWith !== undefined);
  assert.equal(tip?.swapWith, 3);
  assert.equal(weatherTips(trip, 3).some((t) => t.tone === 'warn'), false, 'a dry indoor day gets no warning');

  const before = { two: trip.days[1].stops, three: trip.days[2].stops, base: trip.days[1].base };
  const after = applyCommand(trip, { type: 'swap_days', a: 2, b: 3 });
  assert.deepEqual(after.days[1].stops, before.three);
  assert.deepEqual(after.days[2].stops, before.two);
  assert.deepEqual(after.days[1].base, before.base, 'where the night is spent stays');
  assert.equal(weatherTips(after, 2).some((t) => t.swapWith !== undefined), false, 'after the swap the rain falls on the indoor day');
});

test('the first and last day are never offered for a swap', async () => {
  forgetWeather();
  let trip = example();
  const places = { ...trip.places };
  for (const id of trip.days[0].stops) places[id] = { ...places[id], category: 'nature', evening: false };
  for (const id of trip.days[1].stops) places[id] = { ...places[id], category: 'culture', evening: false, light: undefined };
  trip = { ...trip, places };
  standIn((d) => d === '2027-05-03');
  await loadWeather(trip, weatherWhen(trip), TODAY);
  const tips = weatherTips(trip, 1);
  assert.ok(tips.some((t) => t.tone === 'warn'));
  assert.equal(tips.some((t) => t.swapWith !== undefined), false);
});

test('rain ahead: from the first wet hour still to come until it stops', () => {
  const hour = (h: number, wet: boolean) => ({ hour: h, temp: 15, feels: 14, rainChance: wet ? 80 : 5, rainMm: wet ? 1.2 : 0, code: wet ? 63 : 1, wind: 10, humidity: 60, uv: 2, isDay: true });
  const day: HoursOfDay = { at: 0, now: null, hours: Array.from({ length: 24 }, (_, h) => hour(h, (h >= 8 && h <= 9) || (h >= 15 && h <= 17))) };
  assert.deepEqual(rainAhead(day, 11), { from: 15, until: 18 });
  assert.deepEqual(rainAhead(day, 9), { from: 9, until: 10 });
  assert.equal(rainAhead(day, 19), null);
});

test('a far day has usual hours too: each hour averaged over the past years, marked as not a forecast', async () => {
  forgetWeather();
  const { loadTypicalHours } = await import('../shared/weather');
  globalThis.fetch = (async (input: string | URL) => {
    const q = new URL(String(input)).searchParams;
    const start = q.get('start_date')!;
    const n = Math.round((Date.parse(q.get('end_date')!) - Date.parse(start)) / 86400_000) + 1;
    const time = Array.from({ length: n * 24 }, (_, i) => `${addDays(start, Math.floor(i / 24))}T${String(i % 24).padStart(2, '0')}:00`);
    const hourOf = (t: string) => Number(t.slice(11, 13));
    const hourly = {
      time,
      temperature_2m: time.map((t) => 10 + (hourOf(t) >= 12 && hourOf(t) <= 16 ? 8 : 0)),
      apparent_temperature: time.map(() => 9),
      precipitation: time.map((t) => (hourOf(t) === 15 ? 1 : 0)),
      snowfall: time.map(() => 0),
      cloud_cover: time.map(() => 10),
      wind_speed_10m: time.map(() => 12),
      relative_humidity_2m: time.map(() => 55),
      is_day: time.map((t) => (hourOf(t) >= 6 && hourOf(t) <= 19 ? 1 : 0)),
    };
    return new Response(JSON.stringify({ hourly }), { status: 200 });
  }) as typeof fetch;
  const day = await loadTypicalHours({ lat: 41.69, lng: 44.8 }, '2027-04-12', '2026-12-23');
  assert.ok(day);
  assert.deepEqual(day.typical, [2017, 2026]);
  assert.equal(day.hours.length, 24);
  assert.equal(day.hours[14].temp, 18);
  assert.equal(day.hours[3].temp, 10);
  assert.equal(day.hours[15].rainChance, 100);
  assert.equal(day.hours[10].rainChance, 0);
  assert.equal(day.hours[2].isDay, false);
  assert.equal(day.now, null);
});

test('a trip that knows only its weekday has no date for the weather', async () => {
  const { weatherWhen: when } = await import('../shared/weather');
  const base = example();
  const trip = { ...base, startDate: null, startMonth: null, observance: { ...base.observance, startWeekday: 4 } };
  assert.equal(when(trip), null, 'the stand-in date of the Shabbat arithmetic is not a date of the trip');
});

test('the twelve months of a place, and which of them are easy', async () => {
  forgetWeather();
  const { loadMonths, easyMonths, monthComfort, monthLook } = await import('../shared/weather');
  // A place with a cold wet winter and a hot dry summer.
  const high = [2, 5, 11, 17, 22, 26, 31, 37, 24, 17, 9, 3];
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const q = new URL(String(input)).searchParams;
    calls.push(q.get('start_date')!);
    const year = Number(q.get('start_date')!.slice(0, 4));
    const time = Array.from({ length: 365 }, (_, i) => addDays(`${year}-01-01`, i));
    const m = (d: string) => Number(d.slice(5, 7)) - 1;
    const daily = {
      time,
      temperature_2m_max: time.map((d) => high[m(d)]),
      temperature_2m_min: time.map((d) => high[m(d)] - 9),
      precipitation_sum: time.map((d) => (m(d) <= 1 || m(d) >= 10 ? (Number(d.slice(8)) % 2 ? 6 : 0) : 0)),
      snowfall_sum: time.map(() => 0),
    };
    return new Response(JSON.stringify({ daily }), { status: 200 });
  }) as typeof fetch;
  const year = await loadMonths({ lat: 40, lng: 20 }, '2026-12-23');
  assert.ok(year);
  assert.deepEqual(year.years, [2016, 2025], 'ten whole years, the current one left out');
  assert.equal(calls.length, 10);
  assert.equal(year.months.length, 12);
  assert.equal(year.months[6].tmax, 31);
  assert.ok(year.months[0].rainChance > 40 && year.months[5].rainChance === 0);
  assert.deepEqual(easyMonths(year.months), [4, 5, 6, 9, 10], 'spring and autumn: not the wet winter, not the hot summer');
  assert.deepEqual(easyMonths(year.months, true), [5, 6, 7, 9], 'for the beach the warm months, and not April');
  assert.ok(monthComfort(year.months[7]) < 0.1, 'August at 37 degrees is not an easy month');
  assert.ok(monthLook(year.months[0]).emoji);
  calls.length = 0;
  await loadMonths({ lat: 40, lng: 20 }, '2026-12-23');
  assert.equal(calls.length, 0, 'a place read once is not asked again');
});

test('unusual weather is named only when the forecast really shows it', async () => {
  const { severeSigns } = await import('../shared/weather');
  const calm = { slot: '2027-05-03', kind: 'forecast' as const, at: 0, tmax: 21, tmin: 12, feelsMax: 20, feelsMin: 10, rainChance: 70, rainMm: 8, wind: 20, gusts: 40, code: 63, snowCm: 0 };
  assert.deepEqual(severeSigns(calm), [], 'an ordinary rainy day is not unusual');
  const wild = { ...calm, gusts: 88, rainMm: 44, code: 95 };
  assert.equal(severeSigns(wild).length, 3);
  assert.deepEqual(severeSigns({ ...wild, kind: 'typical' as const }), [], 'the usual of a season carries no warning');
});
