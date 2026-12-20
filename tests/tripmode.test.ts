import assert from 'node:assert/strict';
import { test } from 'node:test';

const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
  window: Object.assign(globalThis, {}),
});
const { useApp } = await import('../src/store');
const { emptyTrip, applyCommand } = await import('../shared/reducer');
const { todayOf } = await import('../src/lib/today');

const dated = () => applyCommand(applyCommand(emptyTrip(), { type: 'set_trip', destination: 'פראג', daysCount: 4 } as never), { type: 'set_trip', startDate: '2027-05-10' } as never);

test('today is found inside a dated trip and nowhere else', () => {
  const t = dated();
  assert.equal(todayOf(t, new Date(2027, 4, 10, 9)), 1);
  assert.equal(todayOf(t, new Date(2027, 4, 12, 23, 30)), 3);
  assert.equal(todayOf(t, new Date(2027, 4, 14)), null);
  assert.equal(todayOf(t, new Date(2027, 4, 9)), null);
  assert.equal(todayOf(emptyTrip(), new Date()), null);
});

test('trip mode: enter, switch day, tick stops off and on, leave', () => {
  useApp.setState({ trip: dated(), tripMode: null });
  const s = () => useApp.getState();
  s().enterTripMode(2);
  assert.deepEqual(s().tripMode, { day: 2, done: [] });
  assert.deepEqual(s().shownDays, [2]);
  s().toggleDone('a');
  s().toggleDone('b');
  s().toggleDone('a');
  assert.deepEqual(s().tripMode?.done, ['b']);
  s().setTripDay(3);
  assert.equal(s().tripMode?.day, 3);
  s().exitTripMode();
  assert.equal(s().tripMode, null);
  assert.equal(s().shownDays, null);
});

test('opening another trip leaves trip mode', () => {
  useApp.setState({ trip: dated() });
  useApp.getState().enterTripMode(1);
  useApp.getState().loadExample(emptyTrip());
  assert.equal(useApp.getState().tripMode, null);
});

test('"around me" layers all start closed, open one by one, and close when the trip screen is left', () => {
  useApp.setState({ trip: dated(), tripMode: null, nearbyOn: [] });
  const s = () => useApp.getState();
  assert.deepEqual(s().nearbyOn, []);
  s().enterTripMode(1);
  s().toggleLayer('vegan');
  s().toggleLayer('parking');
  assert.deepEqual(s().nearbyOn, ['vegan', 'parking']);
  s().toggleLayer('vegan');
  assert.deepEqual(s().nearbyOn, ['parking']);
  s().exitTripMode();
  assert.deepEqual(s().nearbyOn, []);
});

test('on the map, the Shabbat range, the bases and the suggestions start hidden', async () => {
  const { DEFAULT_MAP_HIDDEN } = await import('../src/store');
  assert.deepEqual([...DEFAULT_MAP_HIDDEN].sort(), ['bases', 'suggestions', 'walk']);
});
