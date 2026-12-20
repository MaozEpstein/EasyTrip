/**
 * Layers of "what is around me" for the trip screen. Each is closed until the traveller opens it. They are read
 * from OpenStreetMap (and, for synagogues and Chabad houses, the files we already keep), so a missing place is
 * only a place nobody mapped yet: the card says where the data comes from.
 */
export type LayerId = 'vegan' | 'kosher' | 'jewish' | 'sights' | 'market' | 'transit' | 'bus' | 'trailwater' | 'supermarket' | 'pharmacy' | 'toilets' | 'water' | 'atm' | 'playground' | 'hospital' | 'parking';

export interface LayerDef {
  id: LayerId;
  label: string;
  emoji: string;
  color: string;
  group: 'food' | 'jewish' | 'see' | 'move' | 'hike' | 'services';
}

export const LAYERS: LayerDef[] = [
  { id: 'vegan', label: 'טבעוני', emoji: '🌱', color: '#2f9e44', group: 'food' },
  { id: 'kosher', label: 'אוכל כשר', emoji: '✡️', color: '#1d4f91', group: 'food' },
  { id: 'jewish', label: 'בתי כנסת וחב״ד', emoji: '🕍', color: '#1f4e8c', group: 'jewish' },
  { id: 'sights', label: 'מקומות יפים', emoji: '📸', color: '#b4511e', group: 'see' },
  { id: 'market', label: 'שוק וקניות', emoji: '🛍️', color: '#be3a76', group: 'see' },
  { id: 'transit', label: 'רכבת, מטרו וחשמלית', emoji: '🚆', color: '#0b6e99', group: 'move' },
  { id: 'bus', label: 'תחנות אוטובוס', emoji: '🚌', color: '#0f766e', group: 'move' },
  { id: 'trailwater', label: 'מים בשטח', emoji: '💧', color: '#0284c7', group: 'hike' },
  { id: 'supermarket', label: 'סופרמרקט', emoji: '🛒', color: '#c2570c', group: 'services' },
  { id: 'pharmacy', label: 'בית מרקחת', emoji: '💊', color: '#0b84c6', group: 'services' },
  { id: 'toilets', label: 'שירותים', emoji: '🚻', color: '#64748b', group: 'services' },
  { id: 'water', label: 'מי שתייה', emoji: '🚰', color: '#0ea5b7', group: 'services' },
  { id: 'atm', label: 'כספומט', emoji: '🏧', color: '#7c3aed', group: 'services' },
  { id: 'playground', label: 'גן שעשועים', emoji: '🛝', color: '#d6336c', group: 'services' },
  { id: 'hospital', label: 'בית חולים', emoji: '🏥', color: '#e03131', group: 'services' },
  { id: 'parking', label: 'חניה', emoji: '🅿️', color: '#1d4ed8', group: 'services' },
];
export const layerOf = (id: string) => LAYERS.find((l) => l.id === id);
export const GROUPS: { id: LayerDef['group']; label: string }[] = [
  { id: 'food', label: 'אוכל' },
  { id: 'jewish', label: 'יהדות' },
  { id: 'see', label: 'לראות ולקנות' },
  { id: 'move', label: 'תחבורה ציבורית' },
  { id: 'hike', label: 'בטיולי הליכה' },
  { id: 'services', label: 'שירותים' },
];

export interface NearbyItem {
  /** Unique across layers. */
  id: string;
  layer: LayerId;
  name: string;
  lat: number;
  lng: number;
  /** A short line under the name: what kind, whether it costs, the hours. */
  note: string | null;
  /** A photo, where the source has one (the sights). */
  image?: string | null;
  /** The map's own opening-hours line, kept raw so the browser can tell whether it is open right now. */
  hours?: string | null;
}

/** The OpenStreetMap filter of each layer served by the map-data route (synagogues come from their own files). */
export const OSM_FILTER: Record<Exclude<LayerId, 'jewish' | 'sights'>, string[]> = {
  // Only what the map itself calls kosher. A vegan mark is never read as a kosher one.
  kosher: ['["diet:kosher"~"^(only|yes)$"]["amenity"~"^(restaurant|cafe|fast_food|ice_cream|bar|pub|food_court)$"]', '["diet:kosher"~"^(only|yes)$"]["shop"~"^(bakery|butcher|deli|confectionery|supermarket|convenience)$"]'],
  vegan: ['["diet:vegan"~"^(only|yes)$"]["amenity"~"^(restaurant|cafe|fast_food|ice_cream|bar|pub|food_court)$"]'],
  market: ['["amenity"="marketplace"]', '["shop"~"^(mall|department_store)$"]'],
  transit: ['["railway"~"^(station|tram_stop|halt)$"]', '["railway"="subway_entrance"]', '["amenity"="bus_station"]'],
  bus: ['["highway"="bus_stop"]'],
  trailwater: ['["natural"="spring"]', '["amenity"="water_point"]', '["man_made"="water_tap"]'],
  supermarket: ['["shop"~"^(supermarket|convenience|greengrocer|grocery)$"]'],
  pharmacy: ['["amenity"="pharmacy"]'],
  toilets: ['["amenity"="toilets"]'],
  water: ['["amenity"="drinking_water"]'],
  atm: ['["amenity"="atm"]'],
  playground: ['["leisure"="playground"]'],
  hospital: ['["amenity"="hospital"]'],
  parking: ['["amenity"="parking"]["access"!~"^(private|customers|permit|delivery|residents)$"]'],
};

