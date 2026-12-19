/**
 * Two things a printed page can give in a bad moment: the address of a point as the people there write it,
 * and the hospital to go to from a base. Both from OpenStreetMap's place search. Only a point leaves the machine.
 */
import { haversineKm, type LatLng } from '../shared/geo';
import type { Hospital, LocalAddress } from '../shared/types';
import { askNominatim } from './enrich';

/** "12 Main Street", not "Main Street 12". */
const NUMBER_FIRST = new Set(['us', 'gb', 'ca', 'au', 'nz', 'ie', 'fr', 'lu', 'in', 'sg', 'za', 'th', 'ph', 'my', 'lk', 'ke', 'mt', 'ma', 'il']);
/** From the large to the small, with no street in the middle of it. */
const LARGE_FIRST = new Set(['jp', 'cn', 'kr', 'tw']);
const POSTCODE_LAST = new Set(['us', 'gb', 'ca', 'au', 'nz', 'ie', 'in', 'sg', 'za', 'th', 'my', 'lk', 'il']);

type Parts = Record<string, string | undefined>;

function write(a: Parts, display: string, withNumber: boolean): string | null {
  const cc = a.country_code ?? '';
  if (LARGE_FIRST.has(cc)) {
    const small = display.split(',').map((p) => p.trim()).filter((p) => p && p !== a.country && p !== a.postcode && p !== a.house_number);
    // The first part may be the name of the building, which is printed apart.
    return [...small.slice(a.road ? small.indexOf(a.road) : 1).reverse(), withNumber ? a.house_number : null].filter(Boolean).join(' ') || null;
  }
  const road = a.road ?? a.square ?? a.pedestrian ?? a.footway ?? null;
  const town = a.city ?? a.town ?? a.village ?? a.municipality ?? a.hamlet ?? null;
  const number = withNumber ? a.house_number : null;
  const street = road && (number ? (NUMBER_FIRST.has(cc) && cc !== 'il' ? `${number} ${road}` : `${road} ${number}`) : road);
  const place = [POSTCODE_LAST.has(cc) ? null : a.postcode, town, POSTCODE_LAST.has(cc) ? a.postcode : null].filter(Boolean).join(' ');
  return [street ?? a.neighbourhood ?? null, place].filter(Boolean).join(', ') || null;
}

const addresses = new Map<string, Promise<LocalAddress | null>>();

