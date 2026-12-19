import { PACES, PARTIES, TRANSPORTS, frameMissing, type FrameField } from '../shared/frame';
import { lodgingSlots } from '../shared/plan';
import { chapterOfDays, nextFill as nextPart } from '../shared/chapters';
import type { Trip } from '../shared/types';

/**
 * A turn that changed the board and ended without a word to the user (the rounds ran out, or the model stopped on a tool):
 * what was done, said from the board itself, and what is still empty.
 */
export function closingNote(before: Trip | undefined, now: Trip): { text: string; rest: number[] } | null {
  const had = new Set(before?.days.flatMap((d) => d.stops) ?? []);
  const fresh = now.days.flatMap((d) => d.stops).filter((id) => !had.has(id)).length;
  const days = now.days.filter((d) => d.stops.some((id) => !had.has(id))).map((d) => d.number);
  const rest = now.stage === 'attractions' ? nextPart(now) : [];
  if (!fresh && !rest.length) return null;
  const done = fresh ? `הלוח עודכן: ${fresh === 1 ? 'מקום אחד נוסף' : `${fresh} מקומות נוספו`} (${days.length === 1 ? `יום ${days[0]}` : `ימים ${daysList(days)}`}).` : 'הלוח עודכן.';
  const left = rest.length ? ` ${rest.length === 1 ? `יום ${rest[0]} עדיין ריק` : `ימים ${daysList(rest)} עדיין ריקים`}: אפשר לבקש שאמשיך.` : '';
  return { text: `${done}${left}`, rest };
}

/** "3, 9–14": days in a row as a range, the others by number. */
export function daysList(days: number[]): string {
  const runs: number[][] = [];
  for (const n of days) if (runs.length && runs[runs.length - 1].at(-1) === n - 1) runs[runs.length - 1].push(n);
  else runs.push([n]);
  return runs.map((r) => (r.length === 1 ? `${r[0]}` : `${r[0]}–${r.at(-1)}`)).join(', ');
}

/** The usual answers to a frame question about something still missing: "when?", "who is travelling?". */
function frameAnswers(trip: Trip, text: string): string[] {
  if (trip.stage !== 'frame') return [];
  // Only the closing question counts: a summary before it may mention the same words.
  const question = text.split(/[.!\n]/).filter((part) => part.includes('?')).pop() ?? '';
  const asked: [FrameField, RegExp, string[]][] = [
    ['destination', /לאן|יעד|איפה/, ['תציע לי יעדים', 'יש לי יעד בראש']],
    ['days', /כמה ימים|כמה זמן|משך|לכמה/, ['סוף שבוע ארוך', 'שבוע', '10 ימים', 'שבועיים']],
    ['when', /מתי|תאריך|תאריכים|חודש|עונה/, ['בחודש הקרוב', 'בקיץ', 'עוד לא סגור']],
    ['party', /מי נוסע|מי טס|עם מי|הרכב|כמה אתם|כמה נוסעים/, PARTIES.map((x) => x.label)],
    ['pace', /קצב/, PACES.map((x) => x.label)],
    ['transport', /רכב|תחבורה|מתנייד|להתנייד/, TRANSPORTS.map((x) => x.label)],
  ];
  const missing = new Set(frameMissing(trip).map((m) => m.field));
  return asked.find(([field, words]) => missing.has(field) && words.test(question))?.[2] ?? [];
}

/**
 * Reply chips for a turn that ended on a question without any. Tapping beats typing, and
 * smaller models often forget to offer them, so the common cases are covered here.
 */
