import { baseLegs, dayRoom, nextPart, type BaseLeg } from './plan';
import { haversineKm } from './geo';
import type { Trip } from './types';

/**
 * A chapter: a run of neighbouring bases that are worth thinking about together, a country or a region of one.
 * It is a grouping laid over the skeleton and changes nothing in it: days, nights and stops stay as they are.
 */
export interface Chapter {
  /** The first day. Stable while the chapter keeps its start. */
  id: number;
  /** Its first leg, as the user's choices name it. */
  key: string;
  /** The keys of its legs, in order. */
  legKeys: string[];
  /** The user named it. */
  named: boolean;
  index: number;
  /** "Thailand", as written in the bases' search area. */
  country: string | null;
  /** Hebrew: the country when it is one chapter, else the first and last base. */
  name: string;
  days: number[];
  nights: number;
  legs: BaseLeg[];
}

/** Trips of up to this many days, in one country, are not divided. The user may still ask for more. */
export const CHAPTERS_FROM_DAYS = 9;
/** A chapter shorter than this is not worth its own card. */
const MIN_CHAPTER_DAYS = 3;
/** A move this long (or any flight) is a natural place to start a new chapter. */
const LONG_MOVE_KM = 200;

const countryOf = (leg: BaseLeg): string | null => {
  const last = leg.base?.searchArea.split(',').pop()?.trim();
  return last ? last : null;
};

let hebrew: Map<string, string> | null = null;
/** "Thailand" -> "תאילנד". Built once from the browser's own country names. */
function hebrewCountry(english: string): string | null {
  if (!hebrew) {
    hebrew = new Map();
    const en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    const he = new Intl.DisplayNames(['he'], { type: 'region', fallback: 'none' });
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        const e = en.of(code);
        const h = he.of(code);
        if (e && h && e !== code) hebrew.set(e.toLowerCase(), h);
      }
    }
  }
  return hebrew.get(english.toLowerCase()) ?? null;
}

const daysOf = (legs: BaseLeg[]) => legs.reduce((n, l) => n + l.days.length, 0);
/**
 * A long move, by the straight line between the two bases: road times arrive after the page loads, and a division
 * that depended on them would change under the user's eyes.
 */
const isGap = (prev: BaseLeg, leg: BaseLeg) => {
  if (leg.travel?.air === true) return true;
  const a = prev.base;
  const b = leg.base;
  return !!(a && b && a.lat != null && a.lng != null && b.lat != null && b.lng != null && haversineKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) >= LONG_MOVE_KM);
};

/** Names each leg by its base and which visit there it is: "moab", "bangkok#2". Holds when days move. */
export function legKeys(legs: BaseLeg[]): string[] {
  const seen = new Map<string, number>();
  return legs.map((l) => {
    const name = (l.base?.name ?? '').trim().toLowerCase();
    const visit = (seen.get(name) ?? 0) + 1;
    seen.set(name, visit);
    return visit === 1 ? name : `${name}#${visit}`;
  });
}

/**
 * Cut a long run of legs at its natural seams, flights first, then the most even halves.
 * loose: the user asked for chapters on a short trip, so any move between bases may start one.
 */
