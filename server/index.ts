import express from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { exampleTrip, listExamples, outlineOf } from './examples';
import { applyCommand, normalizeTrip } from '../shared/reducer';
import type { ChatRequest, ServerEvent, Trip } from '../shared/types';
import { fallbackReplies } from './replies';
import { addressAt, hospitalNear } from './nearby';
import { OSM_FILTER } from '../shared/layers';
import { warmVegan } from './vegan';
import { NoBrowser, makePdf } from './pdf';
import { PHOTO_DIR, PHOTO_NAME, savePhoto } from './photos';

// Load .env before the AI module reads its settings.
try {
  process.loadEnvFile();
} catch {
  /* no .env file — rely on the real environment */
}
const { explainError, hasCredentials, runChat } = await import('./ai');
const { locate, areaOutline, wideSpan, placeDetails, placePhoto, placePhotos } = await import('./enrich');
const { resolveLodging, resolvePlace } = await import('./resolve');
const { roadBetween, warmRoads } = await import('./roads');
const { restSpans, warmRest } = await import('./shabbat');
const { warmWeather } = await import('./weather');
const { jewishSites } = await import('./jewish');
const { nearby: aroundMe } = await import('./aroundme');
const { explainGeminiError, hasGeminiCredentials, runGeminiChat, withVisitorKey, checkGemini } = await import('./gemini');
// On Vercel there is no local Claude login, and the Agent SDK is far too large for a function: the subscription provider is left out there.
const ON_VERCEL = Boolean(process.env.VERCEL);
const { explainSubscriptionError, hasSubscriptionLogin, runSubscriptionChat } = ON_VERCEL
  ? {
      explainSubscriptionError: () => 'ההתחברות עם מנוי Claude זמינה רק כשמריצים את EasyTrip על המחשב שלכם.',
      hasSubscriptionLogin: () => false,
      runSubscriptionChat: async (_req: ChatRequest, emit: (e: ServerEvent) => void) => emit({ type: 'error', message: 'ההתחברות עם מנוי Claude זמינה רק כשמריצים את EasyTrip על המחשב שלכם.' }),
    }
  : await import('./subscription');

const providers = {
  claude: { run: runChat, explain: explainError, ready: hasCredentials },
  claude_subscription: { run: runSubscriptionChat, explain: explainSubscriptionError, ready: hasSubscriptionLogin },
  gemini: { run: runGeminiChat, explain: explainGeminiError, ready: hasGeminiCredentials },
};

const app = express();
// The pages of a PDF carry their photos and maps inside them, so this one request may be large.
app.use('/api/pdf', express.json({ limit: '80mb' }));
app.use(express.json({ limit: '10mb' }));
// A visitor's own Gemini key (sent by their browser) is used for that request only: held in the request's context, never kept.
app.use((req, _res, next) => {
  const key = req.header('x-gemini-key')?.trim();
  if (key && key.length <= 200 && /^[\w-]+$/.test(key)) withVisitorKey(key, next);
  else next();
});

