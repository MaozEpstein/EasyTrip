import { AsyncLocalStorage } from 'node:async_hooks';
import { ApiError, GoogleGenAI, type Content, type Part } from '@google/genai';
import type { ChatRequest } from '../shared/types';
import { nextFill } from '../shared/chapters';
import { closingNote, daysList } from './replies';
import { eventsBlock, MAX_TOOL_ROUNDS, SYSTEM_PROMPT, checkHours, cleanTranscript, runTool, settleBackups, snapshot, toolSpecs, unfinished, wantsDeepCheck, type Ctx, type Emit, type WebSearch } from './ai';

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
// When a stronger model is set and it is overloaded or out of quota, the turn goes on with this one instead of failing.
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.1-flash-lite';
/** The visitor's own key for the request being served (sent by the browser, never stored or logged here). */
const visitorKey = new AsyncLocalStorage<string>();
export const withVisitorKey = <T>(key: string | undefined, fn: () => T): T => (key ? visitorKey.run(key, fn) : fn());
const apiKey = () => visitorKey.getStore() || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

let client: GoogleGenAI | null = null;
const getClient = () => {
  const own = visitorKey.getStore();
  if (own) return new GoogleGenAI({ apiKey: own, httpOptions: { apiVersion: 'v1beta' } });
  return (client ??= new GoogleGenAI({ apiKey: apiKey(), httpOptions: { apiVersion: 'v1beta' } }));
};

/** One question, one answer in text: no tools, no history. */
export async function askGemini(system: string, user: string, signal?: AbortSignal): Promise<string> {
  const res = await getClient().models.generateContent({ model: MODEL, contents: [{ role: 'user', parts: [{ text: user }] }], config: { systemInstruction: system, responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 16000, abortSignal: signal } });
  return res.text ?? '';
}

export const hasGeminiCredentials = () => Boolean(apiKey());

const functionDeclarations = toolSpecs.map(({ name, description, schema }) => ({
  name,
  description,
  parametersJsonSchema: schema,
}));

/** Same turn loop as the Claude adapter: stream text, run tool calls, repeat until the model is done. */
const latinCache = new Map<string, Promise<string | null>>();

/**
 * A name or address typed in Hebrew, written the way a map of that country spells it.
 * Maps abroad do not index Hebrew, so this is the bridge. null when there is no key or no usable answer.
 */
export function latinSpelling(text: string, near: string | null): Promise<string | null> {
  if (!hasGeminiCredentials()) return Promise.resolve(null);
  const key = `${text}|${near ?? ''}`;
  let hit = latinCache.get(key);
  if (!hit) {
    hit = (async () => {
      try {
        const res = await getClient().models.generateContent({
          model: MODEL,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text:
                    `A traveller typed the name or address of a place to stay in Hebrew${near ? `, in or near ${near}` : ''}. ` +
                    'Write it in Latin letters, spelled the way the local language spells it (street names, hotel names and town names in their local form; keep house numbers). ' +
                    'Answer with that single line and nothing else.\n\n' +
                    text,
                },
              ],
            },
          ],
          config: { abortSignal: AbortSignal.timeout(12_000) },
        });
        const line = (res.text ?? '').trim().split('\n')[0].replace(/^["'`]+|["'`]+$/g, '').trim();
        return line && line.length <= 200 && !/[\u0590-\u05ff]/.test(line) ? line : null;
      } catch {
        return null;
      }
    })();
    latinCache.set(key, hit);
    void hit.then((v) => v ?? latinCache.delete(key));
  }
  return hit;
}

/** After the key was refused search (no quota for it without billing), it is not asked again for a while. */
let searchOffUntil = 0;

/**
 * Web search through Gemini's own Google Search tool: a separate short call, so it works beside the board tools
 * on every model. The answer is grounded in pages Google found; their sites are returned with it.
 */
