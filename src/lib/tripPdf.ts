/**
 * What the PDF of a trip needs beyond its text: photos and maps turned into pictures that sit inside
 * the page itself, and the way from the pages on the screen to a file.
 */
import * as maplibregl from 'maplibre-gl';
import { tripEnds } from '../../shared/ends';
import { dayPlan, roadLine } from '../../shared/plan';
import type { Place, Trip } from '../../shared/types';
import { hebrewLabels, quietRoads } from './mapSkin';
import { dayColor } from './meta';

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

export interface Photo {
  src: string;
}

async function toJpeg(url: string, longest: number): Promise<Photo | null> {
  try {
    const res = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d')!;
    // A transparent picture would turn black as a JPEG.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return { src: canvas.toDataURL('image/jpeg', 0.84) };
  } catch {
    return null;
  }
}

/** Every photo of the trip, a few at a time. `onPhoto` gets null for one that could not be read. */
export async function loadPhotos(urls: string[], onPhoto: (url: string, photo: Photo | null) => void, signal: AbortSignal) {
  const queue = [...new Set(urls)];
  const worker = async () => {
    for (let url = queue.shift(); url && !signal.aborted; url = queue.shift()) {
      let photo = await toJpeg(url, 900);
      if (!photo && !signal.aborted) {
        await new Promise((r) => setTimeout(r, 1200));
        photo = await toJpeg(url, 900);
      }
      if (!signal.aborted) onPhoto(url, photo);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

/** The cover fills the page, so it is worth a larger copy when the source has one. */
export async function loadCover(url: string): Promise<Photo | null> {
  const large = url.replace(/\/(?:500|960)px-/, '/1280px-');
  return (large !== url ? await toJpeg(large, 1600) : null) ?? toJpeg(url, 1600);
}

// ---------------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------------

type At = [number, number];
export interface Shot {
  id: string;
  width: number;
  height: number;
  fit: At[];
  lines: { color: string; at: At[] }[];
  pins: { at: At; label: string; color: string; small?: boolean }[];
  ends: End[];
}
/** The start or the end of the trip, and what it is drawn with. */
interface End {
  at: At;
  icon: 'land' | 'takeoff' | 'plane' | 'car';
  name: string;
}
export interface MapPicture {
  /** null: the map's server did not answer, and the way is drawn on a plain ground. */
  src: string | null;
  lines: { color: string; d: string }[];
  pins: { x: number; y: number; label: string; color: string; small?: boolean }[];
  /** `out`: it is outside the picture, in this direction (degrees), and is drawn on the edge. */
  ends: { x: number; y: number; icon: End['icon']; name: string; out: number | null }[];
}

export const MAP_WIDTH = 680;
export const TRIP_MAP_HEIGHT = 360;
export const DAY_MAP_HEIGHT = 340;

const spread = (at: At[]) => {
  const x = at.map((p) => p[0]);
  const y = at.map((p) => p[1]);
  return Math.hypot((Math.max(...x) - Math.min(...x)) * Math.cos((y[0] * Math.PI) / 180), Math.max(...y) - Math.min(...y));
};

/** One picture of the whole trip, and one of every day that has stops. */
export function shotsOf(trip: Trip): Shot[] {
  const days = trip.days.flatMap((d) => {
    const plan = dayPlan(trip, d.number);
    if (!plan.stops.length) return [];
    const way = plan.points;
    const line: At[] = way.length > 1 ? way.slice(1).flatMap((to, i): At[] => roadLine(way[i], to) ?? [[way[i].lng, way[i].lat], [to.lng, to.lat]]) : [];
    const stops = plan.stops.map((p): At => [p.lng, p.lat]);
    // Where the day starts and ends is in the picture when it is near; a long drive runs out of the frame instead of shrinking the walk.
    // With one stop there is no walk to show, so the picture is of the whole way to it.
    let fit = stops;
    for (const p of [plan.start, plan.end]) {
      if (!p) continue;
      const wider: At[] = [...fit, [p.lng, p.lat]];
      if (stops.length === 1 || spread(wider) <= Math.max(0.02, spread(stops) * 1.8)) fit = wider;
    }
    return [{ day: d.number, color: dayColor(d.number), line, stops, fit }];
  });
  if (!days.length) return [];
  const { start, end } = tripEnds(trip);
  const [first, last] = [start, end].map((e): End | null => (e?.lat != null && e.lng != null ? { at: [e.lng, e.lat], icon: e.road ? 'car' : e.kind === 'arrival' ? 'land' : 'takeoff', name: e.name } : null));
  // One place both ways is one sign.
  const one = first && last && spread([first.at, last.at]) < 0.03;
  const ends: End[] = one ? [{ at: first.at, icon: first.icon === 'car' ? 'car' : 'plane', name: first.name }] : [first, last].filter((e): e is End => Boolean(e));
  const all = days.flatMap((d) => d.stops);
  let allFit = all;
  for (const e of ends) if (spread([...allFit, e.at]) <= Math.max(0.05, spread(all) * 1.8)) allFit = [...allFit, e.at];
  return [
    {
      id: 'all',
      width: MAP_WIDTH,
      height: TRIP_MAP_HEIGHT,
      fit: allFit,
      lines: days.map((d) => ({ color: d.color, at: d.line })),
      pins: days.flatMap((d) => d.stops.map((at) => ({ at, label: String(d.day), color: d.color, small: true }))),
      ends,
    },
    ...days.map((d) => ({
      id: `day-${d.day}`,
      width: MAP_WIDTH,
      height: DAY_MAP_HEIGHT,
      fit: d.fit,
      lines: [{ color: d.color, at: d.line }],
      pins: d.stops.map((at, i) => ({ at, label: String(i + 1), color: d.color })),
      ends: [d.day === 1 ? first : null, d.day === trip.daysCount ? last : null].filter((e): e is End => Boolean(e)),
    })),
  ];
}

/** Pins that sit on each other are moved apart just enough for every number to be read. */
function apart<T extends { x: number; y: number }>(pins: T[], gap: number, width: number, height: number): T[] {
  const out = pins.map((p) => ({ ...p }));
  for (let round = 0; round < 40; round++) {
    let moved = false;
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        let dx = out[j].x - out[i].x;
        let dy = out[j].y - out[i].y;
        const far = Math.hypot(dx, dy);
        if (far >= gap - 0.1) continue;
        if (far < 0.5) [dx, dy] = [Math.cos(i + j), Math.sin(i + j)];
        const push = (gap - far) / 2 / Math.max(far, 1);
        out[i].x -= dx * push;
        out[i].y -= dy * push;
        out[j].x += dx * push;
        out[j].y += dy * push;
        moved = true;
      }
    if (!moved) break;
  }
  for (const p of out) {
    p.x = Math.min(width - gap / 2, Math.max(gap / 2, p.x));
    p.y = Math.min(height - gap / 2, Math.max(gap / 2, p.y));
  }
  return out;
}

const until = (map: maplibregl.Map, event: 'idle' | 'style.load', ms: number) =>
  new Promise<boolean>((done) => {
    const timer = setTimeout(() => done(false), ms);
    map.once(event, () => {
      clearTimeout(timer);
      done(true);
    });
  });

/** Draws the maps one after the other on a map nobody sees, and hands each over as a picture. */
export async function takeShots(shots: Shot[], onShot: (id: string, picture: MapPicture) => void, signal: AbortSignal) {
  if (!shots.length) return;
  // Behind the window, cut to the screen: placed outside of it, it would make the page itself wider.
  const hide = document.createElement('div');
  hide.style.cssText = 'position:fixed;inset:0;overflow:hidden;visibility:hidden;pointer-events:none;z-index:-1';
  const box = document.createElement('div');
  box.style.cssText = `width:${shots[0].width}px;height:${shots[0].height}px`;
  hide.append(box);
  document.body.append(hide);
  let map: maplibregl.Map | null = null;
  try {
    map = new maplibregl.Map({
      container: box,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: shots[0].fit[0],
      zoom: 8,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: 2,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    // A missing tile is not worth an error on the screen: the picture is taken with what came.
    map.on('error', () => undefined);
    const styled = await until(map, 'style.load', 15_000);
    if (signal.aborted) return;
    if (styled) {
      hebrewLabels(map);
      quietRoads(map);
    }
    for (const shot of shots) {
      box.style.width = `${shot.width}px`;
      box.style.height = `${shot.height}px`;
      map.resize();
      const bounds = new maplibregl.LngLatBounds();
      for (const p of shot.fit) bounds.extend(p);
      map.fitBounds(bounds, { padding: 44, maxZoom: 15, animate: false });
      map.triggerRepaint();
      const drawn = styled && (await until(map, 'idle', 15_000));
      if (signal.aborted) return;
      const px = (at: At) => map!.project(at);
      onShot(shot.id, {
        src: drawn ? map.getCanvas().toDataURL('image/jpeg', 0.86) : null,
        lines: shot.lines.filter((l) => l.at.length > 1).map((l) => ({ color: l.color, d: l.at.map((p, i) => `${i ? 'L' : 'M'}${px(p).x.toFixed(1)} ${px(p).y.toFixed(1)}`).join('') })),
        pins: apart(shot.pins.map(({ at, ...p }) => ({ ...p, x: px(at).x, y: px(at).y })), shot.id === 'all' ? 15 : 23, shot.width, shot.height),
        ends: shot.ends.map(({ at, icon, name }) => {
          const { x, y } = px(at);
          const [w, h] = [shot.width / 2, shot.height / 2];
          if (x >= 0 && y >= 0 && x <= shot.width && y <= shot.height) return { x: Math.min(shot.width - 16, Math.max(16, x)), y: Math.min(shot.height - 16, Math.max(16, y)), icon, name, out: null };
          const k = Math.min((w - 26) / Math.abs(x - w || 1), (h - 26) / Math.abs(y - h || 1));
          return { x: w + (x - w) * k, y: h + (y - h) * k, icon, name, out: (Math.atan2(y - h, x - w) * 180) / Math.PI };
        }),
      });
    }
  } finally {
    map?.remove();
    hide.remove();
  }
}

// ---------------------------------------------------------------------------
// The file
// ---------------------------------------------------------------------------

/**
 * Stops of the trip that have a photo. The cover is the face of the whole trip, so the best known of the
 * places it is built around comes first (the day order alone gave the first day's stop, famous or not);
 * the rest follow, so the user can turn to another one. Shops and meals are no cover.
 */
export function coverChoices(trip: Trip): Place[] {
  const rank = (p: Place) => (p.category === 'food' ? 3 : p.anchor || p.priority === 'must' ? 0 : p.priority === 'spare' ? 2 : 1);
  return trip.days
    .flatMap((d) => d.stops.map((id) => trip.places[id]))
    .filter((p) => p?.imageUrl)
    .sort((a, b) => rank(a) - rank(b) || (b.readers ?? 0) - (a.readers ?? 0) || Number(Boolean(b.anchor)) - Number(Boolean(a.anchor)));
}

const PAPER = `
@page { size: A4; margin: 0; }
html, body { height: auto !important; overflow: visible !important; background: #fff !important; margin: 0 !important; }
.pdf-page { break-after: page; box-shadow: none !important; }
.pdf-page:last-child { break-after: auto; }
`;

/** The styles of the app, as they are right now: the file uses the very same ones. */
function styles(): string {
  let css = '';
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) css += `${rule.cssText}\n`;
    } catch {
      /* the font's own stylesheet: the file links to it by itself */
    }
  }
  return css + PAPER;
}

export const fileName = (title: string, ext: string) => `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'trip'}.${ext}`;

/** Saves the pages as a file. 'no-browser': this computer has nothing to make a PDF with. */
export async function savePdf(pages: string, title: string): Promise<'ok' | 'no-browser' | 'failed'> {
  const res = await fetch('/api/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ html: pages, css: styles(), title }) }).catch(() => null);
  if (!res) return 'failed';
  if (res.status === 501) return 'no-browser';
  if (!res.ok) return 'failed';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(title, 'pdf');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'ok';
}

/** The way without a file from the server: the same pages in the browser's own print window. */
export function printPages(pages: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  const font = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis"]')?.outerHTML ?? '';
  frame.srcdoc = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">${font}<style>${styles()}</style></head><body>${pages}</body></html>`;
  frame.onload = () => {
    frame.contentWindow?.addEventListener('afterprint', () => frame.remove());
    frame.contentWindow?.print();
  };
  document.body.append(frame);
}
