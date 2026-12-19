/**
 * Opening hours as OpenStreetMap writes them ("Tu-Su 10:00-18:00; Mo off"), put into Hebrew.
 * Only the common, simple notation is translated. Anything else comes back as null, and the
 * original is shown as it is: a wrong translation of opening hours is worse than none.
 */
const DAYS: Record<string, string> = { Su: 'א׳', Mo: 'ב׳', Tu: 'ג׳', We: 'ד׳', Th: 'ה׳', Fr: 'ו׳', Sa: 'ש׳' };
const MONTHS: Record<string, string> = { Jan: 'ינואר', Feb: 'פברואר', Mar: 'מרץ', Apr: 'אפריל', May: 'מאי', Jun: 'יוני', Jul: 'יולי', Aug: 'אוגוסט', Sep: 'ספטמבר', Oct: 'אוקטובר', Nov: 'נובמבר', Dec: 'דצמבר' };

export function hebrewHours(raw: string): string | null {
  const text = raw.trim();
  if (text === '24/7') return 'פתוח תמיד';
  // Comments, week numbers, fallbacks and other rare forms are left to the original.
  if (/["\[\]|]|week|easter|SH|dawn|dusk/i.test(text)) return null;
  const rules = text.split(';').map((r) => r.trim()).filter(Boolean);
  const out: string[] = [];
  for (const rule of rules) {
    let rest = rule;
    const said: string[] = [];
    // Dates: "Apr 1-Jun 30,Sep 1-Oct 31"
    const dates = rest.match(/^((?:[A-Z][a-z]{2} \d{1,2}(?: ?- ?[A-Z][a-z]{2} \d{1,2})?)(?: ?, ?[A-Z][a-z]{2} \d{1,2}(?: ?- ?[A-Z][a-z]{2} \d{1,2})?)*):?\s*/);
    if (dates) {
      const one = (t: string) => {
        const [m, d] = t.trim().split(' ');
        return MONTHS[m] ? `${d} ב${MONTHS[m]}` : null;
      };
      const parts = dates[1].split(/ ?, ?/).map((range) => {
        const ends = range.split(/ ?- ?/).map(one);
        return ends.some((e) => e === null) ? null : ends.join(' – ');
      });
      if (parts.some((x) => x === null)) return null;
      said.push(parts.join(', '));
      rest = rest.slice(dates[0].length);
    }
    // Months: "Apr-Oct" or "Nov"
    const months = rest.match(/^([A-Z][a-z]{2})(?:\s*-\s*([A-Z][a-z]{2}))?:?\s*/);
    if (months && MONTHS[months[1]] && (!months[2] || MONTHS[months[2]])) {
      said.push(months[2] ? `${MONTHS[months[1]]}–${MONTHS[months[2]]}` : MONTHS[months[1]]);
      rest = rest.slice(months[0].length);
    }
    // Days: "Mo-Fr", "Sa,Su", "PH"
    const days = rest.match(/^((?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH))*)\s*/);
    if (days) {
      if (days[1].replace(/\s/g, '') === 'Mo-Su') said.push('כל יום');
      else said.push(days[1].replace(/\s/g, '').replace(/PH/g, 'חגים').replace(/Mo|Tu|We|Th|Fr|Sa|Su/g, (d) => DAYS[d]).replace(/-/g, '–').replace(/,/g, ', '));
      rest = rest.slice(days[0].length);
    }
    if (/^(off|closed)$/.test(rest)) said.push('סגור');
    else if (rest === 'sunrise-sunset') said.push('מהזריחה עד השקיעה');
    else if (/^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*$/.test(rest)) said.push(rest.replace(/\s/g, '').replace(/,/g, ', '));
    else if (rest === '' && said.length) said.push('פתוח');
    else return null;
    out.push(said.join(' '));
  }
  return out.length ? out.join(' · ') : null;
}

const WEEK: Record<string, number> = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
const minutesOfClock = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** Opening times of each weekday (0 = Sunday) in minutes from midnight, from the simple notation only. null when not understood. */
export function weekHours(raw: string): { open: number; close: number }[][] | null {
  const text = raw.trim();
  if (text === '24/7') return Array.from({ length: 7 }, () => [{ open: 0, close: 1440 }]);
  if (/["\[\]|]|week|easter|SH|PH|dawn|dusk|sunrise|sunset/i.test(text) || /[A-Z][a-z]{2}\s*[-:]/.test(text.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, ''))) return null;
  const week: { open: number; close: number }[][] = Array.from({ length: 7 }, () => []);
  let any = false;
  for (const rule of text.split(';').map((r) => r.trim()).filter(Boolean)) {
    const m = rule.match(/^((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))*)?\s*(off|closed|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})*)$/);
    if (!m) return null;
    const days = new Set<number>();
    if (!m[1]) for (let i = 0; i < 7; i++) days.add(i);
    else
      for (const part of m[1].replace(/\s/g, '').split(',')) {
        const [a, b] = part.split('-');
        if (b === undefined) days.add(WEEK[a]);
        else for (let i = WEEK[a]; ; i = (i + 1) % 7) {
          days.add(i);
          if (i === WEEK[b]) break;
        }
      }
    const spans = /^(off|closed)$/.test(m[2]) ? [] : m[2].split(',').map((s) => s.trim().split('-').map((t) => minutesOfClock(t.trim())));
    const list = spans.map(([open, close]) => ({ open, close: close <= open ? close + 1440 : close }));
    for (const d of days) week[d] = list; // a later rule overrides an earlier one for the same days
    any = true;
  }
  return any ? week : null;
}

/**
 * Judges a visit against the opening hours: arriving at `at` for `stay` minutes.
 * weekday null = the date is not known: it counts only when every day is the same.
 */
export function openCheck(raw: string, weekday: number | null, at: number, stay: number): { ok: true } | { ok: false; why: 'closed' | 'after' | 'before' | 'short'; from?: number; to?: number } | null {
  const week = weekHours(raw);
  if (!week) return null;
  const key = (d: { open: number; close: number }[]) => d.map((s) => `${s.open}-${s.close}`).join();
  if (weekday === null && !week.every((d) => key(d) === key(week[0]))) return null;
  const spans = week[weekday ?? 0];
  if (!spans.length) return { ok: false, why: 'closed' };
  if (spans.some((s) => at >= s.open && at + Math.min(stay, 30) <= s.close && at + stay <= s.close + 15)) return { ok: true };
  const cover = spans.find((s) => at >= s.open && at < s.close);
  if (cover) return { ok: false, why: 'short', to: cover.close };
  const next = spans.find((s) => s.open > at);
  if (next) return { ok: false, why: 'before', from: next.open };
  return { ok: false, why: 'after', to: spans[spans.length - 1].close };
}