export const geminiSearch: WebSearch = async (query, signal) => {
  if (Date.now() < searchOffUntil) return { unavailable: 'The Gemini key has no quota for Google Search right now (it needs billing enabled on the key).' };
  for (const model of [...new Set([MODEL, FALLBACK_MODEL])]) {
    try {
      const res = await getClient().models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text:
                  'Search the web and answer this question for someone planning a trip. Facts only, in at most 8 short lines: opening days and hours, seasons, closures, prices, dates, as the pages state them. ' +
                  'Say which period a fact is valid for when the page says so, and say plainly when the pages do not answer the question. No advice.\n\n' +
                  query,
              },
            ],
          },
        ],
        config: { tools: [{ googleSearch: {} }], abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) },
      });
      const answer = (res.text ?? '').trim().slice(0, 1800);
      const chunks = res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = [...new Set(chunks.map((c) => c.web?.title).filter((t): t is string => Boolean(t)))].slice(0, 6);
      if (!answer) return { unavailable: 'The search came back empty.' };
      // An answer with no pages behind it is the model's memory, not a search.
      if (!sources.length) return { unavailable: 'The search returned no pages for this question.' };
      return { answer, sources };
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) continue; // out of quota on this model: the lighter one may still have some
      if (err instanceof ApiError && err.status === 400) return { unavailable: 'This Gemini model does not offer Google Search.' };
      return { unavailable: 'The search did not answer in time.' };
    }
  }
  searchOffUntil = Date.now() + 10 * 60_000;
  return { unavailable: 'The Gemini key has no quota for Google Search right now (it needs billing enabled on the key).' };
};

/** No word from the model for this long inside one call: it is treated as stuck. */
const SILENCE_MS = 45_000;
class SilentModel extends Error {}

