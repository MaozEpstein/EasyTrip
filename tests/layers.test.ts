import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAYERS, OSM_FILTER, itemsOf, noteOf } from '../shared/layers';

const el = (id: number, tags: Record<string, string>, extra: object = { lat: 47.5, lon: 19.04 }) => ({ type: 'node', id, tags, ...extra });

test('every layer but the synagogues has a map query', () => {
  for (const l of LAYERS) if (l.id !== 'jewish' && l.id !== 'sights') assert.ok(OSM_FILTER[l.id as keyof typeof OSM_FILTER], l.id);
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

test('the new layers read their kinds from the map tags', () => {
  assert.equal(noteOf('market', { amenity: 'marketplace' }), 'שוק');
  assert.equal(noteOf('market', { shop: 'mall' }), 'קניון');
  assert.equal(noteOf('transit', { railway: 'station', station: 'subway' }), 'מטרו');
  assert.equal(noteOf('transit', { railway: 'tram_stop' }), 'חשמלית');
  assert.equal(noteOf('bus', { route_ref: '5;7' }), 'קווים: 5, 7');
  assert.equal(noteOf('trailwater', { natural: 'spring', drinking_water: 'yes' }), 'מעיין · מים לשתייה');
  assert.match(noteOf('trailwater', { amenity: 'water_point' })!, /לוודא/);
});

test('every layer has one or more queries, and the sights are served by their own route', () => {
  for (const l of LAYERS) if (l.id !== 'jewish' && l.id !== 'sights') assert.ok(Array.isArray(OSM_FILTER[l.id as keyof typeof OSM_FILTER]) && OSM_FILTER[l.id as keyof typeof OSM_FILTER].length > 0, l.id);
});

test('kosher: only the map\'s own kosher mark counts, never a vegan one, and the note says it was not checked', () => {
  const items = itemsOf('kosher', [el(1, { name: 'Cafe K', 'diet:kosher': 'only', amenity: 'cafe' }), el(2, { name: 'Maybe', 'diet:kosher': 'yes', amenity: 'restaurant' }), el(3, { 'diet:kosher': 'only', amenity: 'cafe' })]);
  assert.equal(items.length, 2);
  assert.match(items[0].note!, /לא נבדק/);
  assert.ok(OSM_FILTER.kosher.every((f) => f.includes('diet:kosher') && !f.includes('vegan')));
});

import { openNow } from '../shared/openNow';
const at = (day: number, h: number, m = 0) => new Date(2026, 11, 20 + day, h, m); // 20 Dec 2026 is a Sunday
test('open now: plain hours are read, and anything odd is "unknown", never a guess', () => {
  assert.equal(openNow('Mo-Fr 09:00-18:00', at(1, 10)), true);
  assert.equal(openNow('Mo-Fr 09:00-18:00', at(1, 19)), false);
  assert.equal(openNow('Mo-Fr 09:00-18:00', at(0, 10)), false);
  assert.equal(openNow('Mo-Th 09:00-20:00; Fr 09:00-14:00; Sa,Su off', at(5, 15)), false);
  assert.equal(openNow('Mo-Su 10:00-12:00,14:00-18:00', at(2, 13)), false);
  assert.equal(openNow('Mo-Su 10:00-12:00,14:00-18:00', at(2, 15)), true);
  assert.equal(openNow('24/7', at(3, 3)), true);
  assert.equal(openNow('Fr-Sa 20:00-02:00', at(6, 1)), true); // Saturday 01:00 is still Friday's night
  assert.equal(openNow('Mo-Fr 09:00-18:00; PH off', at(1, 10)), true);
  assert.equal(openNow('Apr-Oct Mo-Fr 09:00-18:00', at(1, 10)), null);
  assert.equal(openNow('sunrise-sunset', at(1, 10)), null);
  assert.equal(openNow(null), null);
});

import { applyCommand, emptyTrip } from '../shared/reducer';
test('a place from a layer joins the chosen day as a stop', () => {
  const place = { id: 'n_x', name: 'X', area: '', category: 'food' as const, description: '', durationMinutes: null, lat: 1, lng: 1, imageUrl: null, sourceUrl: null, status: 'suggested' as const, custom: true };
  let trip = applyCommand(emptyTrip(), { type: 'set_trip', destination: 'פראג', daysCount: 2 } as never);
  trip = applyCommand(trip, { type: 'show_suggestions', places: [place], replace: false });
  trip = applyCommand(trip, { type: 'assign', placeId: 'n_x', day: 2 });
  assert.equal(trip.places.n_x.status, 'in_trip');
  assert.deepEqual(trip.days.find((d) => d.number === 2)?.stops, ['n_x']);
});
