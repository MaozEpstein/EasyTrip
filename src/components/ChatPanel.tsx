import { ArrowUp, Check, ChevronDown, CircleAlert, KeyRound, Maximize2, Square, MessageCircle, Minimize2, PanelRightClose, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import type { Provider } from '../../shared/types';
import { useGeminiKey } from '../lib/geminiKey';
import { usePhone } from '../lib/phone';
import { useApp } from '../store';
import { AttractionsForm } from './AttractionsForm';
import { GeminiKeyDialog } from './GeminiKeyDialog';
import { LodgingForm } from './LodgingForm';

const STARTERS = ['המלץ לי על יעד', 'טיול טבע באירופה', 'סופ״ש עירוני לזוג', 'טיול כוכב עם רכב'];

const PROVIDERS: { id: Provider; label: string; hint: string; envKey?: string }[] = [
  { id: 'gemini', label: 'Gemini', hint: 'Gemini, עם מפתח API', envKey: 'GEMINI_API_KEY' },
  { id: 'claude_subscription', label: 'Claude מנוי', hint: 'Claude דרך המנוי האישי שלך (רק במחשב הזה)' },
  { id: 'claude', label: 'Claude API', hint: 'Claude, עם מפתח API בתשלום', envKey: 'ANTHROPIC_API_KEY' },
];

const WIDTH = { collapsed: 64, normal: 'clamp(310px, 22vw, 390px)', expanded: 'min(52vw, 780px)' } as const;

export function ChatPanel() {
  const { chat, busy, statusText, quickReplies, chatMode, provider, lodgingForm, attractionsForm, send, stop, setChatMode, setProvider } =
    useApp();
  const destination = useApp((s) => s.trip.destination);
  const planned = useApp((s) => s.trip.days.some((d) => d.stops.length));
  const chatWidth = useApp((s) => s.chatWidth);
  const setChatWidth = useApp((s) => s.setChatWidth);
  const [dragging, setDragging] = useState(false);
  const phone = usePhone();

  // Drag the chat's inner edge to any width. The chat sits on the right, so its width
  // is the distance from the pointer to the right edge of the window.
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const resize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const max = Math.min(960, window.innerWidth * 0.7);
    setChatWidth(Math.round(Math.max(300, Math.min(max, window.innerWidth - e.clientX))));
  };
  const [draft, setDraft] = useState('');
  const [picking, setPicking] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const ownKey = useGeminiKey();
  const [ready, setReady] = useState<Partial<Record<Provider, boolean>> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setReady(d.providers ?? {}))
      .catch(() => setReady({}));
  }, [chat.length, ownKey]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [chat, statusText, quickReplies, lodgingForm, attractionsForm, busy]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft]);

  const submit = (text: string) => {
    if (busy || !text.trim()) return;
    setDraft('');
    void send(text);
  };

  const current = PROVIDERS.find((p) => p.id === provider)!;
  const other = PROVIDERS.find((p) => p.id !== provider && ready?.[p.id]);
  const collapsed = !phone && chatMode === 'collapsed';
  const last = chat[chat.length - 1];
  // What the failed answer was asked: one tap sends it again.
  const asked = last?.error ? chat.filter((m) => m.role === 'user').at(-1) : undefined;
  const waiting = busy && last?.role === 'assistant' && !last.text;
  // While the form is open it is the question; reply chips would compete with it.
  const chips = lodgingForm || attractionsForm ? [] : chat.length > 0 ? quickReplies : !destination ? STARTERS : planned ? ['מה כדאי לשפר בטיול?', 'איזה יום עמוס מדי?'] : ['כמה ימים כדאי להישאר?', 'מתי הכי כדאי לנסוע?'];

  return (
    <>
      {keyOpen && <GeminiKeyDialog onClose={() => setKeyOpen(false)} />}
      <aside
        className={`relative h-full overflow-hidden bg-white ${
          phone ? 'w-full' : `shrink-0 border-e border-sand-200 ${dragging ? 'select-none' : 'transition-[width] duration-300 ease-out'}`
        }`}
        style={phone ? undefined : { width: collapsed ? WIDTH.collapsed : (chatWidth ?? WIDTH[chatMode]) }}
      >
        {!collapsed && !phone && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="שנה את רוחב הצ׳אט"
            title="גררו כדי להרחיב או להצר · לחיצה כפולה מחזירה לרוחב הרגיל"
            onPointerDown={startResize}
            onPointerMove={resize}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            onDoubleClick={() => setChatWidth(null)}
            className="group absolute inset-y-0 end-0 z-20 flex w-2.5 cursor-col-resize touch-none items-center justify-center"
          >
            <span
              className={`h-12 w-1 rounded-full transition ${
                dragging ? 'bg-brand-500' : 'bg-sand-300 group-hover:h-20 group-hover:bg-brand-400'
              }`}
            />
          </div>
        )}
        {/* Minimized: a slim rail that brings the chat back */}
        {collapsed && (
          <button
            onClick={() => setChatMode('normal')}
            title="פתח את הצ׳אט"
            aria-label="פתח את הצ׳אט"
            className="group absolute inset-0 flex flex-col items-center gap-3 pt-3.5 transition hover:bg-sand-50"
          >
            <span className="relative grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-card transition group-hover:scale-105">
              <MessageCircle className="h-5 w-5" />
              {busy && <span className="absolute -top-1 -left-1 h-3 w-3 animate-pulse rounded-full bg-coral-500 ring-2 ring-white" />}
            </span>
            <span className="text-xs font-semibold text-ink-500 [writing-mode:vertical-rl] group-hover:text-ink-900">
              צ׳אט עם EasyTrip
            </span>
          </button>
        )}
        <div
          className={`flex h-full flex-col ${collapsed ? 'invisible' : ''}`}
          style={phone ? undefined : { width: chatWidth ?? (chatMode === 'expanded' ? WIDTH.expanded : WIDTH.normal) }}
          aria-hidden={collapsed}
        >
          {/* Header */}
          <header className="flex items-center gap-2 border-b border-sand-200 px-4 py-2.5">
            <Sparkles className="h-[18px] w-[18px] text-brand-600" />
            <h2 className="min-w-0 flex-1 text-[15px] font-bold">EasyTrip</h2>
            {provider === 'gemini' && (
              <IconButton label={ownKey ? 'מפתח Gemini (מוגדר)' : 'מפתח Gemini'} onClick={() => setKeyOpen(true)}>
                <KeyRound className={`h-4 w-4 ${ownKey ? 'text-brand-600' : ''}`} />
              </IconButton>
            )}
            {!phone && (
              <>
                <IconButton
                  label={chatMode === 'expanded' ? 'הקטן' : 'הגדל'}
                  onClick={() => setChatMode(chatMode === 'expanded' ? 'normal' : 'expanded')}
                >
                  {chatMode === 'expanded' ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </IconButton>
                <IconButton label="מזער" onClick={() => setChatMode('collapsed')}>
                  <PanelRightClose className="h-4 w-4" />
                </IconButton>
              </>
            )}
          </header>

          {/* Messages */}
          <div ref={listRef} className="scroll-soft flex-1 space-y-3 overflow-y-auto bg-sand-50 px-4 py-5">
            {chat.length === 0 && (
              <div className="animate-rise rounded-3xl rounded-ss-md bg-white p-4 text-sm leading-relaxed text-ink-700 shadow-card">
                כאן אפשר לבקש הכול במילים שלכם. מה שאציע יופיע במפה ובלוח, ומה שתאהבו ייכנס לטיול.
              </div>
            )}

            {chat.map((m) => {
              if (m.role === 'assistant' && !m.text) return null;
              const mine = m.role === 'user';
              // What went wrong comes after what was already answered. Once the talk went on, it is one small line.
              if (m.error && m !== last) {
                const cut = m.text.lastIndexOf('\n\n');
                const problem = cut === -1 ? m.text : m.text.slice(cut + 2);
                return (
                  <div key={m.id}>
                    {cut > 0 && (
                      <div className="prose-chat mb-1.5 w-fit max-w-[min(92%,640px)] rounded-3xl rounded-ss-md bg-white px-4 py-3 text-sm leading-relaxed text-ink-900 shadow-card">
                        <Markdown>{m.text.slice(0, cut)}</Markdown>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 px-2 text-[12px] text-ink-400" title={problem}>
                      <CircleAlert className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{problem}</span>
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} className={`flex animate-rise ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={
                      mine
                        ? 'max-w-[85%] rounded-3xl rounded-ee-md bg-brand-50 px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-ink-900 ring-1 ring-brand-100'
                        : `prose-chat max-w-[min(92%,640px)] rounded-3xl rounded-ss-md px-4 py-3 text-sm leading-relaxed shadow-card ${
                            m.error ? 'bg-coral-50 text-coral-600' : 'bg-white text-ink-900'
                          }`
                    }
                  >
                    {mine ? m.text : <Markdown>{m.text}</Markdown>}
                    {m.error && asked && !busy && !m.text.includes('כבר נרשם') && (
                      <button onClick={() => submit(asked.text)} className="mt-2 flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold text-coral-600 ring-1 ring-coral-500/30 transition hover:ring-coral-500">
                        <RotateCcw className="h-3.5 w-3.5" /> לנסות שוב
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {attractionsForm && !busy && <AttractionsForm followUp={attractionsForm.followUp} />}
            {lodgingForm && !busy && <LodgingForm key={lodgingForm.night ?? 'trip'} followUp={lodgingForm.followUp} night={lodgingForm.night} />}

            {(waiting || statusText) && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs text-ink-500 shadow-card">
                  <span className="flex gap-1">
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                  </span>
                  {statusText ?? 'חושב על זה…'}
                </div>
              </div>
            )}
          </div>

          {/* Composer */}
          <div className="border-t border-sand-200 bg-white px-4 pt-3 pb-2">
            {ready && !ready[provider] && (
              <div className="mb-3 rounded-2xl bg-coral-50 px-3 py-2 text-xs leading-relaxed text-coral-600">
                {provider === 'gemini' ? (
                  <>
                    כדי לדבר עם Gemini צריך מפתח API. אפשר לקבל אחד חינם בדקה ולהדביק אותו כאן:{' '}
                    <button onClick={() => setKeyOpen(true)} className="font-bold underline">
                      הוספת מפתח Gemini
                    </button>
                    .
                  </>
                ) : current.envKey ? (
                  <>
                    כדי לדבר עם {current.label} צריך מפתח API: הדביקו אותו בקובץ <b dir="ltr">.env</b> בשורה{' '}
                    <b dir="ltr">{current.envKey}=</b> והפעילו מחדש את השרת.
                  </>
                ) : (
                  <>כדי להשתמש במנוי צריך להיות מחוברים ל-Claude Code במחשב הזה.</>
                )}
                {other && (
                  <button onClick={() => setProvider(other.id)} className="ms-1 font-semibold underline">
                    או עברו ל-{other.label}
                  </button>
                )}
              </div>
            )}
            {chips.length > 0 && !busy && (
              <div className="mb-3 flex flex-wrap gap-2">
                {chips.map((option) => (
                  <button
                    key={option}
                    onClick={() => submit(option)}
                    className="animate-rise rounded-full border border-brand-100 bg-brand-50 px-3.5 py-1.5 text-[13px] font-medium text-brand-700 transition hover:border-brand-400 hover:bg-brand-100"
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-3xl border border-sand-200 bg-sand-50 py-1.5 ps-4 pe-1.5 transition focus-within:border-brand-400 focus-within:bg-white">
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit(draft);
                  }
                }}
                placeholder="כתבו ל-EasyTrip…"
                className="scroll-soft max-h-[140px] flex-1 resize-none bg-transparent py-2 text-sm leading-relaxed outline-none placeholder:text-ink-400"
              />
              {busy ? (
                <button
                  onClick={stop}
                  aria-label="עצור"
                  title="עצור את התשובה"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink-900 text-white transition hover:bg-ink-700"
                >
                  <Square className="h-3.5 w-3.5" fill="currentColor" />
                </button>
              ) : (
                <button
                  onClick={() => submit(draft)}
                  disabled={!draft.trim()}
                  aria-label="שלח"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-500 text-white transition hover:bg-brand-600 disabled:bg-sand-300"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                </button>
              )}
            </div>
            {/* Which AI answers: there for whoever looks for it. */}
            <div className="relative mt-1.5 flex justify-end">
              {picking && (
                <>
                  <button aria-label="סגור" tabIndex={-1} onClick={() => setPicking(false)} className="fixed inset-0 z-30 cursor-default" />
                  <div role="menu" className="animate-rise absolute end-0 bottom-full z-40 mb-1.5 w-[270px] rounded-2xl bg-white p-1.5 shadow-float ring-1 ring-sand-200">
                    {PROVIDERS.map((p) => (
                      <button
                        key={p.id}
                        role="menuitemradio"
                        aria-checked={provider === p.id}
                        onClick={() => {
                          setProvider(p.id);
                          setPicking(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start transition hover:bg-sand-100"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold text-ink-900">{p.label}</span>
                          <span className="block text-[12px] leading-snug text-ink-500">{p.hint}</span>
                        </span>
                        {provider === p.id && <Check className="h-4 w-4 shrink-0 text-brand-600" strokeWidth={2.6} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <button
                disabled={busy}
                onClick={() => setPicking(!picking)}
                aria-expanded={picking}
                title="איזה מודל עונה"
                className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium text-ink-400 transition hover:bg-sand-100 hover:text-ink-900 disabled:opacity-50"
              >
                {current.label} <ChevronDown className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid h-8 w-8 place-items-center rounded-xl text-ink-500 transition hover:bg-sand-100 hover:text-ink-900"
    >
      {children}
    </button>
  );
}