// The user's own trips, saved by name. Files in data/ (not shared, not part of the project): one per trip.
const MY_DIR = path.resolve(process.cwd(), 'data', 'my-trips');
const MY_ID = /^[a-z0-9-]{4,40}$/;
interface SavedTrip {
  title: string;
  savedAt: string;
  trip: Trip;
}
const readSaved = (id: string): SavedTrip | null => {
  if (!MY_ID.test(id)) return null;
  try {
    return JSON.parse(readFileSync(path.join(MY_DIR, `${id}.json`), 'utf8')) as SavedTrip;
  } catch {
    return null;
  }
};
const summaryOf = (id: string, t: SavedTrip) => ({
  id,
  title: t.title,
  savedAt: t.savedAt,
  days: t.trip.daysCount,
  places: Object.keys(t.trip.places).length,
  destination: t.trip.destination,
  family: t.trip.family ?? null,
  outline: outlineOf(t.trip),
});
app.get('/api/my-trips', (_req, res) => {
  const files = existsSync(MY_DIR) ? readdirSync(MY_DIR).filter((f) => /^[a-z0-9-]+\.json$/.test(f)) : [];
  const list = files.flatMap((f) => {
    const t = readSaved(f.slice(0, -5));
    return t ? [summaryOf(f.slice(0, -5), t)] : [];
  });
  res.json(list.sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
});
app.get('/api/my-trips/:id', (req, res) => {
  const t = readSaved(req.params.id);
  if (!t) res.status(404).json({ error: 'No such trip' });
  else res.json({ trip: normalizeTrip(t.trip), title: t.title });
});
// Saves a trip: a new one, or over the one with this id. The name is the user's; the trip is stored as the app holds it.
app.put('/api/my-trips', (req, res) => {
  if (ON_VERCEL) return void res.status(501).json({ error: 'Saving is not available on this deployment' });
  const { id: given, title, trip } = (req.body ?? {}) as { id?: string; title?: string; trip?: Trip };
  if (!trip || typeof trip !== 'object' || !trip.places || !Array.isArray(trip.days)) return void res.status(400).json({ error: 'Bad request' });
  const clean = normalizeTrip(trip);
  if (clean.daysCount === 0 && Object.keys(clean.places).length === 0) return void res.status(400).json({ error: 'The trip is empty' });
  const name = (typeof title === 'string' && title.trim()) || clean.title || clean.destination || 'טיול ללא שם';
  const id = given && readSaved(given) ? given : `t-${randomUUID().slice(0, 8)}`;
  mkdirSync(MY_DIR, { recursive: true });
  const saved: SavedTrip = { title: name.slice(0, 120), savedAt: new Date().toISOString(), trip: clean };
  writeFileSync(path.join(MY_DIR, `${id}.json`), JSON.stringify(saved));
  res.json(summaryOf(id, saved));
});
app.delete('/api/my-trips/:id', (req, res) => {
  if (!readSaved(req.params.id)) return void res.status(404).json({ error: 'No such trip' });
  unlinkSync(path.join(MY_DIR, `${req.params.id}.json`));
  res.json({ ok: true });
});

// The pages shown in the export window, as a PDF file.
app.post('/api/pdf', async (req, res) => {
  const { html, css, title } = (req.body ?? {}) as { html?: unknown; css?: unknown; title?: unknown };
  if (typeof html !== 'string' || !html || typeof css !== 'string') return void res.status(400).json({ error: 'Bad request' });
  try {
    const file = await makePdf(html, css, typeof title === 'string' ? title.slice(0, 120) : 'EasyTrip');
    res.type('application/pdf').send(file);
  } catch (err) {
    console.error('pdf:', err instanceof Error ? err.message : err);
    res.status(err instanceof NoBrowser ? 501 : 500).json({ error: err instanceof NoBrowser ? 'no-browser' : 'failed' });
  }
});

app.post('/api/fare-scout', async (req, res) => {
  if (ON_VERCEL) return void res.status(401).json({ error: 'no-login' });
  const { parseFareRequest, scoutFares } = await import('./fares');
  const parsed = parseFareRequest(req.body);
  if (!parsed) return void res.status(400).json({ error: 'bad-request' });
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    res.json(await scoutFares(parsed.route, parsed.settings, abort.signal));
  } catch (err) {
    const code = err instanceof Error ? err.message : 'failed';
    if (!res.writableEnded) res.status(code === 'no-login' ? 401 : 502).json({ error: code });
  }
});

/** Booking confirmations in, a list of what they hold out: nothing is changed on the trip here. */
app.post('/api/bookings/extract', async (req, res) => {
  const b = req.body as { docs?: unknown; provider?: unknown; tripFrom?: unknown; tripTo?: unknown } | null;
  const docs = Array.isArray(b?.docs) ? b!.docs.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).map((d) => d.slice(0, 250_000)) : [];
  if (!docs.length) return void res.status(400).json({ error: 'no-documents' });
  const iso = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const bookings = await import('./bookings');
  const provider = b?.provider === 'claude' || b?.provider === 'claude_subscription' ? b.provider : 'gemini';
  if (!providers[provider].ready()) return void res.status(503).json({ error: 'no-provider' });
  const ask = provider === 'claude' ? bookings.askClaude : provider === 'claude_subscription' ? bookings.askSubscription : (await import('./gemini')).askGemini;
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    res.json(await bookings.extractBookings(docs, ask, { tripFrom: iso(b?.tripFrom), tripTo: iso(b?.tripTo) }, abort.signal));
  } catch (err) {
    if (!res.writableEnded) res.status(502).json({ error: err instanceof Error ? err.message : 'failed' });
  }
});

app.get('/api/examples', (_req, res) => {
  res.json(listExamples());
});
app.get('/api/examples/:id', (req, res) => {
  const e = exampleTrip(req.params.id);
  if (!e) res.status(404).json({ error: 'No such example' });
  else res.json(e);
});

