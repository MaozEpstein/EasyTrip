// The budget: what is summed, what is listed as missing, and that a figure the traveller typed is never replaced.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { budgetOf, peopleOf, turn } from '../shared/budget';
import { applyCommand, normalizeTrip } from '../shared/reducer';
import type { Trip } from '../shared/types';

const load = (name: string) => normalizeTrip((JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8')) as { trip: Trip }).trip);
const RATES = { EUR: 1, USD: 1.1, ILS: 4, GBP: 0.8 };

test('an old trip with no budget opens with an empty one, and nothing is invented', () => {
  const trip = load('budapest-friends-packed');
  assert.deepEqual(trip.budget, { currency: 'ILS', ceiling: null, figures: {}, expenses: [] });
  const view = budgetOf(trip, RATES);
  assert.ok(view.missing.some((l) => l.id === 'flights'));
  assert.ok(view.missing.some((l) => l.id === 'food'));
  // Every sight is listed, and with no price none adds to the total.
  const sights = view.byKind.sights;
  assert.ok(sights.lines.length > 5 && sights.amount === 0 && sights.missing === sights.lines.length);
  assert.ok(!sights.lines.some((l) => trip.places[(l.edit as { place: string }).place].category === 'food'), 'places to eat are not sights');
});

test('figures are multiplied by people and days, and turned into the budget currency', () => {
  let trip = load('budapest-friends-packed');
  const people = peopleOf(trip);
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'food', figure: { amount: 30, currency: 'EUR' } });
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'flights', figure: { amount: 1800, currency: 'ILS' } });
  const view = budgetOf(trip, RATES);
  assert.equal(view.byKind.food.amount, 30 * people * trip.daysCount * 4);
  assert.equal(view.byKind.flights.amount, 1800);
  assert.equal(view.perPerson, view.total / people);
  assert.equal(turn(100, 'USD', 'ILS', RATES)!.toFixed(2), ((100 / 1.1) * 4).toFixed(2));
});

test('an entry price counts for everyone, a price for all counts once, free counts as known', () => {
  let trip = load('budapest-friends-packed');
  const people = peopleOf(trip);
  const [a, b, c] = trip.days.flatMap((d) => d.stops).filter((id) => trip.places[id].category !== 'food');
  trip = applyCommand(trip, { type: 'set_place_price', placeId: a, price: { amount: 10, currency: 'EUR', per: 'person' } });
  trip = applyCommand(trip, { type: 'set_place_price', placeId: b, price: { amount: 50, currency: 'EUR', per: 'all' } });
  trip = applyCommand(trip, { type: 'set_place_price', placeId: c, price: { amount: 0, currency: 'EUR', per: 'person' } });
  const view = budgetOf(trip, RATES);
  assert.equal(view.byKind.sights.amount, (10 * people + 50) * 4);
  assert.equal(view.byKind.sights.missing, view.byKind.sights.lines.length - 3);
});

test("the assistant's pass fills what is empty and leaves what the traveller typed", () => {
  let trip = load('budapest-friends-packed');
  const [mine, open] = trip.days.flatMap((d) => d.stops).filter((id) => trip.places[id].category !== 'food');
  trip = applyCommand(trip, { type: 'set_place_price', placeId: mine, price: { amount: 7, currency: 'EUR', per: 'person' } });
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'food', figure: { amount: 200, currency: 'ILS' } });
  trip = applyCommand(trip, {
    type: 'fill_prices',
    checked: '2026-12-23',
    places: [
      { placeId: mine, amount: 99, currency: 'EUR', per: 'person', source: 'official site' },
      { placeId: open, amount: 12, currency: 'EUR', per: 'person', source: 'official site' },
      { placeId: 'nope', amount: 5, currency: 'EUR', per: 'person', source: 'x' },
    ],
    figures: { food: { amount: 1, currency: 'EUR', source: 'guess' }, around: { amount: 60, currency: 'EUR', source: 'BKK passes' } },
  });
  assert.equal(trip.places[mine].price!.amount, 7);
  assert.equal(trip.places[mine].price!.by, 'user');
  assert.deepEqual(trip.places[open].price, { amount: 12, currency: 'EUR', per: 'person', by: 'assistant', source: 'official site', checked: '2026-12-23' });
  assert.equal(trip.budget.figures.food!.amount, 200);
  assert.equal(trip.budget.figures.around!.by, 'assistant');
  // Clearing the typed figure lets the next pass in.
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'food', figure: null });
  trip = applyCommand(trip, { type: 'fill_prices', checked: '2026-12-23', places: [], figures: { food: { amount: 35, currency: 'EUR', source: 'guide' } } });
  assert.equal(trip.budget.figures.food!.amount, 35);
});

test('open nights are estimated from the nightly range, booked ones by their price', () => {
  const trip = load('vienna-hungary-family');
  const view = budgetOf(trip, RATES);
  const open = view.lines.find((l) => l.id.startsWith('lodging-open'));
  const booked = view.lines.filter((l) => l.id.startsWith('stay:'));
  assert.ok(open || booked.length, 'lodging is listed');
  if (open?.cost) assert.equal(open.origin, 'app');
  for (const l of booked) assert.ok(l.origin === 'booked' || l.origin === 'none');
  // A typed nightly price replaces the estimate.
  const typed = budgetOf(applyCommand(trip, { type: 'set_budget_figure', key: 'lodging', figure: { amount: 90, currency: 'EUR' } }), RATES).lines.find((l) => l.id.startsWith('lodging-open'));
  if (open) assert.equal(typed!.origin, 'user');
});

