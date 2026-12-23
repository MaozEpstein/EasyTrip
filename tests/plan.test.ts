// The planning core (shared/plan.ts): the hours of a day, how stops are ordered, the ways between them, and that every example trip plans without a hole.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { STAGES, clock, clockBy, dayCapacity, dayPlan, dayRoom, dayWindow, exactClock, hoursText, lodgingSlots, shortestOrder, stageProgress } from '../shared/plan';
import { normalizeTrip } from '../shared/reducer';
import type { Trip } from '../shared/types';

const dir = path.resolve('examples');
const examples = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ file: f, trip: normalizeTrip((JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as { trip: Trip }).trip) }));
const budapest = () => examples.find((e) => e.file.startsWith('budapest'))!.trip;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

test('clock rounds to the quarter hour, clockBy never rounds up, exactClock does not round at all', () => {
  assert.equal(clock(9 * 60 + 7), '9:00');
  assert.equal(clock(9 * 60 + 8), '9:15');
  assert.equal(clock(10 * 60 + 53), '11:00');
  assert.equal(clockBy(10 * 60 + 53), '10:45');
  assert.equal(clockBy(10 * 60 + 45), '10:45');
  assert.equal(exactClock(17 * 60 + 3), '17:03');
  assert.equal(clock(24 * 60 + 15), '0:15', 'past midnight wraps');
});

test('hoursText speaks in minutes, an hour, hours and half hours', () => {
  assert.equal(hoursText(20), '20 דק׳');
  assert.equal(hoursText(3), '5 דק׳', 'never less than five minutes');
  assert.equal(hoursText(60), 'שעה');
  assert.equal(hoursText(120), 'שעתיים');
  assert.equal(hoursText(150), '2.5 שעות');
  assert.equal(hoursText(300), '5 שעות');
});

test('dayCapacity follows the pace, and an own number of stops wins', () => {
  const t = clone(budapest());
  t.attractionsBrief = null;
  t.preferences.pace = 'relaxed';
  assert.deepEqual(dayCapacity(t), { stops: 3, minutes: 480 });
  t.preferences.pace = 'packed';
  assert.deepEqual(dayCapacity(t), { stops: 6, minutes: 660 });
  t.preferences.pace = 'balanced' as typeof t.preferences.pace;
  assert.equal(dayCapacity(t).stops, 4);
});

test('dayWindow: nine in the morning by default, after landing by the flight, back at the airport three hours early', () => {
  const t = clone(budapest());
  t.landingTime = null;
  t.takeoffTime = null;
  for (const d of t.days) d.startTime = null;
  assert.equal(dayWindow(t, 2).from, 9 * 60);
  t.landingTime = '14:00';
  assert.equal(dayWindow(t, 1).from, 14 * 60 + 90, 'out of the airport an hour and a half after landing');
  t.landingTime = '04:00';
  assert.equal(dayWindow(t, 1).from, 7 * 60, 'but never before seven');
  t.takeoffTime = '20:00';
  const last = dayWindow(t, t.daysCount);
  assert.equal(last.airportBy, 17 * 60);
  assert.equal(last.to, 17 * 60);
  t.days[1].startTime = '08:30';
  assert.equal(dayWindow(t, 2).from, 8 * 60 + 30, 'a chosen hour is kept');
});

test('dayRoom: a landing at midnight or a take-off at dawn leaves no day', () => {
  const t = clone(budapest());
  t.landingTime = '23:30';
  const first = dayRoom(t, 1);
  assert.equal(first.minutes, 0);
  assert.equal(first.none, 'landing');
  t.landingTime = null;
  t.takeoffTime = '07:00';
  const last = dayRoom(t, t.daysCount);
  assert.equal(last.minutes, 0);
  assert.equal(last.none, 'takeoff');
  t.takeoffTime = null;
  assert.equal(dayRoom(t, 2).none, null);
  assert.ok(dayRoom(t, 2).share > 0 && dayRoom(t, 2).share <= 1);
});

test('shortestOrder: finds the short way, keeps a tie, leaves short lists alone', () => {
  const at = (lat: number, lng: number, id: string) => ({ lat, lng, id });
  const a = at(0, 0, 'a');
  const b = at(0, 0.01, 'b');
  const c = at(0, 0.02, 'c');
  const d = at(0, 0.03, 'd');
  const start = { lat: 0, lng: -0.01 };
  assert.deepEqual(shortestOrder(start, [c, a, d, b], null).map((p) => p.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(shortestOrder(start, [b, a], null).map((p) => p.id), ['a', 'b']);
  const one = [a];
  assert.equal(shortestOrder(start, one, null), one);
  assert.deepEqual(shortestOrder(null, [], null), []);
  // two equally good orders: the one that was there stays
  const l = at(0, -0.01, 'l');
  const r = at(0, 0.01, 'r');
  assert.deepEqual(shortestOrder({ lat: 0, lng: 0 }, [l, r], null).map((p) => p.id), ['l', 'r']);
  assert.deepEqual(shortestOrder({ lat: 0, lng: 0 }, [r, l], null).map((p) => p.id), ['r', 'l']);
  // an end point counts: finishing at the far east, the western stop comes first
  assert.deepEqual(shortestOrder({ lat: 0, lng: 0 }, [r, l], { lat: 0, lng: 0.5 }).map((p) => p.id), ['l', 'r']);
});

test('shortestOrder: a long list (over eight) still returns every stop once, and no longer a way than it was given', () => {
  const pts = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, lat: Math.sin(i * 7) * 0.05, lng: Math.cos(i * 11) * 0.05 }));
  const out = shortestOrder({ lat: 0, lng: 0 }, pts, null);
  assert.equal(out.length, pts.length);
  assert.deepEqual(out.map((p) => p.id).sort(), pts.map((p) => p.id).sort());
  const way = (list: typeof pts) => [{ lat: 0, lng: 0 }, ...list].slice(1).reduce((n, p, i) => n + Math.hypot(p.lat - ([{ lat: 0, lng: 0 }, ...list][i].lat), p.lng - [{ lat: 0, lng: 0 }, ...list][i].lng), 0);
  assert.ok(way(out) <= way(pts) + 1e-9);
});

