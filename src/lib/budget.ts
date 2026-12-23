// The budget window's own state, the trip's budget as the screen shows it, and the expense report as pages.
import { useMemo } from 'react';
import { create } from 'zustand';
import { KIND_LABEL, KIND_ORDER, budgetOf, rowsText, type BudgetView, type CostLine } from '../../shared/budget';
import { formatPrice } from '../../shared/lodging';
import { dayDate } from '../../shared/shabbat';
import type { Currency, Trip } from '../../shared/types';
import { useApp } from '../store';
import { useRates } from './rates';
import { printPages, savePdf } from './tripPdf';

interface BudgetUi {
  open: 'plan' | 'spent' | null;
  show: (tab?: 'plan' | 'spent') => void;
  close: () => void;
}
export const useBudgetUi = create<BudgetUi>((set) => ({ open: null, show: (tab = 'plan') => set({ open: tab }), close: () => set({ open: null }) }));

/** The budget of the trip on the board, in its currency, with today's rates when they are at hand. */
export function useBudget(): BudgetView & { ratesDate: string | null } {
  const trip = useApp((s) => s.trip);
  const rates = useRates(true);
  return useMemo(() => ({ ...budgetOf(trip, rates?.rates ?? null), ratesDate: rates?.date ?? null }), [trip, rates]);
}

export const ORIGIN_LABEL: Record<CostLine['origin'], string> = { booked: 'מההזמנה', user: 'קבעתם', assistant: 'הערכת העוזר', app: 'הערכה', none: 'חסר' };

export const ASK_PRICES = 'הערך לי את עלויות הטיול: מלא מחיר כניסה לכל תחנה שאין לה מחיר (לא למסעדות), והערך כמה עולה אוכל לאדם ליום וכמה תעלה ההתניידות בכל הטיול. מה שכבר קבעתי בעצמי נשאר כמו שהוא. ציין לכל מחיר מאיפה הוא.';

/** The most any one sum may be: the same bound the saved data is cleaned with. */
export const MAX_SUM = 10_000_000;

/** 24.12.2026 from 2026-12-24; anything else is shown as it came. */
export const dateText = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('.') : iso);

/** Today as the traveller's clock says it, not the UTC date. */
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** True when the trip has dates and its last day has passed. */
export function ended(trip: Trip): boolean {
  if (!trip.startDate || trip.daysCount < 1) return false;
  const last = dayDate(trip, trip.daysCount);
  return Boolean(last) && last! < localToday();
}

/** What a stop's entry price comes to for everyone going. */
export const sumOf = (p: { price?: { amount: number; per?: string } | null }, people: number) => (p.price ? (p.price.per === 'all' ? p.price.amount : p.price.amount * people) : 0);

