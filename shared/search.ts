// Search inside one trip: its stops, spare options and backups, the cards still waiting, where the nights are,
// the arrangements, and what was written in notes and in the diary. Nothing outside the trip is asked.
import { foodMarks } from './food';
import { dayPlan } from './plan';
import type { Place, Trip } from './types';

export type HitKind = 'stop' | 'backup' | 'suggestion' | 'stay' | 'logistics' | 'note' | 'diary';
export type HitGroup = 'days' | 'suggestions' | 'lodging' | 'logistics' | 'notes';
export type SearchFilter = 'food' | 'nature' | 'culture' | 'must' | 'diet' | 'unplaced';

export interface Hit {
  kind: HitKind;
  group: HitGroup;
  /** The place, the stay or the arrangement; for the diary, the day's number as text. */
  id: string;
  title: string;
  /** What was found when it is not in the title: a piece of the note or of the diary, around the words. */
  snippet?: string;
  /** The day it stands on. null: on no day (a waiting card, an arrangement of the whole trip). */
  day: number | null;
  /** For a stop: its place in the day, from 1. */
  order?: number;
  /** For a stop: about when it is reached, in minutes from midnight. */
  at?: number;
  priority?: 'must' | 'spare';
  /** For a stay: its nights. */
  nights?: number[];
  place?: Place;
  score: number;
}

export const GROUPS: { id: HitGroup; label: string }[] = [
  { id: 'days', label: 'בימים' },
  { id: 'suggestions', label: 'בהצעות' },
  { id: 'lodging', label: 'לינה' },
  { id: 'logistics', label: 'סידורים' },
  { id: 'notes', label: 'בהערות וביומן' },
];

export const FILTERS: { id: SearchFilter; label: string }[] = [
  { id: 'food', label: 'אוכל' },
  { id: 'nature', label: 'טבע' },
  { id: 'culture', label: 'תרבות' },
  { id: 'must', label: 'חובה' },
  { id: 'diet', label: 'כשר / טבעוני' },
  { id: 'unplaced', label: 'עוד לא שובץ' },
];

/** Letters and digits only, lower case, without Hebrew points: "Café", "cafe" and "CAFE" are one word. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u0591-\u05c7]/g, '')
    .toLowerCase()
    // The German sharp s is typed as two letters on most keyboards.
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const wordsOf = (query: string) => fold(query).split(' ').filter(Boolean);

/** How well a text answers the words: 0 when a word is missing. A name that starts with them comes first. */
function grade(text: string, words: string[]): number {
  const t = fold(text);
  if (!t || !words.length) return 0;
  let score = 0;
  for (const w of words) {
    const i = t.indexOf(w);
    if (i === -1) return 0;
    score += i === 0 ? 3 : t[i - 1] === ' ' ? 2 : 1;
  }
  return score / words.length + (t.startsWith(words.join(' ')) ? 1 : 0);
}

/** A piece of a long text around the first word found, so the row shows why it came up. */
function around(text: string, words: string[], span = 70): string {
  const lower = text.toLowerCase();
  const i = Math.max(0, ...words.map((w) => lower.indexOf(w)).filter((n) => n >= 0).slice(0, 1));
  const from = Math.max(0, i - 24);
  const piece = text.slice(from, from + span).replace(/\s+/g, ' ').trim();
  return `${from > 0 ? '…' : ''}${piece}${from + span < text.length ? '…' : ''}`;
}

/** The parts of a shown text that answer the query, for bold type: [text, found?] pieces in order. */
export function marked(text: string, query: string): [string, boolean][] {
  const words = [...new Set(wordsOf(query))].sort((a, b) => b.length - a.length);
  if (!words.length) return [[text, false]];
  // Folding keeps the length of plain Hebrew and Latin text, so places in the folded text are places in the shown one.
  const low = text.toLowerCase();
  const on = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    let i = low.indexOf(w);
    while (i !== -1) {
      for (let k = i; k < i + w.length; k++) on[k] = true;
      i = low.indexOf(w, i + w.length);
    }
  }
  const out: [string, boolean][] = [];
  for (let i = 0; i < text.length; i++) {
    if (out.length && out[out.length - 1][1] === on[i]) out[out.length - 1][0] += text[i];
    else out.push([text[i], on[i]]);
  }
  return out;
}

