import { byRoad } from './flights';
import { lightOf, seasonOf } from './light';
import { dayRestOf } from './shabbat';
import type { Trip } from './types';
import { tripWeather } from './weather';

export interface PackingGroup {
  title: string;
  items: string[];
}

/** What to pack, worked out from the trip itself: how one gets there, the season, and what its days hold. */
export function packingList(trip: Trip): PackingGroup[] {
  const stops = trip.days.flatMap((d) => d.stops.map((id) => trip.places[id]).filter(Boolean));
  const road = byRoad(trip);
  const car = road || trip.preferences.transport === 'car' || trip.preferences.transport === 'mixed';
  const likes = new Set(trip.preferences.interests);
  const outdoors = stops.some((p) => p.category === 'nature') || likes.has('hiking') || likes.has('nature');
  const water = likes.has('beach') || likes.has('wellness') || stops.some((p) => /חוף|ים המלח|שנורקל|אגם|מעיינ|בריכ|מרחצ|ספא|מפל/.test(p.name));
  const night = likes.has('nightlife') || stops.some((p) => p.evening);
  const dark = stops.some((p) => lightOf(p) === 'sunrise');
  const rest = trip.days.some((d) => dayRestOf(trip, d.number));
  const at = stops[0] ?? trip.days.find((d) => d.base?.lat != null)?.base;
  const season = at?.lat != null ? seasonOf(trip, at.lat) : null;

  // Once the weather of the days is known it says more than the season does.
  const sky = tripWeather(trip);
  const byWeather = sky
    ? [
        ...(sky.coldest <= 3 ? ['מעיל חם', 'שכבות, כובע וכפפות'] : sky.coldest <= 12 ? ['שכבות לבוקר ולערב', 'מעיל קל'] : ['בגדים קלים', 'שכבה דקה לערב']),
        ...(sky.warmest >= 28 || sky.strongSun ? ['כובע ומשקפי שמש'] : []),
        ...(sky.rainy ? ['מטרייה או מעיל גשם'] : []),
        ...(sky.snowy ? ['נעליים חמות שלא מחליקות'] : []),
      ]
    : null;

  const groups: PackingGroup[] = [
    {
      title: 'מסמכים וכסף',
      items: [
        road ? 'תעודות מזהות' : 'דרכונים, ולבדוק שהם בתוקף',
        ...(road ? [] : ['ביטוח נסיעות', 'כרטיסי טיסה', 'אישור כניסה או ויזה, אם היעד דורש']),
        ...(car ? [road ? 'רישיון נהיגה ורישיון רכב' : 'רישיון נהיגה, ולבדוק אם צריך גם בינלאומי'] : []),
        'אישורי הזמנה ללינה ולאתרים',
        'כרטיס אשראי וקצת מזומן',
      ],
    },
    {
      title: 'טכנולוגיה',
      items: ['מטען לטלפון', 'סוללה ניידת', ...(road ? [] : ['מתאם לשקע', 'חבילת גלישה לחו״ל']), ...(car ? ['מטען ומחזיק טלפון לרכב'] : []), 'אוזניות', 'מפות שמורות לשימוש בלי קליטה'],
    },
    {
      title: 'בגדים',
      items: [
        'נעליים נוחות להליכה',
        ...(byWeather ?? (season === 'winter' ? ['מעיל חם', 'שכבות, כובע וכפפות', 'מטרייה או מעיל גשם'] : season === 'summer' ? ['בגדים קלים', 'כובע ומשקפי שמש', 'שכבה דקה לערב'] : ['שכבות לפי התחזית', 'מעיל גשם דק'])),
        ...(water ? ['בגד ים ומגבת', 'כפכפים'] : []),
        ...(night ? ['בגד ליציאה בערב'] : []),
      ],
    },
    { title: 'בריאות', items: ['תרופות קבועות', 'ערכת עזרה ראשונה קטנה', 'קרם הגנה', 'כלי רחצה'] },
  ];
  if (outdoors) groups.push({ title: 'לשטח', items: ['בקבוקי מים גדולים', 'תיק גב ליום', 'חטיפים', 'נעלי הליכה עם סוליה טובה', ...(dark || night ? ['פנס ראש'] : []), ...(water ? ['נעליים שמותר להרטיב', 'שקית אטומה לטלפון'] : [])] });
  if (trip.travelers.children > 0) groups.push({ title: 'לילדים', items: ['בגדים להחלפה', 'משחק או ספר לדרך', 'חטיפים', 'מגבונים', ...(car ? ['כיסא בטיחות או בוסטר לפי הגיל'] : [])] });
  if (rest) groups.push({ title: 'לשבת ולחג', items: ['נרות וגפרורים', 'יין או מיץ ענבים לקידוש', 'בגדי שבת', 'אוכל לסעודות', 'סידור'] });
  return groups;
}
