import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyCommand, emptyTrip, normalizeTrip } from '../shared/reducer';
import type { Place, Trip } from '../shared/types';

const place = (id: string): Place => ({ id, name: id, area: 'x', category: 'city', description: '', durationMinutes: 60, lat: 47.5, lng: 19.04, imageUrl: null, sourceUrl: null, status: 'suggested' }) as Place;

function tripWithDays(n: number): Trip {
  return applyCommand(emptyTrip(), { type: 'set_trip', destination: 'בודפשט', daysCount: n } as never);
}

test('a trip with days has that many days', () => {
  assert.equal(tripWithDays(4).days.length, 4);
});

test('normalizing is stable: doing it twice changes nothing', () => {
  const t = normalizeTrip(tripWithDays(3));
  assert.deepEqual(normalizeTrip(t), t);
});

test('an older saved trip without the newer fields still opens', () => {
  const old = { ...emptyTrip() } as Partial<Trip>;
  delete old.observance;
  delete old.flights;
  delete old.diary;
  delete old.logistics;
  const t = normalizeTrip(old as Trip);
  assert.ok(t.observance && t.flights && t.diary && Array.isArray(t.logistics));
});

test('assign puts a place on its day, unassign takes it off', () => {
  let t = applyCommand(tripWithDays(3), { type: 'show_suggestions', places: [place('a'), place('b')], replace: false });
  t = applyCommand(t, { type: 'assign', placeId: 'a', day: 2 });
  t = applyCommand(t, { type: 'assign', placeId: 'b', day: 2 });
  assert.deepEqual(t.days[1].stops, ['a', 'b']);
  t = applyCommand(t, { type: 'unassign', placeIds: ['a'] });
  assert.deepEqual(t.days[1].stops, ['b']);
});

test('moving a place to another day removes it from the first', () => {
  let t = applyCommand(tripWithDays(3), { type: 'show_suggestions', places: [place('a')], replace: false });
  t = applyCommand(t, { type: 'assign', placeId: 'a', day: 1 });
  t = applyCommand(t, { type: 'assign', placeId: 'a', day: 3 });
  assert.deepEqual(t.days[0].stops, []);
  assert.deepEqual(t.days[2].stops, ['a']);
});

test('order_day reorders and never invents or drops stops', () => {
  let t = applyCommand(tripWithDays(1), { type: 'show_suggestions', places: [place('a'), place('b'), place('c')], replace: false });
  for (const id of ['a', 'b', 'c']) t = applyCommand(t, { type: 'assign', placeId: id, day: 1 });
  t = applyCommand(t, { type: 'order_day', day: 1, placeIds: ['c', 'a', 'b'] });
  assert.deepEqual(t.days[0].stops, ['c', 'a', 'b']);
  const bad = applyCommand(t, { type: 'order_day', day: 1, placeIds: ['c', 'zzz'] });
  assert.deepEqual([...bad.days[0].stops].sort(), ['a', 'b', 'c']);
});

test('a command about something that is not there leaves the trip as it was', () => {
  const t = tripWithDays(2);
  const same = applyCommand(t, { type: 'unassign', placeIds: ['nobody'] });
  assert.deepEqual(same, t);
});
