// Search inside the trip: what it finds, in what order, and what it leaves out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeTrip } from '../shared/reducer';
import { grouped, marked, searchTrip } from '../shared/search';
import type { Trip } from '../shared/types';

const example = () => normalizeTrip((JSON.parse(readFileSync(new URL('../examples/budapest-friends-packed.json', import.meta.url), 'utf8')) as { trip: Trip }).trip);

test('a stop is found by its Hebrew name and by the name maps know it by, with its day and place in it', () => {
  const trip = example();
  const stop = trip.places[trip.days[1].stops[2]];
  const byName = searchTrip(trip, stop.name.slice(0, 4));
  const hit = byName.find((h) => h.id === stop.id);
  assert.ok(hit, 'found by name');
  assert.equal(hit.kind, 'stop');
  assert.equal(hit.day, 2);
  assert.ok(hit.order && hit.order >= 1);
  const withLookup = Object.values(trip.places).find((p) => p.lookup && /^[a-z]/i.test(p.lookup) && trip.days.some((d) => d.stops.includes(p.id)))!;
  assert.ok(searchTrip(trip, withLookup.lookup!.split(' ')[0].toUpperCase()).some((h) => h.id === withLookup.id), 'found by lookup name, any case');
});

test('nothing typed and no filter: nothing listed; rejected places never come up', () => {
  const trip = example();
  assert.deepEqual(searchTrip(trip, '  '), []);
  const id = trip.days[0].stops[0];
  const name = trip.places[id].name;
  trip.days[0].stops = trip.days[0].stops.slice(1);
  trip.places[id].status = 'rejected';
  assert.ok(!searchTrip(trip, name).some((h) => h.id === id));
});

test('waiting cards, backups, notes, stays, arrangements and the diary each land in their group', () => {
  const trip = example();
  const id = trip.days[0].stops.at(-1)!;
  trip.days[0].stops = trip.days[0].stops.slice(0, -1);
  Object.assign(trip.places[id], { status: 'suggested', name: 'גן הוורדים הסודי' });
  const spare = trip.days[1].stops.at(-1)!;
  trip.days[1].stops = trip.days[1].stops.slice(0, -1);
  Object.assign(trip.places[spare], { status: 'suggested', backupDay: 2, name: 'מוזיאון הגשם' });
  trip.places[trip.days[2].stops[0]].note = 'להזמין כרטיסים שבוע מראש, קופה סגורה בימי שני';
  trip.logistics = [{ id: 'l1', kind: 'car', title: 'השכרת רכב', detail: 'איסוף בשדה, אישור 55871', link: null, day: 1 }];
  trip.diary = { '3': 'ירד גשם כל הבוקר אז ישבנו בקפה עם שטרודל' };

  assert.equal(searchTrip(trip, 'ורדים')[0].kind, 'suggestion');
  const backup = searchTrip(trip, 'מוזיאון הגשם')[0];
  assert.equal(backup.kind, 'backup');
  assert.equal(backup.day, 2);
  const note = searchTrip(trip, 'קופה סגורה')[0];
  assert.equal(note.kind, 'note');
  assert.ok(note.snippet?.includes('קופה'));
  assert.equal(searchTrip(trip, '55871')[0].kind, 'logistics');
  const diary = searchTrip(trip, 'שטרודל')[0];
  assert.equal(diary.kind, 'diary');
  assert.equal(diary.day, 3);
  const groups = grouped(searchTrip(trip, 'גשם')).map((g) => g.id);
  assert.deepEqual(groups, ['days', 'notes']);
});

test('filters narrow to places: only food, only what is not on a day yet', () => {
  const trip = example();
  const food = searchTrip(trip, '', ['food']);
  assert.ok(food.length > 0 && food.every((h) => h.place?.category === 'food'));
  const id = trip.days[0].stops.at(-1)!;
  trip.days[0].stops = trip.days[0].stops.slice(0, -1);
  trip.places[id].status = 'suggested';
  const waiting = searchTrip(trip, '', ['unplaced']);
  assert.ok(waiting.some((h) => h.id === id) && waiting.every((h) => h.kind !== 'stop'));
});

test('a name that starts with the words comes before one that only holds them', () => {
  const trip = example();
  const [a, b] = trip.days[0].stops;
  trip.places[a].name = 'הגשר הישן';
  trip.places[b].name = 'שוק ליד הגשר';
  const hits = searchTrip(trip, 'הגשר');
  assert.equal(hits[0].id, a);
  assert.ok(hits.some((h) => h.id === b));
});

test('the found part of a name is marked for bold type', () => {
  assert.deepEqual(marked('New York Café', 'york'), [['New ', false], ['York', true], [' Café', false]]);
  assert.deepEqual(marked('גבעת בודה', ''), [['גבעת בודה', false]]);
});
