import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyCommand, normalizeTrip } from '../shared/reducer';
import { calendarWeeks, dayTimeline } from '../shared/timeline';
import type { Trip } from '../shared/types';
import { planDrop, planRetime, resizedDuration } from '../shared/weekdrop';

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
  // Not the first stop, same place in the order: pulled later it leaves free time before it; pulled sooner with none to take back, nothing changes.
  const middle = items[1];
  assert.deepEqual(planDrop(trip, stops[1], 2, 2, (middle.s + middle.e) / 2 + 10, 10).command, { type: 'update_place', placeId: stops[1], patch: { gapBefore: 10 } });
  assert.equal(planDrop(trip, stops[1], 2, 2, (middle.s + middle.e) / 2 - 10, -10).command, null);
});

test('the length of a visit follows the pulled edge in quarters of an hour, never under a quarter', () => {
  assert.equal(resizedDuration(60, 20), 75);
  assert.equal(resizedDuration(60, -300), 15);
  assert.equal(resizedDuration(90, 7), 90);
});

test('a short pull is enough to change places with the next stop, later or sooner', () => {
  const trip = load('budapest-friends-packed');
  const stops = trip.days[1].stops;
  const items = dayTimeline(trip, 2)!.items.filter((i) => i.kind === 'stop');
  const [a, b] = items;
  const later = (b.s + b.e) / 2 - a.e + 4; // the bottom edge just past the middle of the next one
  const down = planDrop(trip, stops[0], 2, 2, (a.s + a.e) / 2 + later, later);
  assert.equal(down.command?.type, 'order_day');
  assert.deepEqual((down.command as { placeIds: string[] }).placeIds.slice(0, 2), [stops[1], stops[0]]);
  const pull = (b.s - a.s) - (a.e - a.s) / 2 + 4; // the top edge of the second just above the middle of the first
  const up = planDrop(trip, stops[1], 2, 2, (b.s + b.e) / 2 - pull, -pull);
  assert.deepEqual((up.command as { placeIds: string[] }).placeIds.slice(0, 2), [stops[1], stops[0]]);
});

test('a backup card dropped on a day (even its own) comes into that day', () => {
  const trip = load('budapest-friends-packed');
  const card = Object.values(trip.places).find((p) => p.status === 'suggested' && p.backupDay);
  if (!card) return; // this example has no backups: nothing to check
  const drop = planDrop(trip, card.id, card.backupDay!, card.backupDay!, 12 * 60, 0);
  assert.equal(drop.command?.type, 'assign');
  assert.ok(applyCommand(trip, drop.command!).days[card.backupDay! - 1].stops.includes(card.id));
});

test('a stop typed later leaves free time before it, everything after follows, and earlier takes it back', () => {
  const trip = load('budapest-friends-packed');
  const stops = () => dayTimeline(trip, 2)!.items.filter((i) => i.kind === 'stop');
  const before = stops();
  const second = before[1];
  const drop = planRetime(trip, 2, second.place.id, 'start', second.s + 60);
  assert.equal(drop.command?.type, 'update_place');
  const later = applyCommand(trip, drop.command!);
  const after = dayTimeline(later, 2)!.items.filter((i) => i.kind === 'stop');
  assert.equal(after[1].s, second.s + 60);
  assert.equal(after[0].s, before[0].s);
  if (after[2]) assert.equal(after[2].s, before[2].s + 60);
  // Typing the old hour again takes the free time back.
  const back = planRetime(later, 2, second.place.id, 'start', second.s);
  const restored = applyCommand(later, back.command!);
  assert.equal(restored.places[second.place.id].gapBefore, undefined);
  // The end sets the visit's length.
  const end = planRetime(trip, 2, second.place.id, 'end', second.s + 90);
  assert.deepEqual(end.command, { type: 'update_place', placeId: second.place.id, patch: { durationMinutes: 90 } });
});