/** The money a new expense starts in: the last one written, else the one the prices are in, else the budget's own. */
export function usualCoin(trip: Trip): Currency {
  const last = trip.budget.expenses[trip.budget.expenses.length - 1];
  if (last) return last.currency;
  for (const d of trip.days) for (const id of d.stops) if (trip.places[id]?.price) return trip.places[id].price!.currency;
  return trip.budget.currency;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The report as A4 pages: the estimate by its parts, every line of it, and what was paid, day by day. */
export function reportPages(trip: Trip, view: BudgetView & { ratesDate?: string | null }): string {
  const money = (n: number) => esc(formatPrice(n, view.currency));
  const own = (l: { cost: CostLine['cost']; inMain: number | null }) => (l.cost ? (l.inMain !== null ? money(l.inMain) : esc(formatPrice(l.cost.amount, l.cost.currency))) : 'אין מחיר');
  const grey = 'font-size:8.5pt;color:#5c6b7a;';
  const cell = 'padding:1.6mm 2.5mm;border-bottom:0.2mm solid #e6dfd2;vertical-align:top;overflow-wrap:anywhere;';
  const th = (t: string, end = false) => `<th style="text-align:${end ? 'end' : 'start'};padding:2mm 2.5mm;${grey}font-weight:600;border-bottom:0.4mm solid #1b2430">${t}</th>`;
  type Row = { html: string; weight: number };
  const rows: Row[] = [];
  const head = (text: string) => rows.push({ weight: 14, html: `<tr><td colspan="3" style="padding:5mm 0 1.5mm;font-size:13pt;font-weight:800">${esc(text)}</td></tr>` });
  const cols = (a: string, b: string, c: string) => rows.push({ weight: 8.5, html: `<tr>${th(a)}${th(b)}${th(c, true)}</tr>` });
  const doneAny = view.spent.list.length > 0;
  const any = view.counted > 0;

  // Columns are fixed (90 / 55 / 35 mm of 180), so a row's height follows from its text, whatever it holds.
  const lines = (s: string, per: number) => (s ? Math.ceil(s.length / per) : 0);
  const tall = (title: string, sub: string, from: string) => 3.4 + Math.max(lines(title, 34) * 4.6 + lines(sub, 48) * 3.7, lines(from, 28) * 3.7);
  const group = (inner: string) => `<colgroup><col style="width:90mm"><col style="width:55mm"><col style="width:35mm"></colgroup>${inner}`;

  head('לפי חלקים');
  cols('חלק', 'שולם בפועל', 'עוד מתוכנן');
  for (const k of KIND_ORDER) {
    const part = view.byKind[k];
    if (!part.lines.length && !part.paid) continue;
    const planned = part.lines.some((l) => l.inMain !== null) ? money(part.planned) : '—';
    rows.push({ weight: 8.8, html: `<tr><td style="${cell}"><b>${KIND_LABEL[k]}</b>${part.missing ? ` <span style="color:#8a6d1f;${grey}">· ${part.missing} בלי מחיר</span>` : ''}</td><td style="${cell}">${part.paid ? money(part.paid) : '—'}</td><td style="${cell}text-align:end;white-space:nowrap;font-weight:700">${planned}</td></tr>` });
  }
  const tail = `border-bottom:0;font-weight:800;`;
  rows.push({ weight: 10, html: `<tr><td style="${cell}${tail}">סך הכול</td><td style="${cell}${tail}">${view.spent.total ? money(view.spent.total) : '—'}</td><td style="${cell}${tail}text-align:end;white-space:nowrap;font-size:12pt">${view.planned > 0 || any ? money(view.planned) : '—'}</td></tr>` });

  head('ההערכה, שורה אחר שורה');
  cols('מה', 'מאיפה המספר', 'סכום');
  for (const k of KIND_ORDER) {
    for (const l of view.byKind[k].lines) {
      const from = cut([ORIGIN_LABEL[l.origin], l.source, l.checked ? dateText(l.checked) : null].filter(Boolean).join(' · '), 90);
      const title = cut(l.title, 90);
      const sub = cut(`${KIND_LABEL[k]} · ${l.sub}`, 100);
      rows.push({ weight: tall(title, sub, from), html: `<tr><td style="${cell}" dir="auto"><b>${esc(title)}</b><div style="${grey}">${esc(sub)}</div></td><td style="${cell}${grey}" dir="auto">${esc(from)}</td><td style="${cell}text-align:end;white-space:nowrap;font-weight:700">${own(l)}</td></tr>` });
    }
  }

  if (doneAny) {
    head('מה שולם בפועל');
    cols('הוצאה', 'יום', 'סכום');
    for (const e of [...view.spent.list].sort((a, b) => (a.day ?? 0) - (b.day ?? 0))) {
      const date = e.day && trip.startDate ? dayDate(trip, e.day) : null;
      const title = cut(e.title, 90);
      const when = e.day ? `יום ${e.day}${date ? ` · ${dateText(date)}` : ''}` : 'כל הטיול';
      rows.push({ weight: tall(title, KIND_LABEL[e.kind], when), html: `<tr><td style="${cell}" dir="auto"><b>${esc(title)}</b><div style="${grey}">${KIND_LABEL[e.kind]}</div></td><td style="${cell}">${esc(when)}</td><td style="${cell}text-align:end;white-space:nowrap;font-weight:700">${e.inMain !== null ? money(e.inMain) : esc(formatPrice(e.amount, e.currency))}</td></tr>` });
    }
  }

  const name = esc(cut(trip.title || trip.destination || 'הטיול', 60));
  const notes = [
    view.missing.length ? `${rowsText(view.missing.length)} בלי מחיר ולא בסכום.` : null,
    view.unturned.length || view.spent.unturned ? `חלק מהשורות (${view.unturned.length + view.spent.unturned}) במטבע אחר לא הומרו, כי אין שערי מטבע, ואינן בסכום.` : null,
    view.ratesDate ? `שערי המטבע מ-${dateText(view.ratesDate)}.` : null,
    'הערכה בלבד: מחירים משתנים, וכדאי לוודא לפני שמזמינים.',
  ].filter((x): x is string => Boolean(x));
  rows.push({ weight: 15 + notes.length * 6, html: `<tr><td colspan="3" style="padding-top:5mm;${grey}">${notes.map(esc).join(' ')}</td></tr>` });

  // A page holds 262 mm of rows, the first less because of its heading; a heading is never left alone at the foot of one.
  const top = 40;
  const pages: Row[][] = [[]];
  let used = 0;
  for (const row of rows) {
    const room = 258 - (pages.length === 1 ? top : 0);
    const lonely = row.weight === 14 && used + row.weight + 8.5 + 13 > room;
    if (used + row.weight > room || lonely) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(row);
    used += row.weight;
  }
  const today = localToday();
  const over = view.left !== null && any && view.left < 0 ? -view.left : 0;
  const title = doneAny ? (ended(trip) && view.planned === 0 ? 'כמה עלה הטיול' : 'דוח הוצאות') : 'הערכת עלויות';
  const sums = [any && view.people > 1 && view.total > 0 && !view.unturned.length ? `${money(view.perPerson)} לאדם · ${view.people} אנשים` : null, view.ceiling !== null ? `התקציב: ${money(view.ceiling)}` : null, doneAny && view.planned > 0 ? `מזה שולם ${money(view.spent.total)}` : null].filter(Boolean).join(' · ');
  return pages
    .map(
      (page, n) => `<section class="pdf-page"><div class="pdf-body" dir="rtl">
${
  n === 0
    ? `<div style="display:flex;align-items:flex-end;justify-content:space-between;border-bottom:0.6mm solid #1b2430;padding-bottom:4mm;gap:6mm">
  <div style="min-width:0"><div style="${grey}">${title} · ${dateText(today)}</div><div dir="auto" style="font-size:21pt;font-weight:800;line-height:1.15;overflow-wrap:anywhere">${name}</div></div>
  <div style="text-align:end;flex:none"><div style="${grey}">סך הכול בערך</div>${any ? `<div style="font-size:21pt;font-weight:800">${money(view.total)}</div>` : `<div style="font-size:13pt;font-weight:800">${view.unturned.length ? 'אין שערי מטבע להמרה' : 'עוד לא נכתבו מחירים'}</div>`}<div style="${grey}white-space:nowrap">${sums}</div>${over > 0 ? `<div style="${grey}color:#8a6d1f;white-space:nowrap">${money(over)} מעל התקציב</div>` : ''}</div>
</div>`
    : ''
}
<table style="width:100%;border-collapse:collapse;font-size:10pt;table-layout:fixed">${group(page.map((r) => r.html).join(''))}</table>
<div dir="auto" style="position:absolute;bottom:-9mm;inset-inline:0;text-align:center;font-size:8pt;color:#8b95a1;white-space:nowrap;overflow:hidden">${name} · ${n + 1} / ${pages.length}</div>
</div></section>`,
    )
    .join('');
}

/** Saves the report as a file; where the server cannot make one, the browser's print window opens instead. */
export async function saveReport(trip: Trip, view: BudgetView & { ratesDate?: string | null }): Promise<'ok' | 'printed' | 'failed'> {
  const html = reportPages(trip, view);
  const result = await savePdf(html, `${cut(trip.title || trip.destination || 'טיול', 60)} - ${view.spent.list.length ? 'דוח הוצאות' : 'הערכת עלויות'}`);
  if (result === 'ok') return 'ok';
  if (result === 'no-browser') {
    printPages(html);
    return 'printed';
  }
  return 'failed';
}
