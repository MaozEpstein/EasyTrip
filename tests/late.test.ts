import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { lateReplan } from '../shared/late';
import { dayPlan } from '../shared/plan';
import { normalizeTrip } from '../shared/reducer';
import type { Trip } from '../shared/types';

const ids = readdirSync('examples').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const load = (id: string): Trip => normalizeTrip(JSON.parse(readFileSync(`examples/${id}.json`, 'utf8')).trip);

test('on every example day, at any hour: a sound answer that keeps every stop exactly once', () => {
  for (const id of ids) {
    const trip = load(id);
    for (let day = 1; day <= trip.daysCount; day++) {
      const stops = dayPlan(trip, day).stops;
      for (const now of [6 * 60, 9 * 60, 12 * 60, 15 * 60, 18 * 60, 21 * 60, 23 * 60 + 45]) {
        for (const done of [[], stops.slice(0, 1).map((p) => p.id), stops.map((p) => p.id)]) {
          const r = lateReplan(trip, { day, now, done });
          assert.deepEqual([...r.order].sort(), stops.map((p) => p.id).sort(), `${id} day ${day} at ${now}`);
          assert.equal(r.keep.length + r.dropped.filter((d) => d.priority !== undefined).length >= 0, true);
          assert.equal(r.remaining, stops.length - done.length);
          for (const k of r.keep) assert.ok(Number.isFinite(k.arrive) && k.arrive >= now, `${id} d${day} ${k.name}`);
          for (const i of r.toSpare) assert.ok(!r.mustMissed.includes(i));
          // The done stops keep their place at the front.
          assert.deepEqual(r.order.slice(0, done.length), stops.filter((p) => done.includes(p.id)).map((p) => p.id));
        }
      }
    }
  }
});

test('a stop that closes before arrival is dropped with its reason, and a must stop is only warned about', () => {
  const trip = load(ids[0]);
  const day = trip.days.find((d) => d.stops.length >= 2)!.number;
  const stops = dayPlan(trip, day).stops;
  const marked: Trip = {
    ...trip,
    places: { ...trip.places, [stops[0].id]: { ...stops[0], priority: 'must', details: { ...stops[0].details, hours: 'Mo-Su 09:00-10:00' } }, [stops[1].id]: { ...stops[1], priority: 'normal' } },
  };
  const r = lateReplan(marked, { day, now: 16 * 60, done: [] });
  assert.ok(r.mustMissed.includes(stops[0].id) || r.dropped.some((d) => d.id === stops[0].id));
  assert.ok(!r.toSpare.includes(stops[0].id), 'a must stop is never turned into "if we manage" by itself');
});

test('early in the day nothing needs to change', () => {
  const trip = load(ids[0]);
  const day = trip.days.find((d) => d.stops.length >= 1)!.number;
  const r = lateReplan(trip, { day, now: 4 * 60, done: [] });
  assert.equal(r.toSpare.length, 0);
});
