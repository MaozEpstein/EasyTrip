import { useEffect } from 'react';
import { claimsVegan } from '../../shared/food';
import type { Command, Place, Trip } from '../../shared/types';
import { useApp } from '../store';

/**
 * Facts and photos the first lookup did not bring. The sources are free and sometimes too busy to answer:
 * "no answer" is never written down as "nothing there". The place is asked again after a pause, a few times a visit.
 */
const PAUSE_MS = 45_000;
const TRIES = 4;

/** Runs through the places one at a time, and comes back to those whose source did not answer. */
function filler(wants: (p: Place) => boolean, ask: (p: Place) => Promise<Command | null>, gapMs: number, pool: (trip: Trip) => Place[] = onBoard) {
  const tries = new Map<string, number>();
  let running = false;
  const waiting = (trip: Trip) => pool(trip).filter((p) => wants(p) && (tries.get(p.id) ?? 0) < TRIES);
  const work = async () => {
    if (running) return;
    running = true;
    try {
      for (;;) {
        // The least asked first, so one stubborn place does not hold up the others.
        const next = waiting(useApp.getState().trip).sort((a, b) => (tries.get(a.id) ?? 0) - (tries.get(b.id) ?? 0))[0];
        if (!next) break;
        tries.set(next.id, (tries.get(next.id) ?? 0) + 1);
        const answer = await ask(next).catch(() => null);
        if (answer) useApp.getState().dispatch(answer, true);
        await new Promise((r) => setTimeout(r, answer ? gapMs : PAUSE_MS));
      }
    } finally {
      running = false;
    }
  };
  return { waiting, work };
}

/** The places that are on a day and stand on their own point of the map. */
function onBoard(trip: Trip): Place[] {
  const ids = new Set(trip.days.flatMap((d) => d.stops));
  return [...ids].map((id) => trip.places[id]).filter((p): p is Place => Boolean(p) && !p.approximate && Number.isFinite(p.lat));
}

/** The mark of a vegan kitchen is needed before choosing, so waiting cards of places to eat are asked about too. */
function withFood(trip: Trip): Place[] {
  const cards = Object.values(trip.places).filter((p) => p.status === 'suggested' && p.category === 'food' && !p.approximate && Number.isFinite(p.lat));
  return [...cards, ...onBoard(trip)];
}

const getJson = async (url: string) => {
  const res = await fetch(url);
  return res.ok ? res.json() : null;
};
const at = (p: Place) => `lat=${p.lat}&lng=${p.lng}`;
const known = (p: Place) => encodeURIComponent(p.lookup ?? p.name);

/** Older trips hold empty facts from lookups that failed: without the mark of a real answer, they are asked once more. */
const empty = (d: NonNullable<Place['details']>) => !d.hours && !d.website && d.fee === null && !d.wheelchair;

/** Called vegan with no answer from the map: asked once more each visit, since the map is corrected and the search improves. */
const asked = new Set<string>();
const unconfirmed = (p: Place) => p.details?.vegan === null && !p.eats?.vegan && !asked.has(p.id) && claimsVegan(p);

// The map's search allows about a request a second.
const facts = filler(
  (p) => unconfirmed(p) || !p.details || (empty(p.details) && !p.details.checked) || (p.category === 'food' && p.details.vegan === undefined),
  async (p) => {
    const data = (await getJson(`/api/place/details?name=${known(p)}&${at(p)}`)) as { details: Place['details'] | null } | null;
    if (data?.details) asked.add(p.id);
    // A mark already learned is not wiped by a source that only says nothing about it.
    return data?.details ? { type: 'update_place', placeId: p.id, patch: { details: { ...data.details, vegan: data.details.vegan ?? p.details?.vegan ?? null } } } : null;
  },
  1300,
  withFood,
);

/**
 * Places marked "no photo" before the lookup learned to ask by the article's title and to take the sight that
 * stands right there: asked once more, and remembered in this browser so that it stays once.
 */
const AGAIN_KEY = 'autoroute-photo-again-v1';
const again = new Set<string>(JSON.parse(localStorage.getItem(AGAIN_KEY) ?? '[]') as string[]);
const retry = (p: Place) => Boolean(p.noPhoto) && !p.imageUrl && !again.has(p.id);

// A place with a photo and no word on how well known it is (a hand-built trip) is asked too: the cover goes to the best known.
const wantsPhoto = (p: Place) => (!p.imageUrl && !p.noPhoto) || (Boolean(p.imageUrl) && p.readers === undefined) || retry(p);

/** The whole trip in one request first: the source allows about ten requests a minute, and a long trip is a hundred places. */
const batched = new Set<string>();
let batchTries = 0;
async function photosAtOnce(trip: Trip): Promise<void> {
  const list = onBoard(trip).filter((p) => wantsPhoto(p) && !batched.has(p.id));
  if (!list.length) return;
  list.forEach((p) => batched.add(p.id));
  const res = await fetch('/api/place/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ places: list.map((p) => ({ id: p.id, name: p.lookup ?? p.name, lat: p.lat, lng: p.lng })) }) }).catch(() => null);
  const { found, complete } = res?.ok ? ((await res.json()) as { found: Record<string, { imageUrl: string; readers: number | null }>; complete: boolean }) : { found: {}, complete: false };
  for (const p of list) {
    const hit = found[p.id];
    if (hit) useApp.getState().dispatch({ type: 'update_place', placeId: p.id, patch: p.imageUrl ? { readers: hit.readers ?? 0 } : { imageUrl: hit.imageUrl, readers: hit.readers ?? 0 } }, true);
    else if (!complete) batched.delete(p.id);
  }
  // The source was too busy to hear the whole list: once more in a minute, before the places are asked one by one.
  if (!complete && ++batchTries < 4) {
    await new Promise((r) => setTimeout(r, 65_000));
    return photosAtOnce(useApp.getState().trip);
  }
}

const photos = filler(
  wantsPhoto,
  async (p) => {
    const data = (await getJson(`/api/place/photo?name=${known(p)}&area=${encodeURIComponent(p.area)}&${at(p)}${p.category === 'nature' ? '&nature=1' : ''}`)) as { answered: boolean; imageUrl: string | null; readers?: number | null } | null;
    if (!data?.answered) return null;
    if (retry(p)) {
      again.add(p.id);
      localStorage.setItem(AGAIN_KEY, JSON.stringify([...again].slice(-2000)));
      if (!data.imageUrl) return { type: 'update_place', placeId: p.id, patch: { noPhoto: true } };
    }
    const readers = data.readers ?? 0;
    if (p.imageUrl) return { type: 'update_place', placeId: p.id, patch: { readers } };
    return { type: 'update_place', placeId: p.id, patch: data.imageUrl ? { imageUrl: data.imageUrl, readers } : { noPhoto: true } };
  },
  // The source allows about ten requests a minute, and one place alone is one or two of them.
  8000,
);

/** Opening hours, fees, access and photos for the places on the plan, filled in quietly so the plan and the model can use them. */
export function useDetails(trip: Trip) {
  const missingFacts = facts.waiting(trip).map((p) => p.id).join();
  const missingPhotos = photos.waiting(trip).map((p) => p.id).join();
  useEffect(() => {
    if (missingFacts) void facts.work();
  }, [missingFacts]);
  useEffect(() => {
    if (missingPhotos) void photosAtOnce(useApp.getState().trip).then(() => photos.work());
  }, [missingPhotos]);
}
