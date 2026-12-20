// The ready-made trips must stay healthy: every one opens, and nothing in it points at something that is not there.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { normalizeTrip } from '../shared/reducer';

const dir = path.resolve('examples');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

test('there are examples to test', () => assert.ok(files.length >= 3));

for (const f of files) {
  const data = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  test(`${f}: opens and holds together`, () => {
    assert.equal(typeof data.title, 'string');
    assert.ok(data.title.length > 0);
    const trip = normalizeTrip(data.trip);
    assert.equal(trip.days.length, trip.daysCount, 'daysCount matches the days');
    for (const d of trip.days) {
      for (const id of d.stops) assert.ok(trip.places[id], `day ${d.number} stop ${id} exists`);
    }
    for (const [id, p] of Object.entries(trip.places)) {
      assert.equal(p.id, id, `place key ${id} matches its id`);
      assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng), `${p.name} has coordinates`);
    }
  });
  test(`${f}: no stop is on two days`, () => {
    const trip = normalizeTrip(data.trip);
    const seen = new Set<string>();
    for (const d of trip.days) for (const id of d.stops) {
      assert.ok(!seen.has(id), `${id} appears twice`);
      seen.add(id);
    }
  });
  test(`${f}: links are web links and nothing private is inside`, () => {
    const text = JSON.stringify(data);
    assert.ok(!/javascript:/i.test(text));
    assert.ok(!/"insurance":\s*\{/.test(text), 'no insurance policy');
    assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(text), 'no API key');
    for (const m of text.matchAll(/"(?:imageUrl|sourceUrl)":\s*"([^"]+)"/g)) assert.match(m[1], /^https?:\/\//);
  });
}