/** No language is asked for, so every name comes back as it is written on the signs there. null = no answer. */
export function addressAt(at: LatLng): Promise<LocalAddress | null> {
  const key = `${at.lat.toFixed(5)},${at.lng.toFixed(5)}`;
  let hit = addresses.get(key);
  if (!hit) {
    hit = askNominatim(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${at.lat.toFixed(5)}&lon=${at.lng.toFixed(5)}`).then((r) => {
      if (!r?.address) return null;
      const display = String(r.display_name ?? '');
      // With no street, the name of a town or a council is not an address.
      const a = r.address;
      const street = a.road || a.square || a.pedestrian || a.footway || a.neighbourhood || a.house_number || LARGE_FIRST.has(a.country_code) ? write(a, display, false) : null;
      return { full: write(a, display, true), street, number: r.address.house_number ?? null, country: r.address.country_code ?? null };
    });
    addresses.set(key, hit);
    void hit.then((v) => v ?? addresses.delete(key));
  }
  return hit;
}

/** Hospitals that treat one thing only are no use to someone who fell on a trail. */
const ONE_THING = /child|kinder|gyermek|infant|bambin|pediatr|paediatr|psych|pszich|mental|salute della mente|dent(al|ist)|zahn|fogászat|augen|eye hosp|szemész|cancer|oncolog|onkolog|cardiolog|kardiolog|geriatr|rehab|maternity|women|gyn(a|e)c|frauen|veterin|hospice|patológi|radiolog|ילדים|פסיכיאטר|גריאטר|שיקום|בריאות הנפש/i;
const GENERAL = /general|emergency|trauma|surgery|internal|intensive/i;

/** What a hospital is called, in the languages people travel to: a clinic that was drawn as one does not pass. */
const CALLED = /hosp|hôpit|ospedal|kranken|klinikum|\bspital|szpital|kórház|nemocnic|bolnic|болниц|больниц|лікарн|νοσοκομ|sykehus|sjukhus|sygehus|sairaala|haigla|slimnīc|ligonin|hastane|ziekenhuis|病院|医院|醫院|병원|โรงพยาบาล|bệnh viện|rumah sakit|בית החולים|בית חולים|مستشفى/i;

/**
 * Israel's general hospitals with an emergency room. The map marks only some of them as such,
 * and from the Negev it would send people to a clinic. Points: OpenStreetMap, December 2026.
 */
const ISRAEL: [name: string, town: string, lat: number, lng: number][] = [
  ['המרכז הרפואי סורוקה', 'באר שבע', 31.2582, 34.8009],
  ['בית החולים יוספטל', 'אילת', 29.5542, 34.9406],
  ['המרכז הרפואי ברזילי', 'אשקלון', 31.6621, 34.5593],
  ['אסותא אשדוד', 'אשדוד', 31.7798, 34.657],
  ['המרכז הרפואי קפלן', 'רחובות', 31.8721, 34.8165],
  ['המרכז הרפואי שמיר (אסף הרופא)', 'באר יעקב', 31.9664, 34.8391],
  ['המרכז הרפואי וולפסון', 'חולון', 32.0349, 34.7625],
  ['המרכז הרפואי איכילוב', 'תל אביב', 32.0804, 34.7902],
  ['המרכז הרפואי שיבא, תל השומר', 'רמת גן', 32.0472, 34.8452],
  ['בית החולים בילינסון', 'פתח תקווה', 32.0887, 34.8672],
  ['המרכז הרפואי מאיר', 'כפר סבא', 32.1814, 34.8956],
  ['בית החולים לניאדו', 'נתניה', 32.3453, 34.8566],
  ['המרכז הרפואי הלל יפה', 'חדרה', 32.4516, 34.8962],
  ['רמב״ם', 'חיפה', 32.8332, 34.9857],
  ['המרכז הרפואי כרמל', 'חיפה', 32.7866, 34.9803],
  ['המרכז הרפואי בני ציון', 'חיפה', 32.8061, 34.9924],
  ['המרכז הרפואי העמק', 'עפולה', 32.6221, 35.3178],
  ['המרכז הרפואי צפון (פוריה)', 'ליד טבריה', 32.7523, 35.5406],
  ['המרכז הרפואי זיו', 'צפת', 32.954, 35.4925],
  ['המרכז הרפואי לגליל', 'נהריה', 33.01, 35.1169],
  ['שערי צדק', 'ירושלים', 31.773, 35.1856],
  ['הדסה עין כרם', 'ירושלים', 31.765, 35.15],
  ['הדסה הר הצופים', 'ירושלים', 31.7982, 35.2422],
];

const hospitals = new Map<string, Promise<{ hospital: Hospital | null } | null>>();

/** The nearest hospital the map marks with an emergency room, in the country of the base. null = no answer. */
export function hospitalNear(at: LatLng): Promise<{ hospital: Hospital | null } | null> {
  const key = `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;
  let hit = hospitals.get(key);
  if (!hit) {
    hit = (async () => {
      // The nearest one may be over a border nobody crosses in a hurry.
      const country = (await addressAt(at))?.country ?? null;
      if (country === 'il') {
        const [name, town, lat, lng] = [...ISRAEL].sort((a, b) => haversineKm(at, { lat: a[2], lng: a[3] }) - haversineKm(at, { lat: b[2], lng: b[3] }))[0];
        return { hospital: { name, otherName: null, address: town, phone: null, lat, lng, km: haversineKm(at, { lat, lng }), emergencyRoom: true } };
      }
      let spare: Hospital | null = null;
      for (const d of [0.05, 0.15, 0.45, 0.9]) {
        const w = d / Math.max(0.2, Math.cos((at.lat * Math.PI) / 180));
        const box = [at.lng - w, at.lat + d, at.lng + w, at.lat - d].map((n) => n.toFixed(3)).join(',');
        const found = await askNominatim(`https://nominatim.openstreetmap.org/search?format=jsonv2&amenity=hospital&viewbox=${box}&bounded=1&limit=40&extratags=1&addressdetails=1&namedetails=1`);
        if (!Array.isArray(found)) return null;
        const near = found
          .filter((r) => r?.name && r.type === 'hospital' && (!country || r.address?.country_code === country))
          .map((r) => {
            const tags: Parts = r.extratags ?? {};
            const point = { lat: Number(r.lat), lng: Number(r.lon) };
            const named: Parts = r.namedetails ?? {};
            const special = tags['healthcare:speciality'] ?? '';
            const usable = tags.emergency !== 'no' && !ONE_THING.test(`${r.name} ${named['name:en'] ?? ''}`) && (!special || GENERAL.test(special));
            const other = named['name:he'] ?? named['name:en'] ?? null;
            const phone = (tags.phone ?? tags['contact:phone'] ?? '').split(';')[0].trim();
            const hospital: Hospital = {
              name: String(r.name).slice(0, 120),
              otherName: other && other !== r.name ? other.slice(0, 120) : null,
              address: write(r.address ?? {}, String(r.display_name ?? ''), true),
              phone: /^[+\d][\d\s()/.-]{4,24}$/.test(phone) ? phone : null,
              ...point,
              km: haversineKm(at, point),
              emergencyRoom: tags.emergency === 'yes',
            };
            return { usable, hospital };
          })
          .filter((x) => x.usable)
          .map((x) => x.hospital)
          .sort((a, b) => a.km - b.km);
        const sure = near.find((h) => h.emergencyRoom);
        if (sure) return { hospital: sure };
        spare ??= near.find((h) => CALLED.test(h.name)) ?? null;
      }
      return { hospital: spare };
    })();
    hospitals.set(key, hit);
    void hit.then((v) => v ?? hospitals.delete(key));
  }
  return hit;
}
