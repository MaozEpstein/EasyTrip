// The comparison of versions: its colours and open/close state, the same thing as A4 pages, and saving it as a file.
import { create } from 'zustand';
import { KIND_COLOR, KIND_LABEL } from '../../shared/budget';
import type { Comparison } from '../../shared/compare';
import { formatPrice } from '../../shared/lodging';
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


/** What the cost figures stand on when some of them are the app's own estimate. */
export const ROUGH_NOTE = '≈ הערכה גסה של האפליקציה: אוכל, לינה והתניידות לפי מחירים אופייניים במדינה, בלי טיסות ובלי מחירי כניסה. מחיר שתכתבו בעצמכם בטיול יחליף אותה.';

export interface Chart {
  title: string;
  hint?: string;
  html: string;
  /** Height on a page, in mm, with its title. */
  mm: number;
}

const hoursOf = (m: number) => `${(Math.round(m / 6) / 10).toFixed(1)} ש׳`;

/**
 * The charts, as plain HTML with inline styles: the window and the file show the same thing.
 * `h` is the height of the plot (a length), so each place can pick its own unit.
 */
export function chartsOf(c: Comparison, h: string): Chart[] {
  const out: Chart[] = [];
  const n = c.labels.length;
  const color = (i: number) => VERSION_COLORS[i % VERSION_COLORS.length];
  const legend = `<div style="display:flex;flex-wrap:wrap;gap:0.4em 1.1em;margin-bottom:0.7em;font-size:0.85em">${c.labels.map((l, i) => `<span dir="auto" style="display:inline-flex;align-items:center;gap:0.4em;color:#3d4a59"><span style="width:0.8em;height:0.8em;border-radius:50%;background:${color(i)}"></span>${esc(cut(l, 32))}</span>`).join('')}</div>`;

  // Driving, day by day: grouped columns, one for each version.
  const max = Math.max(0, ...c.driveByDay.flat().map((x) => x ?? 0));
  if (max > 0) {
    const days = c.driveByDay[0].length;
    const top = Math.ceil(max / 60);
    const group = (d: number) =>
      `<div style="flex:1;min-width:0;display:flex;align-items:flex-end;justify-content:center;gap:2px;height:100%">${c.driveByDay
        .map((v, i) => {
          const m = v[d];
          if (m === null) return `<span style="flex:1;max-width:1.3em"></span>`;
          return `<span title="${esc(c.labels[i])}: ${hoursOf(m)}" style="flex:1;max-width:1.3em;height:${Math.max(m > 0 ? 1.5 : 0, (m / (top * 60)) * 100)}%;background:${color(i)};border-radius:3px 3px 0 0"></span>`;
        })
        .join('')}</div>`;
    const grid = [1, 0.5].map((f) => `<div style="position:absolute;inset-inline:0;bottom:${f * 100}%;border-top:1px dashed #e3dccd"><span style="position:absolute;inset-inline-start:0;top:-1.25em;font-size:0.8em;color:#8b95a1">${Math.round(top * f * 10) / 10} ש׳</span></div>`).join('');
    const labels = Array.from({ length: days }, (_, d) => `<div style="flex:1;text-align:center"><span style="display:inline-block;width:1.6em;height:1.6em;line-height:1.6em;border-radius:50%;background:${dayColor(d + 1)};color:#fff;font-size:0.75em;font-weight:700">${d + 1}</span></div>`).join('');
    out.push({
      title: 'נסיעה בכל יום',
      hint: 'כמה שעות על הכביש בכל יום. עמודה לכל גרסה, בצבע שלה.',
      mm: 38 + 28,
      html: `${legend}<div style="position:relative;height:${h};margin-top:1.6em;border-bottom:1.5px solid #cfc7b6"><div style="position:absolute;inset:0;display:block">${grid}</div><div style="position:relative;display:flex;align-items:flex-end;gap:1.5%;height:100%;padding-inline:1%">${Array.from({ length: days }, (_, d) => group(d)).join('')}</div></div><div style="display:flex;gap:1.5%;padding:0.5em 1% 0">${labels}</div>`,
    });
  }

  // Stops, by how much they matter.
  const most = Math.max(0, ...c.stopMix.map((m) => m.must + m.normal + m.spare));
  if (most > 0) {
    const row = (i: number) => {
      const m = c.stopMix[i];
      const total = m.must + m.normal + m.spare;
      if (!total) return `<div style="display:flex;align-items:center;gap:0.8em;margin:0.5em 0"><span style="width:28%;font-size:0.9em;font-weight:700;color:${color(i)}" dir="auto">${esc(cut(c.labels[i], 28))}</span><span style="font-size:0.85em;color:#8b95a1">עוד אין תחנות</span></div>`;
      const seg = (k: number, alpha: string, name: string) => (k ? `<span title="${name}: ${k}" style="width:${(k / most) * 100}%;background:${color(i)}${alpha};height:100%;display:block"></span>` : '');
      return `<div style="display:flex;align-items:center;gap:0.8em;margin:0.5em 0"><span style="width:28%;font-size:0.9em;font-weight:700;color:${color(i)}" dir="auto">${esc(cut(c.labels[i], 28))}</span><span style="flex:1;display:flex;height:1.5em"><span style="display:flex;width:100%;height:100%;border-radius:0.4em;overflow:hidden">${seg(m.must, '', 'חובה')}${seg(m.normal, '99', 'רגילות')}${seg(m.spare, '40', 'אם נספיק')}</span></span><b style="width:2.2em;font-size:0.9em;text-align:end">${total}</b></div>`;
    };
    const key = (a: string, t: string) => `<span style="display:inline-flex;align-items:center;gap:0.4em"><span style="width:1.4em;height:0.8em;border-radius:0.2em;background:#5c6b7a${a}"></span>${t}</span>`;
    out.push({ title: 'כמה תחנות, ומה מהן חשוב', hint: 'כהה: חובה. בינוני: רגילות. בהיר: "אם נספיק".', mm: 20 + n * 9, html: `<div style="display:flex;gap:1.2em;margin-bottom:0.4em;font-size:0.8em;color:#5c6b7a">${key('', 'חובה')}${key('99', 'רגילות')}${key('40', 'אם נספיק')}</div>${c.labels.map((_, i) => row(i)).join('')}` });
  }

  // Where the money goes, when at least one version has a price.
  const totals = c.costParts.map((p) => (p ? p.reduce((t, x) => t + x.amount, 0) : 0));
  const topCost = Math.max(0, ...totals);
  if (topCost > 0) {
    const kinds = [...new Set(c.costParts.flatMap((p) => p?.map((x) => x.kind) ?? []))];
    const row = (i: number) => {
      const p = c.costParts[i];
      if (!p || !totals[i]) return `<div style="display:flex;align-items:center;gap:0.8em;margin:0.5em 0"><span style="width:28%;font-size:0.9em;font-weight:700;color:${color(i)}" dir="auto">${esc(cut(c.labels[i], 28))}</span><span style="font-size:0.85em;color:#8b95a1">עוד אין מחירים</span></div>`;
      return `<div style="display:flex;align-items:center;gap:0.8em;margin:0.5em 0"><span style="width:28%;font-size:0.9em;font-weight:700;color:${color(i)}" dir="auto">${esc(cut(c.labels[i], 28))}</span><span style="flex:1;display:flex;height:1.5em"><span style="display:flex;width:${(totals[i] / topCost) * 100}%;height:100%;border-radius:0.4em;overflow:hidden">${p.map((x) => `<span title="${KIND_LABEL[x.kind]}: ${esc(formatPrice(x.amount, c.currency))}" style="width:${(x.amount / totals[i]) * 100}%;background:${KIND_COLOR[x.kind]};display:block"></span>`).join('')}</span></span><b style="font-size:0.9em;white-space:nowrap;text-align:end">${esc(formatPrice(totals[i], c.currency))}</b></div>`;
    };
    out.push({ title: 'לאן הולך הכסף', hint: c.rough.some(Boolean) ? 'העלות המשוערת של כל גרסה, לפי חלקים. הערכה גסה של האפליקציה.' : 'העלות המשוערת של כל גרסה, לפי חלקים.', mm: 20 + n * 9, html: `<div style="display:flex;flex-wrap:wrap;gap:0.4em 1.1em;margin-bottom:0.4em;font-size:0.8em;color:#5c6b7a">${kinds.map((k) => `<span style="display:inline-flex;align-items:center;gap:0.4em"><span style="width:0.8em;height:0.8em;border-radius:50%;background:${KIND_COLOR[k]}"></span>${KIND_LABEL[k]}</span>`).join('')}</div>${c.labels.map((_, i) => row(i)).join('')}` });
  }
  return out;
}

