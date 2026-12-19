import { query } from '@anthropic-ai/claude-agent-sdk';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { BAGGAGE_ENGLISH, type FareHint, type FareRoute, type FareScoutResult, type FareSettings } from '../shared/fares';
import { hasSubscriptionLogin, subprocessEnv } from './subscription';

const sessionsDir = path.resolve('.autoroute-sessions');
const PLACE = /^[\p{L}\p{N} .,'’\-]{2,60}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseFareRequest(b: unknown): { route: FareRoute; settings: FareSettings } | null {
  const x = b as { route?: Partial<FareRoute>; settings?: Partial<FareSettings> } | null;
  const r = x?.route;
  const s = x?.settings;
  if (!r || !s) return null;
  if (typeof r.from !== 'string' || typeof r.to !== 'string' || !PLACE.test(r.from) || !PLACE.test(r.to)) return null;
  if (r.out != null && (typeof r.out !== 'string' || !DAY.test(r.out))) return null;
  if (r.back != null && (typeof r.back !== 'string' || !DAY.test(r.back))) return null;
  if (s.baggage !== 'any' && s.baggage !== 'backpack' && s.baggage !== 'small' && s.baggage !== 'large') return null;
  return {
    route: { from: r.from, to: r.to, out: r.out ?? null, back: r.back ?? null, adults: Math.min(9, Math.max(1, Number(r.adults) || 1)), children: Math.min(9, Math.max(0, Number(r.children) || 0)) },
    settings: {
      baggage: s.baggage,
      directOnly: s.directOnly !== false,
      flexDays: Math.min(3, Math.max(0, Math.round(Number(s.flexDays) || 0))),
      useRange: s.useRange === true && typeof s.rangeFrom === 'string' && DAY.test(s.rangeFrom) && typeof s.rangeTo === 'string' && DAY.test(s.rangeTo),
      rangeFrom: typeof s.rangeFrom === 'string' && DAY.test(s.rangeFrom) ? s.rangeFrom : null,
      rangeTo: typeof s.rangeTo === 'string' && DAY.test(s.rangeTo) ? s.rangeTo : null,
      minDays: Math.min(60, Math.max(1, Math.round(Number(s.minDays) || 1))),
      maxDays: Math.min(60, Math.max(1, Math.round(Number(s.maxDays) || 1))),
    },
  };
}

/**
 * Asks Claude (the user's own local login) to search the web for fare indications.
 * Only the route, the dates and the bag limit leave the machine. What comes back is an indication, not a bookable price.
 */
export async function scoutFares(route: FareRoute, settings: FareSettings, signal: AbortSignal): Promise<FareScoutResult> {
  if (!hasSubscriptionLogin()) throw new Error('no-login');
  mkdirSync(sessionsDir, { recursive: true });
  const prompt =
    `Use web search to find indications of the cheapest ${settings.directOnly ? 'direct (non-stop)' : ''} flights from ${route.from} to ${route.to}, ` +
    `${settings.useRange ? `departing any day from ${settings.rangeFrom} to ${settings.rangeTo}, returning ${settings.minDays} to ${settings.maxDays} days later (and not after ${settings.rangeTo}). Look for the cheapest dates inside this window.` : route.out ? `departing around ${route.out}${route.back ? ` and returning around ${route.back}` : ' (one way)'}, within ${settings.flexDays} days either side.` : `with no dates fixed: find which dates and months in the next 6 months (today is ${new Date().toISOString().slice(0, 10)}) are cheapest, for a trip of about a week.`} ` +
    `Travellers: ${route.adults} adults${route.children ? `, ${route.children} children` : ''}. Baggage: ${BAGGAGE_ENGLISH[settings.baggage]}${settings.baggage === 'any' ? "" : "; say when a price clearly excludes that baggage"}.\n` +
    `Prefer fare calendars, airline pages and flight-search route pages. Never invent a price: use only what a page states. ` +
    `Reply with ONLY a JSON object: {"summary": "<2 short sentences in Hebrew>", "hints": [{"airline": "", "dates": "", "price": "<as stated, with currency>", "estimate": <true if it is a 'from' price or typical range, not a fare for these dates>, "source": "<site name>", "url": "<page url or null>"}]} with at most 6 hints, cheapest first.`;
  const abort = new AbortController();
  signal.addEventListener('abort', () => abort.abort());
  const timer = setTimeout(() => abort.abort(), 150_000);
  let text = '';
  try {
    for await (const m of query({
      prompt,
      options: { tools: ['WebSearch'], allowedTools: ['WebSearch'], strictMcpConfig: true, settingSources: [], maxTurns: 8, effort: 'low', cwd: sessionsDir, env: subprocessEnv(), abortController: abort },
    })) {
      if (m.type === 'result' && 'result' in m && typeof m.result === 'string') text = m.result;
    }
  } finally {
    clearTimeout(timer);
  }
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let data: { summary?: unknown; hints?: unknown };
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('unreadable');
  }
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const hints: FareHint[] = (Array.isArray(data.hints) ? data.hints : []).slice(0, 6).flatMap((h: Record<string, unknown>) => {
    const price = str(h.price, 60);
    if (!price) return [];
    const url = typeof h.url === 'string' && /^https?:\/\//.test(h.url) ? h.url.slice(0, 300) : null;
    return [{ airline: str(h.airline, 60), dates: str(h.dates, 80), price, estimate: h.estimate !== false, source: str(h.source, 60), url }];
  });
  return { hints, summary: str(data.summary, 400) };
}
