// "Download trip": which map tiles and photos a trip needs, and roughly how big that is.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeTrip } from '../shared/reducer';
import { estimate, photosOf, tilesFor, tripDays } from '../src/lib/offline';

const jerusalem = normalizeTrip(JSON.parse(readFileSync('examples/jerusalem-two-days-spring.json', 'utf8')).trip);

test('tiles around one place: the world coarsely, the surroundings in detail, each tile once', () => {
  const tiles = tilesFor([{ lat: 31.78, lng: 35.22 }]);
  assert.equal(new Set(tiles.map((t) => t.join('/'))).size, tiles.length);
  assert.ok(tiles.some(([z]) => z === 0), 'the whole world at the top');
  assert.ok(tiles.some(([z]) => z === 14), 'street level');
  assert.ok(Math.max(...tiles.map(([z]) => z)) <= 14, 'the map has nothing finer than 14');
  assert.equal(tiles.filter(([z]) => z === 14).length, 9);
  assert.equal(tiles.filter(([z]) => z === 11).length, 9);
});

test('places next to each other share their tiles', () => {
  const one = tilesFor([{ lat: 31.78, lng: 35.22 }]).length;
  const two = tilesFor([{ lat: 31.78, lng: 35.22 }, { lat: 31.781, lng: 35.221 }]).length;
  assert.ok(two < one * 1.2);
});

test('a place at the edge of the map does not ask for tiles that are not there', () => {
  for (const [z, x, y] of tilesFor([{ lat: 84, lng: 179.9 }, { lat: -84, lng: -179.9 }])) {
    assert.ok(x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z);
  }
});

test('a trip: every day counted, a smaller choice is smaller', () => {
  const days = tripDays(jerusalem);
  assert.deepEqual(days, [1, 2]);
  const all = estimate(jerusalem, days);
  const first = estimate(jerusalem, [1]);
  assert.ok(all.tiles > 100 && all.mb >= 1);
  assert.ok(first.tiles <= all.tiles && first.photos <= all.photos);
  assert.equal(estimate(jerusalem, []).tiles, 0);
});

test('photos: only those of the chosen days, each once', () => {
  const photos = photosOf(jerusalem, [1, 2]);
  assert.equal(new Set(photos).size, photos.length);
  assert.ok(photos.every((u) => /^https?:/.test(u)));
  assert.equal(photosOf(jerusalem, []).length, 0);
});