export async function runGeminiChat(req: ChatRequest, emit: Emit, signal: AbortSignal): Promise<void> {
  const ctx: Ctx = { trip: req.trip, emit, deep: wantsDeepCheck(req.text), search: geminiSearch, said: req.text };
  const history = req.history as Content[];
  const added: Content[] = [
    ...cleanTranscript(req.transcript).map(
      (m): Content => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }),
    ),
    {
      role: 'user',
      parts: [{ text: `<trip_state>${snapshot(req.trip, req.text)}</trip_state>${await eventsBlock(req, emit)}` }, { text: req.text }],
    },
  ];

  ctx.began = ctx.trip;
  let wroteText = false;
  let written = '';
  let cutOff = false;
  let restart = false;
  let followUps = 0;
  let toldBusy = false;
  let quotaWaits = 0;
  let model = MODEL;

  for (let round = 0; round < MAX_TOOL_ROUNDS + followUps * 4; round++) {
    // Parts are kept exactly as received: they carry thought signatures the API expects back.
    const parts: Part[] = [];
    let firstDelta = true;
    for (let attempt = 0; ; attempt++) {
      // A call that goes silent is cut off here and asked again, instead of hanging the whole turn.
      const call = new AbortController();
      const cut = () => call.abort();
      signal.addEventListener('abort', cut, { once: true });
      let quiet = setTimeout(() => call.abort(new SilentModel()), SILENCE_MS);
      try {
        const stream = await getClient().models.generateContentStream({
          model,
          contents: [...history, ...added],
          config: {
            systemInstruction: SYSTEM_PROMPT,
            tools: [{ functionDeclarations }],
            abortSignal: call.signal,
          },
        });
        for await (const chunk of stream) {
          clearTimeout(quiet);
          quiet = setTimeout(() => call.abort(new SilentModel()), SILENCE_MS);
          if (toldBusy) emit({ type: 'status', text: null });
          toldBusy = false;
          for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
            parts.push(part);
            if (part.text && !part.thought) {
              // After the app sent it back to finish, one answer on the whole turn takes the place of the earlier one.
              // A question already asked in this turn is asked once: what comes after it takes its place.
              if (firstDelta && wroteText && /\?\s*$/.test(written)) restart = true;
              if (firstDelta && wroteText && !restart) emit({ type: 'text', delta: '\n\n' });
              emit({ type: 'text', delta: part.text, ...(restart && wroteText && { replace: true as const }) });
              written = restart ? part.text : written + part.text;
              firstDelta = false;
              wroteText = true;
              restart = false;
            }
          }
        }
        break;
      } catch (err) {
        // The service is briefly overloaded or the connection dropped. Safe to ask again
        // only while nothing of this round has reached the user.
        const silent = call.signal.reason instanceof SilentModel;
        const busy = err instanceof ApiError && (err.status === 503 || err.status === 429);
        if (busy && !parts.length && !signal.aborted && model !== FALLBACK_MODEL && (err.status === 429 || attempt >= 1)) {
          console.warn(`[gemini] ${model} answered ${err.status}; this turn continues on ${FALLBACK_MODEL}`);
          model = FALLBACK_MODEL;
          continue;
        }
        // The free quota counts tokens by the minute, and the answer says how long until it opens again.
        const pause = err instanceof ApiError && err.status === 429 && !/per ?day/i.test(err.message) ? Number(/retry in (\d+(?:\.\d+)?)s/i.exec(err.message)?.[1] ?? NaN) : NaN;
        if (pause <= 60 && !parts.length && !signal.aborted && quotaWaits < 2) {
          quotaWaits++;
          emit({ type: 'status', text: `מכסת הדקה של Gemini התמלאה. ממשיך בעוד ${Math.ceil(pause) + 1} שניות…` });
          toldBusy = true;
          clearTimeout(quiet);
          await new Promise<void>((r) => {
            const t = setTimeout(r, (pause + 1) * 1000);
            signal.addEventListener('abort', () => (clearTimeout(t), r()), { once: true });
          });
          if (signal.aborted) throw err;
          attempt--;
          continue;
        }
        const brief = err instanceof ApiError ? err.status >= 500 : true;
        if (silent && (parts.length || attempt >= 1)) throw new SilentModel();
        // An overload passes within seconds: worth a longer wait, said out loud, before giving up. Both models get their turns.
        const waits = busy ? [1000, 2000, 4000, 7000, 10000] : [800, 1600, 2400];
        if (!brief || parts.length || signal.aborted || attempt >= waits.length) {
          // The board was already changed in this turn: what was done stays, and the turn closes in order instead of as a failure.
          // Half an answer on the screen is closed the same way.
          if ((round > 0 || wroteText) && !signal.aborted && !silent) {
            console.warn('[gemini] cut off after the work was done:', err instanceof Error ? err.message.slice(0, 160) : err);
            cutOff = true;
            break;
          }
          throw err;
        }
        if (busy && attempt >= 2) {
          emit({ type: 'status', text: 'Gemini עמוס כרגע, מנסה שוב…' });
          toldBusy = true;
          if (err.status === 503) model = model === MODEL ? FALLBACK_MODEL : MODEL;
        }
        await new Promise((r) => setTimeout(r, waits[attempt]));
      } finally {
        clearTimeout(quiet);
        signal.removeEventListener('abort', cut);
      }
    }
    if (cutOff) {
      emit({ type: 'status', text: null });
      // Cut while the app was asking for more, after a full answer: the answer stands, and the chip offers the rest.
      const answered = followUps > 0 && wroteText && firstDelta;
      const left = answered ? unfinished(ctx) : null;
      // On a long trip the rest is named: the empty days of the chapter in work, not "what is missing".
      const rest = answered && left ? nextFill(ctx.trip) : [];
      const note = !answered ? 'Gemini נעצר לפני שסיים. מה שכבר נעשה נמצא על הלוח, ואפשר להמשיך מכאן.' : left ? (rest.length ? `עוד לא הכול מלא: ${rest.length === 1 ? `יום ${rest[0]} מחכה` : `ימים ${daysList(rest)} מחכים`} לסבב הבא.` : 'עוד לא הכול מלא: Gemini עמוס ולא הספיק להשלים. אפשר לבקש ממנו שוב בעוד רגע.') : '';
      if (note) {
        emit({ type: 'text', delta: `${wroteText ? `${firstDelta ? '' : '…'}\n\n` : ''}${note}` });
        emit({ type: 'command', command: { type: 'quick_replies', options: [answered ? (rest.length ? (rest.length === 1 ? `תמלא את יום ${rest[0]}` : `תמלא את ימים ${daysList(rest)}`) : 'תשבץ ותשלים את מה שחסר בימים') : 'תמשיך מאיפה שעצרת'] } });
      }
      added.push({ role: 'model', parts: [{ text: note || '(הלוח עודכן.)' }] });
      break;
    }

    if (!parts.length) {
      emit({ type: 'error', message: 'Gemini לא החזיר תשובה לבקשה הזו. אפשר לנסח אותה אחרת?' });
      return;
    }
    added.push({ role: 'model', parts });

    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
    if (!calls.length) {
      // Done talking, but is the work done? A few times at most (fill, then backups), so a map that finds nothing does not keep the turn going.
      // What was just written about where things are stays true.
      if (wroteText) ctx.told = new Set(ctx.placed?.map((m) => m.placeId));
      settleBackups(ctx);
      await checkHours(ctx);
      const gap = followUps < 4 && !signal.aborted ? (unfinished(ctx) ?? (wroteText ? null : 'Now write the answer to the user\'s message, in their language, one to three short sentences: what was done and what is on the board now.')) : null;
      if (!gap) break;
      followUps++;
      restart = true;
      emit({ type: 'status', text: 'משלים את מה שעוד חסר בימים…' });
      added.push({ role: 'user', parts: [{ text: gap }] });
      continue;
    }

    const responses: Part[] = await Promise.all(
      calls.map(async (call) => {
        const out = await runTool(call.name ?? '', call.args ?? {}, ctx).catch((e) => ({
          content: `Tool failed: ${e instanceof Error ? e.message : String(e)}`,
          isError: true,
        }));
        return {
          functionResponse: {
            id: call.id,
            name: call.name,
            response: out.isError ? { error: out.content } : { output: out.content },
          },
        };
      }),
    );
    added.push({ role: 'user', parts: responses });
  }

  if (!wroteText && !cutOff && !signal.aborted) {
    console.warn(`[gemini] the turn ended without a word to the user: followUps ${followUps}, last message by ${added[added.length - 1].role}`);
    const note = closingNote(ctx.began, ctx.trip);
    if (note) {
      emit({ type: 'text', delta: note.text });
      if (note.rest.length) emit({ type: 'command', command: { type: 'quick_replies', options: [note.rest.length === 1 ? `תמלא את יום ${note.rest[0]}` : `תמלא את ימים ${daysList(note.rest)}`] } });
      added.push({ role: 'model', parts: [{ text: note.text }] });
    }
  }
  // The conversation must not end on dangling tool results (round limit reached).
  if (added[added.length - 1].role === 'user') {
    added.push({ role: 'model', parts: [{ text: '(הלוח עודכן.)' }] });
  }

  emit({ type: 'done', messages: added });
}

