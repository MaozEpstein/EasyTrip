// "Why it suits you": what the app itself can say about a suggested place, from the trip as it stands.
// Short, checked facts only (it is near where you sleep, it is of a kind you asked for, a day has room for it);
// the assistant's own sentence, when it gave one, is kept on the place and shown beside these.
import { haversineKm } from './geo';
import { dayCapacity } from './plan';
import type { InterestId, Place, Trip } from './types';

export interface FitReason {
  kind: 'must' | 'interest' | 'near' | 'room' | 'known';
  text: string;
}

const WANTED: Record<Place['category'], { ids: InterestId[]; word: string }> = {
  nature: { ids: ['nature', 'hiking', 'beach'], word: 'טבע' },
  culture: { ids: ['culture'], word: 'תרבות' },
  food: { ids: ['food'], word: 'אוכל' },
  city: { ids: ['city', 'shopping'], word: 'עיר' },
  lodging: { ids: [], word: '' },
};

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The days this place stands nearest to: those of the nearest base. */
function homeDays(trip: Trip, place: Place): number[] {
  const bases = trip.days.filter((d) => d.base?.lat != null && d.base.lng != null);
  if (!bases.length) return trip.days.map((d) => d.number);
  const nearest = bases.map((d) => ({ d, km: haversineKm(place, { lat: d.base!.lat!, lng: d.base!.lng! }) })).sort((a, b) => a.km - b.km)[0];
  return bases.filter((d) => d.base!.name === nearest.d.base!.name).map((d) => d.number);
}

/** Up to `max` reasons, the strongest first. Empty when there is nothing true to say. */
export function fitReasons(trip: Trip, place: Place, max = 2): FitReason[] {
  const out: FitReason[] = [];
  const days = homeDays(trip, place);

  const names = [plain(place.name), plain(place.lookup ?? '')].filter((n) => n.length >= 3);
  if ((trip.attractionsBrief?.mustSee ?? []).some((m) => plain(m).length >= 3 && names.some((n) => n.includes(plain(m)) || plain(m).includes(n))))
    out.push({ kind: 'must', text: 'ברשימת החובה שלכם' });

  const interests = trip.preferences.interests;
  if (place.evening && interests.includes('nightlife')) out.push({ kind: 'interest', text: 'בילוי ערב, כמו שביקשתם' });
  else if (WANTED[place.category].ids.some((i) => interests.includes(i))) out.push({ kind: 'interest', text: `${WANTED[place.category].word}, כמו שביקשתם` });

  // Near where the nights are spent, once a lodging is chosen. (Near the base says little: every card of a city is.)
  if (!place.approximate) {
    const stay = Object.values(trip.stays).find((s) => s.status === 'in_trip' && s.nights.some((n) => days.includes(n) || days.includes(n + 1)));
    if (stay) {
      const km = haversineKm(place, stay);
      // On foot a street is longer than the straight line, about a quarter of an hour to the kilometre.
      if (km <= 1.6) out.push({ kind: 'near', text: `כ-${Math.max(5, Math.round((km * 15) / 5) * 5)} דק׳ הליכה מהלינה` });
    }
  }

  // A day near it that still has room, by the number of stops and by its hours.
  const cap = dayCapacity(trip);
  const open = trip.days
    .filter((d) => days.includes(d.number))
    .filter((d) => {
      const stops = d.stops.map((id) => trip.places[id]).filter(Boolean);
      const minutes = stops.reduce((n, p) => n + (p.durationMinutes ?? 60), 0);
      return stops.length < cap.stops && minutes + (place.durationMinutes ?? 60) <= cap.minutes;
    });
  if (open.length && trip.days.some((d) => d.stops.length)) {
    // Of the days with room, the one whose stops stand nearest.
    const ranked = open
      .map((d) => {
        const near = d.stops.map((id) => trip.places[id]).filter(Boolean).map((p) => ({ p, km: haversineKm(place, p) })).sort((a, b) => a.km - b.km)[0];
        return { d, near };
      })
      .sort((a, b) => (a.near?.km ?? 99) - (b.near?.km ?? 99))[0];
    out.push({ kind: 'room', text: ranked.near && ranked.near.km <= 1 ? `ליד ${ranked.near.p.name}, ביום ${ranked.d.number}` : `יש מקום ביום ${ranked.d.number}` });
  }

  if ((place.readers ?? 0) >= 30000) out.push({ kind: 'known', text: 'מהמוכרים באזור' });
  return out.slice(0, max);
}