/** The routes of the versions as a drawing without a map underneath: for the file, which cannot hold live tiles. */
export function routeDrawing(c: Comparison): { html: string; mm: number } | null {
  const pts = c.paths.flatMap((p) => [...p.stops, ...p.bases]);
  if (!pts.length) return null;
  const lat0 = pts.reduce((t, x) => t + x.lat, 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((x) => x.lng * k);
  const ys = pts.map((x) => -x.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(x1 - x0, y1 - y0, 0.02);
  const W = 1000;
  const pad = 70;
  const scale = (W - 2 * pad) / span;
  const H = Math.min(700, Math.max(320, (y1 - y0) * scale + 2 * pad));
  const px = (lng: number) => pad + (lng * k - x0) * scale + (W - 2 * pad - (x1 - x0) * scale) / 2;
  const py = (lat: number) => pad + (-lat - y0) * scale + (H - 2 * pad - (y1 - y0) * scale) / 2;
  const color = (i: number) => VERSION_COLORS[i % VERSION_COLORS.length];
  const parts = c.paths.map((p, i) => {
    const line = (p.stops.length ? p.stops : p.bases).map((x) => `${px(x.lng).toFixed(1)},${py(x.lat).toFixed(1)}`).join(' ');
    const dots = p.stops.map((x) => `<circle cx="${px(x.lng).toFixed(1)}" cy="${py(x.lat).toFixed(1)}" r="5" fill="${color(i)}" stroke="#fff" stroke-width="1.5"/>${x.shared ? `<circle cx="${px(x.lng).toFixed(1)}" cy="${py(x.lat).toFixed(1)}" r="9" fill="none" stroke="#1b2430" stroke-width="2"/>` : ''}`).join('');
    const bases = p.bases.map((x) => `<circle cx="${px(x.lng).toFixed(1)}" cy="${py(x.lat).toFixed(1)}" r="8" fill="#fff" stroke="${color(i)}" stroke-width="3.5"/>`).join('');
    return `<polyline points="${line}" fill="none" stroke="${color(i)}" stroke-opacity="0.75" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"${p.stops.length ? '' : ' stroke-dasharray="9 7"'}/>${dots}${bases}`;
  });
  // The names of the places where each version sleeps, once for a place.
  const seen = new Set<string>();
  const names = c.paths.flatMap((p) => p.bases).filter((x) => !seen.has(x.name) && seen.add(x.name)).map((x) => `<text x="${(px(x.lng) + 12).toFixed(1)}" y="${(py(x.lat) - 10).toFixed(1)}" font-size="21" font-weight="700" fill="#1b2430" stroke="#fff" stroke-width="5" paint-order="stroke" font-family="Heebo,sans-serif">${esc(cut(x.name, 22))}</text>`).join('');
  const legend = `<div style="display:flex;flex-wrap:wrap;gap:0.4em 1.1em;margin-bottom:0.5em;font-size:0.85em">${c.labels.map((l, i) => `<span dir="auto" style="display:inline-flex;align-items:center;gap:0.4em;color:#3d4a59"><span style="width:0.8em;height:0.8em;border-radius:50%;background:${color(i)}"></span>${esc(cut(l, 32))}</span>`).join('')}</div>`;
  const svg = `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" style="width:100%;height:auto;display:block;border-radius:3mm;background:#f4f1e8" xmlns="http://www.w3.org/2000/svg">${parts.join('')}${names}</svg>`;
  return { html: `${legend}${svg}<div style="font-size:8pt;color:#5c6b7a;margin-top:1mm">נקודה: תחנה. עיגול לבן: לינה. טבעת כהה: תחנה שיש בכל הגרסאות. קו מקווקו: גרסה בלי תחנות, בין מקומות הלינה. בלי רקע של מפה.</div>`, mm: (180 * H) / W + 22 };
}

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
      return `<td dir="auto" style="${cell}${zebra(k)}${best ? 'font-weight:800;color:#0e7a6d' : ''}">${esc(cut(v, m.id === 'rest' ? 110 : 40))}${best ? ' <span style="font-size:7.5pt;font-weight:700;background:#dff3ee;color:#0e7a6d;border-radius:3mm;padding:0.3mm 1.5mm">הנמוך</span>' : ''}</td>`;
    });
    rows.push({ weight: 4 + Math.max(...m.values.map((v) => lines(cut(v, m.id === 'rest' ? 110 : 40)) * 4.8), firstLines(m.title) * 4.8), html: `<tr><td style="${cell}${zebra(k)}${grey}font-weight:600">${esc(m.title)}</td>${cells.join('')}</tr>` });
  });

  if (c.rough.some(Boolean)) rows.push({ weight: 14, html: `<tr><td colspan="${n + 1}" style="padding-top:2mm;${grey}">${esc(ROUGH_NOTE)}</td></tr>` });
  const drawing = routeDrawing(c);
  if (drawing) {
    heading('המסלולים');
    rows.push({ weight: drawing.mm, html: `<tr><td colspan="${n + 1}" style="padding:1mm 0 2mm;font-size:9.5pt">${drawing.html}</td></tr>` });
  }
  for (const ch of chartsOf(c, '38mm')) {
    heading(ch.title, ch.hint);
    rows.push({ weight: ch.mm, html: `<tr><td colspan="${n + 1}" style="padding:1mm 0 2mm;font-size:9.5pt">${ch.html}</td></tr>` });
  }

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

  const picks = c.highlights.length ? `<div style="margin-top:4mm;border:0.3mm solid #cfe9e3;background:#f1faf7;border-radius:2.5mm;padding:2.5mm 3.5mm"><div style="font-size:9pt;font-weight:800;color:#0e7a6d;margin-bottom:1mm">במבט אחד</div>${c.highlights.map((h) => `<div dir="auto" style="font-size:9.5pt;line-height:1.5">• ${esc(cut(h, 130))}</div>`).join('')}</div>` : '';

  // A page holds about 248 mm of rows, the first less for its heading and cards; a heading never stays alone at a foot.
  const top = 26 + 33 + (c.highlights.length ? 6 + c.highlights.length * 5.5 : 0);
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
${i === 0 ? `<div style="border-bottom:0.6mm solid #1b2430;padding-bottom:3mm;display:flex;align-items:flex-end;justify-content:space-between"><div style="min-width:0"><div style="${grey}">השוואה בין ${n} גרסאות · ${esc(today)}</div><div dir="auto" style="font-size:22pt;font-weight:800;line-height:1.15;overflow-wrap:anywhere">${name}</div></div></div>${cards}${picks}` : ''}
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
