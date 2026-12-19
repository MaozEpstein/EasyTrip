import { byRoad } from './flights';
import type { Trip } from './types';

/** Where the trip begins, before its first day, or where it ends, after its last. */
export interface TripEnd {
  id: 'end:arrival' | 'end:departure';
  kind: 'arrival' | 'departure';
  /** The trip sets out by road and not on a flight. */
  road: boolean;
  /** What happens there: "נחיתה". */
  label: string;
  name: string;
  /** The hour of the flight there, when it is known. */
  time: string | null;
  lat: number | null;
  lng: number | null;
}

/** The two ends of the trip, the known ones only. */
export function tripEnds(trip: Trip): { start: TripEnd | null; end: TripEnd | null } {
  const road = byRoad(trip);
  const of = (kind: TripEnd['kind']): TripEnd | null => {
    const at = trip[kind];
    if (!at) return null;
    const first = kind === 'arrival';
    return {
      id: `end:${kind}`,
      kind,
      road,
      label: road ? (first ? 'יציאה' : 'סיום') : first ? 'נחיתה' : 'המראה',
      name: at.name,
      time: first ? trip.landingTime : trip.takeoffTime,
      lat: at.lat,
      lng: at.lng,
    };
  };
  return { start: of('arrival'), end: of('departure') };
}