/** User-facing (Hebrew) explanation for a failed Gemini turn. */
export function explainGeminiError(err: unknown): string {
  if (!hasGeminiCredentials()) {
    return 'עוד לא הוגדר מפתח API של Gemini. אפשר להדביק מפתח משלכם (חינמי) בחלון "מפתח Gemini", או להגדיר GEMINI_API_KEY בקובץ ‎.env‎.';
  }
  if (err instanceof SilentModel) return 'Gemini הפסיק לענות באמצע, גם בניסיון שני. הלוח נשאר כמו שהיה. נסו לשלוח שוב, או לעבור למודל אחר למעלה.';
  if (err instanceof ApiError) {
    if (err.status === 429) {
      // The daily measure opens again hours later, not in a minute.
      const wait = /per ?day/i.test(err.message) ? /retry in (?:(\d+)h)?(?:(\d+)m)?/i.exec(err.message) : null;
      if (wait) return `המכסה היומית החינמית של Gemini נגמרה. היא נפתחת שוב בעוד כ-${wait[1] ? `${Number(wait[1]) + 1} שעות` : `${wait[2] ?? 'כמה'} דקות`}. עד אז אפשר לעבור למודל אחר למעלה.`;
      return 'הגעתם למכסת השימוש החינמית של Gemini לרגע זה. נסו שוב בעוד דקה.';
    }
    if (err.status === 400 || err.status === 401 || err.status === 403) {
      return `Gemini דחה את הבקשה (${err.status}). בדקו שהמפתח תקין (במפתח אישי: בחלון "מפתח Gemini"; בהרצה במחשב: בקובץ ‎.env‎). פירוט: ${err.message.slice(0, 300)}`;
    }
    if (err.status === 404) return `המודל "${MODEL}" לא נמצא. אפשר להגדיר מודל אחר ב-GEMINI_MODEL בקובץ ‎.env‎.`;
    return `שגיאה מ-Gemini (${err.status}). נסו שוב בעוד רגע.`;
  }
  return `משהו השתבש מול Gemini: ${err instanceof Error ? err.message : String(err)}`;
}

/** A one-word question, to tell the visitor whether the key they pasted works. */
export async function checkGemini(): Promise<{ ok: boolean; message?: string }> {
  if (!hasGeminiCredentials()) return { ok: false, message: 'לא הוזן מפתח.' };
  try {
    await getClient().models.generateContent({ model: MODEL, contents: 'ok', config: { maxOutputTokens: 4 } });
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 400 || err.status === 401 || err.status === 403)) return { ok: false, message: 'Google דחתה את המפתח. בדקו שהעתקתם אותו במלואו.' };
    if (err instanceof ApiError && err.status === 429) return { ok: true, message: 'המפתח תקין, אבל המכסה החינמית ברגע זה מלאה.' };
    return { ok: false, message: 'לא הצלחנו לבדוק עכשיו. נסו שוב בעוד רגע.' };
  }
}
