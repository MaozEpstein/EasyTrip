import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { listExamples } from '../server/examples';
import { applyCommand, cleanFamily, normalizeTrip } from '../shared/reducer';
import type { Trip } from '../shared/types';

const load = (id: string): Trip => normalizeTrip(JSON.parse(readFileSync(`examples/${id}.json`, 'utf8')).trip);

test('a family needs a plain id, a name and a label; anything else is no family', () => {
  assert.deepEqual(cleanFamily({ id: 'georgia', name: ' גאורגיה ', label: 'גרסה א' }), { id: 'georgia', name: 'גאורגיה', label: 'גרסה א' });
  for (const bad of [null, undefined, 5, 'x', {}, { id: '', name: 'a', label: 'b' }, { id: 'a b', name: 'a', label: 'b' }, { id: 'a', name: '', label: 'b' }, { id: 'a', name: 'a', label: '\u200f ' }, { id: 7, name: 'a', label: 'b' }]) assert.equal(cleanFamily(bad), null);
  assert.equal(cleanFamily({ id: 'a', name: 'x'.repeat(500), label: 'y'.repeat(500) })!.name.length, 80);
});

test('set_family joins and leaves a family, and does nothing twice', () => {
  const trip = load('georgia-family-bakuriani');
  assert.equal(trip.family?.id, 'georgia');
  const left = applyCommand(trip, { type: 'set_family', family: null });
  assert.equal(left.family, null);
  assert.equal(applyCommand(left, { type: 'set_family', family: null }), left);
  const joined = applyCommand(left, { type: 'set_family', family: { id: 'x1', name: 'טיול', label: 'ב' } });
  assert.equal(joined.family?.label, 'ב');
  assert.equal(applyCommand(joined, { type: 'set_family', family: { id: 'x1', name: 'טיול', label: 'ב' } }), joined);
  assert.equal(applyCommand(joined, { type: 'set_family', family: { id: 'bad id', name: 'a', label: 'b' } }).family, null);
});

test('a broken saved family is dropped when the trip is opened', () => {
  const trip = { ...load('shira-gefen-full'), family: { id: '../x', name: 'a', label: 'b' } } as Trip;
  assert.equal(normalizeTrip(trip).family, null);
});

test('the four Georgia examples are versions of one trip, with different labels', () => {
  const georgia = listExamples().filter((e) => e.id.startsWith('georgia-') || e.id.startsWith('shira-'));
  assert.equal(georgia.length, 4);
  assert.ok(georgia.every((e) => e.family?.id === 'georgia' && e.family.name === 'גאורגיה'));
  assert.equal(new Set(georgia.map((e) => e.family!.label)).size, 4);
  const ids = new Set(georgia.map((e) => e.id));
  const others = listExamples().filter((e) => !ids.has(e.id));
  assert.ok(others.every((e) => !e.family));
});