test('dayPlan: an unknown day is empty, never an error', () => {
  const p = dayPlan(budapest(), 99);
  assert.equal(p.stops.length, 0);
  assert.equal(p.schedule, null);
  assert.deepEqual(p.notes, []);
});

for (const { file, trip } of examples) {
  test(`${file}: every day plans with whole numbers and a way for every pair of stops`, () => {
    for (const day of trip.days) {
      const p = dayPlan(trip, day.number);
      const real = day.stops.filter((id) => trip.places[id]);
      assert.equal(p.stops.length, real.length, `day ${day.number}: stops`);
      assert.equal(p.between.length, Math.max(0, p.stops.length - 1), `day ${day.number}: a way between each pair`);
      for (const leg of [p.out, ...p.between, p.back, p.transfer]) {
        if (!leg) continue;
        assert.ok(Number.isFinite(leg.km) && leg.km >= 0, `day ${day.number}: km ${leg.km}`);
        assert.ok(Number.isFinite(leg.minutes) && leg.minutes >= 1, `day ${day.number}: minutes ${leg.minutes}`);
      }
      assert.equal(p.visitMinutes, p.stops.reduce((n, s) => n + (s.durationMinutes ?? 0), 0), `day ${day.number}: visit minutes`);
      const legs = [p.out, ...p.between, p.back, p.transfer].filter((l) => l);
      assert.equal(p.travelMinutes, legs.reduce((n, l) => n + l!.minutes, 0), `day ${day.number}: travel minutes`);
      for (const n of p.notes) assert.ok(n.trim() && !/undefined|NaN|null/.test(n), `day ${day.number}: note "${n}"`);
      for (const f of p.facts) assert.ok(p.notes.includes(f), `day ${day.number}: a fact is one of the notes`);
      for (const pt of p.points) assert.ok(Number.isFinite(pt.lat) && Number.isFinite(pt.lng), `day ${day.number}: point`);
      if (p.schedule) {
        assert.equal(p.schedule.at.length, p.stops.length, `day ${day.number}: a time for each stop`);
        for (let i = 1; i < p.schedule.at.length; i++) assert.ok(p.schedule.at[i] >= p.schedule.at[i - 1], `day ${day.number}: times only go forward`);
        assert.ok(p.schedule.from <= p.schedule.until + 1, `day ${day.number}: the day starts before it ends`);
      }
    }
  });

  test(`${file}: planning does not change the trip`, () => {
    const before = JSON.stringify(trip);
    for (const day of trip.days) dayPlan(trip, day.number);
    lodgingSlots(trip);
    stageProgress(trip);
    assert.equal(JSON.stringify(trip), before);
  });

  test(`${file}: every night belongs to at most one lodging slot, and the stages are all judged`, () => {
    const seen = new Set<number>();
    for (const s of lodgingSlots(trip)) {
      for (const n of s.nights) {
        assert.ok(!seen.has(n), `night ${n} is in two slots`);
        seen.add(n);
        assert.ok(n >= 1 && n <= trip.daysCount, `night ${n} is outside the trip`);
      }
    }
    const progress = stageProgress(trip);
    for (const s of STAGES) assert.ok(s.id in progress, `stage ${s.id}`);
  });
}

test('two stops a few steps apart are a walk, far apart in a city by public transport a ride', () => {
  const t = clone(budapest());
  const day = t.days.find((d) => d.stops.length >= 2)!;
  const [a, b] = day.stops.map((id) => t.places[id]);
  b.lat = a.lat + 0.002;
  b.lng = a.lng;
  const near = dayPlan(t, day.number);
  assert.equal(near.between[0].mode, 'walk');
  assert.ok(near.between[0].minutes <= 10);
  b.lat = a.lat + 0.12;
  const far = dayPlan(t, day.number);
  assert.notEqual(far.between[0].mode, 'walk');
  assert.ok(far.between[0].minutes > near.between[0].minutes);
});

test('a day with too many stops is remarked on, never refused', () => {
  const t = clone(budapest());
  const day = t.days.find((d) => d.stops.length >= 2)!;
  const donor = t.days.filter((d) => d !== day).flatMap((d) => d.stops);
  day.stops = [...day.stops, ...donor];
  t.preferences.pace = 'relaxed';
  t.attractionsBrief = null;
  const p = dayPlan(t, day.number);
  assert.equal(p.stops.length, day.stops.length, 'all the stops are still there');
  assert.ok(p.notes.length > 0, 'and the day says it is full');
});
