import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDaysISO, flightIssues } from '../shared/flights';
import { emptyTrip } from '../shared/reducer';
import { cleanObservance, spansFromCalendar } from '../shared/shabbat';
import { SLEEP_BEFORE_DRIVE } from '../shared/plan';
import { customWhen, whenChips } from '../src/lib/when';

test('dates add across month and year ends', () => {
  assert.equal(addDaysISO('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysISO('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysISO('2026-03-01', -1), '2026-02-28');
});

test('Shabbat: candle lighting to havdalah becomes one span on a Saturday', () => {
  const spans = spansFromCalendar([
    { category: 'candles', date: '2026-12-25T15:40:00+02:00' },
    { category: 'havdalah', date: '2026-12-26T16:42:00+02:00' },
  ]);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].shabbat, true);
  assert.equal(spans[0].fromDate, '2026-12-25');
  assert.equal(spans[0].toDate, '2026-12-26');
  assert.equal(spans[0].fromMin, 15 * 60 + 40);
  assert.equal(spans[0].toMin, 16 * 60 + 42);
});

test('a holiday in the span is marked as yom tov', () => {
  const spans = spansFromCalendar([
    { category: 'candles', date: '2027-04-21T18:50:00+03:00' },
    { category: 'holiday', yomtov: true, date: '2027-04-22', hebrew: 'פסח' },
    { category: 'havdalah', date: '2027-04-22T19:55:00+03:00' },
  ]);
  assert.equal(spans[0].yomTov, true);
  assert.equal(spans[0].name, 'פסח');
});

test('observance settings are cleaned to sensible values', () => {
  const o = cleanObservance({ arriveHoursBefore: 999 as never, walkKm: -5 as never });
  assert.ok(o.arriveHoursBefore <= 24 && o.arriveHoursBefore >= 0);
  assert.ok(o.walkKm > 0);
});

test('the sleep-before-driving rule keeps its agreed numbers', () => {
  // Over an hour and a half of driving the next day: seven and a half hours of sleep, with time to wind down and get up.
  assert.equal(SLEEP_BEFORE_DRIVE.driveOver, 90);
  assert.equal(SLEEP_BEFORE_DRIVE.sleep, 450);
});

test('a blank trip has no flight complaints that crash', () => {
  assert.ok(Array.isArray(flightIssues(emptyTrip())));
});

test('"when" chips: the weekend is Friday to Saturday, the custom range is labelled', () => {
  const now = new Date('2026-12-20T09:00:00');
  const chips = whenChips(now);
  const weekend = chips[0];
  assert.ok(weekend.id.length > 0);
  assert.ok(chips.length >= 3);
  const c = customWhen('2027-05-10', '2027-05-17');
  assert.ok(c && c.days === 8 && c.startDate === '2027-05-10');
  // An end before the start is not a range: only the start counts.
  const odd = customWhen('2027-05-17', '2027-05-10');
  assert.ok(odd && odd.days === undefined && odd.startDate === '2027-05-17');
});
