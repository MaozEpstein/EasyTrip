/**
 * Is a place open right now, by the map's own "opening_hours" line. Only the plain forms are read:
 * "24/7", "Mo-Fr 09:00-18:00; Sa 10:00-14:00", several ranges in a day, "off", and ranges that run past midnight.
 * Anything with months, weeks, sun times or other rules answers null ("unknown"), never a guess.
 */
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function dayIndexes(sel: string): number[] | null {
  const out = new Set<number>();
  for (const part of sel.split(',')) {
    const m = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(part.trim());
    if (!m) return null;
    let i = DAYS.indexOf(m[1]);
    const end = DAYS.indexOf(m[2] ?? m[1]);
    for (let n = 0; n < 8; n++) {
      out.add(i);
      if (i === end) break;
      i = (i + 1) % 7;
    }
  }
  return [...out];
}

type Range = [number, number];
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function openNow(hours: string | null | undefined, now: Date = new Date()): boolean | null {
  if (!hours) return null;
  const text = hours.trim();
  if (/^24\/7$/.test(text)) return true;
  if (/[[\]]|week|sunrise|sunset|dawn|dusk|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\+|"|<|>|\|\|/i.test(text)) return null;
  // What each weekday holds, rules later in the line overriding earlier ones.
  const week: (Range[] | null)[] = Array(7).fill(null);
  for (const raw of text.split(';')) {
    let rule = raw.trim();
    if (!rule) continue;
    if (/^(PH|SH)\b/.test(rule) || /\b(PH|SH)\b/.test(rule)) {
      // A holiday rule: dropped, so the answer is for an ordinary day.
      rule = rule.replace(/(^|,)\s*(PH|SH)\s*/g, '$1').replace(/^,/, '').trim();
      if (!rule || /^(off|closed)$/.test(rule)) continue;
    }
    const m = /^(?:([A-Za-z,\- ]+?)\s+)?(off|closed|\d{2}:\d{2}-\d{2}:\d{2}(?:\s*,\s*\d{2}:\d{2}-\d{2}:\d{2})*)$/.exec(rule);
    if (!m) return null;
    const days = m[1] ? dayIndexes(m[1].replace(/\s/g, '')) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) return null;
    const ranges: Range[] | null = /^(off|closed)$/.test(m[2]) ? [] : m[2].split(',').map((r) => [minutes(r.trim().slice(0, 5)), minutes(r.trim().slice(6, 11))] as Range);
    for (const d of days) week[d] = ranges;
  }
  if (week.every((w) => w === null)) return null;
  const today = now.getDay();
  const at = now.getHours() * 60 + now.getMinutes();
  const inDay = (ranges: Range[] | null, from: 'today' | 'yesterday') =>
    (ranges ?? []).some(([a, b]) => (from === 'today' ? (b > a ? at >= a && at < b : at >= a) : b < a && at < b));
  return inDay(week[today], 'today') || inDay(week[(today + 6) % 7], 'yesterday');
}
