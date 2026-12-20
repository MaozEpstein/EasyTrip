import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyTrip } from '../shared/reducer';
import { forLink, fromJson } from '../src/lib/share';

const wrap = (trip: unknown) => JSON.stringify({ app: 'easytrip', v: 1, title: 'בדיקה', trip });

test('a backup file opens as a trip', () => {
  const r = fromJson(wrap({ ...emptyTrip(), destination: 'פראג', daysCount: 0 }));
  assert.ok(r);
  assert.equal(r!.trip.destination, 'פראג');
  assert.equal(r!.title, 'בדיקה');
});

test('files that are not trips are refused', () => {
  assert.equal(fromJson('not json'), null);
  assert.equal(fromJson('{}'), null);
  assert.equal(fromJson(JSON.stringify({ trip: { days: 'x', places: {} } })), null);
  assert.equal(fromJson('x'.repeat(9_000_000)), null);
});

test('script-like links from outside are emptied, ordinary and photo links stay', () => {
  const t = emptyTrip();
  const raw = { ...t, places: { a: { id: 'a', name: 'a', sourceUrl: 'javascript:alert(1)', imageUrl: ' JavaScript:alert(2)', note: 'https://example.com', photo: 'data:image/png;base64,AAAA', other: 'data:text/html;base64,AAAA' } } };
  const r = fromJson(wrap(raw))!;
  const p = r.trip.places.a as unknown as Record<string, string>;
  assert.equal(p.sourceUrl, '');
  assert.equal(p.imageUrl, '');
  assert.equal(p.other, '');
  assert.equal(p.note, 'https://example.com');
  assert.equal(p.photo, 'data:image/png;base64,AAAA');
});

test('a "__proto__" key in a file does not reach the prototype', () => {
  const text = wrap({ ...emptyTrip() }).replace('"trip":{', '"trip":{"__proto__":{"polluted":true},');
  fromJson(text);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('a link leaves out insurance, diary and photos', () => {
  const t = { ...emptyTrip(), insurance: { company: 'x' } as never, diary: { '1': 'סוד' }, places: { a: { id: 'a', name: 'a', imageUrl: 'https://x/y.jpg' } as never } };
  const l = forLink(t);
  assert.equal(l.insurance, null);
  assert.deepEqual(l.diary, {});
  assert.equal(l.places.a.imageUrl, null);
  assert.equal(t.diary['1'], 'סוד', 'the original is not touched');
});
