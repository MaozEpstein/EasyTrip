/**
 * Claude through the user's own Claude subscription (personal, local use only).
 * Runs the Claude Agent SDK, which signs in with the Claude Code login stored on
 * this computer — no API key and no API billing. Not suitable for a hosted product.
 */
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import { existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ChatRequest } from '../shared/types';
import {
  MAX_TOOL_ROUNDS,
  SYSTEM_PROMPT,
  cleanTranscript,
  runTool,
  snapshot,
  toolDescriptions,
  toolInputs,
  wantsDeepCheck,
  type Ctx,
  type Emit,
  type ToolName,
} from './ai';

const SERVER = 'board';
// Web search is the agent's own built-in tool here, so the board's web_search is left out.
const toolNames = (Object.keys(toolInputs) as ToolName[]).filter((name) => name !== 'web_search');
const sessionsDir = path.resolve('.autoroute-sessions');

export const hasSubscriptionLogin = () =>
  Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN) || existsSync(path.join(os.homedir(), '.claude', '.credentials.json'));

/** The subprocess must use the subscription login, not an API key or a parent Claude Code session. */
export function subprocessEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (key === 'ANTHROPIC_API_KEY' || key === 'ANTHROPIC_AUTH_TOKEN' || key === 'CLAUDECODE') continue;
    if (key.startsWith('CLAUDE_CODE_') && key !== 'CLAUDE_CODE_OAUTH_TOKEN') continue;
    env[key] = value;
  }
  env.CLAUDE_AGENT_SDK_CLIENT_APP = 'autoroute/0.1';
  return env;
}

const LOGIN_HELP =
  'לא נמצאה התחברות פעילה של Claude Code במחשב. התחברו ל-Claude Code עם חשבון המנוי (למשל דרך התוסף ב-VS Code) ונסו שוב.';

export async function runSubscriptionChat(req: ChatRequest, emit: Emit, signal: AbortSignal): Promise<void> {
  const ctx: Ctx = { trip: req.trip, emit, deep: wantsDeepCheck(req.text), said: req.text };
  mkdirSync(sessionsDir, { recursive: true });

  // The board tools, served to the agent in-process.
  const board = createSdkMcpServer({
    name: SERVER,
    tools: toolNames.map((name) =>
      tool(name, toolDescriptions[name], toolInputs[name].shape, async (args) => {
        const out = await runTool(name, args, ctx).catch((e) => ({
          content: `Tool failed: ${e instanceof Error ? e.message : String(e)}`,
          isError: true,
        }));
        return { content: [{ type: 'text' as const, text: out.content }], isError: out.isError ?? false };
      }),
    ),
  });

  // History lives in the agent's own session; the client only keeps its id.
  const last = req.history[req.history.length - 1] as { sessionId?: unknown } | undefined;
  const resume = typeof last?.sessionId === 'string' ? last.sessionId : undefined;

  const earlier = cleanTranscript(req.transcript)
    .map((m) => `${m.role === 'user' ? 'User' : 'EasyTrip'}: ${m.text}`)
    .join('\n\n');
  const prompt =
    (earlier ? `<earlier_conversation>\n${earlier}\n</earlier_conversation>\n\n` : '') +
    `<trip_state>${snapshot(req.trip, req.text)}</trip_state>\n\n${req.text}`;

  const abortController = new AbortController();
  signal.addEventListener('abort', () => abortController.abort(), { once: true });

  let sessionId: string | undefined;
  let wroteText = false;
  let newMessage = false;
  let failure: string | null = null;

  const run = query({
    prompt,
    options: {
      systemPrompt: SYSTEM_PROMPT,
      model: process.env.CLAUDE_SUBSCRIPTION_MODEL || undefined,
      effort: 'low',
      tools: ['WebSearch'], // the only built-in tool: no files, no shell
      mcpServers: { [SERVER]: board },
      allowedTools: [...toolNames.map((name) => `mcp__${SERVER}__${name}`), 'WebSearch'],
      strictMcpConfig: true,
      settingSources: [],
      maxTurns: MAX_TOOL_ROUNDS + 2,
      includePartialMessages: true,
      resume,
      cwd: sessionsDir,
      env: subprocessEnv(),
      abortController,
    },
  });

  // The model sometimes thinks aloud in English between tool calls ("Let me check the distance..."). In a Hebrew
  // answer a whole line of plain English is that, not an answer: it is held back until the line is complete, then dropped.
  let pending = '';
  // eslint-disable-next-line no-control-regex -- the control range is the point: it means "plain characters only"
  const spoken = (line: string) => !(line.replace(/\s/g, '').length >= 25 && /^[\x00-\x7f]+$/.test(line) && /[a-z]{3}/i.test(line) && !/[`{}<>|]|^\s*[-*#\d]/.test(line));
  const say = (delta: string) => {
    pending += delta;
    const cut = pending.lastIndexOf('\n');
    if (cut < 0) return;
    const lines = pending.slice(0, cut + 1).split(/(?<=\n)/);
    pending = pending.slice(cut + 1);
    const kept = lines.filter((l) => spoken(l.replace(/\n$/, ''))).join('');
    if (kept) emit({ type: 'text', delta: kept });
  };
  const sayRest = () => {
    if (pending && spoken(pending)) emit({ type: 'text', delta: pending });
    pending = '';
  };

  for await (const message of run) {
    sessionId = message.session_id ?? sessionId;

    if (message.type === 'stream_event' && message.parent_tool_use_id === null) {
      const event = message.event;
      if (event.type === 'message_start') newMessage = true;
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        if (newMessage && wroteText) say('\n\n');
        newMessage = false;
        wroteText = true;
        say(event.delta.text);
      }
    } else if (message.type === 'assistant' && message.error) {
      failure =
        message.error === 'authentication_failed'
          ? LOGIN_HELP
          : message.error === 'rate_limit'
            ? 'הגעתם למגבלת השימוש של המנוי כרגע. נסו שוב מאוחר יותר, או עברו ל-Gemini.'
            : `Claude החזיר שגיאה (${message.error}).`;
    } else if (message.type === 'result' && message.subtype !== 'success' && !failure) {
      failure =
        message.subtype === 'error_max_turns'
          ? 'העדכון היה ארוך מדי ונעצר באמצע. הלוח מעודכן חלקית — אפשר לבקש להמשיך.'
          : 'משהו השתבש בזמן העבודה מול Claude. נסו שוב.';
    }
  }

  sayRest();
  if (failure) emit({ type: 'error', message: failure });
  if (sessionId) emit({ type: 'done', messages: [{ sessionId }] });
}

export function explainSubscriptionError(err: unknown): string {
  if (!hasSubscriptionLogin()) return LOGIN_HELP;
  return `משהו השתבש מול Claude (מנוי): ${err instanceof Error ? err.message.slice(0, 300) : String(err)}`;
}
