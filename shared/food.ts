import { claimsKosher, kosherListing } from './kosher';
import type { FoodNeed, Place, Trip } from './types';

/** What the travellers eat. 'any' until they say otherwise. */
export const foodNeed = (trip: Pick<Trip, 'preferences'>): FoodNeed => trip.preferences?.diet ?? 'any';
export const DIETS: { id: FoodNeed; label: string }[] = [
  { id: 'any', label: 'הכול' },
  { id: 'kosher', label: 'רק כשר' },
  { id: 'vegan', label: 'טבעוני' },
  { id: 'either', label: 'כשר או טבעוני' },
];
export const wantsVegan = (need: FoodNeed) => need === 'vegan' || need === 'either';
export const wantsKosher = (need: FoodNeed) => need === 'kosher' || need === 'either';

/** The kind of place, then "vegan" within a few words: "מסעדה טבעונית", "בית קפה קטן וטבעוני". Not "עם מנות טבעוניות". */
const PLACE_HE = '(?:מסעד(?:ה|ת)|קפה|ביסטרו|בר|מאפיי?ה|קונדיטוריה|גלידריי?ה|המבורגריי?ה|פיצריי?ה|מזנון|דוכן|מטבח|מעדניי?ה|דיינר|מקום)';
const VEGAN_HE = new RegExp(`(?<![א-ת])[והבל]?${PLACE_HE}(?:\\s+(?!עם|גם|כולל|שמ|לא|בלי|ליד)[א-ת"״׳'-]+){0,3}\\s+ו?טבעוני(?:ת)?(?![א-ת])|(?<![א-ת])[והב]?רשת(?:\\s+[א-ת]+){0,2}\\s+טבעוני(?:ת|ים)(?![א-ת])|טבעוני(?:ת)?\\s+(?:לחלוטין|לגמרי|מוחלט(?:ת)?|מלא(?:ה)?|כולו|כולה|ב-?100%)|(?:100%|כולו|כולה|כול[וה]\\s+התפריט|כל התפריט)\\s+טבעוני(?:ת)?(?![א-ת])`);
const VEGAN_EN = /\b(?:all|fully|100%|entirely|completely|purely)[- ]vegan\b|\bvegan (?:restaurant|bistro|caf[eé]|bakery|burger|diner|eatery|kitchen|place|bar)\b/i;
/** A name with "vegan" in it is a vegan kitchen's name, in most languages of Europe. */
const VEGAN_NAME = /v[eé]g[aá]n(?!u)|טבעוני/i;
const VEGAN_MIXED = /(?:לא|אינ[וה]|אינם|בלי)\s+(?:\S+\s+)?טבעוני\S*|צמחוני\S*\s+ו\S*טבעוני\S*|טבעוני\S*\s+(?:ו|או\s+)צמחוני\S*|ידידותי\S*\s+לטבעוני\S*|(?:מנות|אפשרויות|מבחר|תפריט)\s+(?:(?!100%|כולו)\S+\s+)?(?!טבעוני\s+(?:לחלוטין|לגמרי|מלא))טבעוני\S*|\b(?:not|non)[- ]vegan\b|v[eé]g[aá]n[- ](?:friendly|options?|dishes|menu)|vegetari[aá]n\S*\s*(?:&|and|\+|\/|,)\s*v[eé]g[aá]n\S*|v[eé]g[aá]n\S*\s*(?:&|and|\+|\/|,)\s*vegetari[aá]n\S*/gi;

/** The card presents the place as a vegan kitchen. Said by the assistant or by the name, checked by nobody. */
export function claimsVegan(place: Pick<Place, 'name' | 'description' | 'category' | 'custom' | 'lookup'>): boolean {
  if (place.category !== 'food' && !place.custom) return false;
  const clean = (s: string) => s.replace(VEGAN_MIXED, ' ');
  if (VEGAN_NAME.test(clean(`${place.name} ${place.lookup ?? ''}`))) return true;
  const text = clean(place.description ?? '');
  return VEGAN_HE.test(text) || VEGAN_EN.test(text);
}

