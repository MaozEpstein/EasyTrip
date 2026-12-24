import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { dayPlan } from '../shared/plan';
import { normalizeTrip } from '../shared/reducer';
import { dayTimeline, layoutTimeline } from '../shared/timeline';
import type { Trip } from '../shared/types';

const ids = readdirSync('examples').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const load = (id: string): Trip => normalizeTrip(JSON.parse(readFileSync(`examples/${id}.json`, 'utf8')).trip);

test('every example day with stops draws a timeline in which every stop appears once, in order, never overlapping on the page', () => {
  let days = 0;
  for (const id of ids) {
    const trip = load(id);
    for (let d = 1; d <= trip.daysCount; d++) {
      const plan = dayPlan(trip, d);
      const tl = dayTimeline(trip, d);
      if (!plan.stops.length || !plan.schedule) {
        assert.equal(tl, null, `${id} day ${d}`);
        continue;
      }
      days++;
      assert.ok(tl, `${id} day ${d}`);
      const stops = tl!.items.filter((i) => i.kind === 'stop');
      assert.deepEqual(stops.map((s) => s.kind === 'stop' && s.place.id), plan.stops.map((p) => p.id), `${id} day ${d}`);
      for (const it of tl!.items) assert.ok(Number.isFinite(it.s) && Number.isFinite(it.e) && it.e >= it.s, `${id} d${d} ${it.kind}`);
      const lay = layoutTimeline(tl!, 76, 58);
      let bottom = -1;
      for (const p of lay.placed) {
        assert.ok(p.top >= bottom - 0.001, `${id} d${d}: blocks overlap on the page`);
        assert.ok(p.height > 0);
        bottom = p.top + p.height;
      }
      // The clock maps forward: a later hour is never higher on the page.
      let prev = -Infinity;
      for (let m = tl!.from; m <= tl!.until; m += 30) {
        const y = lay.y(m);
        assert.ok(y >= prev - 0.001, `${id} d${d} y(${m})`);
        prev = y;
      }
    }
  }
  assert.ok(days > 20, `only ${days} days drawn`);
});

test('a stop that closes before it is reached carries a red mark', () => {
  const trip = load('budapest-friends-packed');
  const day = trip.days.find((d) => d.stops.length >= 2)!;
  const first = trip.places[day.stops[0]];
  const t: Trip = { ...trip, places: { ...trip.places, [first.id]: { ...first, details: { ...first.details, hours: 'Mo-Su 00:01-00:02' } } } };
  const stop = dayTimeline(t, day.number)!.items.find((i) => i.kind === 'stop' && i.place.id === first.id);
  assert.ok(stop && stop.kind === 'stop' && stop.problem?.level === 'closed');
});