function divide(legs: BaseLeg[], loose = false): BaseLeg[][] {
  if (daysOf(legs) <= (loose ? 4 : CHAPTERS_FROM_DAYS)) return [legs];
  let best = -1;
  let bestScore = Infinity;
  for (let i = 1; i < legs.length; i++) {
    if (!loose && !isGap(legs[i - 1], legs[i])) continue;
    const left = daysOf(legs.slice(0, i));
    const right = daysOf(legs.slice(i));
    const least = loose ? 2 : MIN_CHAPTER_DAYS;
    if (left < least || right < least) continue;
    const score = (legs[i].travel?.air ? 0 : isGap(legs[i - 1], legs[i]) ? 500 : 1000) + Math.abs(left - right);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best < 0 ? [legs] : [...divide(legs.slice(0, best), loose), ...divide(legs.slice(best), loose)];
}

/**
 * The chapters of a long or multi-country trip, or null when the trip is short and in one place.
 * Decided in code, from where the bases are: first by country, then by long moves. That is the default and
 * not a rule: the user may start chapters where they like, name them, ask for them on a short trip or for none.
 */
export function chaptersOf(trip: Trip): Chapter[] | null {
  const plan = trip.chapterPlan;
  if (plan?.mode === 'never') return null;
  const legs = baseLegs(trip).filter((l) => l.base);
  if (!legs.length) return null;
  const keys = legKeys(legs);
  // One run per country; a base whose country is unknown joins the run before it.
  const runs: { country: string | null; legs: BaseLeg[] }[] = [];
  for (const leg of legs) {
    const country = countryOf(leg);
    const last = runs[runs.length - 1];
    if (last && (!country || !last.country || country.toLowerCase() === last.country.toLowerCase())) {
      last.legs.push(leg);
      last.country ??= country;
    } else runs.push({ country, legs: [leg] });
  }
  const countries = new Set(runs.map((r) => r.country?.toLowerCase()).filter(Boolean)).size;
  const asked = plan?.mode === 'always';
  if (!plan?.starts && !asked && trip.daysCount <= CHAPTERS_FROM_DAYS && countries < 2) return null;

  let parts: BaseLeg[][];
  if (plan?.starts) {
    // The user's own division: a chapter starts at the first leg and at each leg they chose.
    const starts = new Set(plan.starts);
    parts = [];
    legs.forEach((leg, i) => {
      if (i === 0 || starts.has(keys[i])) parts.push([leg]);
      else parts[parts.length - 1].push(leg);
    });
  } else {
    parts = runs.flatMap((r) => divide(r.legs));
    if (asked && parts.length < 2) parts = runs.flatMap((r) => divide(r.legs, true));
  }
  if (parts.length < 2) return null;

  const countriesIn = (part: BaseLeg[]) => [...new Set(part.map((l) => countryOf(l)?.toLowerCase()).filter((c): c is string => Boolean(c)))];
  return parts.map((part, index) => {
    const first = part[0].base!.name;
    const last = part[part.length - 1].base!.name;
    const english = part.map(countryOf).find(Boolean) ?? null;
    const country = english ? (hebrewCountry(english) ?? english) : null;
    // The country's name when the chapter is all of it and nothing else; else where it starts and ends.
    const mine = countriesIn(part);
    const whole = mine.length === 1 && parts.every((other) => other === part || !countriesIn(other).includes(mine[0]));
    const key = keys[legs.indexOf(part[0])];
    const given = plan?.names?.[key];
    return {
      id: part[0].id,
      key,
      legKeys: part.map((l) => keys[legs.indexOf(l)]),
      named: Boolean(given),
      index,
      country,
      name: given ?? (whole && country ? country : first === last ? first : `${first} – ${last}`),
      days: part.flatMap((l) => l.days),
      nights: part.reduce((n, l) => n + l.nights, 0),
      legs: part,
    };
  });
}

/** How many days one turn of the assistant fills. */
const FILL_DAYS = 8;

/**
 * What to fill next on a trip with chapters: the empty days of the first chapter that still has any.
 * Empty when everything left sits in one chapter and is short enough to be filled at once.
 * A trip without chapters is filled in plain parts of up to eight days.
 */
export function nextFill(trip: Trip): number[] {
  const chapters = chaptersOf(trip);
  if (!chapters) return nextPart(trip);
  const open = trip.days.filter((d) => !d.stops.length && !dayRoom(trip, d.number).none).map((d) => d.number);
  const chapter = chapters.find((c) => c.days.some((d) => open.includes(d)));
  if (!chapter) return [];
  const mine = open.filter((d) => chapter.days.includes(d));
  if (mine.length === open.length && mine.length <= FILL_DAYS) return [];
  return mine.slice(0, FILL_DAYS);
}

/** The chapter a set of days belongs to, when all of them are in one. */
export function chapterOfDays(trip: Trip, days: number[]): Chapter | null {
  if (!days.length) return null;
  return chaptersOf(trip)?.find((c) => days.every((d) => c.days.includes(d))) ?? null;
}

/** How much of a chapter is planned: days that have stops, out of the days that can hold any. */
export function chapterFill(trip: Trip, chapter: Chapter): { filled: number; total: number } {
  const days = trip.days.filter((d) => chapter.days.includes(d.number));
  const usable = days.filter((d) => d.stops.length || !dayRoom(trip, d.number).none);
  return { filled: usable.filter((d) => d.stops.length).length, total: usable.length };
}

/** What a chapter is about, in a few names: the anchors of its days first, then the other musts. */
export function chapterHighlights(trip: Trip, chapter: Chapter, most = 3): string[] {
  const stops = trip.days.filter((d) => chapter.days.includes(d.number)).flatMap((d) => d.stops.map((id) => trip.places[id]).filter(Boolean));
  const picked = [...stops.filter((p) => p.anchor), ...stops.filter((p) => !p.anchor && p.priority === 'must' && p.category !== 'food')];
  return [...new Set(picked.map((p) => p.name))].slice(0, most);
}

/** The bases of a chapter in order, each once: "Moab, Page, Grand Canyon". */
export const chapterBases = (chapter: Chapter): string[] => [...new Set(chapter.legs.map((l) => l.base!.name))];