app.get('/api/gemini/check', async (_req, res) => {
  res.json(await checkGemini());
});

// Places of one layer around a point (see server/nearby.ts). The point arrives already rounded by the browser.
app.get('/api/nearby', async (req, res) => {
  const layer = String(req.query.layer ?? '');
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const r = Math.round(Number(req.query.r));
  if (!(layer in OSM_FILTER || layer === 'sights') || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !(r >= 100 && r <= 4000)) {
    res.status(400).json({ error: 'Bad request' });
    return;
  }
  const items = await aroundMe(layer as keyof typeof OSM_FILTER | 'sights', lat, lng, r);
  if (!items) {
    res.status(502).json({ error: 'The map data service did not answer' });
    return;
  }
  res.json({ items });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    // Trips are kept as files on this machine; a deployment without a disk says so, and the browser keeps them instead.
    saving: !ON_VERCEL,
    providers: Object.fromEntries(Object.entries(providers).map(([id, p]) => [id, p.ready()])),
  });
});

// Lets the user place a base or a stay on the map by hand, without going through the AI.
app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 120);
  const near = String(req.query.near ?? '').trim().slice(0, 120) || null;
  if (!q) {
    res.status(400).json({ error: 'Missing q' });
    return;
  }
  const hit = await locate(q, near).catch(() => null);
  // A name that is a whole region and not a town is marked, so the board can remark on it.
  const span = hit ? await wideSpan(hit.label ?? (near ? `${q}, ${near}` : q)).catch(() => ({})) : {};
  res.json({ hit: hit && { ...hit, ...span } });
});

// "I closed a place": a link, an address or a name becomes a named point on the map.
app.get('/api/lodging/resolve', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 3000);
  const near = String(req.query.near ?? '').trim().slice(0, 120) || null;
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!q) {
    res.status(400).json({ error: 'Missing q' });
    return;
  }
  const anchor = req.query.lat && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  res.json(await resolveLodging(q, near, anchor).catch(() => null));
});

// "A place of my own": a name the user typed becomes a point on the map, with a photo when there is one.
app.get('/api/place/resolve', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 160);
  const near = String(req.query.near ?? '').trim().slice(0, 120) || null;
  if (!q) {
    res.status(400).json({ error: 'Missing q' });
    return;
  }
  res.json({ hit: await resolvePlace(q, near).catch(() => null) });
});

// What the map knows about one place (opening hours, its own site): asked when its card is opened.
app.get('/api/place/details', async (req, res) => {
  const name = String(req.query.name ?? '').trim().slice(0, 160);
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    res.status(400).json({ error: 'Missing name or point' });
    return;
  }
  res.json({ details: await placeDetails(name, { lat, lng }).catch(() => null) });
});

// A photo for a place whose first lookup found none.
app.get('/api/place/photo', async (req, res) => {
  const name = String(req.query.name ?? '').trim().slice(0, 160);
  const area = String(req.query.area ?? '').trim().slice(0, 160);
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    res.status(400).json({ error: 'Missing name or point' });
    return;
  }
  res.json(await placePhoto(name, area, { lat, lng }, req.query.nature === '1').catch(() => ({ answered: false, imageUrl: null })));
});