export interface OsmElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const PARKING_KIND: Record<string, string> = { surface: 'חניה פתוחה', 'multi-storey': 'חניון רב-קומות', underground: 'חניון תת-קרקעי', street_side: 'חניה ברחוב', lane: 'חניה ברחוב' };

/** What an OpenStreetMap element says of itself, in one short Hebrew line. */
export function noteOf(layer: LayerId, t: Record<string, string>): string | null {
  const parts: string[] = [];
  if (layer === 'market') parts.push(t.amenity === 'marketplace' ? 'שוק' : t.shop === 'mall' ? 'קניון' : 'חנות כלבו');
  if (layer === 'transit') {
    if (t.railway === 'subway_entrance') parts.push('כניסה למטרו');
    else if (t.railway === 'tram_stop') parts.push('חשמלית');
    else if (t.amenity === 'bus_station') parts.push('תחנה מרכזית');
    else parts.push(t.station === 'subway' ? 'מטרו' : t.station === 'light_rail' ? 'רכבת קלה' : 'רכבת');
  }
  if (layer === 'bus' && (t.route_ref || t.lines)) parts.push(`קווים: ${(t.route_ref || t.lines).replace(/;/g, ', ').slice(0, 40)}`);
  if (layer === 'trailwater') {
    parts.push(t.natural === 'spring' ? 'מעיין' : t.amenity === 'water_point' ? 'נקודת מילוי מים' : 'ברז');
    if (t.drinking_water === 'yes') parts.push('מים לשתייה');
    else if (t.drinking_water === 'no') parts.push('לא לשתייה');
    else parts.push('לוודא שהמים ראויים לשתייה');
  }
  if (layer === 'vegan') parts.push(t['diet:vegan'] === 'only' ? 'טבעוני בלבד' : 'יש אפשרויות טבעוניות');
  if (layer === 'kosher') parts.push(t['diet:kosher'] === 'only' ? 'מסומן במפה ככשר, לא נבדק' : 'מסומן במפה: יש אפשרות כשרה, לא נבדק');
  if (layer === 'parking') {
    if (PARKING_KIND[t.parking]) parts.push(PARKING_KIND[t.parking]);
    if (t.fee === 'yes') parts.push('בתשלום');
    else if (t.fee === 'no') parts.push('חינם');
    if (t.capacity && /^\d+$/.test(t.capacity)) parts.push(`${t.capacity} מקומות`);
  }
  if (layer === 'toilets' && t.fee === 'yes') parts.push('בתשלום');
  if (layer === 'hospital' && t.emergency === 'yes') parts.push('יש מיון');
  if (t.opening_hours && t.opening_hours.length <= 60) parts.push(`שעות: ${t.opening_hours}`);
  return parts.length ? parts.join(' · ') : null;
}

const FALLBACK_NAME: Record<LayerId, string> = {
  vegan: 'מקום טבעוני',
  kosher: 'מקום מסומן ככשר',
  sights: 'מקום מעניין',
  market: 'שוק או חנויות',
  transit: 'תחנה',
  bus: 'תחנת אוטובוס',
  trailwater: 'מקור מים',
  jewish: 'בית כנסת',
  supermarket: 'חנות מכולת',
  pharmacy: 'בית מרקחת',
  toilets: 'שירותים ציבוריים',
  water: 'ברז מי שתייה',
  atm: 'כספומט',
  playground: 'גן שעשועים',
  hospital: 'בית חולים',
  parking: 'חניה',
};

export function itemsOf(layer: Exclude<LayerId, 'jewish' | 'sights'>, elements: OsmElement[]): NearbyItem[] {
  const out: NearbyItem[] = [];
  for (const e of elements) {
    const lat = e.lat ?? e.center?.lat;
    const lng = e.lon ?? e.center?.lon;
    const t = e.tags ?? {};
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    const name = (t['name:he'] || t.name || t['name:en'] || t.brand || t.operator || '').trim().slice(0, 80);
    // A place to eat with no name is of no use; the others may stand without one.
    if ((layer === 'vegan' || layer === 'kosher') && !name) continue;
    out.push({ id: `${layer}:${e.type[0]}${e.id}`, layer, name: name || FALLBACK_NAME[layer], lat, lng, note: noteOf(layer, t), hours: t.opening_hours?.slice(0, 200) || null });
  }
  return out;
}
