import type { Trip } from './types';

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
