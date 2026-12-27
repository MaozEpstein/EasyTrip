import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyCommand, normalizeTrip } from '../shared/reducer';
import { calendarWeeks, dayTimeline } from '../shared/timeline';
import type { Trip } from '../shared/types';
import { planDrop, resizedDuration } from '../shared/weekdrop';

const load = (id: string, startDate: string | null = '2027-04-22'): Trip => {
  const t = normalizeTrip(JSON.parse(readFileSync(`examples/${id}.json`, 'utf8')).trip);
  return { ...t, startDate, startMonth: null };
};

test('calendar weeks run Sunday to Saturday, and a new Sunday opens a new week', () => {
  const trip = load('georgia-eliyahu-2018', '2027-04-20'); // a Tuesday, 8 days
  assert.deepEqual(calendarWeeks(trip), [[1, 2, 3, 4, 5], [6, 7, 8]]);
  const budapest = load('budapest-friends-packed', '2027-04-22'); // a Thursday
  assert.deepEqual(calendarWeeks(budapest), [[1, 2, 3], [4]]);
});

test('dropping a stop on another day moves it there, at the place its time says', () => {
  const trip = load('budapest-friends-packed');
  const id = trip.days[0].stops[0];
  const tl = dayTimeline(trip, 2)!;
  const second = tl.items.filter((i) => i.kind === 'stop')[1];
  const drop = planDrop(trip, id, 1, 2, second.s - 5, 0);
  assert.deepEqual(drop.command, { type: 'assign', placeId: id, day: 2, position: 2 });
  const next = applyCommand(trip, drop.command!);
  assert.equal(next.days[1].stops[1], id);
  assert.ok(!next.days[0].stops.includes(id));
});

test('dropping in the same day reorders; pulling the first stop sooner moves the start of the day; staying put changes nothing', () => {
  const trip = load('budapest-friends-packed');
  const stops = trip.days[1].stops;
  const tl = dayTimeline(trip, 2)!;
  const items = tl.items.filter((i) => i.kind === 'stop');
  const last = items[items.length - 1];
  const reorder = planDrop(trip, stops[0], 2, 2, last.e + 30, 600);
  assert.equal(reorder.command?.type, 'order_day');
  assert.equal(applyCommand(trip, reorder.command!).days[1].stops.at(-1), stops[0]);
  const first = items[0];
  const earlier = planDrop(trip, stops[0], 2, 2, (first.s + first.e) / 2 - 60, -60);
  assert.deepEqual(earlier.command, { type: 'set_day_start', day: 2, time: '08:00' });
  assert.equal(applyCommand(trip, earlier.command!).days[1].startTime, '08:00');
  assert.equal(planDrop(trip, stops[0], 2, 2, (first.s + first.e) / 2, 3).command, null);
  // Not the first stop, same place in the order: its hour is not its own to set.
  const middle = items[1];
  assert.equal(planDrop(trip, stops[1], 2, 2, (middle.s + middle.e) / 2 + 10, 10).command, null);
});

test('the length of a visit follows the pulled edge in quarters of an hour, never under a quarter', () => {
  assert.equal(resizedDuration(60, 20), 75);
  assert.equal(resizedDuration(60, -300), 15);
  assert.equal(resizedDuration(90, 7), 90);
});
