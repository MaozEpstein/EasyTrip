// The ready-made trips in examples/, shared by the server and by the static demo build (scripts/build-pages.ts).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { EXAMPLE_STYLES } from '../shared/examples';
import { normalizeTrip } from '../shared/reducer';
import type { Trip } from '../shared/types';

export const EXAMPLES_DIR = path.resolve(process.cwd(), 'examples');

/** What each day holds, so a list can be read before a trip is opened. */
export const outlineOf = (trip: Trip) =>
  trip.days.map((d) => ({
    day: d.number,
    title: d.title || d.base?.name || '',
    stops: d.stops.flatMap((pid) => {
      const p = trip.places[pid];
      return p ? [{ name: p.name, priority: p.priority ?? null, note: p.note ?? null, image: p.imageUrl ?? null }] : [];
    }),
  }));

export const readExample = (id: string, dir = EXAMPLES_DIR) => {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  try {
    return JSON.parse(readFileSync(path.join(dir, `${id}.json`), 'utf8')) as { title: string; description: string; countries?: string[]; styles?: string[]; trip: Trip };
  } catch {
    return null;
  }
};

/** The list shown on the welcome page and in the examples window. */
export function listExamples(dir = EXAMPLES_DIR) {
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^[a-z0-9-]+\.json$/.test(f)) : [];
  return files.flatMap((f) => {
    const id = f.slice(0, -5);
    const e = readExample(id, dir);
    if (!e) return [];
    const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 60).slice(0, max) : []);
    // A photo for the card and three names to read: the stops in day order, the ones that must be done first.
    const stops = e.trip.days.flatMap((d) => d.stops.flatMap((pid) => (e.trip.places[pid] ? [e.trip.places[pid]] : [])));
    const cover = stops.find((p) => p.imageUrl)?.imageUrl ?? null;
    const highlights = [...stops.filter((p) => p.priority === 'must'), ...stops.filter((p) => p.priority !== 'must')].slice(0, 3).map((p) => p.name);
    return [{ id, cover, highlights, title: e.title, description: e.description, countries: strings(e.countries, 12), styles: strings(e.styles, 12).filter((x) => EXAMPLE_STYLES.some((s) => s.id === x)), days: e.trip.daysCount, places: Object.keys(e.trip.places).length, outline: outlineOf(e.trip) }];
  });
}

/** One example, as the app opens it; null when there is none by that id. */
export function exampleTrip(id: string, dir = EXAMPLES_DIR) {
  const e = readExample(id, dir);
  return e ? { trip: normalizeTrip({ ...e.trip, title: e.trip.title || e.title }) } : null;
}