export type FoodMarkKind = 'kosher' | 'vegan' | 'options' | 'unknown' | 'unchecked' | 'none';
export interface FoodMark {
  kind: FoodMarkKind;
  label: string;
  /** Where it was learned, in plain words. */
  why: string;
  /** Claimed and not confirmed by the map or by the travellers: shown with a question mark on the sign. */
  unsure?: true;
}

const isKosher = (p: Place) => (p.eats?.kosher ? 'you' : kosherListing(p) ? 'list' : null);
/** The user's word comes before the map's. */
const veganOf = (p: Place) => (p.eats?.vegan ? { level: p.eats.vegan, by: 'you' as const } : p.details?.vegan === 'only' ? { level: 'only' as const, by: 'map' as const } : p.details?.vegan === 'yes' ? { level: 'options' as const, by: 'map' as const } : null);
const YOU = 'סימנתם בעצמכם.';
const MAP = 'לפי OpenStreetMap, שמתנדבים ממלאים. כדאי לוודא.';

/**
 * The marks of a place to eat, for what these travellers eat. Kosher comes only from a checked list or from the user,
 * never from the assistant; a vegan kitchen is not thereby kosher, so the two are always told apart.
 * Who eats everything sees only what is known for sure, and a kosher claim nobody checked; never "not known".
 */
export function foodMarks(place: Place, need: FoodNeed): FoodMark[] {
  const kosher = isKosher(place);
  const claim = !kosher && claimsKosher(place);
  const unchecked: FoodMark = { kind: 'unchecked', label: 'כשרות לא אומתה', why: 'העוזר כתב שהמקום כשר, ואף אחד לא בדק. לוודא תעודה ושעות לפני שמגיעים.' };
  const vegan = veganOf(place);
  const saidVegan = claimsVegan(place);
  const marks: FoodMark[] = [];
  if (kosher && need !== 'vegan') {
    const listed = kosherListing(place);
    marks.push({ kind: 'kosher', label: listed ? `כשר · ${listed.entry.kind}` : 'כשר', why: kosher === 'you' ? YOU : `לפי ${listed!.list.source}. השגחה: ${listed!.entry.supervision}.` });
  }
  if (vegan && need !== 'kosher') {
    if (vegan.level === 'only') marks.push({ kind: 'vegan', label: 'טבעוני', why: `כל התפריט טבעוני. ${vegan.by === 'you' ? YOU : MAP}` });
    else if (!marks.length && (need !== 'any' || saidVegan)) marks.push({ kind: 'options', label: 'יש מנות טבעוניות', why: `מסעדה רגילה עם מנות טבעוניות; המטבח מעורב. ${vegan.by === 'you' ? YOU : MAP}` });
  }
  if (!vegan && saidVegan && need !== 'kosher') {
    if (place.details?.vegan === 'no') marks.push({ kind: 'none', label: 'אין טבעוני', why: MAP });
    else marks.push({ kind: 'vegan', label: 'טבעוני · לוודא', unsure: true, why: `${place.custom ? 'לפי השם שכתבתם.' : 'כך כתב העוזר.'} אין לזה אישור במפה. לפני שמגיעים כדאי לבדוק את התפריט באתר של המקום.` });
  }
  if (claim && need !== 'vegan') marks.push(unchecked);
  if (marks.length || need === 'any' || place.category !== 'food') return marks;
  if (need === 'vegan' && place.details?.vegan === 'no') return [{ kind: 'none', label: 'אין טבעוני', why: MAP }];
  const label = need === 'kosher' ? 'לא ידוע אם כשר' : need === 'vegan' ? 'לא ידוע אם יש טבעוני' : 'לא ידוע אם מתאים';
  return [{ kind: 'unknown', label, why: 'אין על זה מידע ברשימות ובמפה. אם בדקתם, אפשר לסמן בכרטיס של המקום.' }];
}

/** Nothing known says these travellers can eat here. A regular kitchen with vegan dishes is enough only for who asked for vegan. */
export function mayNotSuit(place: Place, need: FoodNeed): boolean {
  if (need === 'any' || place.category !== 'food') return false;
  const kinds = foodMarks(place, need).map((m) => m.kind);
  return !kinds.some((k) => k === 'kosher' || k === 'vegan' || (k === 'options' && need === 'vegan'));
}