// The same for a whole trip at once: the places that have an article under their own name.
app.post('/api/place/photos', async (req, res) => {
  const list = (Array.isArray(req.body?.places) ? req.body.places : [])
    .slice(0, 300)
    .map((p: any) => ({ id: String(p?.id ?? ''), name: String(p?.name ?? '').trim().slice(0, 160), lat: Number(p?.lat), lng: Number(p?.lng) }))
    .filter((p: { id: string; name: string; lat: number; lng: number }) => p.id && p.name && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  res.json(await placePhotos(list).catch(() => ({ found: {}, complete: false })));
});

// For the printed pages: an address as it is written there, and the hospital nearest to a base.
const pointOf = (query: Record<string, unknown>) => {
  const [lat, lng] = [Number(query.lat || NaN), Number(query.lng || NaN)];
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};
app.get('/api/place/address', async (req, res) => {
  const at = pointOf(req.query);
  if (!at) return void res.status(400).json({ error: 'Missing point' });
  const address = await addressAt(at).catch(() => null);
  if (!address) return void res.status(502).json({ error: 'The map did not answer' });
  res.json({ address });
});
app.get('/api/hospital', async (req, res) => {
  const at = pointOf(req.query);
  if (!at) return void res.status(400).json({ error: 'Missing point' });
  const found = await hospitalNear(at).catch(() => null);
  if (!found) return void res.status(502).json({ error: 'The map did not answer' });
  res.json(found);
});

// Synagogues and Chabad houses inside the part of the map on view.
app.get('/api/jewish', async (req, res) => {
  const [south, west, north, east] = ['south', 'west', 'north', 'east'].map((k) => Number(req.query[k]));
  if (![south, west, north, east].every(Number.isFinite) || Math.abs(south) > 90 || Math.abs(north) > 90 || Math.abs(west) > 180 || Math.abs(east) > 180 || north <= south || east <= west || north - south > 0.7 || east - west > 0.9) {
    res.status(400).json({ error: 'Bad box' });
    return;
  }
  const found = await jewishSites({ south, west, north, east });
  if (!found) {
    res.status(502).json({ error: 'The map data service did not answer' });
    return;
  }
  res.json(found);
});

// Candle lighting and the end of Shabbat or a holiday, for the dates of a trip at a place.
app.get('/api/shabbat', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const out = Number(req.query.out);
  const start = String(req.query.start ?? '');
  const end = String(req.query.end ?? '');
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || !Number.isFinite(out) || out < 0 || out > 120 || !date.test(start) || !date.test(end) || end < start || Date.parse(end) - Date.parse(start) > 120 * 86400_000) {
    res.status(400).json({ error: 'Bad request' });
    return;
  }
  res.json({ spans: await restSpans({ lat, lng, start, end, out }).catch(() => null) });
});

// The boundary of a recommended area, for drawing it on the map.
app.get('/api/area/outline', async (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 160);
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!q) {
    res.status(400).json({ error: 'Missing q' });
    return;
  }
  const anchor = req.query.lat && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  res.json({ geometry: await areaOutline(q, anchor).catch(() => null) });
});

