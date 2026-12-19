/**
 * Famous places that are closed one fixed day a week, for when the map does not know their hours.
 * Only what a source confirmed in December 2026; the board says to check again before going.
 * 0 = Sunday … 6 = Saturday.
 */
const CLOSED: { called: RegExp; day: number; source: string }[] = [
  { called: /taj mahal|טאג.?\s*מ[הא]*ל/i, day: 5, source: 'incredibleindia.gov.in' },
  { called: /akshardham|אקשארדה?אם/i, day: 1, source: 'delhitourism.gov.in' },
  { called: /\blouvre\b|מוזיאון הלובר/i, day: 2, source: 'parisjetaime.com' },
  { called: /mus[eé]e d.orsay|orsay museum|מוזיאון (?:ד)?אורסה/i, day: 1, source: 'parisjetaime.com' },
  { called: /(?:palace|ch[aâ]teau) (?:of|de) versailles|ארמון ורסאי/i, day: 1, source: 'parisjetaime.com' },
  { called: /uffizi|אופיצי/i, day: 1, source: 'uffizi.it' },
  { called: /galleria dell.accademia|accademia gallery|גלריית האקדמיה/i, day: 1, source: 'italyperfect.com' },
  { called: /galleria borghese|borghese gallery|גלריה בורגזה|גלריית בורגזה/i, day: 1, source: 'italyperfect.com' },
  { called: /vatican museums?|musei vaticani|sistine chapel|מוזיאוני הוותיקן|הקפלה הסיסטינית/i, day: 0, source: 'museivaticani.va' },
  { called: /topkap[iı]|טופקאפי/i, day: 2, source: 'istanbul.com' },
  { called: /dolmabah[cç]e|דולמבהצ/i, day: 1, source: 'istanbul-tourist-information.com' },
  { called: /metropolitan museum of art|\bthe met\b(?! (?:opera|cloisters))|מוזיאון המטרופוליטן/i, day: 3, source: 'dailypassport.com' },
  { called: /ghibli museum|מוזיאון (?:סטודיו )?ג.?יבלי/i, day: 2, source: 'klook.com' },
  { called: /tokyo national museum|המוזיאון הלאומי של טוקיו/i, day: 1, source: 'klook.com' },
];

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

/** The weekday a famous place is always closed on. null when none is known. */
export function weeklyClosing(p: { name: string; lookup?: string | null }): { day: number; text: string } | null {
  const hit = CLOSED.find((c) => c.called.test(p.name) || c.called.test(p.lookup ?? ''));
  return hit ? { day: hit.day, text: hit.day === 6 ? 'בשבתות' : `בימי ${DAYS[hit.day]}` } : null;
}