function passes(trip: Trip, place: Place, placed: boolean, filters: SearchFilter[]): boolean {
  return filters.every((f) => {
    if (f === 'food' || f === 'nature' || f === 'culture') return place.category === f;
    if (f === 'must') return place.priority === 'must';
    if (f === 'unplaced') return !placed;
    return foodMarks(place, 'either').some((m) => m.kind === 'kosher' || m.kind === 'vegan' || m.kind === 'options');
  });
}

/**
 * Everything in the trip that answers the words, the best first. With no words and a filter, all that passes the
 * filter; with neither, nothing. A filter speaks of places, so with one on only places are listed.
 */
export function searchTrip(trip: Trip, query: string, filters: SearchFilter[] = []): Hit[] {
  const words = wordsOf(query);
  if (!words.length && !filters.length) return [];
  const hits: Hit[] = [];
  const whereOf = new Map<string, { day: number; order: number; at?: number }>();
  for (const d of trip.days) {
    if (!d.stops.length) continue;
    const plan = dayPlan(trip, d.number);
    plan.stops.forEach((p, i) => whereOf.set(p.id, { day: d.number, order: i + 1, at: plan.schedule?.at[i] }));
  }

  for (const place of Object.values(trip.places)) {
    if (place.status === 'rejected') continue;
    const on = whereOf.get(place.id);
    // A card that is in the trip but on no day (its day was removed) is not shown anywhere: nothing to lead to.
    if (place.status === 'in_trip' && !on) continue;
    if (!passes(trip, place, Boolean(on), filters)) continue;
    const kind: HitKind = on ? 'stop' : place.backupDay ? 'backup' : 'suggestion';
    const base = { id: place.id, title: place.name, day: on?.day ?? place.backupDay ?? null, order: on?.order, at: on?.at, priority: place.priority, place };
    const group: HitGroup = kind === 'suggestion' ? 'suggestions' : 'days';
    if (!words.length) {
      hits.push({ ...base, kind, group, score: 1 });
      continue;
    }
    // The Hebrew name, then the name maps know it by.
    const byName = Math.max(grade(place.name, words), grade(place.lookup ?? '', words) * 0.9, grade(`${place.name} ${place.lookup ?? ''}`, words) * 0.8);
    if (byName) {
      hits.push({ ...base, kind, group, score: 10 + byName, ...(!grade(place.name, words) && place.lookup && { snippet: place.lookup }) });
      continue;
    }
    const note = place.note ?? '';
    if (grade(note, words)) hits.push({ ...base, kind: 'note', group: 'notes', snippet: around(note, words), score: 4 + grade(note, words) });
    else if (grade(`${place.description} ${place.area}`, words)) hits.push({ ...base, kind, group, snippet: around(place.description || place.area, words), score: 2 + grade(`${place.description} ${place.area}`, words) });
  }

  if (!filters.length) {
    for (const stay of Object.values(trip.stays)) {
      if (stay.status === 'rejected') continue;
      const score = Math.max(grade(stay.name, words), grade(`${stay.name} ${stay.searchArea} ${stay.address ?? ''}`, words) * 0.8);
      if (score) hits.push({ kind: 'stay', group: 'lodging', id: stay.id, title: stay.name, day: stay.nights[0] ?? null, nights: stay.nights, score: 8 + score, ...(!grade(stay.name, words) && { snippet: stay.address || stay.searchArea }) });
    }
    for (const item of trip.logistics) {
      const score = Math.max(grade(item.title, words) * 1.2, grade(`${item.title} ${item.detail}`, words));
      if (score) hits.push({ kind: 'logistics', group: 'logistics', id: item.id, title: item.title, day: item.day, score: 6 + score, ...(item.detail && { snippet: grade(item.title, words) ? item.detail.slice(0, 70) : around(item.detail, words) }) });
    }
    for (const [day, text] of Object.entries(trip.diary ?? {})) {
      if (grade(text, words)) hits.push({ kind: 'diary', group: 'notes', id: day, title: `היומן של יום ${day}`, day: Number(day), snippet: around(text, words), score: 3 + grade(text, words) });
    }
  }

  return hits.sort((a, b) => b.score - a.score || (a.day ?? 99) - (b.day ?? 99) || (a.order ?? 99) - (b.order ?? 99) || a.title.localeCompare(b.title, 'he'));
}

/** The hits by kind, in the order the window lists them; empty groups are left out. */
export function grouped(hits: Hit[]): { id: HitGroup; label: string; hits: Hit[] }[] {
  return GROUPS.map((g) => ({ ...g, hits: hits.filter((h) => h.group === g.id) })).filter((g) => g.hits.length);
}
