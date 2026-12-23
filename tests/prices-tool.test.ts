// The assistant's price tool: it writes what is empty, says honestly where each figure is from, and keeps the traveller's own.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runTool, snapshot, type Ctx } from '../server/ai';
import { applyCommand, normalizeTrip } from '../shared/reducer';
import type { Command, Trip } from '../shared/types';

const example = () => normalizeTrip((JSON.parse(readFileSync(new URL('../examples/budapest-friends-packed.json', import.meta.url), 'utf8')) as { trip: Trip }).trip);

test('set_prices fills prices with their source, and never replaces a typed one', async () => {
  let trip = example();
  const [mine, a, b] = trip.days.flatMap((d) => d.stops).filter((id) => trip.places[id].category !== 'food');
  trip = applyCommand(trip, { type: 'set_place_price', placeId: mine, price: { amount: 5, currency: 'EUR', per: 'person' } });
  trip = applyCommand(trip, { type: 'set_budget_figure', key: 'food', figure: { amount: 150, currency: 'ILS' } });
  const sent: Command[] = [];
  const ctx = { trip, emit: (e: { type: string; command?: Command }) => void (e.type === 'command' && sent.push(e.command!)) } as unknown as Ctx;
  const out = await runTool(
    'set_prices',
    {
      places: [
        { place_id: mine, amount: 40, currency: 'EUR', per: 'person', basis: 'memory' },
        { place_id: a, amount: 14, currency: 'EUR', per: 'person', basis: 'web_search', read_on: 'matyas-templom.hu' },
        { place_id: b, amount: 0, currency: 'EUR', per: 'person', basis: 'memory' },
        { place_id: 'p_nothing', amount: 3, currency: 'EUR', per: 'person', basis: 'memory' },
      ],
      food_per_person_per_day: { amount: 30, currency: 'EUR', basis: 'memory' },
      getting_around_whole_trip: { amount: 45, currency: 'EUR', basis: 'guide', read_on: 'Wikivoyage' },
    },
    ctx,
  );
  assert.ok(!out.isError, out.content);
  const said = JSON.parse(out.content);
  assert.equal(said.written, 2);
  assert.deepEqual(said.kept_as_the_user_typed, [trip.places[mine].name]);
  assert.equal(said.food_kept_as_the_user_typed, true);
  assert.ok(said.stops_still_without_price.length > 0 && !said.stops_still_without_price.some((p: { id: string }) => [mine, a, b].includes(p.id)));
  assert.equal(ctx.trip.places[mine].price!.amount, 5);
  assert.equal(ctx.trip.places[a].price!.source, 'matyas-templom.hu');
  assert.equal(ctx.trip.places[b].price!.source, 'הערכת העוזר, לא נבדק');
  assert.equal(ctx.trip.places[b].price!.amount, 0);
  assert.match(ctx.trip.places[a].price!.checked!, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(ctx.trip.budget.figures.food!.amount, 150);
  assert.equal(ctx.trip.budget.figures.around!.source, 'Wikivoyage');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'fill_prices');
});

test('set_prices refuses nonsense, and the assistant is told which stops have no price', async () => {
  const trip = example();
  const ctx = { trip, emit: () => undefined } as unknown as Ctx;
  assert.ok((await runTool('set_prices', { places: [{ place_id: 'x', amount: 5, currency: 'EUR', per: 'person', basis: 'memory' }] }, ctx)).isError);
  assert.ok((await runTool('set_prices', { places: [{ place_id: trip.days[0].stops[0], amount: -5, currency: 'HUF', per: 'person', basis: 'memory' }] }, ctx)).isError);
  const state = snapshot(trip);
  assert.ok(state.includes('stops_without_price'));
});
