import { haversineKm } from './geo';
import type { Place } from './types';

/** Says it is kosher. "לא כשר" and "kosher-style" are not such a claim. */
const CLAIM = /(^|[^א-ת])[והבל]?כשר(ה|ים|ות)?(?![א-ת])|\bkosher\b(?![- ]style)/i;
const DENIAL = /(לא|אינ[וה]|אינם|בלי|סגנון)\s+(להניח\s+ש\S+\s+)?כשר\S*|(not|non)[- ]kosher|kosher[- ]style/gi;

/**
 * A card that presents a place to eat as kosher. Nobody checked it: assistants remember places that closed or lost
 * their supervision, so the board says so on every such card that is not on a list below, whatever the assistant wrote.
 */
export function claimsKosher(place: Pick<Place, 'name' | 'description' | 'category' | 'custom'>): boolean {
  return place.category === 'food' && !place.custom && CLAIM.test(`${place.name} ${place.description}`.replace(DENIAL, ' '));
}

export const KOSHER_HINT = 'המידע בא מהעוזר ולא נבדק. לפני שמגיעים: לוודא מי המשגיח, שהתעודה בתוקף ושהמקום פתוח. רשימה מעודכנת יש בדרך כלל באתר של חב״ד או של הקהילה בעיר.';

/** A place the local community's own list names as kosher. */
export interface KosherListing {
  name: string;
  address: string;
  kind: 'בשרי' | 'חלבי' | 'פרווה' | 'בשרי ופרווה' | 'חלבי ופרווה';
  supervision: string;
  /** The page it was read on. */
  page: string;
  lat: number;
  lng: number;
  /** Told by name. Chains and common words stand close to the point only. */
  called: RegExp;
  reachKm?: number;
}
export interface KosherList {
  city: string;
  source: string;
  /** The day a person or Claude read the pages. Supervision changes, so the date is always shown. */
  read: string;
  places: KosherListing[];
}

const OBERLANDER = 'בד״ץ קהילות החרדים בודפשט, הרב ברוך אוברלנדר';
const page = (id: number) => `https://chabadhungary.com/en/food/${id}/`;

/**
 * Read by hand, place by place, from the community's own pages: only what has a supervision line there.
 * Points come from the street numbers in OpenStreetMap; where a number is missing, from the next house.
 */
export const KOSHER_LISTS: KosherList[] = [
  {
    city: 'בודפשט',
    source: 'חב״ד בודפשט',
    read: '2026-12-17',
    places: [
      { name: 'Tel Aviv Cafe', address: 'Kazinczy utca 28', kind: 'חלבי', supervision: OBERLANDER, page: page(90), lat: 47.498, lng: 19.06239, called: /tel[- ]?aviv|תל[- ]?אביב/i },
      { name: 'Shuk HaCarmel', address: 'Kazinczy utca 32', kind: 'בשרי ופרווה', supervision: OBERLANDER, page: page(1041), lat: 47.49828, lng: 19.06235, called: /shuk.{0,4}carmel|שוק ה?כרמל/i },
      { name: 'Carmel', address: 'Kazinczy utca 31', kind: 'בשרי', supervision: OBERLANDER, page: page(92), lat: 47.4984, lng: 19.0626, called: /^(?!.*(shuk|שוק)).*(\bcarmel\b|כרמל)/i },
      { name: 'Hanna', address: 'Kazinczy utca 29', kind: 'בשרי ופרווה', supervision: 'CRC, מערכת הכשרות של התאחדות הרבנים דארה״ב וקנדה', page: page(864), lat: 47.4986, lng: 19.06283, called: /\bhannah?\b|(^|[^א-ת])חנה(?![א-ת])/i },
      { name: 'Kosher MeatUp', address: 'Nagy Diófa utca 4', kind: 'בשרי', supervision: OBERLANDER, page: page(101), lat: 47.4969, lng: 19.0657, called: /mea?e?t[- ]?up|מיט[- ]?אפ/i },
      { name: 'Uptown Kosher Bakery', address: 'Nagy Diófa utca 4', kind: 'חלבי ופרווה', supervision: OBERLANDER, page: page(641), lat: 47.4969, lng: 19.0657, called: /up[- ]?town|אפטאון/i },
      { name: 'Kürtősh & Kosher Ice Cream', address: 'Nagy Diófa utca 21', kind: 'חלבי ופרווה', supervision: OBERLANDER, page: page(1025), lat: 47.498, lng: 19.0647, called: /(?=.*(kosher|כשר)).*(k[uü]r[oö]?t[oöő]s|קורטוש)/i, reachKm: 0.1 },
      { name: 'Falafel Bar', address: 'Wesselényi utca 30', kind: 'בשרי ופרווה', supervision: OBERLANDER, page: page(838), lat: 47.49844, lng: 19.06514, called: /falafel bar|פא?לאפל בר/i, reachKm: 0.1 },
      { name: 'Marrakesh', address: 'Wesselényi utca 30', kind: 'בשרי', supervision: OBERLANDER, page: page(986), lat: 47.49844, lng: 19.06514, called: /marr?ak[ea]sh|מרקש/i },
      { name: 'Hummus Bar (הסניף הכשר)', address: 'Wesselényi utca 14', kind: 'פרווה', supervision: 'חוג חתם סופר פתח תקווה', page: page(1032), lat: 47.49706, lng: 19.06157, called: /hummus ?bar|חומוס בר/i, reachKm: 0.1 },
      { name: 'Brooklyn Bagel', address: 'Újpesti rakpart 1', kind: 'חלבי', supervision: OBERLANDER, page: page(152), lat: 47.51433, lng: 19.0476, called: /brooklyn bagel|ברוקלין בייגל/i },
    ],
  },
];

type Named = Pick<Place, 'name' | 'lookup' | 'lat' | 'lng'>;
export interface Listed {
  list: KosherList;
  entry: KosherListing;
}

/** The list entry this place is, by its name and by standing where the entry stands. Both are needed: names repeat within a city. */
export function kosherListing(place: Named): Listed | null {
  for (const list of KOSHER_LISTS)
    for (const entry of list.places)
      if ((entry.called.test(place.name) || (place.lookup && entry.called.test(place.lookup))) && haversineKm(place, entry) <= (entry.reachKm ?? 0.3)) return { list, entry };
  return null;
}

/** The checked lists of the cities near these points. */
export const kosherListsNear = (points: { lat: number; lng: number }[]) => KOSHER_LISTS.filter((l) => points.some((p) => haversineKm(p, l.places[0]) <= 40));