test('planned expenses join the estimate, paid ones are counted as spent, by day', () => {
  let trip = load('budapest-friends-packed');
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'e1', title: 'ביטוח נסיעות', amount: 300, currency: 'ILS', kind: 'other', day: null, paid: false } });
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'e2', title: 'מונית מהשדה', amount: 25, currency: 'EUR', kind: 'around', day: 1, paid: true } });
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'e3', title: 'ארוחת ערב', amount: 40, currency: 'EUR', kind: 'food', day: 1, paid: true } });
  let view = budgetOf(trip, RATES);
  assert.equal(view.byKind.other.amount, 300);
  assert.equal(view.spent.total, 65 * 4);
  assert.equal(view.spent.byDay['1'], 65 * 4);
  assert.equal(view.spent.byKind.food, 160);
  assert.equal(view.byKind.around.planned, 0, 'a paid expense is not part of the estimate');
  assert.equal(view.total, view.planned + view.spent.total, 'total is planned plus paid');
  // The same id edits, it does not add; a broken one is refused.
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'e3', title: 'ארוחת ערב', amount: 50, currency: 'EUR', kind: 'food', day: 1, paid: true } });
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'e4', title: '  ', amount: -5, currency: 'EUR', kind: 'food', day: 1, paid: true } });
  assert.equal(trip.budget.expenses.length, 3);
  trip = applyCommand(trip, { type: 'remove_expense', id: 'e2' });
  view = budgetOf(trip, RATES);
  assert.equal(view.spent.total, 200);
});

test('the ceiling is compared, never enforced; with no rates other currencies are left out and said', () => {
  let trip = load('budapest-friends-packed');
  trip = applyCommand(trip, { type: 'set_budget', ceiling: 1000, currency: 'ILS' });
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'flights', figure: { amount: 1800, currency: 'ILS' } });
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'around', figure: { amount: 50, currency: 'EUR' } });
  const view = budgetOf(trip, null);
  assert.equal(view.left, -800);
  assert.equal(view.total, 1800);
  assert.deepEqual(view.unturned.map((l) => l.id), ['around']);
  assert.equal(applyCommand(trip, { type: 'set_budget', ceiling: null }).budget.ceiling, null);
});

test('a trip by road has no flights line; an empty trip has no lines', () => {
  assert.ok(!budgetOf(load('israel-desert-friends'), RATES).lines.some((l) => l.kind === 'flights'));
  assert.equal(budgetOf(normalizeTrip({} as Trip), RATES).lines.length, 0);
});

test('what is paid on food or getting around comes out of that estimate, never on top of it', () => {
  let trip = load('budapest-friends-packed');
  trip = applyCommand(trip, { type: 'set_budget', currency: 'ILS' });
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'food', figure: { amount: 100, currency: 'ILS' } });
  const before = budgetOf(trip, RATES);
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'f1', title: 'קפה', amount: 30, currency: 'ILS', kind: 'food', day: 1, paid: true } });
  const after = budgetOf(trip, RATES);
  assert.equal(Math.round(after.total), Math.round(before.total), 'a coffee inside the food estimate changes nothing');
  assert.equal(after.spent.total, 30);
  // Paying more than the pool: the total grows only by the excess.
  trip = applyCommand(trip, { type: 'set_expense', expense: { id: 'f2', title: 'ארוחה גדולה', amount: 1e6, currency: 'ILS', kind: 'food', day: 1, paid: true } });
  const big = budgetOf(trip, RATES);
  assert.equal(big.byKind.food.planned, 0);
  assert.equal(Math.round(big.total), Math.round(before.total - before.byKind.food.planned + 1e6 + 30));
});

test('open nights get a nightly price per stretch, and a stretch keeps its own', () => {
  let trip = load('vienna-hungary-family');
  const lines = (t: typeof trip) => budgetOf(t, RATES).lines.filter((l) => l.id.startsWith('lodging-open'));
  const before = lines(trip);
  if (before.length < 2) return; // this trip has a single stretch: nothing to split
  const slot = before[0].edit && 'figure' in before[0].edit ? before[0].edit.slot! : 0;
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'lodging', slot, figure: { amount: 200, currency: 'EUR' } });
  const after = lines(trip);
  assert.equal(after[0].origin, 'user');
  assert.equal(after[0].unit!.amount, 200);
  assert.notEqual(after[1].unit?.amount, 200, 'the other stretch is untouched');
  // A slot that is not a night of the trip is refused; null removes it.
  assert.equal(applyCommand(trip, { type: 'set_budget_figure', key: 'lodging', slot: 999, figure: { amount: 5, currency: 'EUR' } }), trip);
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'lodging', slot, figure: null });
  assert.equal(lines(trip)[0].origin, before[0].origin);
});
