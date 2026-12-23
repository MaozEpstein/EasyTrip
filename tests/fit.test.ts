// "Why it suits you": only true things, from the trip as it stands.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fitReasons } from '../shared/fit';
import { normalizeTrip } from '../shared/reducer';
import type { Place, Trip } from '../shared/types';

const example = () => normalizeTrip((JSON.parse(readFileSync(new URL('../examples/budapest-friends-packed.json', import.meta.url), 'utf8')) as { trip: Trip }).trip);
const card = (trip: Trip, over: Partial<Place> = {}): Place => {
  const base = trip.days[0].base!;
  return { id: 'x1', name: 'מקום בדיקה', area: 'Budapest', category: 'culture', description: '', durationMinutes: 60, lat: base.lat!, lng: base.lng!, imageUrl: null, sourceUrl: null, status: 'suggested', ...over } as Place;
};

test('a kind the travellers asked for is said, another kind is not', () => {
  const trip = example();
  trip.preferences.interests = ['culture'];
  assert.ok(fitReasons(trip, card(trip), 5).some((r) => r.kind === 'interest' && r.text.startsWith('תרבות')));
  assert.ok(!fitReasons(trip, card(trip, { category: 'nature' }), 5).some((r) => r.kind === 'interest'));
});

test('a place on the must-see list comes first', () => {
  const trip = example();
  trip.attractionsBrief = { stopsPerDay: 4, reach: null, walking: 'moderate', food: true, mustSee: ['Parliament'], notes: '' };
  assert.equal(fitReasons(trip, card(trip, { name: 'בניין הפרלמנט', lookup: 'Hungarian Parliament Building' }))[0].kind, 'must');
});

test('a far place is not called near, and a place not found on the map says nothing of distance', () => {
  const trip = example();
  const base = trip.days[0].base!;
  assert.ok(!fitReasons(trip, card(trip, { lat: base.lat! + 0.3 }), 5).some((r) => r.kind === 'near'));
  assert.ok(!fitReasons(trip, card(trip, { approximate: true }), 5).some((r) => r.kind === 'near'));
});

test('a day with room is named only when it truly has room', () => {
  const trip = example();
  trip.attractionsBrief = { stopsPerDay: 2, reach: null, walking: 'moderate', food: true, mustSee: [], notes: '' };
  // Every day of the example holds more than two stops.
  assert.ok(!fitReasons(trip, card(trip), 5).some((r) => r.kind === 'room'));
  trip.days[1].stops = trip.days[1].stops.slice(0, 1);
  const room = fitReasons(trip, card(trip), 5).find((r) => r.kind === 'room');
  assert.ok(room && room.text.includes('יום 2'), room?.text);
});

test('never more than asked for', () => {
  const trip = example();
  trip.preferences.interests = ['culture'];
  assert.ok(fitReasons(trip, card(trip, { readers: 90000 })).length <= 2);
});
