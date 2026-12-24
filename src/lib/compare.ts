// The comparison of versions as A4 pages, and saving it as a file.
import type { Comparison } from '../../shared/compare';
import { printPages, savePdf } from './tripPdf';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

type Row = { html: string; weight: number; days?: boolean };

/** The pages of the comparison. Columns are fixed, so a row's height follows from its text. */
export function comparisonPages(c: Comparison, title: string, today: string): string {
  const n = c.labels.length;
  const first = 52;
  const col = (180 - first) / n; // mm of each version's column
  const per = Math.max(8, Math.floor(col / 1.9)); // characters in a line of it
  const lines = (s: string) => Math.max(1, Math.ceil(s.length / per));
  const firstLines = (s: string) => Math.max(1, Math.ceil(s.length / Math.floor((first - 4) / 1.9)));
  const grey = 'font-size:8.5pt;color:#5c6b7a;';
  const cell = 'padding:1.5mm 2mm;border-bottom:0.2mm solid #e6dfd2;vertical-align:top;overflow-wrap:anywhere;';
  const colsOf = (f: number) => `<colgroup><col style="width:${f}mm">${c.labels.map(() => `<col style="width:${(180 - f) / n}mm">`).join('')}</colgroup>`;
  // The day-by-day part has a narrow first column: its cells need the room.
  const dayFirst = 14;
  const dayPer = Math.max(8, Math.floor((180 - dayFirst) / n / 1.9));
  const dayLines = (s: string) => Math.max(1, Math.ceil(s.length / dayPer));
  const rows: Row[] = [];
  const heading = (t: string) => rows.push({ weight: 14, html: `<tr><td colspan="${n + 1}" style="padding:5mm 0 1.5mm;font-size:13pt;font-weight:800">${esc(t)}</td></tr>` });
  const header = (a: string) => rows.push({ weight: 9, html: `<tr><th style="text-align:start;padding:2mm;${grey}font-weight:600;border-bottom:0.4mm solid #1b2430">${esc(a)}</th>${c.labels.map((l) => `<th dir="auto" style="text-align:start;padding:2mm;font-size:9.5pt;font-weight:800;border-bottom:0.4mm solid #1b2430;overflow-wrap:anywhere">${esc(cut(l, 40))}</th>`).join('')}</tr>` });
  const line = (label: string, cells: string[], weight?: number) => rows.push({ weight: weight ?? 4 + Math.max(...cells.map((x) => lines(x) * 4.8), firstLines(label) * 4.8), html: `<tr><td style="${cell}${grey}font-weight:600">${esc(label)}</td>${cells.map((x) => `<td dir="auto" style="${cell}">${esc(x)}</td>`).join('')}</tr>` });

  heading('במספרים');
  header('');
  for (const m of c.metrics) line(m.title, m.values.map((v) => cut(v, 40)));
  const most = Math.max(...c.bases.map((b) => b.length));
  if (most) {
    heading('איפה ישנים');
    header('');
    for (let i = 0; i < most; i++) line(i === 0 ? 'בסיסים' : '', c.bases.map((b) => (b[i] ? cut(b[i], 50) : '')));
  }

  heading('מה שונה בין הגרסאות');
  if (c.stops.length === 0) rows.push({ weight: 9, html: `<tr><td colspan="${n + 1}" style="${cell}${grey}">כל התחנות זהות בכל הגרסאות (${c.stopsInAll}).</td></tr>` });
  else {
    header('תחנה');
    for (const s of c.stops) rows.push({ weight: 4 + Math.max(firstLines(cut(s.name, 60)) * 4.8, 4.8), html: `<tr><td dir="auto" style="${cell}font-weight:600;font-size:9.5pt">${esc(cut(s.name, 60))}</td>${s.in.map((x) => `<td style="${cell}${x ? 'color:#0e8a7d;font-weight:800' : 'color:#b4bcc6'}">${x ? '✓' : '—'}</td>`).join('')}</tr>` });
    rows.push({ weight: 9, html: `<tr><td colspan="${n + 1}" style="padding-top:2mm;${grey}">${c.stopsInAll === 0 ? 'אין אף תחנה שמשותפת לכל הגרסאות.' : c.stopsInAll === 1 ? 'תחנה אחת משותפת לכל הגרסאות, והיא לא ברשימה.' : `${c.stopsInAll} תחנות משותפות לכל הגרסאות, והן לא ברשימה.`}</td></tr>` });
  }

  rows.push({ weight: 14, html: `<tr><td colspan="${n + 1}" style="padding:5mm 0 1.5mm;font-size:13pt;font-weight:800">יום אחרי יום</td></tr>` });
  rows.push({ days: true, weight: 9, html: `<tr><th style="text-align:start;padding:2mm;${grey}font-weight:600;border-bottom:0.4mm solid #1b2430">יום</th>${c.labels.map((l) => `<th dir="auto" style="text-align:start;padding:2mm;font-size:9.5pt;font-weight:800;border-bottom:0.4mm solid #1b2430;overflow-wrap:anywhere">${esc(cut(l, 40))}</th>`).join('')}</tr>` });
  for (const d of c.days) {
    const cells = d.cells.map((x) => (x ? `${x.title ? cut(x.title, 60) : 'בלי כותרת'} · ${x.stops === 0 ? 'בלי תחנות' : x.stops === 1 ? 'תחנה אחת' : `${x.stops} תחנות`}${x.base ? ` · ${cut(x.base, 24)}` : ''}` : '—'));
    rows.push({ days: true, weight: 4 + Math.max(...cells.map((x) => dayLines(x) * 4.8)), html: `<tr><td style="${cell}${grey}font-weight:600">${d.day}</td>${cells.map((x) => `<td dir="auto" style="${cell}">${esc(x)}</td>`).join('')}</tr>` });
  }

  // A page holds about 255 mm of rows, the first less for its heading; a heading never stays alone at a foot.
  const pages: Row[][] = [[]];
  let used = 0;
  for (const row of rows) {
    const room = 248 - (pages.length === 1 ? 26 : 0);
    const lonely = row.weight === 14 && used + 14 + 9 + 12 > room;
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
${i === 0 ? `<div style="border-bottom:0.6mm solid #1b2430;padding-bottom:3mm"><div style="${grey}">השוואה בין ${n} גרסאות · ${esc(today)}</div><div dir="auto" style="font-size:20pt;font-weight:800;line-height:1.15;overflow-wrap:anywhere">${name}</div></div>` : ''}
${tables(page)}
<div dir="auto" style="position:absolute;bottom:-9mm;inset-inline:0;text-align:center;font-size:8pt;color:#8b95a1;white-space:nowrap;overflow:hidden">${name} · ${i + 1} / ${pages.length}</div>
</div></section>`,
    )
    .join('');
}

/** Saves the comparison as a file; where the server cannot make one, the browser's print window opens. */
export async function saveComparison(c: Comparison, title: string): Promise<'ok' | 'printed' | 'failed'> {
  const d = new Date();
  const today = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  const html = comparisonPages(c, title, today);
  const result = await savePdf(html, `${title} - השוואת גרסאות`);
  if (result === 'ok') return 'ok';
  if (result === 'no-browser') {
    printPages(html);
    return 'printed';
  }
  return 'failed';
}