export function fallbackReplies(before: Trip, after: Trip, text: string): string[] {
  // Lodging: after area recommendations or a picked area, the next steps are always the same few.
  const of = (t: Trip, status: string) => Object.values(t.stays).filter((x) => x.status === status && !x.booked).map((x) => x.id).sort().join();
  if (after.stage === 'lodging' && of(before, 'in_trip') !== of(after, 'in_trip') && of(after, 'in_trip')) {
    const more = lodgingSlots(after).some((x) => x.status === 'open');
    return [...(more ? ['למשבצת הלינה הבאה'] : []), 'ממשיכים לאטרקציות', 'המלץ על אזור אחר'];
  }
  if (after.stage === 'lodging' && of(before, 'suggested') !== of(after, 'suggested') && of(after, 'suggested')) {
    return ['תבחר אתה את המתאים ביותר', 'המלץ על עוד אזורים'];
  }
  // Attractions: new cards on the board, or a changed itinerary, each have their usual next steps.
  if (after.stage === 'attractions') {
    // Backups wait under their day: placing them all would undo them.
    const places = (t: Trip, status: string) => Object.values(t.places).filter((p) => p.status === status && !p.backupDay).map((p) => p.id).sort().join();
    const days = (t: Trip) => JSON.stringify(t.days.map((d) => d.stops));
    const next = nextPart(after);
    const emptyDays = after.days.some((d) => !d.stops.length);
    // "Shall I put X instead of Y?" is answered first, whatever else the turn put on the board.
    const closing = text.trim().split(/(?<=[.!?])\s|\n/).filter(Boolean).pop()?.trim() ?? '';
    if (/^(?:האם |ה?רוצ(?:ה|ים|ות)\s+(?:ש|ל)|ה?תרצ[הו]\s+(?:ש|ל)|להוסיף|להחליף|להוריד|שנוסיף|שנחליף|שא[א-ת]+|בטוחים)/.test(closing) && closing.endsWith('?') && !/\sאו\s/.test(closing)) return ['כן', 'לא'];
    if (places(before, 'suggested') !== places(after, 'suggested') && places(after, 'suggested') && days(before) === days(after)) {
      // One new card is one thing to say yes to; "place everything" is for a batch.
      const had = new Set(Object.keys(before.places));
      const fresh = Object.values(after.places).filter((p) => p.status === 'suggested' && !p.backupDay && !had.has(p.id));
      if (fresh.length === 1) return [`תוסיף את ${fresh[0].name} למסלול`, 'עוד הצעות', 'לא, תודה'];
      return ['שבץ לי הכול לימים', 'עוד הצעות', 'משהו אחר לגמרי'];
    }
    if (days(before) !== days(after)) return [...(next.length ? [next.length === 1 ? `תמלא את יום ${next[0]}` : chapterOfDays(after, next) ? `תמלא את ${chapterOfDays(after, next)!.name} (ימים ${daysList(next)})` : `תמלא את ימים ${daysList(next)}`] : emptyDays ? ['מלא גם את הימים הריקים'] : [lodgingSlots(after).some((s) => s.status === 'open' || s.status === 'area') ? 'נראה טוב, ממשיכים ללינה' : 'נראה טוב, ממשיכים לסיכום']), 'רוצה לשנות משהו'];
    // A plain yes/no question, not a choice between two things.
    const question = text.trim().split(/[.!\n]/).filter((part) => part.includes('?')).pop()?.trim() ?? '';
    if (/^(?:האם|ה?רוצים|ה?תרצו|להוסיף|שנוסיף|בטוחים)/.test(question) && !/\sאו\s/.test(question)) return ['כן', 'לא'];
  }
  if (!text.includes('?')) return [];
  const frame = (t: Trip) => JSON.stringify([t.destination, t.daysCount, t.startDate, t.startMonth, t.datesOpen, t.travelers, t.preferences]);
  const bases = (t: Trip) => JSON.stringify(t.days.map((d) => d.base?.name ?? null));
  if (bases(before) !== bases(after) && after.days.some((d) => d.base)) return ['מאשר את השלד', 'רוצה לשנות משהו'];
  // A short list of options in the text: offer each one as a chip.
  const items = text
    .split('\n')
    .map((line) => /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line)?.[1])
    .filter((item): item is string => Boolean(item))
    .map((item) => (/\*\*(.+?)\*\*/.exec(item)?.[1] ?? item.split(/\s*(?:\(|:|–|—|\s-\s)/)[0]).replace(/[*_`]/g, '').replace(/\s*\([^)]*\)/g, '').replace(/[:：\s]+$/, '').trim())
    .filter((head) => head.length >= 2 && head.length <= 32);
  // Remarks in a numbered list are not choices: the question has to ask which one.
  const choosing = /איזה|איזו|אילו|מה מ|במה|מה (?:ת|מתאים|עדיף|מועדף)|לבחור|או\s/.test(text.split('\n').filter((l) => l.includes('?')).pop() ?? '');
  const listed = choosing && items.length >= 2 && items.length <= 5 ? [...new Set(items)] : [];
  // A direct question about a missing detail comes before any confirming: the model's own list, or the usual answers.
  const answers = frameAnswers(after, text);
  if (answers.length) return listed.length ? listed : answers;
  if (after.stage === 'frame' && frame(before) !== frame(after) && !frameMissing(after).some((m) => m.hard)) {
    return ['מאשר, ממשיכים לשלד', 'רוצה לשנות משהו'];
  }
  return listed;
}