// Photos of places the user closed: kept beside the server instead of inside one browser.
app.post('/api/photos', async (req, res) => {
  if (ON_VERCEL) return void res.status(501).json({ error: 'Photos are not kept on this deployment' });
  const url = await savePhoto(req.body?.dataUrl).catch(() => null);
  if (url) res.json({ url });
  else res.status(400).json({ error: 'Not a JPEG photo, or too large' });
});
app.get('/api/photos/:name', (req, res) => {
  if (!PHOTO_NAME.test(req.params.name)) {
    res.status(404).end();
    return;
  }
  res.sendFile(req.params.name, {
    root: PHOTO_DIR,
    headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' },
  }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// Exchange rates for adding up prices written in different currencies: the European Central Bank's
// reference rates, published once a working day. Good for a rough total, not for a payment.
type RatesBody = { date: string; rates: Record<string, number> };
const RATE_CODES = ['USD', 'ILS', 'GBP'];
const ratesUA = { 'User-Agent': 'EasyTrip-MVP/0.1 (trip planner; local development)' };
const usable = (r: Record<string, number>) => RATE_CODES.every((c) => Number.isFinite(r[c]) && r[c] > 0);

/** The bank's own daily file first; a public mirror of the same figures when it does not answer. */
async function fetchRates(): Promise<RatesBody | null> {
  try {
    const res = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml', { headers: ratesUA, signal: AbortSignal.timeout(6000) });
    const xml = res.ok ? await res.text() : '';
    const rates: Record<string, number> = { EUR: 1 };
    for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) if (RATE_CODES.includes(m[1])) rates[m[1]] = Number(m[2]);
    if (usable(rates)) return { date: /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1] ?? '', rates };
  } catch {
    /* try the mirror */
  }
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=EUR&symbols=${RATE_CODES.join(',')}`, { headers: ratesUA, signal: AbortSignal.timeout(6000) });
    const data = res.ok ? ((await res.json()) as { date?: string; rates?: Record<string, number> }) : null;
    if (data?.rates && usable(data.rates)) return { date: String(data.date ?? ''), rates: { EUR: 1, ...data.rates } };
  } catch {
    /* no rates this time */
  }
  return null;
}

let ratesCache: { at: number; body: RatesBody } | null = null;
let ratesRetryAt = 0;
app.get('/api/rates', async (_req, res) => {
  const stale = !ratesCache || Date.now() - ratesCache.at > 12 * 3600_000;
  if (stale && Date.now() >= ratesRetryAt) {
    const body = await fetchRates();
    if (body) ratesCache = { at: Date.now(), body };
    else ratesRetryAt = Date.now() + 120_000; // both sources silent: do not ask again on every screen
  }
  res.json(ratesCache?.body ?? null);
});

// Real driving distance and time for the pairs of points the board shows.
app.post('/api/roads', async (req, res) => {
  const pairs = Array.isArray(req.body?.pairs) ? (req.body.pairs as unknown[]).slice(0, 16) : [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const roads = await Promise.all(
    pairs.map((pair) => {
      const [a, b] = Array.isArray(pair) ? (pair as Record<string, unknown>[]) : [];
      if (!a || !b) return null;
      return roadBetween({ lat: num(a.lat), lng: num(a.lng) }, { lat: num(b.lat), lng: num(b.lng) }).catch(() => null);
    }),
  );
  res.json({ roads });
});

/** Does the answer say a place cannot be added, or was not added? */
function deniesAction(text: string): boolean {
  return /לא (?:הוספתי|שיבצתי|שבצתי)(?![א-ת])|(?:אי[ -]אפשר|לא ניתן|לא אוכל)\s+(?:\S+\s+){0,2}?(?:להוסיף|לשבץ|לשים)(?![א-ת])/.test(text);
}

/** Does the answer say, in the first person and the past tense, that the board was changed? */
/** Georgian, Khmer, Ethiopic, Japanese and the like, only where they touch a Hebrew letter. Names written in their own script stay. */
function withoutStrays(text: string, before: string): string {
  const hebrew = /[\u05d0-\u05ea]/;
  return text.replace(/[\u0700-\u1dff\u2c80-\u2dff\u3040-\ud7ff]+/g, (found, at: number) => (hebrew.test(at ? text[at - 1] : before) || hebrew.test(text[at + found.length] ?? '') ? '' : found));
}

function claimsAction(text: string): boolean {
  // "לא הוספתי כלום" says the opposite: an honest answer is not corrected.
  return /(?<![א-ת])(?<!(?:^|[^א-ת])לא[\s*]+)(?:הוספתי|שיבצתי|שבצתי|סידרתי|העברתי|הסרתי|מחקתי|עדכנתי|קבעתי|שיניתי|החלפתי|מילאתי|הזזתי|חילקתי|ארגנתי|תיקנתי|הכנסתי|רשמתי|שמרתי|סימנתי)(?![א-ת])/.test(text);
}

app.post('/api/chat', async (req, res) => {
  const body = req.body as Partial<ChatRequest>;
  if (typeof body?.text !== 'string' || !body.text.trim() || !Array.isArray(body.history) || !body.trip) {
    res.status(400).json({ error: 'Bad request' });
    return;
  }

  // Browsers holding a trip saved by an older version send it without the newer fields.
  body.trip = normalizeTrip(body.trip);
  // Usually already looked up for the board, so this is quick; the AI then reads road times, not estimates.
  await warmRoads(body.trip, 2500);
  // Shabbat and holiday times, when the dates are known: the plan the model reads already has them.
  await warmRest(body.trip);
  // The weather of the days, so the model can answer "which day for the hike" from figures and not from a guess.
  await warmWeather(body.trip);
  // All-vegan places near the bases, for who eats vegan: fetched ahead from the lodging stage, waited for a little when days are filled.
  await warmVegan(body.trip, body.trip.stage === 'attractions' ? 7000 : 0);
  // The travel guide of the destination is read in the background from the first message, so a later turn finds it ready.
  if (body.trip.destination) void import('./enrich').then((m) => m.travelGuide(body.trip!.destination!)).catch(() => undefined);

  const provider = providers[body.provider as keyof typeof providers] ?? providers.gemini;
  // Flight times said in plain words are facts: they are saved here, whether or not the model remembers to.
  const hhmm = (re: RegExp) => {
    const m = body.text!.match(re);
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : undefined;
  };
  const heard = { landing: hhmm(/נוח[תת]\S*\s+(?:\S+\s+){0,3}?ב-?\s?(\d{1,2}):(\d{2})/), takeoff: hhmm(/ממריא\S*\s+(?:\S+\s+){0,3}?ב-?\s?(\d{1,2}):(\d{2})/) };
  const flightTimes = heard.landing || heard.takeoff ? ({ type: 'set_flight_times', ...heard } as const) : null;
  if (flightTimes) body.trip = applyCommand(body.trip, flightTimes);

  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.flushHeaders();

  const abort = new AbortController();
  res.on('close', () => abort.abort());
  const write = (event: ServerEvent) => {
    if (!res.writableEnded) res.write(JSON.stringify(event) + '\n');
  };
  // Follow the turn as it streams: what the board became, what was said, whether chips were offered.
  const before = body.trip;
  if (flightTimes) res.write(JSON.stringify({ type: 'command', command: flightTimes }) + '\n');
  let after = before;
  let said = '';
  let offered = false;
  let chips: string[] = [];
  let failed = false;
  // Did anything at all reach the board in this turn: a change of the plan, cards, a form, options.
  let acted = false;
  // Places the model put on a day during this turn, to hold against what it says about them.
  const assigned: { placeId: string; day: number }[] = [];
  const emit = (event: ServerEvent) => {
    // Small models drop a letter of another script into the middle of a Hebrew word ("הדו\u10e0רו"): it is taken out.
    if (event.type === 'text') event = { ...event, delta: withoutStrays(event.delta, said.at(-1) ?? '') };
    if (event.type === 'text') said = event.replace ? event.delta : said + event.delta;
    else if (event.type === 'error') failed = true;
    else if (event.type === 'command') {
      if (['quick_replies', 'lodging_form', 'attractions_form', 'skeleton_options'].includes(event.command.type)) offered = true;
      else after = applyCommand(after, event.command);
      if (event.command.type === 'quick_replies') chips = event.command.options;
      if (!['quick_replies', 'focus_map'].includes(event.command.type)) acted = true;
      if (event.command.type === 'assign') assigned.push({ placeId: event.command.placeId, day: event.command.day });
    }
    // Words and deeds must agree: an answer that says "I added" or "I arranged" while nothing reached the board
    // is corrected in plain words, so the user does not go looking for a change that was never made.
    if (event.type === 'done' && !failed && !acted && claimsAction(said)) {
      write({ type: 'text', delta: '\n\n**שימו לב:** בתור הזה הלוח לא השתנה, למרות מה שכתוב כאן. אם ביקשתם שינוי, הוא לא בוצע. אפשר לבקש שוב, או לעשות אותו ידנית על הלוח.' });
      write({ type: 'command', command: { type: 'quick_replies', options: ['נסה שוב לבצע', 'אעשה את זה בעצמי'] } });
      offered = true;
    }
    // The other way round: an answer that says a place cannot be added, while it was put on a day.
    if (event.type === 'done' && !failed && assigned.length && deniesAction(said)) {
      const names = assigned.map((a) => `${after.places[a.placeId]?.name ?? 'מקום'} (יום ${a.day})`).join(', ');
      write({ type: 'text', delta: `\n\n**שימו לב:** בניגוד למה שכתוב כאן, הלוח כן השתנה: ${names} נוסף ליום. אם לא רציתם, אפשר להסיר אותו מהלוח.` });
    }
    // "Yes, add it anyway" under an answer that asks nothing answers nothing.
    if (event.type === 'done' && offered && chips.includes('כן, להוסיף בכל זאת') && !said.includes('?')) offered = false;
    // The turn's closing event waits until fallback chips, if any, have gone out.
    if (event.type === 'done' && !offered && !failed) {
      const options = fallbackReplies(before, after, said);
      if (options.length) write({ type: 'command', command: { type: 'quick_replies', options } });
    }
    write(event);
  };

  try {
    await provider.run(body as ChatRequest, emit, abort.signal);
  } catch (err) {
    if (!abort.signal.aborted) {
      console.error('[chat]', err);
      // Cut off after the work was done: sending it again would do it twice.
      const reason = provider.explain(err);
      emit({ type: 'error', message: acted ? `מה שביקשתם כבר נרשם על הלוח, אבל התשובה נקטעה באמצע. בדקו את הלוח לפני ששולחים שוב, כדי לא לבצע פעמיים. (${reason})` : reason });
    }
  } finally {
    res.end();
  }
});

// Production: serve the built client.
const dist = path.resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// On Vercel the app is not started here: scripts/build-vercel.mjs wraps it as a function.
if (!ON_VERCEL) {
  const port = Number(process.env.PORT) || 8787;
  app.listen(port, () => {
    console.log(`EasyTrip server on http://localhost:${port}  (${Object.entries(providers).map(([id, p]) => `${id}: ${p.ready() ? 'ready' : 'not set'}`).join(', ')})`);
  });
}

export default app;
