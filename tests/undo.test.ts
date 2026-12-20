// Undo and redo of changes to the trip, tested on the real store with a stand-in for the browser's storage.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const mem = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
  window: Object.assign(globalThis, {}),
});
const { useApp } = await import('../src/store');
const { emptyTrip } = await import('../shared/reducer');

const reset = () => useApp.setState({ trip: emptyTrip(), past: [], future: [], busy: false });
const days = () => useApp.getState().trip.daysCount;

test('a change by hand can be undone and redone', () => {
  reset();
  const { dispatch, undoEdit, redoEdit } = useApp.getState();
  dispatch({ type: 'set_trip', destination: 'רומא', daysCount: 3 } as never);
  assert.equal(days(), 3);
  undoEdit();
  assert.equal(days(), 0);
  redoEdit();
  assert.equal(days(), 3);
});

test('background changes (photos, details) are not steps', () => {
  reset();
  const { dispatch } = useApp.getState();
  dispatch({ type: 'set_trip', destination: 'רומא', daysCount: 2 } as never);
  const steps = useApp.getState().past.length;
  dispatch({ type: 'update_place', placeId: 'nobody', patch: { imageUrl: 'https://x/y.jpg' } } as never, true);
  assert.equal(useApp.getState().past.length, steps);
});

test('a new change after undo clears what could be redone', () => {
  reset();
  const s = () => useApp.getState();
  s().dispatch({ type: 'set_trip', destination: 'רומא', daysCount: 2 } as never);
  s().undoEdit();
  assert.equal(s().future.length, 1);
  s().dispatch({ type: 'set_trip', destination: 'פראג', daysCount: 4 } as never);
  assert.equal(s().future.length, 0);
});

test('undo does nothing when there is nothing to go back to, or while the assistant is working', () => {
  reset();
  useApp.getState().undoEdit();
  assert.equal(days(), 0);
  useApp.getState().dispatch({ type: 'set_trip', destination: 'רומא', daysCount: 2 } as never);
  useApp.setState({ busy: true });
  useApp.getState().undoEdit();
  assert.equal(days(), 2);
  useApp.setState({ busy: false });
});

test('the history is capped', () => {
  reset();
  for (let i = 0; i < 80; i++) useApp.getState().dispatch({ type: 'set_trip', destination: `d${i}`, daysCount: (i % 5) + 1 } as never);
  assert.ok(useApp.getState().past.length <= 40);
});

test('several steps back at once, and forward again one by one', async () => {
  reset();
  const { stepName } = await import('../src/store');
  const s = () => useApp.getState();
  const pause = () => new Promise((r) => setTimeout(r, 750)); // changes of one kind within 0.7 s count as one
  s().dispatch({ type: 'set_trip', destination: 'רומא', daysCount: 2 } as never);
  await pause();
  s().dispatch({ type: 'set_trip', daysCount: 3 } as never);
  await pause();
  s().dispatch({ type: 'set_trip', daysCount: 4 } as never);
  assert.equal(days(), 4);
  assert.equal(s().past.length, 3);
  assert.equal(stepName(s().past[2]), 'שינוי פרטי הטיול');
  s().undoMany(2);
  assert.equal(days(), 2);
  assert.equal(s().past.length, 1);
  s().redoEdit();
  assert.equal(days(), 3);
  s().redoEdit();
  assert.equal(days(), 4);
  s().undoMany(99);
  assert.equal(days(), 0);
  assert.equal(s().past.length, 0);
});
