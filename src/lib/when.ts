// The "when?" answers offered on the welcome page: the nearest weekend, next month, the next Jewish holiday and the
// summer break, worked out from today's date. Each carries the dates it stands for, so choosing one can fill them in.
export interface WhenChip {
  id: string;
  label: string;
  /** The dates in short, shown beside the label. */
  hint: string;
  /** Said to the assistant after what the user wrote. */
  phrase: string;
  startDate?: string;
  startMonth?: string;
  /** The length of the trip, when the dates have an end. */
  days?: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const monthName = (d: Date) => new Intl.DateTimeFormat('he-IL', { month: 'long' }).format(d);
const short = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}`;
const long = (d: Date) => `${d.getDate()} ב${monthName(d)} ${d.getFullYear()}`;

/** The first day of each holiday worth planning a trip around, in the Hebrew calendar (English month names, as the browser gives them). */
const HOLIDAYS: { month: string; day: number; name: string }[] = [
  { month: 'Tishri', day: 1, name: 'ראש השנה' },
  { month: 'Tishri', day: 15, name: 'סוכות' },
  { month: 'Kislev', day: 25, name: 'חנוכה' },
  { month: 'Nisan', day: 15, name: 'פסח' },
  { month: 'Sivan', day: 6, name: 'שבועות' },
];

function nextHoliday(from: Date): { name: string; date: Date } | null {
  const hebrew = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long' });
  for (let i = 0; i < 400; i++) {
    const date = addDays(from, i);
    const parts = Object.fromEntries(hebrew.formatToParts(date).map((p) => [p.type, p.value]));
    const hit = HOLIDAYS.find((h) => h.month === parts.month && h.day === Number(parts.day));
    if (hit) return { name: hit.name, date };
  }
  return null;
}

const parse = (s: string) => {
  const d = new Date(`${s}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Dates the user picked on a calendar: a start, and an end when they have one. */
export function customWhen(from: string, to: string | null): WhenChip | null {
  const a = parse(from);
  if (!a) return null;
  const b = to ? parse(to) : null;
  const end = b && b >= a ? b : null;
  const days = end ? Math.round((end.getTime() - a.getTime()) / 86_400_000) + 1 : undefined;
  return {
    id: 'custom',
    label: 'התאריכים שלי',
    hint: end ? `${short(a)}–${short(end)}` : short(a),
    phrase: end ? `בין ${long(a)} ל-${long(end)}` : `החל מ-${long(a)}`,
    startDate: from,
    days,
  };
}

export function whenChips(now: Date = new Date()): WhenChip[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const chips: WhenChip[] = [];

  // Friday and Saturday: today, when it is a Friday.
  const fri = addDays(today, (5 - today.getDay() + 7) % 7);
  const sat = addDays(fri, 1);
  const span = fri.getMonth() === sat.getMonth() ? `${fri.getDate()}–${short(sat)}` : `${short(fri)}–${short(sat)}`;
  chips.push({ id: 'weekend', label: 'סופ״ש הקרוב', hint: span, phrase: `בסופ״ש הקרוב (שישי–שבת, ${short(fri)}–${short(sat)})`, startDate: iso(fri) });

  const next = new Date(today.getFullYear(), today.getMonth() + 1, 1, 12);
  chips.push({ id: 'month', label: 'חודש הבא', hint: monthName(next), phrase: `בחודש הבא (${monthName(next)} ${next.getFullYear()})`, startMonth: `${next.getFullYear()}-${pad(next.getMonth() + 1)}` });

  const holiday = nextHoliday(today);
  if (holiday) chips.push({ id: 'holiday', label: holiday.name, hint: short(holiday.date), phrase: `ב${holiday.name} (החל מ-${long(holiday.date)})`, startDate: iso(holiday.date) });

  // The summer break is July and August: this year's while it is still ahead (or on), next year's after.
  const year = today.getMonth() <= 7 ? today.getFullYear() : today.getFullYear() + 1;
  chips.push({ id: 'summer', label: 'חופש הקיץ', hint: 'יולי–אוגוסט', phrase: `בחופש הקיץ (יולי–אוגוסט ${year})`, startMonth: `${year}-07` });
  return chips;
}
