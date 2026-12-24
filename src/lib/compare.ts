// The comparison of versions: its colours and open/close state, the same thing as A4 pages, and saving it as a file.
import { create } from 'zustand';
import type { Comparison } from '../../shared/compare';
import { dayColor } from './meta';
import { printPages, savePdf } from './tripPdf';

/** One colour for each version, the same on the screen and in the file. */
export const VERSION_COLORS = ['#0e8a7d', '#7a5cc7', '#e0663a', '#2f7fd1', '#c4477a', '#c98a12'];

interface CompareUi {
  open: { data: Comparison; title: string } | null;
  show: (data: Comparison, title: string) => void;
  close: () => void;
}
export const useCompareUi = create<CompareUi>((set) => ({ open: null, show: (data, title) => set({ open: { data, title } }), close: () => set({ open: null }) }));

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const todayText = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

type Row = { html: string; weight: number; days?: boolean };

/** The pages of the comparison. Columns are fixed, so a row's height follows from its text. */
export function comparisonPages(c: Comparison, title: string, today: string): string {
  const n = c.labels.length;
  const first = 50;
  const col = (180 - first) / n; // mm of each version's column
  const per = Math.max(8, Math.floor(col / 1.9)); // characters in a line of it
  const lines = (s: string) => Math.max(1, Math.ceil(s.length / per));
  const firstLines = (s: string) => Math.max(1, Math.ceil(s.length / Math.floor((first - 4) / 1.9)));
  const grey = 'font-size:8.5pt;color:#5c6b7a;';
  const color = (i: number) => VERSION_COLORS[i % VERSION_COLORS.length];
  const cell = 'padding:1.6mm 2mm;border-bottom:0.2mm solid #ece6d8;vertical-align:top;overflow-wrap:anywhere;';
  const colsOf = (f: number) => `<colgroup><col style="width:${f}mm">${c.labels.map(() => `<col style="width:${(180 - f) / n}mm">`).join('')}</colgroup>`;
  const dayFirst = 14;
  const dayPer = Math.max(8, Math.floor((180 - dayFirst) / n / 1.9));
  const dayLines = (s: string) => Math.max(1, Math.ceil(s.length / dayPer));
  const rows: Row[] = [];
  const heading = (t: string, sub?: string) => rows.push({ weight: 14, html: `<tr><td colspan="${n + 1}" style="padding:6mm 0 1.5mm"><div style="font-size:13pt;font-weight:800;color:#1b2430">${esc(t)}</div>${sub ? `<div style="${grey}">${esc(sub)}</div>` : ''}</td></tr>` });
  const head = (a: string, days = false) => rows.push({ days, weight: 11, html: `<tr><th style="text-align:start;padding:2mm;${grey}font-weight:600;vertical-align:bottom">${esc(a)}</th>${c.labels.map((l, i) => `<th dir="auto" style="text-align:start;padding:2.2mm 2mm 2mm;font-size:9.5pt;font-weight:800;color:${color(i)};border-top:1.1mm solid ${color(i)};background:#f7f4ec;overflow-wrap:anywhere">${esc(cut(l, 40))}</th>`).join('')}</tr>` });
  const zebra = (i: number) => (i % 2 ? 'background:#fbf9f4;' : '');

  heading('במספרים', 'כל נושא בשורה: הצבע של כל גרסה זהה בכל הקובץ. מה שנמוך יותר מסומן ירוק, כשאפשר להשוות.');
  head('');
  c.metrics.forEach((m, k) => {
    const cells = m.values.map((v, i) => {
      const best = m.best?.includes(i);
      return `<td dir="auto" style="${cell}${zebra(k)}${best ? 'font-weight:800;color:#0e7a6d' : ''}">${esc(cut(v, 40))}${best ? ' <span style="font-size:7.5pt;font-weight:700;background:#dff3ee;color:#0e7a6d;border-radius:3mm;padding:0.3mm 1.5mm">הנמוך</span>' : ''}</td>`;
    });
    rows.push({ weight: 4 + Math.max(...m.values.map((v) => lines(cut(v, 40)) * 4.8), firstLines(m.title) * 4.8), html: `<tr><td style="${cell}${zebra(k)}${grey}font-weight:600">${esc(m.title)}</td>${cells.join('')}</tr>` });
  });

  const most = Math.max(0, ...c.bases.map((b) => b.length));
  if (most) {
    heading('איפה ישנים');
    head('');
    for (let i = 0; i < most; i++) rows.push({ weight: 4 + Math.max(...c.bases.map((b) => lines(cut(b[i] ?? '', 50)) * 4.8), 4.8), html: `<tr><td style="${cell}${grey}font-weight:600">${i === 0 ? 'בסיסים' : ''}</td>${c.bases.map((b) => `<td dir="auto" style="${cell}">${b[i] ? esc(cut(b[i], 50)) : ''}</td>`).join('')}</tr>` });
  }

  heading('מה שונה בין הגרסאות', c.stops.length ? 'תחנות שלא נמצאות בכל הגרסאות. עיגול צבעוני: יש בגרסה.' : undefined);
  if (c.stops.length === 0) rows.push({ weight: 9, html: `<tr><td colspan="${n + 1}" style="${cell}${grey}">כל התחנות זהות בכל הגרסאות (${c.stopsInAll}).</td></tr>` });
  else {
    head('תחנה');
    c.stops.forEach((s, k) => rows.push({ weight: 4 + Math.max(firstLines(cut(s.name, 60)) * 4.8, 4.8), html: `<tr><td dir="auto" style="${cell}${zebra(k)}font-weight:600;font-size:9.5pt">${esc(cut(s.name, 60))}</td>${s.in.map((x, i) => `<td style="${cell}${zebra(k)}">${x ? `<span style="display:inline-block;width:4.2mm;height:4.2mm;border-radius:50%;background:${color(i)};color:#fff;text-align:center;line-height:4.2mm;font-size:8pt;font-weight:800">✓</span>` : '<span style="color:#cfd5dc">·</span>'}</td>`).join('')}</tr>` }));
    rows.push({ weight: 9, html: `<tr><td colspan="${n + 1}" style="padding-top:2mm;${grey}">${c.stopsInAll === 0 ? 'אין אף תחנה שמשותפת לכל הגרסאות.' : c.stopsInAll === 1 ? 'תחנה אחת משותפת לכל הגרסאות, והיא לא ברשימה.' : `${c.stopsInAll} תחנות משותפות לכל הגרסאות, והן לא ברשימה.`}</td></tr>` });
  }

  heading('יום אחרי יום');
  head('יום', true);
  c.days.forEach((d, k) => {
    const cells = d.cells.map((x) => (x ? `${x.title ? cut(x.title, 60) : 'בלי כותרת'} · ${x.stops === 0 ? 'בלי תחנות' : x.stops === 1 ? 'תחנה אחת' : `${x.stops} תחנות`}${x.base ? ` · ${cut(x.base, 24)}` : ''}` : '—'));
    rows.push({ days: true, weight: 4 + Math.max(...cells.map((x) => dayLines(x) * 4.8)), html: `<tr><td style="${cell}${zebra(k)}"><span style="display:inline-block;width:6mm;height:6mm;border-radius:50%;background:${dayColor(d.day)};color:#fff;text-align:center;line-height:6mm;font-size:8.5pt;font-weight:800">${d.day}</span></td>${cells.map((x) => `<td dir="auto" style="${cell}${zebra(k)}${x === '—' ? 'color:#b4bcc6' : ''}">${esc(x)}</td>`).join('')}</tr>` });
  });

  // The cards at the top of the first page: a quick look before the detail.
  const kpi = (id: string) => c.metrics.find((m) => m.id === id)!.values;
  const cards = `<div style="display:flex;gap:3mm;margin-top:4mm">${c.labels.map((l, i) => `<div style="flex:1;min-width:0;border:0.3mm solid #e6dfd2;border-top:1.4mm solid ${color(i)};border-radius:2.5mm;padding:2.5mm 3mm;background:#fff"><div dir="auto" style="font-size:10pt;font-weight:800;color:${color(i)};overflow-wrap:anywhere;line-height:1.2">${esc(cut(l, 36))}</div><div style="${grey}margin-top:1.5mm">${esc(kpi('days')[i])} ימים · ${esc(kpi('stops')[i])} תחנות</div><div style="${grey}">נסיעה: ${esc(kpi('drive')[i])}</div><div style="font-size:11pt;font-weight:800;margin-top:1mm;color:#1b2430">${esc(cut(kpi('cost')[i], 24))}</div></div>`).join('')}</div>`;

  // A page holds about 248 mm of rows, the first less for its heading and cards; a heading never stays alone at a foot.
  const top = 26 + 33;
  const pages: Row[][] = [[]];
  let used = 0;
  for (const row of rows) {
    const room = 248 - (pages.length === 1 ? top : 0);
    const lonely = row.weight === 14 && used + 14 + 11 + 12 > room;
    if (used + row.weight > room || lonely) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(row);
    used += row.weight;
  }
  // Rows of the day-by-day part go in their own table, with a narrow first column.
  const tables = (page: Row[]) => {
    const parts: { days: boolean; html: string }[] = [];
    for (const r of page) {
      const last = parts[parts.length - 1];
      if (last && last.days === Boolean(r.days)) last.html += r.html;
      else parts.push({ days: Boolean(r.days), html: r.html });
    }
    return parts.map((p) => `<table style="width:100%;border-collapse:collapse;font-size:10pt;table-layout:fixed">${colsOf(p.days ? dayFirst : first)}${p.html}</table>`).join('');
  };
  const name = esc(cut(title, 60));
  return pages
    .map(
      (page, i) => `<section class="pdf-page"><div class="pdf-body" dir="rtl">
${i === 0 ? `<div style="border-bottom:0.6mm solid #1b2430;padding-bottom:3mm;display:flex;align-items:flex-end;justify-content:space-between"><div style="min-width:0"><div style="${grey}">השוואה בין ${n} גרסאות · ${esc(today)}</div><div dir="auto" style="font-size:22pt;font-weight:800;line-height:1.15;overflow-wrap:anywhere">${name}</div></div></div>${cards}` : ''}
${tables(page)}
<div dir="auto" style="position:absolute;bottom:-9mm;inset-inline:0;text-align:center;font-size:8pt;color:#8b95a1;white-space:nowrap;overflow:hidden">${name} · ${i + 1} / ${pages.length}</div>
</div></section>`,
    )
    .join('');
}

/** Saves the comparison as a file; where the server cannot make one, the browser's print window opens. */
export async function saveComparison(c: Comparison, title: string): Promise<'ok' | 'printed' | 'failed'> {
  const html = comparisonPages(c, title, todayText());
  const result = await savePdf(html, `${title} - השוואת גרסאות`);
  if (result === 'ok') return 'ok';
  if (result === 'no-browser') {
    printPages(html);
    return 'printed';
  }
  return 'failed';
}
