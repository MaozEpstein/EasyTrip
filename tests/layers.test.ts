import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAYERS, OSM_FILTER, itemsOf, noteOf } from '../shared/layers';

const el = (id: number, tags: Record<string, string>, extra: object = { lat: 47.5, lon: 19.04 }) => ({ type: 'node', id, tags, ...extra });

test('every layer but the synagogues has a map query', () => {
  for (const l of LAYERS) if (l.id !== 'jewish') assert.ok(OSM_FILTER[l.id as keyof typeof OSM_FILTER], l.id);
});

test('a vegan place is told apart: vegan only, or with vegan options; one with no name is dropped', () => {
  const items = itemsOf('vegan', [el(1, { name: 'Leaf', 'diet:vegan': 'only', amenity: 'restaurant' }), el(2, { name: 'Mixed', 'diet:vegan': 'yes', amenity: 'cafe' }), el(3, { 'diet:vegan': 'only', amenity: 'cafe' })]);
  assert.equal(items.length, 2);
  assert.equal(items[0].note, 'טבעוני בלבד');
  assert.equal(items[1].note, 'יש אפשרויות טבעוניות');
});

test('a way is placed by its centre, and an element with no place is dropped', () => {
  const items = itemsOf('parking', [el(1, { amenity: 'parking', parking: 'underground', fee: 'yes', capacity: '120' }, { center: { lat: 47.6, lon: 19.1 } }), el(2, { amenity: 'parking' }, {})]);
  assert.equal(items.length, 1);
  assert.equal(items[0].lat, 47.6);
  assert.equal(items[0].note, 'חניון תת-קרקעי · בתשלום · 120 מקומות');
});

test('names fall back to a plain Hebrew word, and ids never clash across layers', () => {
  const a = itemsOf('toilets', [el(7, { amenity: 'toilets' })])[0];
  const b = itemsOf('water', [el(7, { amenity: 'drinking_water' })])[0];
  assert.equal(a.name, 'שירותים ציבוריים');
  assert.notEqual(a.id, b.id);
});

test('notes stay short and carry the hours when the map has them', () => {
  assert.equal(noteOf('pharmacy', { opening_hours: 'Mo-Fr 08:00-20:00' }), 'שעות: Mo-Fr 08:00-20:00');
  assert.equal(noteOf('atm', {}), null);
  assert.equal(noteOf('pharmacy', { opening_hours: 'x'.repeat(200) }), null);
});
